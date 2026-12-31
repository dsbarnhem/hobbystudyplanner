import type { IsoDate, Locale, ProposedChange, ScheduleSnapshot, StudySession } from '../types/planner'
import { checkAgenda, type AgendaStatus } from './agenda'
import { summarizeChange } from './change-summary'
import { planChanges, type ChangeError, type PlanChangesResult } from './changes'
import { finalize, isVocab, MAX_SCHEDULE_CHANGES, otherDay, tooFull, withParams, type Candidate, type Failure, type Move, type ProposeContext, type ProposeParams, type ProposeResult, type ProposeStatus } from './plan-options'
import { proposeWithPlanner } from './planner/propose'
import { findOptions, findRoom } from './replan'
import { effectiveDayType, effectiveSession } from './rules'
import { dayBudgetMinutes, dayLoadMinutes, isRevisionItem } from './workload'

export { MAX_SCHEDULE_CHANGES, type AgendaOption, type AgendaWarning, type ProposeParams, type ProposeResult } from './plan-options'

/**
 * Scheduling engine (03-scheduling-engine.md): `propose` turns requested changes into up to 3 complete options
 * and writes nothing; `planSchedule` validates the option the student picked. No override flag, no pinning.
 */

const MAX_OPTIONS = 3

/**
 * Escalation ladder for over-budget days (03-scheduling-engine.md section 5.1 steps 3 & 4):
 * - First try `extended` (170 min) on school days, working backwards from the latest date.
 * - Then try `max` (240 min), preferring weekend/vacation days before school days.
 */
function escalateFullDays(
  fullDays: IsoDate[],
  snapshot: ScheduleSnapshot,
  locale: Locale
): ProposedChange[] {
  const escalations: ProposedChange[] = []
  // Order: weekends/vacations first for max, school days backwards for extended.
  const sorted = [...fullDays].sort((a, b) => b.localeCompare(a))
  for (const date of sorted) {
    const load = dayLoadMinutes(date, snapshot)
    const dayType = effectiveDayType(date, snapshot.overrides)
    const curSession = effectiveSession(date, snapshot.overrides)
    let chosen: StudySession | null = null
    if (dayType === 'school' && curSession === 'normal' && load <= dayBudgetMinutes(date, snapshot, 'extended')) {
      chosen = 'extended'
    } else if (curSession !== 'max' && load <= dayBudgetMinutes(date, snapshot, 'max')) {
      chosen = 'max'
    }
    if (chosen) {
      const body = { op: 'set_day' as const, startDate: date, endDate: date, session: chosen }
      escalations.push({ ...body, summary: summarizeChange(body, snapshot, locale) })
    }
  }
  return escalations
}

type Built = ({ ok: true; requestedAfter: ScheduleSnapshot; asked: Set<number>; impacted: Move[]; blockedByWindow: boolean } & Candidate) | Failure

function build(requested: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext): Built {
  // Validate hard rules (and soft rules unless direct).
  const own = planChanges(requested, snapshot, { subjects: ctx.subjects, locale: ctx.locale, checkRules: !params.direct, maxChanges: MAX_SCHEDULE_CHANGES })
  if (!own.ok) return { ok: false, error: own.error, index: own.index }

  const asked = new Set(requested.flatMap((c) => (c.op === 'update_item' ? [c.itemId] : [])))
  const after = own.snapshot

  // Direct mode ("put it on Saturday anyway"): hard rules only, no knock-on moves.
  if (params.direct) {
    const done = finalize(requested, [], [], after, snapshot, ctx, false)
    if (!done.ok) return done
    return { ok: true, status: 'clean', requestedAfter: after, asked, impacted: [], blockedByWindow: false, option: done.option }
  }

  const check = checkAgenda(withParams(snapshot, params), withParams(after, params), asked)
  const blockedByWindow = check.repairs.some((r) => r.to === null && (r.reason === 'homework_window' || (r.reason === 'no_study_day' && snapshot.items.find((i) => i.id === r.itemId)?.kind === 'homework')))

  const last = new Map(check.repairs.map((r) => [r.itemId, r.to]))
  const impacted: Move[] = [...last].map(([itemId, to]) => ({ itemId, to }))

  // Escalation ladder for any days still over their normal session budget.
  const escalations = escalateFullDays(check.fullDays, check.after, ctx.locale)

  let done = finalize(requested, impacted, escalations, after, snapshot, ctx, true)
  // A knock-on move that does not fit is parked. That includes one that lands on the request's own day and would put the request itself in breach of a rule.
  for (let guard = 0; !done.ok && guard <= impacted.length; guard++) {
    let move: Move | undefined
    if (done.index >= requested.length && done.index < requested.length + impacted.length) {
      move = impacted[done.index - requested.length]
    } else if (done.index < requested.length) {
      const asked = requested[done.index]
      const date = asked?.op === 'add_item' ? asked.item.date : asked?.op === 'update_item' ? asked.patch.scheduledDate : undefined
      move = date ? impacted.find((m) => m.to === date) : undefined
    }
    if (!move || move.to === null) break
    move.to = null
    done = finalize(requested, impacted, escalations, after, snapshot, ctx, true)
  }
  if (!done.ok) return done
  const status: AgendaStatus = impacted.some((m) => !m.to && !isVocab(m.itemId, after)) ? 'doesnt_fit' : tooFull(done.option) ? 'tight' : (impacted.length || escalations.length) ? 'fixed' : 'clean'
  return { ok: true, status, requestedAfter: after, asked, impacted, blockedByWindow, option: done.option }
}

const optionKey = (changes: ProposedChange[]) => JSON.stringify(changes.map(({ summary: _summary, ...c }) => JSON.stringify(c)).sort())

export function propose(changes: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext): ProposeResult {
  // Exactly as the student wants it: there is nothing to plan.
  if (snapshot.newEngine && !params.direct) return proposeWithPlanner(changes, snapshot, params, ctx)
  const first = build(changes, snapshot, params, ctx)
  if (!first.ok) {
    // Soft rule violation (rest day / student never rule) on a single-task request: try finding another allowed day!
    if ((first.error === 'no_study_day' || first.error === 'student_rule') && !params.direct) {
      const alt = otherDay(changes, snapshot, params, ctx)
      const built = alt ? build(alt, snapshot, params, ctx) : null
      if (built?.ok) {
        return {
          status: 'OPTIONS',
          assessment: { status: built.status },
          options: [{ id: 'a', recommended: true, ...built.option }]
        }
      }
      return {
        status: 'BLOCKED',
        assessment: { status: 'blocked', error: first.error, index: first.index },
        options: [],
        blocked: { reason: { key: `error.${first.error}` } }
      }
    }
    return {
      status: 'BLOCKED',
      assessment: { status: 'invalid', error: first.error, index: first.index },
      options: [],
      blocked: { reason: { key: `error.${first.error}` } }
    }
  }

  if (first.blockedByWindow) {
    return {
      status: 'BLOCKED',
      assessment: { status: 'blocked' },
      options: [],
      blocked: { reason: { key: 'error.homework_window' } }
    }
  }

  const asAsked: Candidate = { option: first.option, status: first.status }
  const found: Candidate[] = [asAsked]

  if (!params.direct && (first.impacted.length || first.option.warnings.length)) {
    const alternative = otherDay(changes, snapshot, params, ctx)
    const built = alternative ? build(alternative, snapshot, params, ctx) : null
    if (built?.ok) found.push({ option: built.option, status: built.status, otherDay: true })
  }

  if (!params.direct && first.impacted.length) {
    const target = withParams(first.requestedAfter, params)
    // The solver leaves revision alone; a revision that has to follow a moved test comes from the repairs.
    // Vocab sessions are never moved: only the ones the change displaces are cancelled.
    const revisionIds = new Set(first.requestedAfter.items.filter(isRevisionItem).map((i) => i.id))
    const fromRepairs = (id: number) => revisionIds.has(id) || isVocab(id, first.requestedAfter)
    const consider = (solved: Move[]) => {
      const moves = [...first.impacted.filter((m) => fromRepairs(m.itemId)), ...solved.filter((m) => !fromRepairs(m.itemId))]
      const done = finalize(changes, moves, [], first.requestedAfter, snapshot, ctx, true)
      if (done.ok) found.push({ option: done.option, status: moves.some((m) => !m.to && !isVocab(m.itemId, first.requestedAfter)) ? 'doesnt_fit' : tooFull(done.option) ? 'tight' : 'fixed' })
    }
    // The fewest moves that make no day worse: the same search easy home uses, so the page and Levi agree on what fits.
    const room = findRoom(target, new Set(first.impacted.map((m) => m.itemId)), [], first.asked)
    if (room) consider(room.map((m) => ({ itemId: m.itemId, to: m.newDate! })))
    const order = ['least_change', 'balanced', 'light_days']
    for (const alt of [...findOptions(target, [], first.asked).options].sort((a, b) => order.indexOf(a.style) - order.indexOf(b.style))) {
      consider(alt.cascade.map((m) => ({ itemId: m.itemId, to: m.to })))
    }
  }

  const seen = new Set<string>()
  const unique = found.filter(({ option }) => {
    const key = optionKey(option.changes)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  // Rank: clean without extended/max first, then extended, then max, then a day that is too full, then doesnt_fit.
  const rank = (c: Candidate) => {
    if (c.status === 'doesnt_fit') return 4
    if (tooFull(c.option)) return 3
    if (c.option.impact.usesMax) return 2
    if (c.option.impact.usesExtended) return 1
    return 0
  }
  // Equally good: what was asked before another day, then the fewest moves, then the most flexible plan.
  const sorted = [...unique]
    .sort((a, b) => rank(a) - rank(b) || Number(!!a.otherDay) - Number(!!b.otherDay) || a.option.impact.moved - b.option.impact.moved || a.option.impact.tightTopics - b.option.impact.tightTopics)
    .slice(0, MAX_OPTIONS)
  const best = sorted[0]!
  const status: ProposeStatus = sorted.length === 1 && best.status === 'clean' && best.option.impact.moved === 0 ? 'CONFIRM' : 'OPTIONS'

  return {
    status,
    assessment: { status: best.status },
    options: sorted.map((c, n) => ({ id: 'abc'[n]!, recommended: n === 0, ...c.option }))
  }
}

/** Validates what /api/agenda/schedule is about to write. No override flag. */
export function planSchedule(
  changes: ProposedChange[],
  snapshot: ScheduleSnapshot,
  opts: { subjects?: string[]; direct?: boolean; locale?: string } = {}
): { ok: true; plan: Extract<PlanChangesResult, { ok: true }> } | { ok: false; error: ChangeError; index: number } {
  const plan = planChanges(changes, snapshot, { subjects: opts.subjects, locale: opts.locale, checkRules: !opts.direct, maxChanges: MAX_SCHEDULE_CHANGES })
  if (plan.ok) return { ok: true, plan }
  return { ok: false, index: plan.index, error: plan.error }
}

// ---------- Fingerprint ----------

/** cyrb53: small, deterministic, non-cryptographic string hash. */
function hash(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

/** Changes when anything the scheduling depends on changes. Notes and exam colors do not count. */
export function fingerprint(snapshot: ScheduleSnapshot): string {
  const byId = <T extends { id: number }>(list: readonly T[]) => [...list].sort((a, b) => a.id - b.id)
  const settings = snapshot.settings ?? {}
  return hash(JSON.stringify([
    snapshot.today,
    byId(snapshot.items).map((i) => [i.id, i.scheduledDate, i.subject, i.kind, i.language ?? null, i.topicOrSection, i.status, i.examId, i.estMinutes]),
    byId(snapshot.exams).map((e) => [e.id, e.subject, e.title, e.examDate]),
    [...snapshot.overrides].sort((a, b) => a.date.localeCompare(b.date)).map((o) => [o.date, o.dayType, o.session, o.extraMinutes ?? 0, ...(o.noHomework ? [true] : [])]),
    byId(snapshot.commitments ?? []).map((c) => [c.id, c.name, c.minutes, c.weekday, c.date]),
    byId(snapshot.rules ?? []).map((r) => [r.id, r.action, r.condition, r.remark]),
    Object.keys(settings).sort().map((k) => [k, settings[k as keyof typeof settings]]),
    snapshot.vocabLanguages ?? [],
    snapshot.newEngine ?? false
  ]))
}

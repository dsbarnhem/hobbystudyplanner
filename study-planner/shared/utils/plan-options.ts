import type { IsoDate, Locale, ProposedChange, ScheduleSnapshot, UiText, WeekdayKey } from '../types/planner'
import { newlyFullDays, type AgendaStatus } from './agenda'
import { summarizeChange } from './change-summary'
import { planChanges, type ChangeError } from './changes'
import { spareDays } from './replan'
import { findFirstFreeDate } from './slots'
import { dayLoadMinutes, isVocabSession } from './workload'

// What a plan request and its answer look like, and the steps both engines share (03-scheduling-engine.md).

/** This request only, never saved. They limit where impacted tasks may go. */
export interface ProposeParams {
  excludeDates?: IsoDate[]
  excludeWeekdays?: WeekdayKey[]
  maxMinutesPerDay?: number
  /** Plan every open topic again: the first plan of a student who goes to the new engine. */
  rebuild?: boolean
  /** Student insisted on exactly this ("put it on Saturday anyway"): hard rules only, no knock-on moves. */
  direct?: boolean
}

export interface AgendaWarning {
  /** doesnt_fit, day_too_full, uses_extended, uses_max, longer_days, exception_day */
  code: string
  text: UiText
}

export interface OptionImpact {
  affectedDays: IsoDate[]
  additionalMinutes: number
  moved: number
  usesExtended: boolean
  usesMax: boolean
  /** The flexibility of the plan: how many exam topics have no other day with room. Lower is more flexible. */
  tightTopics: number
  /** New engine: days that get longer than normal, and which of those are the rare exception of more than 4 hours. */
  longerDays?: IsoDate[]
  exceptionDays?: IsoDate[]
}

export interface AgendaOption {
  id: string
  recommended: boolean
  /** The requested changes first, then the impacted ones (including any session escalations). */
  changes: ProposedChange[]
  warnings: AgendaWarning[]
  impact: OptionImpact
}

export type ProposeStatus = 'CONFIRM' | 'OPTIONS' | 'NEEDS_DATES' | 'BLOCKED'

export interface Assessment {
  status: AgendaStatus | 'invalid' | 'blocked'
  error?: ChangeError
  index?: number
}

export interface ProposeResult {
  status: ProposeStatus
  assessment: Assessment
  options: AgendaOption[]
  blocked?: { reason: UiText; hint?: UiText }
}

export interface ProposeContext {
  subjects?: string[]
  locale: Locale
}

/** Upper bound for one option: the request (max 20) plus everything it pushes around. A whole exam season can be planned again at once. */
export const MAX_SCHEDULE_CHANGES = 250
/** Request params as temporary `never` rules, so placement and the replan solver honour them like any other rule. */
export function withParams(snapshot: ScheduleSnapshot, params: ProposeParams): ScheduleSnapshot {
  const conditions = [
    ...(params.excludeDates ?? []).map((d) => `day.date == "${d}"`),
    ...(params.excludeWeekdays ?? []).map((d) => `day.weekday == "${d}"`),
    ...(params.maxMinutesPerDay != null ? [`day.minutes > ${Math.floor(params.maxMinutesPerDay)}`] : [])
  ]
  if (!conditions.length) return snapshot
  const extra = conditions.map((condition, n) => ({ id: -1000 - n, action: 'never' as const, condition, remark: '' }))
  return { ...snapshot, rules: [...(snapshot.rules ?? []), ...extra] }
}

export interface Move {
  itemId: number
  /** null = could not fit before deadline / inside window. */
  to: IsoDate | null
}

export function moveChanges(moves: Move[], snapshot: ScheduleSnapshot, locale: Locale, back: ReadonlySet<number> = new Set()): ProposedChange[] {
  return moves.map((m) => {
    // A displaced vocab session is a few minutes inside a study session: it is cancelled, never moved.
    if (isVocab(m.itemId, snapshot)) {
      const body = { op: 'delete_item' as const, itemId: m.itemId }
      return { ...body, summary: summarizeChange(body, snapshot, locale) }
    }
    const body = { op: 'update_item' as const, itemId: m.itemId, patch: m.to ? { scheduledDate: m.to, ...(back.has(m.itemId) ? { status: 'pending' as const } : {}) } : { status: 'spillover' as const } }
    return { ...body, summary: summarizeChange(body, snapshot, locale) }
  })
}

export function isVocab(itemId: number, snapshot: ScheduleSnapshot): boolean {
  const item = snapshot.items.find((i) => i.id === itemId)
  return !!item && isVocabSession(item)
}

export function formatDay(date: IsoDate, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'nl' ? 'nl-NL' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

export type Failure = { ok: false; error: ChangeError; index: number }
export type Candidate = { option: Omit<AgendaOption, 'id' | 'recommended'>; status: AgendaStatus; otherDay?: boolean }

/**
 * Computes impact metrics for an option by comparing `before` and `after` snapshots.
 */
function computeImpact(before: ScheduleSnapshot, after: ScheduleSnapshot, changes: ProposedChange[], movedCount: number): OptionImpact {
  const affected = new Set<IsoDate>()
  let usesExtended = false
  let usesMax = false
  for (const c of changes) {
    if (c.op === 'add_item') affected.add(c.item.date)
    else if (c.op === 'update_item') {
      const prev = before.items.find((i) => i.id === c.itemId)
      if (prev) affected.add(prev.scheduledDate)
      if (c.patch.scheduledDate) affected.add(c.patch.scheduledDate)
    } else if (c.op === 'delete_item') {
      const prev = before.items.find((i) => i.id === c.itemId)
      if (prev) affected.add(prev.scheduledDate)
    } else if (c.op === 'set_day') {
      affected.add(c.startDate)
      if (c.session === 'extended') usesExtended = true
      if (c.session === 'max') usesMax = true
    }
  }
  let additionalMinutes = 0
  for (const d of affected) {
    const diff = dayLoadMinutes(d, after) - dayLoadMinutes(d, before)
    if (diff > 0) additionalMinutes += diff
  }
  return {
    affectedDays: [...affected].sort(),
    additionalMinutes,
    moved: movedCount,
    usesExtended,
    usesMax,
    tightTopics: after.newEngine ? 0 : [...spareDays(after).values()].filter((days) => !days.length).length
  }
}

export function finalize(
  requested: ProposedChange[],
  moves: Move[],
  escalations: ProposedChange[],
  requestedAfter: ScheduleSnapshot,
  snapshot: ScheduleSnapshot,
  ctx: ProposeContext,
  checkRules: boolean,
  /** Tasks without a day that get one again. */
  back: ReadonlySet<number> = new Set()
): { ok: true; option: Candidate['option']; after: ScheduleSnapshot } | Failure {
  const changes = [...requested, ...moveChanges(moves, requestedAfter, ctx.locale, back), ...escalations]
  const all = planChanges(changes, snapshot, { subjects: ctx.subjects, locale: ctx.locale, checkRules, maxChanges: MAX_SCHEDULE_CHANGES })
  if (!all.ok) return { ok: false, error: all.error, index: all.index }
  const warnings: AgendaWarning[] = []
  for (const m of moves) {
    if (m.to || isVocab(m.itemId, requestedAfter)) continue
    const topic = requestedAfter.items.find((i) => i.id === m.itemId)?.topicOrSection ?? ''
    warnings.push({ code: 'doesnt_fit', text: { key: 'agenda.warning.doesnt_fit', params: { topic } } })
  }
  const impact = computeImpact(snapshot, all.snapshot, changes, moves.length)
  if (impact.usesExtended) warnings.push({ code: 'uses_extended', text: { key: 'agenda.warning.uses_extended' } })
  if (impact.usesMax) warnings.push({ code: 'uses_max', text: { key: 'agenda.warning.uses_max' } })
  for (const date of newlyFullDays(snapshot, all.snapshot)) {
    warnings.push({ code: 'day_too_full', text: { key: 'agenda.warning.day_too_full', params: { date: formatDay(date, ctx.locale) } } })
  }
  return { ok: true, option: { changes, warnings, impact }, after: all.snapshot }
}

/** The same request on the best day that breaks nothing. Only for a request that puts one task on one day. */
export function otherDay(changes: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext): ProposedChange[] | null {
  const [change, ...rest] = changes
  if (!change || rest.length) return null
  if (change.op === 'add_item') {
    const i = change.item
    const date = findFirstFreeDate({ kind: i.kind, examId: i.examId, subject: i.subject, topic: i.topicOrSection, language: i.language, minutes: i.estMinutes }, withParams(snapshot, params))
    if (!date || date === i.date) return null
    const body = { ...change, item: { ...i, date } }
    return [{ ...body, summary: summarizeChange(body, snapshot, ctx.locale) }]
  }
  if (change.op === 'update_item' && change.patch.scheduledDate) {
    const item = snapshot.items.find((i) => i.id === change.itemId)
    if (!item) return null
    const extraExclude = [change.patch.scheduledDate, item.scheduledDate]
    const nextParams: ProposeParams = { ...params, excludeDates: [...(params.excludeDates ?? []), ...extraExclude] }
    const date = findFirstFreeDate({ kind: item.kind, examId: item.examId, itemId: item.id, language: item.language, subject: item.subject }, withParams(snapshot, nextParams))
    if (!date) return null
    const body = { ...change, patch: { ...change.patch, scheduledDate: date } }
    return [{ ...body, summary: summarizeChange(body, snapshot, ctx.locale) }]
  }
  return null
}

/** The plan puts more on some day than it can hold. Every option is measured in `finalize`, wherever it came from. */
export const tooFull = (o: Candidate['option']) => o.warnings.some((w) => w.code === 'day_too_full')

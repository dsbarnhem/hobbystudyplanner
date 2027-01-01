import type { AnyDay, IsoDate, ProposedChange, ScheduleSnapshot, StudyItem, TopicDays, UiText } from '../../types/planner'
import { checkAgenda } from '../agenda'
import { summarizeChange } from '../change-summary'
import { planChange, type ChangeError } from '../changes'
import { finalize, formatDay, MAX_SCHEDULE_CHANGES, otherDay, withParams, type AgendaOption, type AgendaWarning, type Move, type ProposeContext, type ProposeParams, type ProposeResult } from '../plan-options'
import { examById } from '../rules'
import { daySessionMinutes, isVocabSession } from '../workload'
import { saved } from './day'
import { brokenRules, fromSnapshot, isTopic } from './from-snapshot'
import { calculate } from './index'
import { compare, type Input, type Plan } from './types'

// A plan request, answered by the planner (docs/design/10-engine-replacement.md step 5): a new exam, sports, a day off,
// catching up, or everything again. At most two options: the plan in normal study time and, only when not everything
// fits in that, the plan with longer days. Nothing is saved here.

type Option = Omit<AgendaOption, 'id' | 'recommended'>
/** `parked`: topics without a day. `full`: a day holds more than its study time. `extra`: minutes the days get longer. */
interface Candidate { option: Option; parked: number; full: boolean; extra: number }
type Answer = { ok: true; options: Candidate[]; asked: boolean } | { ok: false; error: ChangeError; index: number; soft: boolean }

/** How often the plan is made again without a day that turned out to break a rule. */
const MAX_ROUNDS = 6

const lc = (s: string) => s.trim().toLowerCase()
const isStudyTopic = (i: StudyItem, s: ScheduleSnapshot) => isTopic(i, s)

/** What the request does to the topics. */
interface Asked {
  after: ScheduleSnapshot
  /** The student or Levi named the day: it stays there. */
  onDay: Set<number>
  /** The planner picks the day, within the wishes. */
  free: Map<number, AnyDay>
  /** Per request the ids of the tasks it is about. */
  ids: number[][]
}

/** Applies the request without choosing days for new topics. */
function apply(changes: ProposedChange[], snapshot: ScheduleSnapshot, ctx: ProposeContext): Asked | { error: ChangeError; index: number } {
  let after = snapshot
  let subjects = ctx.subjects
  const onDay = new Set<number>()
  const free = new Map<number, AnyDay>()
  const ids: number[][] = []
  if (changes.length > MAX_SCHEDULE_CHANGES) return { error: 'too_many_changes', index: MAX_SCHEDULE_CHANGES }
  for (const [index, change] of changes.entries()) {
    const before = new Set(after.items.map((i) => i.id))
    const old = after
    const r = planChange(change, after, { subjects, locale: ctx.locale, placeLater: true })
    if (!r.ok) return { error: r.error, index }
    after = r.snapshot
    subjects = r.subjects ?? subjects
    const added = after.items.filter((i) => !before.has(i.id) && isStudyTopic(i, after))
    if (change.op === 'add_exam') for (const i of added) free.set(i.id, {})
    if (change.op === 'set_exam_scope') {
      // A topic that was there already keeps its day.
      const was = new Map(old.items.filter((i) => i.examId === change.examId && i.status === 'pending').map((i) => [lc(i.topicOrSection), i.scheduledDate]))
      for (const i of added) free.set(i.id, {})
      const back = new Map(added.flatMap((i) => (was.has(lc(i.topicOrSection)) ? [[i.id, was.get(lc(i.topicOrSection))!] as const] : [])))
      after = { ...after, items: after.items.map((i) => (back.has(i.id) ? { ...i, scheduledDate: back.get(i.id)!, status: 'pending' } : i)) }
    }
    let own = added.map((i) => i.id)
    if (change.op === 'add_item' || (change.op === 'update_item' && (change.patch.scheduledDate || change.anyDay))) {
      const item = change.op === 'add_item' ? after.items.at(-1)! : after.items.find((i) => i.id === change.itemId)!
      own = [item.id]
      onDay.delete(item.id)
      free.delete(item.id)
      if (!change.anyDay || !isStudyTopic(item, after)) onDay.add(item.id)
      else {
        free.set(item.id, change.anyDay)
        after = { ...after, items: after.items.map((i) => (i.id === item.id ? { ...i, status: 'spillover' } : i)) }
      }
    }
    ids.push(own)
  }
  return { after, onDay, free, ids }
}

/** `new_exam`: also today may get more. `ahead`: today stays exactly as it is. */
type Regroup = false | 'new_exam' | 'ahead'

/**
 * `regroup`: choose the day of every later topic again, for a new exam or a student who is ahead. Fitting one exam after another around the topics
 * that are there scatters the subjects and breaks the study order. What is on today's list or was put somewhere by hand stays.
 */
export function answer(changes: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext, regroup: Regroup = false): Answer {
  const asked = apply(changes, snapshot, ctx)
  if ('error' in asked) return { ok: false, soft: false, ...asked }
  const { onDay, free, ids } = asked
  let base = asked.after

  // What the planner does not plan: a revision that follows its exam, homework on a day off, vocab.
  const repairs = checkAgenda(withParams(snapshot, params), withParams(base, params), onDay).repairs
    .filter((r) => !isStudyTopic(base.items.find((i) => i.id === r.itemId)!, base))
  const homework = (id: number) => base.items.find((i) => i.id === id)?.kind === 'homework'
  if (repairs.some((r) => r.to === null && homework(r.itemId))) return { ok: false, soft: true, error: 'homework_window', index: 0 }
  const to = new Map(repairs.map((r) => [r.itemId, r.to]))
  base = { ...base, items: base.items.map((i) => (!to.has(i.id) ? i : to.get(i.id) ? { ...i, scheduledDate: to.get(i.id)! } : { ...i, status: 'spillover' as const })) }
  const others: Move[] = [...to].map(([itemId, date]) => ({ itemId, to: date }))

  const before = saved(withParams(snapshot, params))
  const rebuild = !!params.rebuild
  const mode = rebuild || regroup ? 'rebuild' : 'keep'
  const was = new Map(snapshot.items.map((i) => [i.id, i]))
  const noDay = (i: StudyItem, s: ScheduleSnapshot) => i.status === 'spillover' || i.scheduledDate < s.today || i.scheduledDate >= (examById(i.examId, s.exams)?.examDate ?? '')
  /** Stays where it is, also on a day the planner would not choose. */
  const fixed = (i: StudyItem) => onDay.has(i.id) || (!rebuild && (before.byHand.has(i.id) || (regroup && i.scheduledDate === base.today)) && !free.has(i.id) && !noDay(i, base) && was.get(i.id)?.scheduledDate === i.scheduledDate)
  /** Missed before, and nobody asks about it now. "Catch me up" is for those. */
  const leftAlone = (i: StudyItem) => !rebuild && !free.has(i.id) && noDay(i, base) && was.has(i.id) && noDay(was.get(i.id)!, snapshot)
  const topics = base.items.filter((i) => i.status !== 'done' && isStudyTopic(i, base))
  const out = new Set(topics.filter((i) => fixed(i) || leftAlone(i)).map((i) => i.id))

  const start = fromSnapshot(withParams(base, params))
  const input: Input = { ...start, busy: { ...start.busy }, longerDays: { ...start.longerDays }, topics: start.topics.filter((t) => !out.has(t.id)) }
  for (const i of topics) if (fixed(i) && i.status === 'pending') input.busy![i.scheduledDate] = (input.busy![i.scheduledDate] ?? 0) + i.estMinutes
  // The saved plan stands: a day that is too long already may stay that long.
  if (!rebuild) before.cal.days.forEach((d, n) => { if (before.over[n] && (!regroup || n === 0)) input.longerDays![d.date] = (input.longerDays![d.date] ?? 0) + before.over[n]! })

  const never = new Map<number, Set<IsoDate>>()
  const forbid = (id: number, date: IsoDate) => never.set(id, (never.get(id) ?? new Set()).add(date))
  for (const [id, wish] of free) {
    for (const d of before.cal.days.map((x) => x.date)) if ((wish.from && d < wish.from) || (wish.until && d > wish.until)) forbid(id, d)
    for (const d of wish.except ?? []) forbid(id, d)
  }
  if (regroup === 'ahead') for (const t of input.topics) if (!t.doneOn) forbid(t.id, base.today)
  const wished = (i: Input): Input => ({ ...i, topics: i.topics.map((t) => (never.has(t.id) ? { ...t, wishes: { ...t.wishes, ...Object.fromEntries([...never.get(t.id)!].map((d) => [d, 'never' as const])) } } : t)) })

  /** Makes a plan, and again without the days that turn out to break a rule about the whole day. */
  function solve(longer: boolean): Candidate | { index: number; error: ChangeError } | null {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const { plan, dates, minutes } = longer ? withLongerDays(wished(input)) : inNormalTime(wished(input))
      const wrong = againstRules(dates)
      if (wrong.length && round < MAX_ROUNDS - 1) {
        for (const id of wrong) forbid(id, dates[id]!)
        continue
      }
      const done = write(plan, dates, minutes)
      if (!done || !('again' in done)) return done
      forbid(done.again.itemId, done.again.to!)
    }
    return null
  }

  function inNormalTime(i: Input) {
    const plan = calculate(i, mode)
    return { plan, dates: Object.fromEntries(plan.topics.map((t) => [t.id, t.date])) as Record<number, IsoDate | null>, minutes: new Map<IsoDate, number>() }
  }

  /** Minutes: the new length of every day that gets longer. */
  function withLongerDays(i: Input) {
    const first = calculate(i, mode)
    // What was put on a day by name may be too much for it, before any topic of the planner.
    const short = first.overfull.filter((o) => !isTooFullAlready(o.date))
    const plan = short.length ? calculate({ ...i, longerDays: { ...i.longerDays, ...Object.fromEntries(short.map((o) => [o.date, (i.longerDays?.[o.date] ?? 0) + roomFor(first, o)])) } }, mode) : first
    const minutes = new Map(short.filter((o) => roomFor(first, o)).map((o) => [o.date, plan.days.find((d) => d.date === o.date)!.study]))
    for (const e of plan.extraTime) minutes.set(e.date, e.total)
    return { plan, dates: plan.withExtraTime, minutes }
  }
  const roomFor = (plan: Plan, o: Plan['overfull'][number]) => {
    const day = plan.days.find((d) => d.date === o.date)!
    return day.type === 'rest' ? 0 : Math.max(0, Math.min(o.minutes, start.numbers!.longest! - day.study))
  }
  /** Homework and revision alone were too much already: this request does not change that. */
  const isTooFullAlready = (date: IsoDate) => !topics.some((i) => onDay.has(i.id) && i.scheduledDate === date) && before.cal.days.some((d) => d.date === date && d.busy + d.homework + d.revision + d.vocab > d.study)

  function againstRules(dates: Record<number, IsoDate | null>): number[] {
    const wrong = snapshot.rules?.length || base.rules?.length ? brokenRules(withParams(base, params), dates) : []
    const perDay = new Map<IsoDate, number>()
    for (const [id, wish] of free) {
      const date = dates[id]
      if (!wish.maxPerDay || !date) continue
      perDay.set(date, (perDay.get(date) ?? 0) + 1)
      if (perDay.get(date)! > wish.maxPerDay) wrong.push(id)
    }
    return wrong
  }

  /** The plan as changes to save. Null: a new topic would get no day, and an exam is never planned half. */
  function write(plan: Plan, dates: Record<number, IsoDate | null>, minutes: Map<IsoDate, number>): Candidate | { again: Move } | { index: number; error: ChangeError } | null {
    const item = new Map(base.items.map((i) => [i.id, i]))
    if (Object.entries(dates).some(([id, date]) => Number(id) < 0 && !date)) return null
    const inRequest = new Set<number>()
    const lost: AgendaWarning[] = []
    const requested = changes.flatMap((c, n): ProposedChange[] => {
      const own = ids[n]!
      if ((c.op === 'add_exam' || c.op === 'set_exam_scope') && own.length) {
        const days: TopicDays = Object.fromEntries(own.filter((id) => item.has(id)).map((id) => [lc(item.get(id)!.topicOrSection), dates[id]!]))
        return [c.op === 'add_exam' ? { ...c, exam: { ...c.exam, days } } : { ...c, days }]
      }
      if ((c.op !== 'add_item' && c.op !== 'update_item') || !free.has(own[0]!)) return [c]
      const { anyDay: _anyDay, ...rest } = c
      const id = own[0]!
      const date = dates[id]
      inRequest.add(id)
      if (!date) {
        lost.push(noDayLeft(item.get(id)!))
        return []
      }
      const old = was.get(id)
      const body = rest.op === 'add_item'
        ? { ...rest, item: { ...rest.item, date } }
        : { ...rest, patch: { ...rest.patch, scheduledDate: date, ...(old?.status === 'spillover' ? { status: 'pending' as const } : {}) } }
      return [{ ...body, summary: summarizeChange(body, base, ctx.locale).slice(0, 300) }]
    })
    const moves = [...others, ...plan.topics.flatMap((t): Move[] => {
      const i = item.get(t.id)!
      const date = dates[t.id] ?? null
      if (t.id < 0 || inRequest.has(t.id) || (i.status === 'pending' && i.scheduledDate === date) || (i.status === 'spillover' && !date)) return []
      return [{ itemId: t.id, to: date }]
    })]
    const longer = [...minutes].filter(([date, m]) => m > daySessionMinutes(date, base)).sort(([a], [b]) => a.localeCompare(b))
    const days = longer.map(([date, m]): ProposedChange => {
      const body = { op: 'set_day' as const, startDate: date, endDate: date, extraMinutes: m - daySessionMinutes(date, base, 'normal') }
      return { ...body, summary: summarizeChange(body, base, ctx.locale) }
    })
    const parkedAgain = new Set(moves.filter((m) => m.to && item.get(m.itemId)?.status === 'spillover').map((m) => m.itemId))
    const done = finalize(requested, moves, days, base, snapshot, ctx, true, parkedAgain)
    if (!done.ok) {
      const move = moves[done.index - requested.length]
      if (move?.to && plan.topics.some((t) => t.id === move.itemId)) return { again: move }
      return { index: Math.min(done.index, changes.length - 1), error: done.error }
    }
    const longest = plan.days.length ? start.numbers!.longest! : 0
    const exceptions = longer.filter(([, m]) => m > longest)
    const usual = longer.filter(([, m]) => m <= longest)
    const text = (code: string, p: Record<string, string | number>): AgendaWarning => ({ code, text: { key: `agenda.warning.${code}`, params: p } as UiText })
    const hours = (m: number) => new Intl.NumberFormat(ctx.locale).format(Math.round(m / 30) / 2)
    const known = new Set(done.option.warnings.filter((w) => w.code === 'day_too_full').map((w) => JSON.stringify(w.text)))
    // Too full because of the time that is kept for homework.
    const tooFull = plan.overfull.filter((o) => !isTooFullAlready(o.date)).map((o) => text('day_too_full', { date: formatDay(o.date, ctx.locale) })).filter((w) => !known.has(JSON.stringify(w.text)))
    const warnings = [
      ...lost, ...done.option.warnings, ...tooFull,
      ...(usual.length === 1 ? [text('longer_day', { date: formatDay(usual[0]![0], ctx.locale), hours: hours(usual[0]![1]) })] : []),
      ...(usual.length > 1 ? [text('longer_days', { count: usual.length, hours: hours(Math.max(...usual.map(([, m]) => m))) })] : []),
      ...exceptions.map(([date, m]) => text('exception_day', { date: formatDay(date, ctx.locale), hours: hours(m) }))
    ]
    const option: Option = {
      changes: done.option.changes,
      warnings,
      impact: { ...done.option.impact, ...(longer.length ? { longerDays: longer.map(([date]) => date) } : {}), ...(exceptions.length ? { exceptionDays: exceptions.map(([date]) => date) } : {}) }
    }
    return { option, parked: lost.length + moves.filter((m) => !m.to && !isVocabSession(was.get(m.itemId) ?? item.get(m.itemId)!)).length, full: warnings.some((w) => w.code === 'day_too_full'), extra: longer.reduce((sum, [date, m]) => sum + m - daySessionMinutes(date, base), 0) }
  }

  const normal = solve(false)
  if (normal && 'error' in normal) return { ok: false, soft: true, ...normal }
  const options: Candidate[] = normal ? [normal] : []
  if (!normal || normal.parked || normal.full) {
    const longer = solve(true)
    // Longer days have to be worth it.
    if (longer && !('error' in longer) && longer.option.impact.longerDays && (!normal || longer.parked < normal.parked || (longer.parked === normal.parked && normal.full && !longer.full))) options.unshift(longer)
  }
  return { ok: true, options, asked: [...onDay].some((id) => { const i = base.items.find((x) => x.id === id); return !!i && isStudyTopic(i, base) }) }
}

/** A new exam: everything grouped again, unless moving as little as possible needs less extra time or leaves fewer topics out. */
function firstAnswer(changes: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext): Answer {
  const least = answer(changes, snapshot, params, ctx)
  if (params.rebuild || !changes.some((c) => c.op === 'add_exam')) return least
  const grouped = answer(changes, snapshot, params, ctx, 'new_exam')
  if (!grouped.ok || !least.ok) return grouped.ok ? grouped : least
  const cost = ({ options: [best] }: { options: Candidate[] }) => best
    ? [best.parked, Number(best.full), best.option.impact.exceptionDays?.length ?? 0, best.extra]
    : [Infinity]
  return compare(cost(grouped), cost(least)) <= 0 ? grouped : least
}

function noDayLeft(i: StudyItem): AgendaWarning {
  return { code: 'doesnt_fit', text: { key: 'agenda.warning.doesnt_fit', params: { topic: i.topicOrSection } } }
}

/** The same request, with the planner choosing the day of the topics in it. Null when there is no topic with a day. */
function onAnotherDay(changes: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext): ProposedChange[] | null {
  let found = false
  const next = changes.map((c): ProposedChange => {
    const item = c.op === 'update_item' ? snapshot.items.find((i) => i.id === c.itemId) : undefined
    const topic = c.op === 'add_item' ? c.item.kind === 'exam_prep' : !!item && isStudyTopic(item, snapshot)
    if ((c.op !== 'add_item' && c.op !== 'update_item') || c.anyDay || !topic || (c.op === 'update_item' && !c.patch.scheduledDate)) return c
    found = true
    return { ...c, anyDay: { except: [c.op === 'add_item' ? c.item.date : c.patch.scheduledDate!, ...(item ? [item.scheduledDate] : [])] } }
  })
  return found ? next : otherDay(changes, snapshot, params, ctx)
}

export function proposeWithPlanner(changes: ProposedChange[], snapshot: ScheduleSnapshot, params: ProposeParams, ctx: ProposeContext): ProposeResult {
  const blocked = (status: 'invalid' | 'blocked', error: ChangeError, index?: number): ProposeResult =>
    ({ status: 'BLOCKED', assessment: { status, error, ...(index === undefined ? {} : { index }) }, options: [], blocked: { reason: { key: `error.${error}` } } })

  const first = firstAnswer(changes, snapshot, params, ctx)
  if (!first.ok && !first.soft) return blocked('invalid', first.error, first.index)
  let options = first.ok ? first.options : []
  const good = (c: Candidate | undefined) => !!c && !c.parked && !c.full
  if (!first.ok || (first.asked && !options.some((c) => good(c) && !c.option.impact.longerDays))) {
    const other = onAnotherDay(changes, snapshot, params, ctx)
    const second = other && answer(other, snapshot, params, ctx)
    if (second?.ok) options = first.ok ? [...second.options.filter((c) => good(c) && !c.option.impact.longerDays), ...options] : second.options
  }
  // Nothing to do, for example when everything is planned again and it is already the best plan.
  options = options.filter((c) => c.option.changes.length)
  if (!options.length) {
    if (!first.ok) return blocked('blocked', first.error, first.index)
    return params.rebuild ? { status: 'CONFIRM', assessment: { status: 'clean' }, options: [] } : blocked('blocked', 'exam_no_room')
  }
  const best = options[0]!
  const { impact } = best.option
  const status = best.parked ? 'doesnt_fit' : best.full ? 'tight' : impact.moved || impact.longerDays || !first.ok ? 'fixed' : 'clean'
  return {
    status: options.length === 1 && status === 'clean' ? 'CONFIRM' : 'OPTIONS',
    assessment: { status },
    options: options.slice(0, 2).map((c, n) => ({ id: 'ab'[n]!, recommended: n === 0, ...c.option }))
  }
}

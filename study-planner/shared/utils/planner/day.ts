import type { IsoDate, ItemMove, ScheduleSnapshot, StudyItem } from '../../types/planner'
import type { DayEngine } from '../day-engine'
import { brokenRules, fromSnapshot } from './from-snapshot'
import { chain } from './push'
import { buildCalendar } from './room'
import { roomPerDay, type Calendar, type Dates, type Day, type OpenTopic } from './types'
import { urgency } from './urgency'

// The planner's answers for today (engine-today.ts). The saved plan stands: a day the student already has that is longer
// than normal stays that long, but never gets longer here. Asking for longer days is up to the plan screen.

export interface SavedPlan {
  cal: Calendar
  /** The room in normal time, below 0 when today is too full. */
  spareToday: number
  /** Every topic that has a day from today on. */
  dates: Dates
  /** Put on a rest day or on another exam's revision day by hand: they stay there. */
  byHand: Set<number>
  /** Per day: minutes over the normal time that are planned already. */
  over: number[]
}

/** Asked many times for the same plan. */
const known = new WeakMap<ScheduleSnapshot, SavedPlan>()

export function saved(s: ScheduleSnapshot): SavedPlan {
  const before = known.get(s)
  if (before) return before
  const cal = buildCalendar(fromSnapshot(s))
  const index = new Map(cal.days.map((d, i) => [d.date, i]))
  const dates: Dates = new Map()
  const byHand = new Set<number>()
  const on = new Map(s.items.filter((i) => i.status === 'pending').map((i) => [i.id, index.get(i.scheduledDate)]))
  for (const t of cal.topics) {
    const d = on.get(t.id)
    if (d === undefined) continue
    dates.set(t.id, d)
    if (!t.allowed.includes(d)) byHand.add(t.id)
  }
  const load = (d: number, hand: boolean) => cal.topics.reduce((sum, t) => sum + (dates.get(t.id) === d && byHand.has(t.id) === hand ? t.minutes : 0), 0)
  const days = cal.days.map((day, d): Day => {
    const left = day.left - load(d, true)
    const kept = Math.max(left, load(d, false))
    return { ...day, left: kept, leftLongest: Math.max(day.leftLongest, kept), study: day.study + kept - Math.max(left, 0) }
  })
  const answer = { cal: { ...cal, days }, dates, byHand, over: cal.days.map((day, d) => days[d]!.left - (day.left - load(d, true))), spareToday: (cal.days[0]?.left ?? 0) - load(0, true) - load(0, false) }
  known.set(s, answer)
  return answer
}

/** Study order within an exam. Only topics with the same key change places, so every day stays as full as it was. */
function keepOrder(topics: OpenTopic[], dates: Dates, leaving: ReadonlySet<number>, staying: ReadonlySet<number>): void {
  const later = (t: OpenTopic) => (dates.get(t.id) ?? 0) > 0
  const group = (t: OpenTopic) => topics.filter((x) => x.key === t.key && later(x)).sort((a, b) => a.order - b.order)
  // The one that comes today is the first one that is open.
  for (const t of topics.filter((x) => dates.get(x.id) === 0 && !staying.has(x.id))) {
    const first = group(t).find((x) => x.order < t.order && !leaving.has(x.id))
    if (first) { dates.set(t.id, dates.get(first.id)!); dates.set(first.id, 0) }
  }
  // One that leaves today goes before the ones that come after it.
  for (const t of topics.filter((x) => leaving.has(x.id) && later(x))) {
    const passed = [t, ...group(t).filter((x) => x.order > t.order && dates.get(x.id)! < dates.get(t.id)!)]
    const days = passed.map((x) => dates.get(x.id)!).sort((a, b) => a - b)
    passed.forEach((x, k) => dates.set(x.id, days[k]!))
  }
}

/** Gives `leaving` other days, one chain after another. `mayCome`: may today be used? Null when one of them finds no place. */
function findDays(s: ScheduleSnapshot, leaving: ReadonlySet<number>, mayCome: (t: OpenTopic) => boolean): ItemMove[] | null {
  const { cal: all, dates: before, byHand } = saved(s)
  const dates: Dates = new Map([...before].filter(([id]) => !leaving.has(id) && !byHand.has(id)))
  // What stays on today is not part of the puzzle.
  const staying = new Set([...dates].filter(([, d]) => d === 0).map(([id]) => id))
  const cal = { ...all, topics: all.topics.map((t) => (staying.has(t.id) || mayCome(t) ? t : { ...t, allowed: t.allowed.filter((d) => d > 0) })) }
  const none = cal.days.map(() => 0)
  const going = cal.topics.filter((t) => leaving.has(t.id)).sort((a, b) => a.allowed.length - b.allowed.length || a.exam.localeCompare(b.exam) || a.order - b.order)
  if (going.length < leaving.size || !going.every((t) => chain(cal, t, dates, none, -1, staying))) return null
  keepOrder(cal.topics, dates, leaving, staying)
  const moves = [...dates].filter(([id, d]) => before.get(id) !== d).map(([itemId, d]): ItemMove => ({ itemId, newDate: cal.days[d]!.date, newStatus: 'pending' }))
  // Rules about a whole day, such as "at most 2 subjects", can only be checked afterwards.
  return s.rules?.length && brokenRules(s, Object.fromEntries(moves.map((m) => [m.itemId, m.newDate!]))).length ? null : moves
}

export const newDayEngine: DayEngine = {
  moveAll: (topics, s, todayToo = false) => findDays(s, new Set(topics.map((i) => i.id)), () => todayToo),
  otherDay(topic, s) {
    const leaving = new Set([topic.id])
    // Not in the mood for this subject: another one comes today if that is possible.
    const moves = findDays(s, leaving, (t) => t.subject.toLowerCase() !== topic.subject.trim().toLowerCase()) ?? findDays(s, leaving, (t) => t.id !== topic.id)
    return moves && { moves, instead: moves.find((m) => m.newDate === s.today)?.itemId ?? null }
  },
  possibleDays(s) {
    const { cal } = saved(s)
    const room = roomPerDay(cal.days)
    const days = new Map<number, IsoDate[]>(cal.topics.map((t) => [t.id, t.allowed.filter((d) => room[d]! >= t.minutes).map((d) => cal.days[d]!.date)]))
    return new Map(s.items.map((i) => [i.id, days.get(i.id) ?? []]))
  },
  mostUrgent(s) {
    const { cal } = saved(s)
    const byKey = new Map<string, ReturnType<typeof urgency>>()
    const topics = new Map(cal.topics.map((t) => [t.id, t]))
    const of = (i: StudyItem) => {
      const t = topics.get(i.id)
      return t && (byKey.get(t.key) ?? byKey.set(t.key, urgency(cal, t)).get(t.key)!)
    }
    return (a, b) => (of(b)?.level ?? 0) - (of(a)?.level ?? 0) || (of(a)?.lastSafeDay ?? '9').localeCompare(of(b)?.lastSafeDay ?? '9')
  },
  todayTooFull: (s) => saved(s).spareToday < 0
}

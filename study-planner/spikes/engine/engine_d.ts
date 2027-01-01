// SPIKE, engine D: the "multi-project task planner" article, with its delta and re-optimize modes.
// Only its way of choosing days. The room per day, the allowed days and all limits are ours: a project is a subject,
// a deadline is an exam, a task is a topic, regular slots are `left` and extended slots go up to `leftLongest`.
// The version with look ahead: scarcest topic first, no day that strands another topic, chains of at most 3 moves.
// Its pseudocode is followed where it agrees with its text: extended slots only when no regular slot is left in the whole
// window, and the topics of an exam are handed out in study order.
import type { Input } from '../../shared/utils/planner'
import { pack } from '../../shared/utils/planner/fit'
import { buildCalendar, studyMinutes } from '../../shared/utils/planner/room'
import { compare, type Calendar, type Dates, type OpenTopic } from '../../shared/utils/planner/types'

export interface OptionsD {
  /** Focus = a day with this subject before an empty day. Spread = the other way round. */
  spread?: boolean
  /** Not in the article's list for empty days: first the days that can hold the whole batch. Our school days have 1 slot. */
  batchOnEmptyDays?: boolean
  /** The article looks ahead up to the longest day. This also avoids a day that costs another topic its regular slot. */
  lookAheadRegular?: boolean
}
export interface PlanD { dates: Dates; hatchMoves: number }

const ALPHA = 0.4
const BUFFER_DAYS = 1
const cap = (n: number) => Math.max(0, n)
const MAX_CHAIN = 3
const MAX_STEPS = 5000
const scarcestFirst = (a: OpenTopic, b: OpenTopic) => a.allowed.length - b.allowed.length || a.exam.localeCompare(b.exam) || a.order - b.order

export function engineD(input: Input, mode: 'delta' | 'reoptimize', options: OptionsD = {}): PlanD {
  const cal = buildCalendar(input)
  const withRareDays = run(cal, mode, options, true)
  // Our rule: a very long day is only offered when everything fits then.
  return withRareDays.dates.size === cal.topics.length ? withRareDays : run(cal, mode, options, false)
}

function run(cal: Calendar, mode: 'delta' | 'reoptimize', options: OptionsD, rareAllowed: boolean): PlanD {
  const { days, numbers, input } = cal
  const regular = days.map((d) => cap(d.left))
  const longest = days.map((d, i) => Math.max(regular[i]!, d.leftLongest))
  const dates: Dates = new Map()
  const rare = new Set<number>()
  let hatchMoves = 0

  const on = (d: number) => cal.topics.filter((t) => dates.get(t.id) === d)
  const load = (d: number) => on(d).reduce((sum, t) => sum + t.minutes, 0)
  const subjects = (d: number) => new Set(on(d).map((t) => t.subject))
  const fits = (t: OpenTopic, d: number, room: number) => load(d) + t.minutes <= room && subjects(d).add(t.subject).size <= numbers.lastResortSubjects
  const best = (list: number[], key: (d: number) => number[]) => list.map((d) => [...key(d), d]).sort(compare)[0]?.at(-1)

  // Soft start date per exam: alpha of the way between today and the latest safe start.
  const averageRoom = Math.max(1, regular.reduce((a, b) => a + b, 0) / Math.max(1, days.length))
  const start = new Map([...Map.groupBy(cal.topics, (t) => t.examId)].map(([id, list]) => {
    const lastDay = days.findLastIndex((d) => d.date < list[0]!.exam)
    const needed = Math.ceil(list.reduce((sum, t) => sum + t.minutes, 0) / averageRoom)
    return [id, cap(Math.floor(ALPHA * (lastDay - needed - BUFFER_DAYS)))]
  }))

  /** The days after which the topics that still have to come fit as well as before. All of them when there is none. */
  const safeDays = (t: OpenTopic, among: number[]): number[] => {
    const rest = cal.topics.filter((x) => x !== t && !dates.has(x.id))
    const checks = (options.lookAheadRegular ? [regular, longest] : [longest]).map((room) => {
      const free = room.map((m, d) => cap(m - load(d)))
      return { free, missing: pack([t, ...rest], free).missing }
    })
    const safe = among.filter((d) => checks.every(({ free, missing }) => pack(rest, free.with(d, cap(free[d]! - t.minutes))).missing <= missing))
    return safe.length ? safe : among
  }

  /** Tiers 1 to 4. */
  const findDay = (t: OpenTopic): number | undefined => {
    const from = start.get(t.examId)!
    const batch = cal.topics.filter((x) => x.subject === t.subject && !dates.has(x.id)).reduce((sum, x) => sum + x.minutes, 0)
    const own = (d: number) => subjects(d).has(t.subject)
    const free = (d: number) => regular[d]! - load(d)
    const tooSmall = (d: number) => cap(batch - free(d))
    const ownDays = days.flatMap((_, d) => (own(d) ? [d] : []))
    const distance = (d: number) => (ownDays.length ? Math.min(...ownDays.map((o) => Math.abs(o - d))) : 0)
    const all = safeDays(t, t.allowed.filter((d) => fits(t, d, longest[d]!)))
    const kickoff = ownDays.some((d) => d < from) ? [] : all.filter((d) => d < from && !load(d))
    for (const window of [all.filter((d) => d >= from), all]) {
      const open = window.filter((d) => fits(t, d, regular[d]!))
      const same = () => best(open.filter(own), (d) => [tooSmall(d), -distance(d)])
      const empty = () => best([...new Set([...kickoff.filter((d) => fits(t, d, regular[d]!)), ...open.filter((d) => !load(d))])], (d) => [options.batchOnEmptyDays ? tooSmall(d) : 0, -distance(d)])
      const shared = () => best(open, (d) => [tooSmall(d), subjects(d).size, load(d)])
      const day = (options.spread ? empty() ?? same() : same() ?? empty()) ?? shared()
      if (day !== undefined) return day
    }
    return best(all.filter((d) => fits(t, d, longest[d]!)), (d) => [own(d) ? 0 : 1, load(d)])
  }

  /** The shortest chain of moves that gives `t` a place, breadth first with a fixed number of steps. */
  const chain = (t: OpenTopic, most: number): boolean => {
    let steps = 0
    const queue: { moves: [OpenTopic, number][]; next: OpenTopic }[] = [{ moves: [], next: t }]
    for (let state = queue.shift(); state && steps < MAX_STEPS; state = queue.shift()) {
      const { moves, next } = state
      const before = new Map(dates)
      for (const [x, d] of moves) dates.set(x.id, d)
      dates.delete(next.id)
      for (const d of next.allowed) {
        steps++
        if (d === before.get(next.id)) continue
        if (fits(next, d, longest[d]!)) { dates.set(next.id, d); hatchMoves += moves.length + 1; return true }
        if (moves.length + 1 < most) for (const x of on(d)) if (x !== t && !moves.some(([y]) => y === x)) {
          dates.delete(x.id)
          if (fits(next, d, longest[d]!)) queue.push({ moves: [...moves, [next, d]], next: x })
          dates.set(x.id, d)
        }
      }
      dates.clear()
      for (const [id, d] of before) dates.set(id, d)
    }
    return false
  }

  const month = (date: string) => date.slice(0, 7)
  const agreed = Object.entries(input.longerDays ?? {}).filter(([date, m]) => m && studyMinutes(input, numbers, date) > numbers.longest).map(([date]) => month(date))
  const rareDay = (t: OpenTopic): number | undefined => best(t.allowed.filter((d) => {
    const day = days[d]!
    if (input.limits?.[day.date] !== undefined || day.study > numbers.longest) return false
    const used = agreed.filter((m) => m === month(day.date)).length + [...rare].filter((r) => month(days[r]!.date) === month(day.date)).length
    return (rare.has(d) || used < numbers.exceptionsPerMonth) && fits(t, d, cap(day.leftLongest + numbers.exception))
  }), (d) => [rare.has(d) ? 0 : 1, subjects(d).has(t.subject) ? 0 : 1, load(d)])

  const queue = [...cal.topics].sort(scarcestFirst)
  if (mode === 'delta') {
    const index = new Map(days.map((d, i) => [d.date, i]))
    const saved = new Map(input.topics.map((t) => [t.id, t.date ? index.get(t.date) : undefined]))
    for (const t of queue) {
      const d = saved.get(t.id)
      if (d !== undefined && t.allowed.includes(d) && fits(t, d, regular[d]!)) dates.set(t.id, d)
    }
  }
  for (const t of queue) {
    if (dates.has(t.id)) continue
    const day = findDay(t)
    if (day !== undefined) { dates.set(t.id, day); continue }
    // A full plan only repairs with one swap.
    if (chain(t, mode === 'delta' ? MAX_CHAIN : 2)) continue
    const long = rareAllowed ? rareDay(t) : undefined
    if (long !== undefined) { rare.add(long); dates.set(t.id, long) }
  }
  if (mode === 'reoptimize') studyOrder(cal, dates)
  return { dates, hatchMoves }
}

/** The days of an exam go to its topics in study order. */
export function studyOrder(cal: Calendar, dates: Dates): void {
  for (const group of Map.groupBy(cal.topics.filter((t) => dates.has(t.id)), (t) => t.key).values()) {
    const chosen = group.map((t) => dates.get(t.id)!).sort((a, b) => a - b)
    group.sort((a, b) => a.order - b.order).forEach((t, i) => dates.set(t.id, chosen[i]!))
  }
}

import { keep } from './place'
import { chain } from './push'
import { buildCalendar } from './room'
import { compare, lockedIds, type Calendar, type Dates, type Input, type Plan } from './types'

// Calculation 7: what the buttons do. As few topics as possible move.

export interface Change { ok: boolean; moves: { id: number; from: string | null; to: string }[]; input: Input }

function changed(cal: Calendar, before: Dates, after: Dates, ok: boolean): Change {
  const moves = !ok ? [] : cal.topics.flatMap((t) => {
    const [a, b] = [before.get(t.id), after.get(t.id)]
    return b === undefined || a === b ? [] : [{ id: t.id, from: a === undefined ? null : cal.days[a]!.date, to: cal.days[b]!.date }]
  })
  const to = new Map(moves.map((m) => [m.id, m.to]))
  return { ok, moves, input: { ...cal.input, topics: cal.input.topics.map((t) => (to.has(t.id) ? { ...t, date: to.get(t.id)! } : t)) } }
}

/** The input with the days of a plan filled in, ready for the next change. */
export function save(input: Input, plan: Plan, extraTime = false): Input {
  const date = new Map(plan.topics.map((t) => [t.id, extraTime ? plan.withExtraTime[t.id] ?? null : t.date]))
  const longerDays = { ...input.longerDays }
  if (extraTime) for (const e of plan.extraTime) longerDays[e.date] = (longerDays[e.date] ?? 0) + e.minutes
  return { ...input, longerDays, topics: input.topics.map((t) => (date.has(t.id) ? { ...t, date: date.get(t.id) } : t)) }
}

export function notToday(input: Input, topicId: number): Change {
  const cal = buildCalendar(input)
  const before = keep(cal, cal.days.map(() => 0))
  const t = cal.topics.find((x) => x.id === topicId)
  if (!t || before.get(topicId) !== 0) return changed(cal, before, before, false)
  const after = new Map(before)
  after.delete(topicId)
  const ok = chain(cal, t, after, cal.days.map(() => 0), 0)
  return changed(cal, before, after, ok)
}

export function addToday(input: Input, topicId: number): Change {
  const cal = buildCalendar(input)
  const before = keep(cal, cal.days.map(() => 0))
  const t = cal.topics.find((x) => x.id === topicId)
  if (!t || !t.allowed.includes(0) || Math.max(0, cal.days[0]!.left) < t.minutes) return changed(cal, before, before, false)
  const none = cal.days.map(() => 0)
  const locked = lockedIds(cal.input)
  const today = cal.topics.filter((x) => before.get(x.id) === 0 && x !== t)
  const room = Math.max(0, cal.days[0]!.left) - today.reduce((sum, x) => sum + x.minutes, 0)
  const put = new Map(before).set(topicId, 0)
  if (room >= t.minutes) return changed(cal, before, put, true)
  // Today is full: the topic that can leave with the fewest moves goes, the calmest one first.
  const tries = today.filter((x) => !locked.has(x.id) && room + x.minutes >= t.minutes).flatMap((x) => {
    const after = new Map(put)
    after.delete(x.id)
    if (!chain(cal, x, after, none, 0, new Set([topicId]))) return []
    const result = changed(cal, before, after, true)
    return [{ result, key: [result.moves.length, -Date.parse(x.exam), -x.order] }]
  })
  return tries.sort((a, b) => compare(a.key, b.key))[0]?.result ?? changed(cal, before, before, false)
}

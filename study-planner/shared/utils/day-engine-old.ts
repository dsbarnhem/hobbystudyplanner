import type { ItemMove, ScheduleSnapshot, StudyItem } from '../types/planner'
import { applyMoves, byUrgency, isOpenTopic, type DayEngine, type OtherDay } from './day-engine'
import { propose } from './engine'
import { allowedToday, findRoom, possibleDays, spareDays } from './replan'
import { dayBudgetMinutes, dayLoadMinutes } from './workload'

// The answers of the old engine. Goes away in step 8 of docs/design/10-engine-replacement.md.

/**
 * THE RULE. Another day for one topic of today, in this order:
 * 1. a day with room, pushing at most 3 others along;
 * 2. every day is full: change places with a later topic, which comes today;
 * 3. what Levi would find: a bigger change without any warning.
 * Null: this topic has to be done today.
 */
function otherDay(topic: StudyItem, s: ScheduleSnapshot): OtherDay | null {
  const moves = moveAll([topic], s)
  if (moves) return { moves, instead: null }
  if (!possibleDays(s).get(topic.id)?.length) return null
  return changePlaces(topic, s) ?? asLevi(topic, s)
}

function changePlaces(topic: StudyItem, s: ScheduleSnapshot): OtherDay | null {
  const load = dayLoadMinutes(s.today, s)
  const limit = Math.max(load, dayBudgetMinutes(s.today, s))
  const later = s.items.filter((i) => isOpenTopic(i, s) && i.scheduledDate > s.today)
  const may = allowedToday(s)
  const order = byUrgency(s)
  const candidates = later
    .filter((i) => may.has(i.id) && load - topic.estMinutes + i.estMinutes <= limit && !later.some((o) => o.examId === i.examId && o.id < i.id))
    .sort((a, b) => Number(a.subject === topic.subject) - Number(b.subject === topic.subject) || order(a, b))
  for (const other of candidates) {
    const swap: ItemMove = { itemId: other.id, newDate: s.today, newStatus: 'pending' }
    const moves = moveAll([topic], applyMoves(s, [swap]))
    if (moves) return { moves: [...moves, swap], instead: other.id }
  }
  return null
}

/** "Not this topic today", asked with the rule Levi uses for it. */
function asLevi(topic: StudyItem, s: ScheduleSnapshot): OtherDay | null {
  const text = (t: string) => `"${t.replaceAll('"', '')}"`
  const condition = `task.subject == ${text(topic.subject)} and task.topic == ${text(topic.topicOrSection)} and day.date == "${s.today}"`
  const { options, assessment } = propose([{ op: 'set_rule', summary: '', action: 'never', condition, remark: 'not today' }], s, {}, { locale: 'en' })
  if (assessment.error) throw new Error(`engine refused "not today": ${assessment.error}`)
  for (const option of options) {
    // A warning means something is left out, or a day gets longer or too full.
    if (option.warnings.length) continue
    const moves: ItemMove[] = option.changes.flatMap((c) => (c.op === 'update_item' && c.patch.scheduledDate ? [{ itemId: c.itemId, newDate: c.patch.scheduledDate, newStatus: 'pending' as const }] : []))
    if (moves.length === option.changes.length - 1 && moves.some((m) => m.itemId === topic.id)) return { moves, instead: moves.find((m) => m.newDate === s.today)?.itemId ?? null }
  }
  return null
}

function moveAll(topics: StudyItem[], s: ScheduleSnapshot, todayToo = false): ItemMove[] | null {
  const ids = new Set(topics.map((i) => i.id))
  // What stays on today, or was already missed, is not part of the puzzle.
  const staying = s.items.filter((i) => i.scheduledDate <= s.today && !ids.has(i.id)).map((i) => i.id)
  return findRoom(s, ids, todayToo ? [] : [{ dates: [s.today] }], new Set(staying))
}

export const oldDayEngine: DayEngine = {
  moveAll,
  otherDay,
  possibleDays,
  mostUrgent(s) {
    const spare = spareDays(s)
    return (a, b) => spare.get(a.id)!.length - spare.get(b.id)!.length
  },
  todayTooFull: (s) => dayLoadMinutes(s.today, s) > dayBudgetMinutes(s.today, s)
}

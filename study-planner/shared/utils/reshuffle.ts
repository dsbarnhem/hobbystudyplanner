import type { IsoDate, ItemMove, ScheduleSnapshot, StudyItem } from '../types/planner'
import { TOPICS_PER_SESSION } from './day-score'
import { examById, overdueItems } from './rules'
import { findFirstFreeDate, reserve, type SlotSearch } from './slots'

/**
 * Overdue homework and vocab are parked automatically as spillover.
 * Returns the moves; the server applies them on app open.
 */
export function autoParkMoves(snapshot: ScheduleSnapshot): ItemMove[] {
  return overdueItems(snapshot)
    .filter((i) => i.kind === 'homework' || i.kind === 'vocab')
    .map((i) => ({ itemId: i.id, newStatus: 'spillover' as const }))
}

/** Exam prep is the only kind that gets reshuffled: overdue items, or items now on/after their exam date. Once the exam is here there is no day left for them. */
export function reshuffleTargets(snapshot: ScheduleSnapshot): StudyItem[] {
  return snapshot.items.filter((i) => {
    if (i.kind !== 'exam_prep' || i.status !== 'pending') return false
    const exam = examById(i.examId, snapshot.exams)
    if (!exam || exam.examDate <= snapshot.today) return false
    return i.scheduledDate < snapshot.today || i.scheduledDate >= exam.examDate
  })
}

/**
 * Gives each task its best day before its exam, nearest exam first. A day gets more than one session of these only when
 * there is no other way, also when every day is busy already. A task without any allowed day is left out.
 * `wish` is what the student asked for: only days from / until, and never more than `maxPerDay` of these on a day.
 */
export function spreadOverDays(targets: StudyItem[], snapshot: ScheduleSnapshot, wish: Pick<SlotSearch, 'from' | 'until' | 'maxPerDay'> = {}): StudyItem[] {
  const examDate = (i: StudyItem) => examById(i.examId, snapshot.exams)?.examDate ?? ''
  const sorted = [...targets].sort((a, b) => examDate(a).localeCompare(examDate(b)) || a.scheduledDate.localeCompare(b.scheduledDate) || a.id - b.id)
  const ids = new Set(targets.map((i) => i.id))
  const working: ScheduleSnapshot = { ...snapshot, items: snapshot.items.map((i) => (ids.has(i.id) ? { ...i, status: 'pending' } : i)) }
  const placed = new Map<number, IsoDate>()
  const reserved = new Map<IsoDate, number>()
  const out: StudyItem[] = []
  for (const i of sorted) {
    const input = { kind: i.kind, examId: i.examId, itemId: i.id, language: i.language, subject: i.subject }
    let date: IsoDate | null = null
    const most = wish.maxPerDay ?? Math.max(TOPICS_PER_SESSION, targets.length)
    for (let maxPerDay = Math.min(TOPICS_PER_SESSION, most); !date && maxPerDay <= most; maxPerDay++) {
      date = findFirstFreeDate(input, working, { ...wish, placed, reserved, maxPerDay })
    }
    if (!date) continue
    placed.set(i.id, date)
    reserve(reserved, date)
    out.push({ ...i, scheduledDate: date, status: 'pending' })
  }
  return out
}

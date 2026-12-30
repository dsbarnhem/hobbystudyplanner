import type { Exam, IsoDate, ScheduleSnapshot, StudyItem } from '../types/planner'
import { addDays, daysBetween } from './dates'
import { overdueExamPrep } from './home'
import { unfinishedToday } from './move-day'
import { mustsToday, putOff, type PutOffResult } from './put-off'
import { isVocabSession } from './workload'

// What easy home shows (08-today-suggestions.md). Pure: the page only draws this.

export interface EasyToday {
  homework: StudyItem[]
  /** Fits on no other day, or missed and still to do. */
  musts: StudyItem[]
  suggestions: StudyItem[]
}

/** `mustIds`: from `mustsToday`, the slow part. `wereMusts`: musts seen earlier on this page, so a finished one keeps its place. */
export function easyToday(s: ScheduleSnapshot, mustIds: readonly number[] = mustsToday(s), wereMusts: ReadonlySet<number> = new Set()): EasyToday {
  const isMust = (i: StudyItem) => mustIds.includes(i.id) || i.kind === 'revision' || (i.status === 'done' && wereMusts.has(i.id))
  const shown = s.items.filter((i) => (i.scheduledDate === s.today && !(i.kind === 'exam_prep' && i.status === 'spillover')) || mustIds.includes(i.id) || (i.status === 'done' && wereMusts.has(i.id)))
  // Missed ones first, then the most urgent.
  const rank = (i: StudyItem) => (mustIds.includes(i.id) ? mustIds.indexOf(i.id) : mustIds.length)
  return {
    homework: shown.filter((i) => i.kind === 'homework'),
    musts: shown.filter((i) => i.kind !== 'homework' && isMust(i)).sort((a, b) => Number(b.scheduledDate < s.today) - Number(a.scheduledDate < s.today) || rank(a) - rank(b)),
    suggestions: shown.filter((i) => i.kind !== 'homework' && !isMust(i))
  }
}

/** Will this suggestion have to be done tomorrow, when it is skipped today? */
export function lastDayIsTomorrow(s: ScheduleSnapshot, item: StudyItem): boolean {
  return item.kind === 'exam_prep' && item.status === 'pending' && putOff(s, [item.id]).lastDay === addDays(s.today, 1)
}

export interface ExamTile {
  exam: Exam
  daysLeft: number
  /** Not done yet, in study order. */
  open: StudyItem[]
  /** All topics, so "no topics yet" and "all done" differ. */
  total: number
}

/** The tests still to come, nearest first, with the topics the student can pick. */
export function examTiles(s: ScheduleSnapshot): ExamTile[] {
  return s.exams
    .filter((e) => e.examDate > s.today)
    .sort((a, b) => a.examDate.localeCompare(b.examDate) || a.id - b.id)
    .map((exam) => {
      const topics = s.items.filter((i) => i.examId === exam.id && i.kind === 'exam_prep' && !isVocabSession(i)).sort((a, b) => a.id - b.id)
      return { exam, daysLeft: daysBetween(s.today, exam.examDate), open: topics.filter((i) => i.status !== 'done'), total: topics.length }
    })
}

/** Missed topics that may still get another day. The ones that fit nowhere are musts and stay on the list. */
export function missedTopics(s: ScheduleSnapshot, musts: readonly StudyItem[]): StudyItem[] {
  return overdueExamPrep(s).filter((i) => !musts.some((m) => m.id === i.id))
}

/** "Catch me up": new days for the missed topics. A parked topic counts as one of today, so it has to move too. */
export function catchUpPlan(s: ScheduleSnapshot, missed: readonly StudyItem[]): PutOffResult {
  const ids = missed.map((i) => i.id)
  const items = s.items.map((i) => (ids.includes(i.id) && i.status === 'spillover' ? { ...i, status: 'pending' as const, scheduledDate: s.today } : i))
  return putOff({ ...s, items }, ids)
}

/** "I didn't finish everything": homework moves where its rules allow it, then the exam topics find a place around it. */
export function notFinishedPlan(s: ScheduleSnapshot): PutOffResult & { homeworkMoved: { id: number; date: IsoDate }[]; homeworkStays: number } {
  const { date, move, homeworkStays } = unfinishedToday(s)
  const homework = move.filter((i) => i.kind === 'homework')
  const after = { ...s, items: s.items.map((i) => (homework.includes(i) ? { ...i, scheduledDate: date } : i)) }
  const topics = s.items.filter((i) => i.scheduledDate === s.today && i.kind === 'exam_prep' && i.status === 'pending')
  return { ...putOff(after, topics.map((i) => i.id)), homeworkMoved: homework.map((i) => ({ id: i.id, date })), homeworkStays }
}

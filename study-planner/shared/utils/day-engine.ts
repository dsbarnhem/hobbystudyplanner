import type { IsoDate, ItemMove, ScheduleSnapshot, StudyItem } from '../types/planner'
import { examById } from './rules'
import { isVocabSession } from './workload'

// The questions engine-today.ts asks about days. The old engine and the new planner each answer them
// (docs/design/10-engine-replacement.md). `ScheduleSnapshot.newEngine` says which one a student is on.

export interface OtherDay {
  moves: ItemMove[]
  /** The later topic that comes today in its place. */
  instead: number | null
}

export interface DayEngine {
  /** New days for all these topics together, with as few moves as possible; null when they do not all fit. `todayToo`: today counts as a new day. */
  moveAll(topics: StudyItem[], s: ScheduleSnapshot, todayToo?: boolean): ItemMove[] | null
  /** Another day for one topic of today, if needed by changing places. Null: this topic has to be done today. */
  otherDay(topic: StudyItem, s: ScheduleSnapshot): OtherDay | null
  /** Per topic: the days it can be on, looking only at that topic. */
  possibleDays(s: ScheduleSnapshot): Map<number, IsoDate[]>
  /** Which topic is the most urgent: that one comes first. */
  mostUrgent(s: ScheduleSnapshot): (a: StudyItem, b: StudyItem) => number
  /** Is there more on today than the day has room for? */
  todayTooFull(s: ScheduleSnapshot): boolean
}

/** An unfinished exam topic whose test is still to come. The only thing that can be put off. */
export function isOpenTopic(i: StudyItem, s: ScheduleSnapshot): boolean {
  const exam = examById(i.examId, s.exams)
  return i.kind === 'exam_prep' && i.status === 'pending' && !isVocabSession(i) && !!exam && exam.examDate > s.today
}

/** Nearest test first, then study order. */
export function byUrgency(s: ScheduleSnapshot) {
  const examDate = (i: StudyItem) => examById(i.examId, s.exams)?.examDate ?? ''
  return (a: StudyItem, b: StudyItem) => examDate(a).localeCompare(examDate(b)) || a.id - b.id
}

export function applyMoves(s: ScheduleSnapshot, moves: ItemMove[]): ScheduleSnapshot {
  const to = new Map(moves.map((m) => [m.itemId, m.newDate]))
  return { ...s, items: s.items.map((i) => ({ ...i, scheduledDate: to.get(i.id) ?? i.scheduledDate })) }
}

import type { IsoDate, ItemMove, ScheduleSnapshot, StudyItem } from '../types/planner'
import { addDays, dateRange } from './dates'
import { findRoom } from './replan'
import { examById, isNoStudyDay } from './rules'
import { dayFreeMinutes, isVocabSession } from './workload'

// Easy home (08-today-suggestions.md section 5): can this topic wait, and which topics have to be done today?
// The solver finds the new days; this file only decides whether the result is good enough to do without asking.

/**
 * `fits`: only topics of the same subject move. `fits_others`: topics of another subject move too.
 * `last_chance`: it fits, but on its new day a topic will have to be done. `no_room`: some topics fit nowhere and stay.
 */
export type PutOffLevel = 'fits' | 'fits_others' | 'last_chance' | 'no_room'

export interface PutOffResult {
  level: PutOffLevel
  /** Everything that moves, also when some topics stay. */
  moves: ItemMove[]
  /** The topics that fit on no later day, most urgent first. */
  stays: number[]
  /** With `last_chance`: the last good day. */
  lastDay: IsoDate | null
  /** With `no_room`: the study days before the test that are too full for the first topic that stays. */
  fullDays: IsoDate[]
}

interface Room {
  moves: ItemMove[]
  stays: StudyItem[]
}

const NO_MOVES: Room = { moves: [], stays: [] }

/** An unfinished exam topic whose test is still to come. The only thing that can be put off. */
function isOpenTopic(i: StudyItem, s: ScheduleSnapshot): boolean {
  const exam = examById(i.examId, s.exams)
  return i.kind === 'exam_prep' && i.status === 'pending' && !isVocabSession(i) && !!exam && exam.examDate > s.today
}

/** Nearest test first, then study order. */
function byUrgency(s: ScheduleSnapshot) {
  const examDate = (i: StudyItem) => examById(i.examId, s.exams)?.examDate ?? ''
  return (a: StudyItem, b: StudyItem) => examDate(a).localeCompare(examDate(b)) || a.id - b.id
}

function applyMoves(s: ScheduleSnapshot, moves: ItemMove[]): ScheduleSnapshot {
  const to = new Map(moves.map((m) => [m.itemId, m.newDate]))
  return { ...s, items: s.items.map((i) => ({ ...i, scheduledDate: to.get(i.id) ?? i.scheduledDate })) }
}

/** New days for all these topics together, with as few moves as possible; null when they do not all fit. */
function moveAll(topics: StudyItem[], s: ScheduleSnapshot): ItemMove[] | null {
  const ids = new Set(topics.map((i) => i.id))
  // What stays on today, or was already missed, is not part of the puzzle.
  const staying = s.items.filter((i) => i.scheduledDate <= s.today && !ids.has(i.id)).map((i) => i.id)
  return findRoom(s, [{ dates: [s.today] }], new Set(staying))
}

/** Moves what fits. When not everything does, the most urgent topics are the ones that stay. */
function makeRoom(topics: StudyItem[], s: ScheduleSnapshot): Room {
  if (!topics.length) return NO_MOVES
  const all = moveAll(topics, s)
  if (all) return { moves: all, stays: [] }
  if (topics.length === 1) return { moves: [], stays: topics }
  let moves: ItemMove[] = []
  const going: StudyItem[] = []
  const stays: StudyItem[] = []
  for (const topic of [...topics].sort(byUrgency(s)).reverse()) {
    const next = moveAll([...going, topic], s)
    if (next) {
      moves = next
      going.push(topic)
    } else stays.unshift(topic)
  }
  return { moves, stays }
}

/** The first new day on which one of these topics can no longer be put off again. */
function lastGoodDay(topics: StudyItem[], after: ScheduleSnapshot): IsoDate | null {
  const ids = new Set(topics.map((i) => i.id))
  const moved = after.items.filter((i) => ids.has(i.id)).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
  return moved.find((i) => !moveAll([i], { ...after, today: i.scheduledDate }))?.scheduledDate ?? null
}

/** The student does not do these topics today (or missed them): where do they go? Writes nothing. */
export function putOff(snapshot: ScheduleSnapshot, topicIds: readonly number[]): PutOffResult {
  const topics = snapshot.items.filter((i) => topicIds.includes(i.id) && isOpenTopic(i, snapshot))
  const { moves, stays } = makeRoom(topics, snapshot)
  const after = applyMoves(snapshot, moves)
  const result = { moves, stays: stays.map((i) => i.id), lastDay: null, fullDays: [] }

  const first = stays[0]
  if (first) {
    const days = dateRange(addDays(snapshot.today, 1), addDays(examById(first.examId, snapshot.exams)!.examDate, -1))
    return { ...result, level: 'no_room', fullDays: days.filter((d) => !isNoStudyDay(d, after) && dayFreeMinutes(d, after) < first.estMinutes) }
  }
  const lastDay = lastGoodDay(topics, after)
  if (lastDay) return { ...result, level: 'last_chance', lastDay }
  const subjects = new Set(topics.map((i) => i.subject))
  const others = snapshot.items.some((i) => !subjects.has(i.subject) && moves.some((m) => m.itemId === i.id))
  return { ...result, level: others ? 'fits_others' : 'fits' }
}

/**
 * What has to be done today, most urgent first: topics of today or earlier that fit on no later day, and the revision
 * of a test. Something missed stays here up to and including the day of the test. Homework is not part of this.
 */
export function mustsToday(snapshot: ScheduleSnapshot): number[] {
  const { today } = snapshot
  const due = snapshot.items.filter((i) => i.status === 'pending' && i.scheduledDate <= today && !isVocabSession(i))
  const fixed = due.filter((i) => {
    const exam = examById(i.examId, snapshot.exams)
    if (!exam || exam.examDate < today) return false
    return i.kind === 'revision' || (i.kind === 'exam_prep' && exam.examDate === today)
  })
  const { stays } = makeRoom(due.filter((i) => isOpenTopic(i, snapshot)), snapshot)
  return [...fixed, ...stays].sort(byUrgency(snapshot)).map((i) => i.id)
}

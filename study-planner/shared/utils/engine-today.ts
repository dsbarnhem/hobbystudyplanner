import type { Exam, IsoDate, ItemMove, ScheduleSnapshot, StudyItem } from '../types/planner'
import { addDays, daysBetween } from './dates'
import { applyMoves, byUrgency, isOpenTopic, type DayEngine } from './day-engine'
import { oldDayEngine } from './day-engine-old'
import { overdueExamPrep } from './home'
import { unfinishedToday } from './move-day'
import { calculate } from './planner'
import { replanAhead, type DayLength } from './planner/ahead'
import { newDayEngine } from './planner/day'
import { fromSnapshot } from './planner/from-snapshot'
import { examById } from './rules'
import { dayLoadMinutes, daySessionMinutes, isVocabSession } from './workload'

// The day side of the engine (03-scheduling-engine.md, 08-today-suggestions.md): what has to be done today, what may wait,
// and what every button on easy home does. A page only shows what comes out of here.

/**
 * `fits`: only topics of the same subject move. `fits_others`: topics of another subject move too.
 * `last_chance`: it fits, but on its new day a topic will have to be done, because it can be on no day after that. `no_room`: some topics fit nowhere and stay.
 */
export type PutOffLevel = 'fits' | 'fits_others' | 'last_chance' | 'no_room'

export interface PutOffResult {
  level: PutOffLevel
  /** With one topic, when every day is full: the topic that comes today in its place. */
  instead: number | null
  /** Everything that moves, also when some topics stay. */
  moves: ItemMove[]
  /** The topics that fit on no later day, most urgent first. */
  stays: number[]
  /** With `last_chance`: the last good day. */
  lastDay: IsoDate | null
}

interface Room {
  moves: ItemMove[]
  stays: StudyItem[]
}

/** Every student is completely on one of the two. */
const engineOf = (s: ScheduleSnapshot): DayEngine => (s.newEngine ? newDayEngine : oldDayEngine)

const NO_MOVES: Room = { moves: [], stays: [] }

/** Moves what fits. When not everything does, the most urgent topics are the ones that stay. */
function makeRoom(topics: StudyItem[], s: ScheduleSnapshot, todayToo = false): Room {
  if (!topics.length) return NO_MOVES
  const { moveAll } = engineOf(s)
  const all = moveAll(topics, s, todayToo)
  if (all) return { moves: all, stays: [] }
  if (topics.length === 1) return { moves: [], stays: topics }
  let moves: ItemMove[] = []
  const going: StudyItem[] = []
  const stays: StudyItem[] = []
  for (const topic of [...topics].sort(byUrgency(s)).reverse()) {
    const next = moveAll([...going, topic], s, todayToo)
    if (next) {
      moves = next
      going.push(topic)
    } else stays.unshift(topic)
  }
  return { moves, stays }
}

/** The first new day after which one of these topics can be on no other day. */
function lastGoodDay(ids: readonly number[], after: ScheduleSnapshot): IsoDate | null {
  const possible = engineOf(after).possibleDays(after)
  const days = after.items.filter((i) => ids.includes(i.id) && i.scheduledDate > after.today).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
  return days.find((i) => !possible.get(i.id)?.some((d) => d > i.scheduledDate))?.scheduledDate ?? null
}

/** The student does not do these topics today (or missed them): where do they go? One topic may change places with a later one. Writes nothing. */
export function putOff(snapshot: ScheduleSnapshot, topicIds: readonly number[]): PutOffResult {
  const topics = snapshot.items.filter((i) => topicIds.includes(i.id) && isOpenTopic(i, snapshot))
  const one = topics.length === 1 ? engineOf(snapshot).otherDay(topics[0]!, snapshot) : null
  const { moves, stays }: Room = one ? { moves: one.moves, stays: [] } : topics.length === 1 ? { moves: [], stays: topics } : makeRoom(topics, snapshot)
  const after = applyMoves(snapshot, moves)
  const result = { moves, instead: one?.instead ?? null, stays: stays.map((i) => i.id), lastDay: null }

  if (stays.length) return { ...result, level: 'no_room' }
  const lastDay = lastGoodDay(topics.map((i) => i.id), after)
  if (lastDay) return { ...result, level: 'last_chance', lastDay }
  const subjects = new Set(topics.map((i) => i.subject))
  const others = snapshot.items.some((i) => !subjects.has(i.subject) && moves.some((m) => m.itemId === i.id))
  return { ...result, level: others ? 'fits_others' : 'fits' }
}

// ---------- What today needs ----------

export interface DayPlan {
  /** Fits on no other day, most urgent first. A missed one stays here up to and including the day of the test. */
  musts: number[]
  /** May move, the least flexible first. With the missed ones that found no other day. */
  suggestions: number[]
  /** How many of the suggestions have to be done today as well. Which ones is up to the student. */
  atLeast: number
  /** Suggestions that can be on no day after tomorrow. */
  lastTomorrow: number[]
  /** Missed topics with room on another day: for "Catch me up". */
  missed: number[]
}

/** Topics without a good day (missed, parked, or on or after their test) all look like yesterday's. */
function withMissed(s: ScheduleSnapshot): { plan: ScheduleSnapshot; missed: StudyItem[] } {
  const ids = new Set(overdueExamPrep(s).map((i) => i.id))
  const yesterday = addDays(s.today, -1)
  const items = s.items.map((i) => (ids.has(i.id) ? { ...i, status: 'pending' as const, scheduledDate: i.scheduledDate < s.today ? i.scheduledDate : yesterday } : i))
  return { plan: { ...s, items }, missed: items.filter((i) => ids.has(i.id)) }
}

/** Today with the missed topics that fit nowhere else on it: that is the work of today. */
function workOfToday(s: ScheduleSnapshot): { plan: ScheduleSnapshot; topics: StudyItem[]; missed: number[] } {
  const { plan, missed } = withMissed(s)
  const here = new Set(makeRoom(missed, plan).stays.map((i) => i.id))
  const today = { ...plan, items: plan.items.map((i) => (here.has(i.id) ? { ...i, scheduledDate: s.today } : i)) }
  return { plan: today, topics: today.items.filter((i) => i.scheduledDate === s.today && isOpenTopic(i, today)), missed: missed.filter((i) => !here.has(i.id)).map((i) => i.id) }
}

/** What has to be done today and what may wait. Homework and vocab are not part of this. */
export function planToday(snapshot: ScheduleSnapshot): DayPlan {
  const { today } = snapshot
  const engine = engineOf(snapshot)
  const { plan, topics, missed } = workOfToday(snapshot)
  // The revision has one day only, and on the day of the test there is no other day left.
  const fixed = snapshot.items.filter((i) => {
    const exam = i.status === 'pending' && i.scheduledDate <= today && !isVocabSession(i) ? examById(i.examId, snapshot.exams) : undefined
    return !!exam && exam.examDate >= today && (i.kind === 'revision' || (i.kind === 'exam_prep' && exam.examDate === today))
  })
  const musts = makeRoom(topics, plan).stays.length ? topics.filter((i) => !engine.otherDay(i, plan)) : []
  const free = topics.filter((i) => !musts.includes(i))
  const [mostUrgent, possible] = [engine.mostUrgent(plan), engine.possibleDays(plan)]
  const order = byUrgency(snapshot)
  return {
    musts: [...fixed, ...musts].sort(order).map((i) => i.id),
    suggestions: [...free].sort((a, b) => mostUrgent(a, b) || order(a, b)).map((i) => i.id),
    atLeast: makeRoom(free, plan).stays.length,
    lastTomorrow: free.filter((i) => !possible.get(i.id)!.some((d) => d > addDays(today, 1))).map((i) => i.id),
    missed
  }
}

/** Topics of earlier days that fit on no day before their test any more, not even today or by changing places. */
export function fitNowhere(snapshot: ScheduleSnapshot): number[] {
  const missed = snapshot.items.filter((i) => i.scheduledDate < snapshot.today && isOpenTopic(i, snapshot))
  const { stays } = makeRoom(missed, snapshot, true)
  if (!stays.length) return []
  const { musts } = planToday(snapshot)
  return stays.map((i) => i.id).filter((id) => musts.includes(id))
}

// ---------- Easy home: everything the page shows ----------

export interface ExamTile {
  exam: Exam
  daysLeft: number
  soon: boolean
  /** Not done yet, in study order. */
  open: { id: number; onToday: boolean; nextUp: boolean }[]
  /** All topics, so "no topics yet" and "all done" differ. */
  total: number
}

export interface EasyDay {
  homework: number[]
  /** `missedOn`: it was planned on that earlier day. */
  musts: { id: number; revision: boolean; examDate: IsoDate; missedOn: IsoDate | null }[]
  suggestions: { id: number; lastTomorrow: boolean; missedOn: IsoDate | null }[]
  atLeast: number
  /** What has to be done today is more than fits in today's study time, and there are topics to leave out. New engine only. */
  tooMuch: boolean
  vocab: { ids: number[]; minutes: number; languages: string[] }
  /** How many topics "Catch me up" can give a new day. */
  missed: number
  tiles: ExamTile[]
}

/** Counts what is done already too: that time is gone. Of the suggestions the student may pick the shortest. */
function isTooMuch(s: ScheduleSnapshot, plan: DayPlan): boolean {
  if (!s.newEngine) return false
  const minutes = (ids: readonly number[]) => s.items.filter((i) => ids.includes(i.id)).map((i) => i.estMinutes)
  const done = s.items.filter((i) => i.status === 'done' && i.scheduledDate === s.today && (i.kind === 'exam_prep' || i.kind === 'revision') && !isVocabSession(i)).map((i) => i.estMinutes)
  const least = minutes(plan.suggestions).sort((a, b) => a - b).slice(0, plan.atLeast)
  const open = [...minutes(plan.musts), ...least]
  if (!open.length || [...open, ...done].reduce((a, b) => a + b, 0) <= daySessionMinutes(s.today, s)) return false
  // Only revision left, for example: nothing to leave out. The same question as `leaveOut` in plan-fit.ts.
  return calculate(fromSnapshot(s), 'keep').topics.some((t) => !t.date)
}

/** `shownToday`: what was a must earlier today, so a finished one keeps its place. */
export function easyDay(s: ScheduleSnapshot, shownToday: ReadonlySet<number> = new Set()): EasyDay {
  const plan = planToday(s)
  const byId = new Map(s.items.map((i) => [i.id, i]))
  const onDay = s.items.filter((i) => i.scheduledDate === s.today)
  const missedOn = (id: number) => (byId.get(id)!.scheduledDate < s.today ? byId.get(id)!.scheduledDate : null)
  const finished = s.items.filter((i) => i.status === 'done' && i.kind !== 'homework' && !isVocabSession(i) && (i.scheduledDate === s.today || shownToday.has(i.id)))
  const wasMust = (i: StudyItem) => i.kind === 'revision' || shownToday.has(i.id)
  const musts = [...plan.musts].sort((a, b) => Number(!missedOn(a)) - Number(!missedOn(b)))
  const vocab = onDay.filter((i) => isVocabSession(i) && i.status !== 'spillover')
  return {
    homework: onDay.filter((i) => i.kind === 'homework').map((i) => i.id),
    musts: [...musts, ...finished.filter(wasMust).map((i) => i.id)].map((id) => {
      const i = byId.get(id)!
      return { id, revision: i.kind === 'revision', examDate: examById(i.examId, s.exams)?.examDate ?? s.today, missedOn: missedOn(id) }
    }),
    suggestions: [...plan.suggestions, ...finished.filter((i) => !wasMust(i)).map((i) => i.id)].map((id) => ({ id, lastTomorrow: plan.lastTomorrow.includes(id), missedOn: missedOn(id) })),
    atLeast: plan.atLeast,
    tooMuch: isTooMuch(s, plan),
    vocab: { ids: vocab.map((i) => i.id), minutes: vocab.reduce((sum, i) => sum + i.estMinutes, 0), languages: [...new Set(vocab.map((i) => i.subject))] },
    missed: plan.missed.length,
    tiles: examTiles(s, new Set([...plan.musts, ...plan.suggestions]))
  }
}

const SOON_DAYS = 3

/** The tests still to come, nearest first, with the topics the student can pick. */
function examTiles(s: ScheduleSnapshot, onToday: ReadonlySet<number>): ExamTile[] {
  return s.exams
    .filter((e) => e.examDate > s.today)
    .sort((a, b) => a.examDate.localeCompare(b.examDate) || a.id - b.id)
    .map((exam) => {
      const topics = s.items.filter((i) => i.examId === exam.id && i.kind === 'exam_prep' && !isVocabSession(i)).sort((a, b) => a.id - b.id)
      const open = topics.filter((i) => i.status !== 'done')
      const next = open.find((i) => !onToday.has(i.id))
      const daysLeft = daysBetween(s.today, exam.examDate)
      return { exam, daysLeft, soon: daysLeft <= SOON_DAYS, open: open.map((i) => ({ id: i.id, onToday: onToday.has(i.id), nextUp: i === next })), total: topics.length }
    })
}

// ---------- Easy home: the buttons ----------

export type HomeAction = 'add' | 'not_today' | 'not_finished' | 'catch_up'

export interface Place {
  id: number
  date: IsoDate
  /** `pending`: a parked topic is on the list again. `spillover`: vocab skipped for today; it is never moved, the next session comes by itself. */
  status?: 'pending' | 'spillover'
}

/** Where everything was, and how long the days were. */
export interface HomeUndo { places: Place[]; days: DayLength[] }

/** What the engine decided for a button. The page only puts it into words. */
export interface HomeDecision extends Omit<PutOffResult, 'moves'> {
  /** The topics it was about. */
  asked: number[]
  /** What to save. */
  places: Place[]
  /** Every place as it was; null when there is no way back, because a day has passed. */
  undo: Place[] | null
  /** The topic came from a later day, so everything after today is planned again. */
  ahead: { days: DayLength[]; undoDays: DayLength[] } | null
  /** Another subject that had to move to make room. */
  alsoMoved: { id: number; date: IsoDate } | null
  /** "I didn't finish everything": where homework went, and how much could not move. */
  homeworkTo: IsoDate | null
  homeworkStays: number
  /** Today's work in minutes, with what is done already, when it is more than the day has room for. */
  longDay: number | null
}

const NOTHING: PutOffResult = { level: 'fits', instead: null, moves: [], stays: [], lastDay: null }

export function decideHome(s: ScheduleSnapshot, action: HomeAction, topicIds: readonly number[]): HomeDecision {
  const byId = new Map(s.items.map((i) => [i.id, i]))
  const decision = (asked: number[], { moves, ...r }: PutOffResult, homework: Place[] = [], homeworkStays = 0): HomeDecision => {
    const places: Place[] = [...homework, ...moves.map((m) => ({ id: m.itemId, date: m.newDate!, ...(byId.get(m.itemId)!.status === 'spillover' ? { status: 'pending' as const } : {}) }))]
    const old = places.map((p) => byId.get(p.id)!)
    const subjects = new Set(asked.map((id) => byId.get(id)!.subject))
    const other = moves.find((m) => !asked.includes(m.itemId) && m.itemId !== r.instead && !subjects.has(byId.get(m.itemId)!.subject))
    return {
      ...r,
      asked,
      places,
      undo: old.length && old.every((i) => i.status === 'pending' && i.scheduledDate >= s.today) ? old.map((i) => ({ id: i.id, date: i.scheduledDate })) : null,
      alsoMoved: other ? { id: other.itemId, date: other.newDate! } : null,
      homeworkTo: homework[0]?.date ?? null,
      homeworkStays,
      longDay: null,
      ahead: null
    }
  }

  if (action === 'add') {
    const topics = s.items.filter((i) => topicIds.includes(i.id) && i.kind === 'exam_prep' && i.status !== 'done')
    const moves: ItemMove[] = topics.map((i) => ({ itemId: i.id, newDate: s.today, newStatus: 'pending' }))
    const after = applyMoves({ ...s, items: s.items.map((i) => (topics.includes(i) ? { ...i, status: 'pending' as const } : i)) }, moves)
    const doneToday = s.items.filter((i) => i.scheduledDate === s.today && i.status === 'done').reduce((sum, i) => sum + i.estMinutes, 0)
    const replan = topics.some((i) => i.status === 'pending' && i.scheduledDate > s.today) ? replanAhead(after) : null
    return { ...decision(topics.map((i) => i.id), { ...NOTHING, moves: [...moves, ...(replan?.moves ?? [])] }), ahead: replan && { days: replan.days, undoDays: replan.undoDays }, longDay: engineOf(s).todayTooFull(after) ? dayLoadMinutes(s.today, after) + doneToday : null }
  }
  if (action === 'not_today') {
    const vocab = s.items.filter((i) => topicIds.includes(i.id) && isVocabSession(i) && i.status === 'pending')
    if (vocab.length) {
      return { ...decision(vocab.map((i) => i.id), NOTHING), places: vocab.map((i) => ({ id: i.id, date: i.scheduledDate, status: 'spillover' })), undo: vocab.map((i) => ({ id: i.id, date: i.scheduledDate, status: 'pending' })) }
    }
    const { plan, topics } = workOfToday(s)
    const ids = topics.map((i) => i.id).filter((id) => topicIds.includes(id))
    return decision(ids, putOff(plan, ids))
  }
  if (action === 'catch_up') {
    const { plan } = withMissed(s)
    const ids = planToday(s).missed
    return decision(ids, putOff(plan, ids))
  }
  // Homework moves where its rules allow it, then the exam topics find a place around it. Nothing comes today instead.
  const { date, move, homeworkStays } = unfinishedToday(s)
  const homework = move.filter((i) => i.kind === 'homework').map((i) => ({ id: i.id, date }))
  const { plan, topics } = workOfToday(applyMoves(s, homework.map((h) => ({ itemId: h.id, newDate: h.date, newStatus: 'pending' }))))
  const { moves, stays } = makeRoom(topics, plan)
  const after = applyMoves(plan, moves)
  const lastDay = stays.length ? null : lastGoodDay(topics.map((i) => i.id), after)
  return decision(topics.map((i) => i.id), { ...NOTHING, level: stays.length ? 'no_room' : lastDay ? 'last_chance' : 'fits', moves, stays: stays.map((i) => i.id), lastDay }, homework, homeworkStays)
}

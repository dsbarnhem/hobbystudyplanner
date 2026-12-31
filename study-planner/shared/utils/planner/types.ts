import type { DayType, IsoDate } from '../../types/planner'
import { weekday } from '../dates'

// The planner decides on which day every exam topic goes, what has to be done today and how urgent a topic is.
// Rules and calculations 1 to 7: docs/design/09-engine-rules.md. Pure: the same input always gives the same plan.
// Used for students on the new engine, see docs/design/10-engine-replacement.md.

/** `revision` = minutes of the revision on the day before, when that is not the standard. */
export interface PlannerExam { id: number; subject: string; date: IsoDate; revision?: number }
/** What the student's own rules say about a topic on a date. */
export type Wish = 'never' | 'avoid' | 'prefer'
export interface PlannerTopic {
  id: number; examId: number; name: string; minutes?: number; doneOn?: IsoDate; date?: IsoDate | null
  /** Stays on its date. */
  locked?: boolean
  wishes?: Record<IsoDate, Wish>
}
/** `given` = the school day it was received, `date` = the day the student does it. */
export interface PlannerHomework { given: IsoDate; date: IsoDate; minutes: number; done?: boolean }
export interface Input {
  today: IsoDate
  exams: PlannerExam[]
  topics: PlannerTopic[]
  /** A date without one is a school day from Monday to Friday, and weekend otherwise. */
  dayTypes?: Record<IsoDate, DayType>
  /** Minutes taken by sports, and by tasks that are not planned here. */
  busy?: Record<IsoDate, number>
  homework?: PlannerHomework[]
  noHomework?: IsoDate[]
  /** Minutes of vocab per day, when that is not the standard. 0 = skipped. */
  vocab?: Record<IsoDate, number>
  /** The most minutes on a day by a rule of the student, everything together. */
  limits?: Record<IsoDate, number>
  /** Extra minutes the student said yes to. */
  longerDays?: Record<IsoDate, number>
  /** This student's own numbers. */
  numbers?: Partial<Numbers>
}

export interface Day {
  date: string; type: DayType; study: number; busy: number; homework: number; revision: number; vocab: number; done: number
  /** Minutes left for exam topics; below 0 = homework and revision alone are already too much. */
  left: number
  /** The same when the day is made as long as possible (240 minutes). */
  leftLongest: number
  revisionFor: string[]
}
export type Level = 1 | 2 | 3 | 4 | 5
export interface TopicResult {
  id: number; subject: string; name: string; examDate: string
  date: string | null; allowed: string[]; onlyToday: boolean
  level: Level; lastSafeDay: string | null; spareDays: number
}
export interface Plan {
  days: Day[]
  topics: TopicResult[]
  fits: 'yes' | 'extra time' | 'exception' | 'no' | 'not sure'
  minimumToday: number
  missing: number
  missingLongest: number
  extraTime: { date: string; minutes: number; total: number }[]
  /** Days in `extraTime` of more than 240 minutes: the rare exception, at most 4 a month. */
  exceptions: IsoDate[]
  /** The plan if the student says yes to the longer days. Same as the topic dates when nothing is needed. */
  withExtraTime: Record<number, string | null>
  late: number[]
  overfull: { date: string; minutes: number }[]
}

export const NUMBERS = {
  school: 130, free: 170, beforeExam: 170, longest: 240,
  topic: 40, homework: 80, revision: 80, vocab: 10,
  maxSubjects: 3, lastResortSubjects: 4,
  /** The rare exception: this much on top of `longest`. */
  exception: 80, exceptionsPerMonth: 4
}
export type Numbers = typeof NUMBERS

/** An open topic. `allowed` are day numbers, `wish` per day: -1 = rather there, 1 = rather not. Topics with the same `key` can change places. */
export interface OpenTopic { id: number; examId: number; subject: string; name: string; exam: IsoDate; minutes: number; order: number; allowed: number[]; wish: number[]; key: string }

/** What all calculations work with. Day number 0 is today. */
export interface Calendar { input: Input; numbers: Numbers; days: Day[]; topics: OpenTopic[] }

/** Topic id -> day number. */
export type Dates = Map<number, number>

export const typeOf = (input: Input, date: IsoDate): DayType =>
  input.dayTypes?.[date] ?? (weekday(date) === 0 || weekday(date) === 6 ? 'weekend' : 'school')

/** Minutes for topics per day, never below 0. */
export const roomPerDay = (days: Day[]) => days.map((d) => Math.max(0, d.left))
export const longestRoomPerDay = (days: Day[]) => days.map((d) => Math.max(0, d.leftLongest))
export const slotsIn = (minutes: number, numbers: Numbers) => Math.max(0, Math.floor(minutes / numbers.topic))
export const lockedIds = (input: Input) => new Set(input.topics.filter((t) => t.locked).map((t) => t.id))

/** Compares two lists of answers: the first difference decides, lower is better. */
export function compare(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!
  return 0
}

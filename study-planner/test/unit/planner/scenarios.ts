// Situations to try the planner on. Monday 1 February 2027 is "today" unless a scenario says otherwise.
import { readFileSync } from 'node:fs'
import { addDays, weekday } from '../../../shared/utils/dates'
import type { DayType } from '../../../shared/types/planner'
import type { Input, PlannerTopic, Wish } from '../../../shared/utils/planner/types'

export const MON = '2027-02-01'
/** Day n counted from Monday: 0 = Monday, 5 = Saturday, 7 = next Monday. */
export const day = (n: number) => addDays(MON, n)

/** exams: [subject, day of the exam, number of open topics] */
export function make(exams: [string, number, number][], more: Partial<Input> = {}): Input {
  const topics: PlannerTopic[] = exams.flatMap(([subject, , count], e) =>
    Array.from({ length: count }, (_, i) => ({ id: (e + 1) * 100 + i + 1, examId: e + 1, name: `${subject} ${i + 1}` })))
  return { today: MON, exams: exams.map(([subject, n], e) => ({ id: e + 1, subject, date: day(n) })), topics, ...more }
}

/** A rule like "no Spanish on Wednesday". */
export function withRule(input: Input, subject: string, action: Wish, weekdays: number[]): Input {
  const last = input.exams.map((e) => e.date).sort().at(-1) ?? input.today
  const wishes: Record<string, Wish> = {}
  for (let d = input.today; d < last; d = addDays(d, 1)) if (weekdays.includes(weekday(d))) wishes[d] = action
  const ids = new Set(input.exams.filter((e) => e.subject === subject).map((e) => e.id))
  return { ...input, topics: input.topics.map((t) => (ids.has(t.examId) ? { ...t, wishes } : t)) }
}

const types = (from: number, to: number, type: DayType): Record<string, DayType> =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [day(from + i), type]))
const done = (input: Input, ids: number[], on: string): Input => ({ ...input, topics: input.topics.map((t) => (ids.includes(t.id) ? { ...t, doneOn: on } : t)) })
const minutes = (input: Input, id: number, m: number): Input => ({ ...input, topics: input.topics.map((t) => (t.id === id ? { ...t, minutes: m } : t)) })

export interface Expected {
  fits: 'yes' | 'extra time' | 'exception' | 'no' | 'not sure'
  minimumToday?: number
  /** Subject -> urgency level of its topics. */
  levels?: Record<string, number>
  /** Day number -> topics on that day, as "Biology 1". */
  plan?: Record<number, string[]>
  /** Days with more than one subject. */
  mixedDays?: number
  extraMinutes?: number
  missingLongest?: number
  slots?: number[]
  overfull?: number[]
  late?: number
}
export interface Scenario { name: string; why: string; input: Input; expected: Expected }

const example = make([['Maths', 3, 2], ['Biology', 8, 4]])

export const scenarios: Scenario[] = [
  { name: 'worked-example', why: 'The example of the rules document', input: example,
    expected: { fits: 'yes', minimumToday: 1, levels: { Maths: 3, Biology: 1 }, slots: [1, 1, 0, 1, 1, 4, 4, 0], mixedDays: 0, plan: { 0: ['Maths 1'], 1: ['Maths 2'], 5: ['Biology 1', 'Biology 2', 'Biology 3', 'Biology 4'] } } },
  { name: 'one-done-today', why: 'One Maths topic finished on Monday', input: done(example, [101], MON),
    expected: { fits: 'yes', minimumToday: 0, levels: { Maths: 2, Biology: 1 } } },
  { name: 'nothing-done-monday', why: 'It is Tuesday and nothing was done', input: { ...example, today: day(1) },
    expected: { fits: 'extra time', levels: { Maths: 4, Biology: 1 }, extraMinutes: 40 } },
  { name: 'one-topic-too-many', why: 'A third Maths topic: Monday gets longer, not the day before the exam', input: make([['Maths', 3, 3], ['Biology', 8, 4]]),
    expected: { fits: 'extra time', minimumToday: 1, extraMinutes: 40, levels: { Maths: 4, Biology: 1 } } },
  { name: 'exception-day', why: '8 Maths topics in 3 days: one day of more than 240 minutes', input: make([['Maths', 3, 8], ['Biology', 8, 4]]),
    expected: { fits: 'exception', missingLongest: 1, levels: { Maths: 5, Biology: 1 } } },
  { name: 'impossible', why: '16 Maths topics in 3 days: no exception helps enough', input: make([['Maths', 3, 16], ['Biology', 8, 4]]),
    expected: { fits: 'no', missingLongest: 9, levels: { Maths: 5, Biology: 1 } } },
  { name: 'no-exams', why: 'Nothing to plan', input: make([]), expected: { fits: 'yes', minimumToday: 0 } },
  { name: 'far-away', why: 'Exam in 3 weeks, 3 topics', input: make([['French', 21, 3]]),
    expected: { fits: 'yes', minimumToday: 0, levels: { French: 1 }, mixedDays: 0, plan: { 5: ['French 1', 'French 2', 'French 3'] } } },
  { name: 'exam-tomorrow', why: 'Only revision still fits today', input: make([['Maths', 1, 1]]),
    expected: { fits: 'extra time', extraMinutes: 40, slots: [0], levels: { Maths: 4 } } },
  { name: 'saturday-is-the-last-chance', why: 'Today is Saturday, exam on Monday', input: { ...make([['Maths', 7, 4]]), today: day(5), homework: [{ given: day(4), date: day(4), minutes: 80, done: true }] },
    expected: { fits: 'yes', minimumToday: 2, levels: { Maths: 3 }, slots: [4, 2] } },
  { name: 'friday-homework-moves', why: 'Friday is full of sports, so its homework goes to the weekend', input: make([['Biology', 8, 6]], { busy: { [day(4)]: 100 } }),
    expected: { fits: 'yes', slots: [1, 1, 1, 1, 0, 2, 4, 0] } },
  { name: 'sports-every-school-day', why: '30 minutes of sports takes every school day slot', input: make([['Biology', 8, 4]], { busy: Object.fromEntries([0, 1, 2, 3, 4, 7].map((n) => [day(n), 30])) }),
    expected: { fits: 'yes', slots: [0, 0, 0, 0, 0, 4, 4, 0], mixedDays: 0 } },
  { name: 'vacation', why: 'A week off has one homework block, the one from the Friday before', input: make([['Biology', 14, 6]], { today: day(-3), dayTypes: types(0, 6, 'vacation') }),
    expected: { fits: 'yes', minimumToday: 0, levels: { Biology: 1 }, slots: [1, 4, 4, 4, 4, 4, 4, 4, 4, 4, 1, 1, 1, 1, 1, 4, 2] } },
  { name: 'two-exams-one-day', why: 'Two revisions on one school day are too much already', input: make([['Maths', 9, 2], ['Dutch', 9, 2]]),
    expected: { fits: 'yes', overfull: [8], mixedDays: 0 } },
  { name: 'three-exams-one-day', why: 'Reported, never hidden', input: make([['Maths', 9, 1], ['Dutch', 9, 1], ['French', 9, 1]]),
    expected: { fits: 'yes', overfull: [8] } },
  { name: 'rest-day', why: 'Nothing on a rest day, and it is never made longer', input: make([['Biology', 8, 4]], { dayTypes: types(5, 5, 'rest') }),
    expected: { fits: 'yes', slots: [1, 1, 1, 1, 1, 0, 4, 0], plan: { 6: ['Biology 1', 'Biology 2', 'Biology 3', 'Biology 4'] } } },
  { name: 'never-rule', why: 'No Spanish in the weekend', input: withRule(make([['Spanish', 8, 4]]), 'Spanish', 'never', [6, 0]),
    expected: { fits: 'yes', minimumToday: 0, plan: { 5: [], 6: [] } } },
  { name: 'avoid-rule', why: 'Rather not on Saturday, so Sunday', input: withRule(make([['Spanish', 8, 4]]), 'Spanish', 'avoid', [6]),
    expected: { fits: 'yes', plan: { 5: [], 6: ['Spanish 1', 'Spanish 2', 'Spanish 3', 'Spanish 4'] } } },
  { name: 'no-homework-today', why: '"No homework today" gives the room back', input: make([['Maths', 3, 3]], { noHomework: [MON] }),
    expected: { fits: 'yes', minimumToday: 2, slots: [3, 1, 0] } },
  { name: 'a-lot-of-homework', why: 'Real homework of 120 minutes takes the only slot', input: make([['Maths', 3, 2]], { homework: [{ given: MON, date: MON, minutes: 120 }] }),
    expected: { fits: 'extra time', slots: [0, 1, 0], extraMinutes: 40 } },
  { name: 'long-topic', why: 'An 80 minute topic needs two slots on one day', input: minutes(make([['History', 8, 3]]), 101, 80),
    expected: { fits: 'yes', minimumToday: 0, levels: { History: 1 } } },
  { name: 'long-topic-no-day', why: 'An 80 minute topic fits on no school day', input: minutes(make([['History', 3, 1]]), 101, 80),
    expected: { fits: 'extra time', extraMinutes: 40 } },
  { name: 'exam-day-is-too-late', why: 'A topic still open on the day of its exam is reported, not planned', input: { ...example, today: day(3) },
    expected: { fits: 'yes', late: 2, levels: { Biology: 1 } } },
  { name: 'cheapest-day-first', why: 'Tuesday has 30 minutes left over, so it needs only 10 more', input: make([['Maths', 3, 2]], { busy: { [day(1)]: 10 } }),
    expected: { fits: 'extra time', extraMinutes: 10 } },
  { name: 'two-subjects-needed', why: 'Not enough days for one subject each', input: make([['Maths', 8, 7], ['Dutch', 8, 5]]),
    expected: { fits: 'yes', mixedDays: 0 } },
  { name: 'mix-is-unavoidable', why: 'One weekend day for two subjects', input: make([['Maths', 8, 2], ['Dutch', 8, 2]], { today: day(5), dayTypes: types(6, 6, 'rest'), homework: [{ given: day(4), date: day(4), minutes: 80, done: true }] }),
    expected: { fits: 'yes', minimumToday: 4, mixedDays: 1, levels: { Maths: 3, Dutch: 3 } } },
  { name: 'four-subjects-one-day', why: 'A 4th subject, because there is no other day', input: make([['Maths', 8, 1], ['Dutch', 8, 1], ['French', 8, 1], ['History', 8, 1]], { today: day(5), dayTypes: types(6, 6, 'rest'), homework: [{ given: day(4), date: day(4), minutes: 80, done: true }] }),
    expected: { fits: 'yes', minimumToday: 4, mixedDays: 1, extraMinutes: 0, levels: { Maths: 3, Dutch: 3, French: 3, History: 3 } } },
  { name: 'five-subjects-in-a-week', why: 'The example of the other algorithm document, all vacation days', input: make([['Maths', 7, 3], ['Biology', 8, 3], ['Physics', 9, 2], ['History', 10, 2], ['Geography', 11, 2]], { dayTypes: types(-3, 11, 'vacation'), homework: [] }),
    expected: { fits: 'yes', minimumToday: 0, mixedDays: 0 } },
  { name: 'test-student', why: '54 topics, 10 exams in 3 weeks: the plan of the test student', input: testStudent(),
    expected: { fits: 'extra time', minimumToday: 1, missingLongest: 0 } }
]

/** The saved plan of the test student, in the shape of the planner, without its vocab and activities. */
export function testStudent(): Input {
  const s = JSON.parse(readFileSync(new URL('../fixtures/full-weeks.json', import.meta.url), 'utf8'))
  type Item = { id: number; kind: string; status: string; examId: number | null; topicOrSection: string; estMinutes: number; scheduledDate: string }
  const dayTypes: Record<string, DayType> = { '2026-12-25': 'rest', '2026-12-26': 'rest', '2027-01-01': 'rest' }
  for (const o of s.overrides) dayTypes[o.date] = o.dayType
  return {
    today: s.today,
    exams: s.exams.map((e: { id: number; subject: string; examDate: string }) => ({ id: e.id, subject: e.subject, date: e.examDate })),
    topics: (s.items as Item[]).filter((i) => i.kind === 'exam_prep' && i.status !== 'done' && i.examId !== null).map((i) => ({ id: i.id, examId: i.examId!, name: i.topicOrSection, minutes: i.estMinutes })),
    dayTypes
  }
}

// ---------- Random situations, the same for the same seed ----------

function random(seed: number) {
  let s = seed
  return (n: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n) }
}
const SUBJECTS = ['Maths', 'Biology', 'French', 'History', 'Dutch', 'Physics']

export function situation(seed: number, small: boolean): Input {
  const r = random(seed * 7919 + 1)
  r(2)
  const exams = Array.from({ length: 1 + r(small ? 3 : 6) }, (_, i): [string, number, number] => [SUBJECTS[i]!, 1 + r(small ? 6 : 20), 1 + r(small ? 3 : 7)])
  const input = make(exams)
  const sports: Record<string, number> = {}
  const dayTypes: Input['dayTypes'] = {}
  for (let n = 0; n < 21; n++) {
    if (!r(4)) sports[day(n)] = 10 * (1 + r(9))
    if (!r(12)) dayTypes[day(n)] = 'rest'
  }
  const all = { ...input, busy: sports, dayTypes }
  return r(3) ? all : withRule(all, SUBJECTS[r(3)]!, 'never', [r(7)])
}

import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ScheduleSnapshot, StudyItem } from '../../../shared/types/planner'
import { calculate } from '../../../shared/utils/planner'
import { brokenRules, fromSnapshot } from '../../../shared/utils/planner/from-snapshot'
import { buildCalendar } from '../../../shared/utils/planner/room'
import { dayOverride, exam, item, resetIds, snap, TODAY } from '../helpers'
import { testStudent } from './scenarios'

// TODAY is Monday 14 December 2026, the exam Monday 21 December.
const homework = (p: Partial<StudyItem> = {}) => item({ estMinutes: 80, ...p })
const topic = (p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, topicOrSection: 'Topic', ...p })
const plan = (p: Partial<ScheduleSnapshot>) => calculate(fromSnapshot(snap({ exams: [exam()], ...p })), 'keep')
const dayOf = (p: Partial<ScheduleSnapshot>, date: string) => plan(p).days.find((d) => d.date === date)!
const rule = (action: 'never' | 'avoid' | 'prefer', condition: string) => [{ id: 1, action, condition, remark: '' }]

beforeEach(resetIds)

describe('topics', () => {
  it('open, done, parked and late', () => {
    const p = plan({
      exams: [exam(), exam({ id: 2, subject: 'Dutch', examDate: TODAY })],
      items: [topic({ id: 1, scheduledDate: '2026-12-15' }), topic({ id: 2, status: 'done' }), topic({ id: 3, status: 'spillover' }), topic({ id: 4, examId: 2, subject: 'Dutch' }), topic({ id: 5, scheduledDate: '2026-12-10' })]
    })
    expect(p.topics.map((t) => t.id)).toEqual([1, 3, 5])
    expect(p.topics[0]!.date).toBe('2026-12-15')
    expect(p.topics.every((t) => t.date! >= TODAY)).toBe(true)
    expect(p.days[0]!.done).toBe(40)
    expect(p.late).toEqual([4])
  })

  it('exams of the same subject are one subject, also with other capitals', () => {
    const input = fromSnapshot(snap({ exams: [exam(), exam({ id: 2, subject: ' maths ', examDate: '2026-12-23' })] }))
    expect(input.exams.map((e) => e.subject)).toEqual(['Maths', 'Maths'])
  })
})

describe('room on a day', () => {
  it('keeps room for homework that is not known yet', () => {
    expect(dayOf({}, TODAY)).toMatchObject({ study: 130, homework: 80 })
  })

  it('homework takes the place of the reserve, and three tasks share one block', () => {
    const items = [homework(), homework(), homework()]
    expect(dayOf({ items }, TODAY).homework).toBe(80)
    expect(dayOf({ items: [item({ estMinutes: 120 })] }, TODAY).homework).toBe(120)
    expect(dayOf({ items: [item({ estMinutes: 20 }), item({ estMinutes: 30 })] }, TODAY).homework).toBe(50)
    expect(dayOf({ items: [homework({ estMinutes: 30 }), homework()] }, TODAY).homework).toBe(80)
  })

  it("Friday's homework on Sunday leaves Friday and Saturday free", () => {
    const p = plan({ items: [homework({ scheduledDate: '2026-12-20' })] })
    expect(p.days.slice(4, 7).map((d) => d.homework)).toEqual([0, 0, 80])
  })

  it('on Saturday, homework of Friday that is done or parked is not reserved again', () => {
    for (const status of ['done', 'spillover'] as const) {
      const p = plan({ today: '2026-12-19', items: [item({ scheduledDate: '2026-12-18', status })] })
      expect(p.days.map((d) => d.homework)).toEqual([0, 0])
    }
  })

  it('no homework today gives its room back, until homework is added after all', () => {
    const overrides = [dayOverride({ date: TODAY, noHomework: true })]
    expect(plan({ overrides }).days.slice(0, 2).map((d) => d.homework)).toEqual([0, 80])
    expect(dayOf({ overrides, items: [homework()] }, TODAY).homework).toBe(80)
  })

  it('extra minutes the student said yes to, also above 240 on an exception day', () => {
    expect(dayOf({ overrides: [dayOverride({ date: TODAY, extraMinutes: 40 })] }, TODAY).study).toBe(170)
    expect(dayOf({ overrides: [dayOverride({ date: TODAY, extraMinutes: 190 })] }, TODAY).study).toBe(320)
  })

  it('activities, weekly and once', () => {
    const commitments = [{ id: 1, name: 'Hockey', minutes: 60, weekday: 3, date: null }, { id: 2, name: 'Match', minutes: 90, weekday: null, date: '2026-12-19' }]
    expect(plan({ commitments }).days.map((d) => d.busy)).toEqual([0, 0, 60, 0, 0, 90, 0])
  })

  it('vocab only for students who have a language, and not after a skip', () => {
    expect(dayOf({}, TODAY).vocab).toBe(0)
    expect(plan({ vocabLanguages: ['English'] }).days.map((d) => d.vocab)).toEqual([10, 10, 10, 10, 10, 10, 10])
    expect(dayOf({ vocabLanguages: ['English'], items: [item({ kind: 'vocab', language: 'English', estMinutes: 10, status: 'spillover' })] }, TODAY).vocab).toBe(0)
    expect(dayOf({ vocabLanguages: ['English'], items: [item({ kind: 'vocab', language: 'English', estMinutes: 10, status: 'done' })] }, TODAY).vocab).toBe(10)
  })

  it('a revision task is not counted on top of its reserve', () => {
    const revision = item({ kind: 'revision', examId: 1, estMinutes: 60, scheduledDate: '2026-12-20' })
    expect(dayOf({ items: [revision] }, '2026-12-20')).toMatchObject({ revision: 60, busy: 0 })
    expect(dayOf({}, '2026-12-20').revision).toBe(80)
  })

  it('longer sessions become extra minutes, and a rest day stays empty', () => {
    const overrides = [dayOverride({ date: TODAY, session: 'extended' }), dayOverride({ date: '2026-12-15', session: 'max' }), dayOverride({ date: '2026-12-16', dayType: 'rest' })]
    expect(plan({ overrides }).days.slice(0, 3).map((d) => d.study)).toEqual([170, 240, 0])
  })

  it("the student's own minutes", () => {
    expect(dayOf({ settings: { schoolSessionMinutes: 150, homeworkMinutes: 60 } }, TODAY)).toMatchObject({ study: 150, homework: 60, left: 90 })
  })
})

describe("the student's own rules", () => {
  const items = () => [topic({ id: 1 }), topic({ id: 2 })]

  it('never on a day', () => {
    const p = plan({ items: items(), rules: rule('never', 'task.subject == "Maths" and day.weekday == "sat"') })
    expect(p.topics.every((t) => !t.allowed.includes('2026-12-19'))).toBe(true)
  })

  it('a rule for one topic only counts for that topic', () => {
    const p = plan({ items: [topic({ id: 1, topicOrSection: 'Graphs' }), topic({ id: 2 })], rules: rule('never', 'task.topic == "Graphs" and day.weekday == "sat"') })
    expect(p.topics.map((t) => t.allowed.includes('2026-12-19'))).toEqual([false, true])
  })

  it('a maximum leaves less room, without calling the day too full', () => {
    const rules = rule('never', 'day.weekday == "sat" and day.minutes > 60')
    // Friday's homework is done, so it can't take the place on Saturday.
    const p = plan({ items: [...items(), homework({ scheduledDate: '2026-12-18', status: 'done' })], rules })
    expect(p.days[5]).toMatchObject({ left: 60, leftLongest: 60 })
    const small = plan({ items: items(), rules: rule('never', 'day.weekday == "tue" and day.minutes > 30') })
    expect(small.overfull).toEqual([])
    expect(small.topics.every((t) => !t.allowed.includes('2026-12-15'))).toBe(true)
  })

  it('a maximum for one subject does not count for the others', () => {
    const input = fromSnapshot(snap({
      exams: [exam(), exam({ id: 2, subject: 'Dutch' })],
      items: [topic({ id: 1 }), topic({ id: 2, examId: 2, subject: 'Dutch' })],
      rules: rule('never', 'task.subject == "Maths" and day.minutes > 60')
    }))
    expect(input.limits).toEqual({})
  })

  it('reports a rule about the other tasks on a day afterwards', () => {
    const s = snap({ exams: [exam(), exam({ id: 2, subject: 'Dutch' })], items: [topic({ id: 1 }), topic({ id: 2, examId: 2, subject: 'Dutch' })], rules: rule('never', 'day.exam_subjects > 1') })
    expect(brokenRules(s, { 1: '2026-12-19', 2: '2026-12-19' })).toEqual([1, 2])
    expect(brokenRules(s, { 1: '2026-12-19', 2: '2026-12-15' })).toEqual([])
  })
})

describe('the saved plan of the test student', () => {
  const snapshot = JSON.parse(readFileSync(new URL('../fixtures/full-weeks.json', import.meta.url), 'utf8')) as ScheduleSnapshot

  it('has the same topics and exams as the scenario', () => {
    const [app, scenario] = [fromSnapshot(snapshot), testStudent()]
    const open = (t: { id: number; doneOn?: string }[]) => t.filter((x) => !x.doneOn).map((x) => x.id).sort((a, b) => a - b)
    expect(open(app.topics)).toEqual(open(scenario.topics))
    expect(app.exams.map((e) => e.date)).toEqual(scenario.exams.map((e) => e.date))
    expect(buildCalendar(app).days.map((d) => d.type)).toEqual(buildCalendar(scenario).days.map((d) => d.type))
  })

  it('gives every topic a day before its exam, and never more minutes than a day may have', () => {
    const p = calculate(fromSnapshot(snapshot))
    expect(['yes', 'extra time']).toContain(p.fits)
    for (const t of p.topics) expect(p.withExtraTime[t.id]! < t.examDate).toBe(true)
    for (const e of p.extraTime) expect(e.total).toBeLessThanOrEqual(240)
  })

  it('is quick enough to run when Home opens', () => {
    const input = fromSnapshot(snapshot)
    calculate(input)
    const start = performance.now()
    calculate(fromSnapshot(snapshot))
    // About 0.1 s here; the limit is generous because tests run next to each other.
    expect(performance.now() - start).toBeLessThan(1500)
  })
})

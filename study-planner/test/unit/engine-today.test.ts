import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, ScheduleSnapshot, StudyItem } from '../../shared/types/planner'
import { propose } from '../../shared/utils/engine'
import { decideHome, planToday, putOff } from '../../shared/utils/engine-today'
import { dayBudgetMinutes, dayLoadMinutes } from '../../shared/utils/workload'
import fullWeeks from './fixtures/full-weeks.json'
import { dayOverride, exam, item, resetIds, snap as snapshot } from './helpers'

// Both engines have to pass the same tests (docs/design/10-engine-replacement.md).
describe.each([['old engine', false], ['new engine', true]])('%s', (_, newEngine) => {
  const snap = (p: Partial<ScheduleSnapshot> = {}) => snapshot({ newEngine, ...p })

  // The week of Monday 14 December 2026. A school day has 130 minutes, the day before a test 170.
  const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18'

  const maths = (date: IsoDate, p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, scheduledDate: date, ...p })
  const history = (date: IsoDate, p: Partial<StudyItem> = {}) => maths(date, { subject: 'History', examId: 2, ...p })
  const revision = (date: IsoDate, p: Partial<StudyItem> = {}) => maths(date, { kind: 'revision', estMinutes: 80, ...p })
  const homework = (date: IsoDate, estMinutes = 80) => item({ subject: 'English', scheduledDate: date, estMinutes })
  const HISTORY = exam({ id: 2, subject: 'History', examDate: '2026-12-24' })

  const newDay = (r: { moves: { itemId: number; newDate?: IsoDate }[] }, i: StudyItem) => r.moves.find((m) => m.itemId === i.id)?.newDate

  beforeEach(() => resetIds())

  /** Maths test on Friday, revision on Thursday, which has no room for more. */
  function testOnFriday(today: IsoDate, topics: StudyItem[], rest: StudyItem[] = [], p: Partial<ScheduleSnapshot> = {}) {
    return snap({ today, exams: [exam({ examDate: FRI }), HISTORY], items: [...topics, revision(THU), homework(THU), ...rest], ...p })
  }

  it('a topic of another test that is stuck on a day off does not make everything a must', () => {
    const topic = maths(MON)
    const s = snap({ exams: [exam({ examDate: '2026-12-24' }), exam({ id: 2, subject: 'History', examDate: WED })], items: [topic, history(TUE)], overrides: [dayOverride({ date: TUE, dayType: 'rest' })] })
    expect(planToday(s).musts).toEqual([])
    expect(putOff(s, [topic.id]).stays).toEqual([])
  })

  describe('putOff', () => {
    it('fits: free evenings enough, and nothing else moves', () => {
      const topic = maths(MON)
      const r = putOff(snap({ exams: [exam({ examDate: '2026-12-24' })], items: [topic, history(TUE)] }), [topic.id])
      expect(r).toMatchObject({ level: 'fits', stays: [], lastDay: null })
      expect(r.moves).toHaveLength(1)
      expect(newDay(r, topic)! > MON).toBe(true)
    })

    it('fits_others: another subject makes room', () => {
      const topic = maths(MON)
      const others = [history(TUE), maths(WED, { subject: 'Biology', examId: 3 })]
      const s = testOnFriday(MON, [topic], [...others, homework(TUE), homework(WED)])
      const r = putOff({ ...s, exams: [...s.exams, exam({ id: 3, subject: 'Biology', examDate: '2026-12-28' })] }, [topic.id])
      expect(r).toMatchObject({ level: 'fits_others', stays: [] })
      expect([TUE, WED]).toContain(newDay(r, topic))
      expect(others.filter((o) => newDay(r, o)! >= FRI)).toHaveLength(1)
    })

    it('last_chance also when another subject had to move for it', () => {
      const topic = maths(MON)
      const other = history(TUE)
      const r = putOff(testOnFriday(MON, [topic], [other, homework(TUE), homework(WED, 130)]), [topic.id])
      expect(r).toMatchObject({ level: 'last_chance', lastDay: TUE })
      expect(newDay(r, other)! >= FRI).toBe(true)
    })

    it('last_chance: names the last good day', () => {
      const topic = maths(TUE)
      const r = putOff(testOnFriday(TUE, [topic]), [topic.id])
      expect(r).toMatchObject({ level: 'last_chance', lastDay: WED, stays: [] })
      expect(newDay(r, topic)).toBe(WED)
    })

    it('no_room: nothing moves', () => {
      const topic = maths(WED)
      expect(putOff(testOnFriday(WED, [topic]), [topic.id])).toEqual({ level: 'no_room', instead: null, moves: [], stays: [topic.id], lastDay: null })
    })

    it('moves what fits and keeps the first topic when only one of two can wait', () => {
      const [first, second] = [maths(TUE), maths(TUE)]
      const r = putOff(testOnFriday(TUE, [first, second], [homework(WED)]), [first.id, second.id])
      expect(r).toMatchObject({ level: 'no_room', stays: [first.id] })
      expect(newDay(r, second)).toBe(WED)
    })

    it('keeps the study order', () => {
      const [first, second] = [maths(MON), maths(TUE)]
      const s = snap({ exams: [exam({ examDate: '2026-12-22' })], items: [first, second, homework(TUE)] })
      const r = putOff(s, [first.id])
      expect(r.stays).toEqual([])
      expect((newDay(r, first) ?? MON) <= (newDay(r, second) ?? TUE)).toBe(true)
    })

    it('leaves everything else on today alone, and puts nothing new there', () => {
      const [topic, stays, later] = [maths(MON), history(MON), history(TUE)]
      const r = putOff(testOnFriday(MON, [topic], [stays, later, homework(TUE)]), [topic.id])
      expect(newDay(r, stays)).toBeUndefined()
      expect(r.moves.map((m) => m.newDate)).not.toContain(MON)
    })

    it('respects rest days', () => {
      const topic = maths(TUE)
      const s = testOnFriday(TUE, [topic], [], { overrides: [dayOverride({ date: WED, dayType: 'rest' })] })
      expect(putOff(s, [topic.id])).toMatchObject({ level: 'no_room' })
    })

    it('finds a new day for a missed topic', () => {
      const topic = maths(MON)
      expect(newDay(putOff(testOnFriday(TUE, [topic]), [topic.id]), topic)).toBe(WED)
    })

    it('ignores homework and revision', () => {
      const s = testOnFriday(THU, [])
      expect(putOff(s, s.items.map((i) => i.id))).toMatchObject({ level: 'fits', moves: [], stays: [] })
    })
  })

  describe('planToday', () => {
    it('is empty when everything can wait', () => {
      expect(planToday(testOnFriday(MON, [maths(MON)], [homework(MON)])).musts).toEqual([])
    })

    it('has a topic that fits on no other day', () => {
      const topic = maths(WED)
      expect(planToday(testOnFriday(WED, [topic], [history(WED)])).musts).toEqual([topic.id])
    })

    it('has none of two when either can wait, but says one has to be done', () => {
      const topics = [maths(TUE), maths(TUE)]
      const s = testOnFriday(TUE, topics, [homework(WED)])
      expect(planToday(s)).toMatchObject({ musts: [], atLeast: 1 })
      for (const t of topics) expect(putOff(s, [t.id]).stays).toEqual([])
    })

    it('never asks for more topics than there are today: missed ones do not count', () => {
      const topics = [maths(WED), maths(WED)]
      const { atLeast } = planToday(snap({ today: WED, exams: [exam({ examDate: '2026-12-22' })], items: [...topics, ...Array.from({ length: 14 }, () => maths(TUE))] }))
      expect(atLeast).toBeLessThan(2)
    })

    it('warns when tomorrow is the last day it can be on', () => {
      const [free, last] = [maths(MON), maths(TUE)]
      expect(planToday(snap({ exams: [exam({ examDate: '2026-12-24' })], items: [free] })).lastTomorrow).toEqual([])
      expect(planToday(testOnFriday(TUE, [last]))).toMatchObject({ suggestions: [last.id], lastTomorrow: [last.id] })
    })

    it('has the revision on its day, but not a finished one', () => {
      const s = testOnFriday(THU, [])
      const rev = s.items.find((i) => i.kind === 'revision')!
      expect(planToday(s).musts).toEqual([rev.id])
      expect(planToday({ ...s, items: s.items.map((i) => ({ ...i, status: 'done' })) }).musts).toEqual([])
    })

    it('keeps a missed must up to and including the day of the test', () => {
      const topic = maths(WED)
      const s = testOnFriday(WED, [topic])
      const rev = s.items.find((i) => i.kind === 'revision')!
      expect(planToday({ ...s, today: THU }).musts).toEqual([topic.id, rev.id])
      expect(planToday({ ...s, today: FRI }).musts).toEqual([topic.id, rev.id])
      expect(planToday({ ...s, today: '2026-12-19' }).musts).toEqual([])
    })

    it('leaves a missed topic that still fits to "Catch me up"', () => {
      expect(planToday(testOnFriday(TUE, [maths(MON)])).musts).toEqual([])
    })
  })

  /** What Levi finds for "not this topic today", without anything left out and without a longer or too full day. */
  function leviMoves(s: ScheduleSnapshot, topic: StudyItem) {
    const { assessment, options } = propose([{ op: 'set_rule', summary: '', action: 'never', condition: `task.subject == "${topic.subject}" and task.topic == "${topic.topicOrSection}" and day.date == "${s.today}"`, remark: 'not today' }], s, {}, { locale: 'en' })
    // A refused question would make this check worthless.
    expect(assessment.error).toBeUndefined()
    return options.filter((o) => !o.warnings.length && o.changes.some((x) => x.op === 'update_item' && x.itemId === topic.id))
  }

  describe('when every day is full', () => {
    /** A real plan: 31 December, tests from 13 January on, and every study day before them full. */
    const full = { ...(fullWeeks as unknown as ScheduleSnapshot), newEngine }

    it('nothing has to be done today: the student chooses which topics', () => {
      const r = planToday(full)
      expect(r.musts).toEqual([])
      expect(r.suggestions).toHaveLength(4)
      expect(r.atLeast).toBeGreaterThanOrEqual(3)
    })

    it('"not today" changes places with a later topic, and no day gets fuller', () => {
      for (const id of planToday(full).suggestions) {
        const d = decideHome(full, 'not_today', [id])
        expect(d.stays).toEqual([])
        expect(d.instead).not.toBeNull()
        expect(d.places.find((x) => x.id === id)!.date > full.today).toBe(true)
        expect(d.places.find((x) => x.id === d.instead)!.date).toBe(full.today)
        const to = new Map(d.places.map((x) => [x.id, x.date]))
        const after = { ...full, items: full.items.map((i) => ({ ...i, scheduledDate: to.get(i.id) ?? i.scheduledDate })) }
        for (const day of new Set(d.places.map((x) => x.date).filter((x) => x > full.today))) expect(dayLoadMinutes(day, after)).toBeLessThanOrEqual(Math.max(dayLoadMinutes(day, full), dayBudgetMinutes(day, full)))
      }
    })

    it('the topic of a test tomorrow still has to be done today', () => {
      const topic = maths(full.today, { id: 9001, examId: 9000, subject: 'Biology' })
      const s = { ...full, exams: [...full.exams, exam({ id: 9000, subject: 'Biology', examDate: '2027-01-02' })], items: [...full.items, topic] }
      expect(planToday(s).musts).toEqual([9001])
    })
  })

  it('a topic that has to be done today is one Levi cannot move either', () => {
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const days = [MON, TUE, WED, THU, FRI, '2026-12-19', '2026-12-20', '2026-12-21']
    let musts = 0
    let movable = 0
    for (let n = 0; n < 60; n++) {
      resetIds()
      const exams = [exam({ examDate: days[1 + rnd(4)]! }), exam({ id: 2, subject: 'History', examDate: days[4 + rnd(4)]! })]
      const topics = exams.flatMap((e, k) => Array.from({ length: 2 + rnd(3) }, (_, t) => (k ? history : maths)(days[Math.min(rnd(4), days.indexOf(e.examDate) - 1)]!, { topicOrSection: `T${k}${t}` })))
      const s = snap({ exams, items: [...topics, ...days.slice(1, 5).map((d) => homework(d, 40 + rnd(3) * 40))] })
      const plan = planToday(s)
      for (const topic of topics.filter((i) => i.scheduledDate === MON)) {
        const found = leviMoves(s, topic).length > 0
        if (found) movable++
        if (!plan.musts.includes(topic.id)) continue
        musts++
        expect([n, topic.id, found]).toEqual([n, topic.id, false])
      }
    }
    expect(musts).toBeGreaterThan(5)
    expect(movable).toBeGreaterThan(5)
  })
})

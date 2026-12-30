import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, ScheduleSnapshot, StudyItem } from '../../shared/types/planner'
import { mustsToday, putOff } from '../../shared/utils/put-off'
import { dayOverride, exam, item, resetIds, snap } from './helpers'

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

  it('no_room: nothing moves, and it names the full days', () => {
    const topic = maths(WED)
    expect(putOff(testOnFriday(WED, [topic]), [topic.id])).toEqual({ level: 'no_room', moves: [], stays: [topic.id], lastDay: null, fullDays: [THU] })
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

  it('respects rest days, and does not call them full', () => {
    const topic = maths(TUE)
    const s = testOnFriday(TUE, [topic], [], { overrides: [dayOverride({ date: WED, dayType: 'rest' })] })
    expect(putOff(s, [topic.id])).toMatchObject({ level: 'no_room', fullDays: [THU] })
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

describe('mustsToday', () => {
  it('is empty when everything can wait', () => {
    expect(mustsToday(testOnFriday(MON, [maths(MON)], [homework(MON)]))).toEqual([])
  })

  it('has a topic that fits on no other day', () => {
    const topic = maths(WED)
    expect(mustsToday(testOnFriday(WED, [topic], [history(WED)]))).toEqual([topic.id])
  })

  it('has only the first of two when the other can wait', () => {
    const [first, second] = [maths(TUE), maths(TUE)]
    expect(mustsToday(testOnFriday(TUE, [first, second], [homework(WED)]))).toEqual([first.id])
  })

  it('has the revision on its day, but not a finished one', () => {
    const s = testOnFriday(THU, [])
    const rev = s.items.find((i) => i.kind === 'revision')!
    expect(mustsToday(s)).toEqual([rev.id])
    expect(mustsToday({ ...s, items: s.items.map((i) => ({ ...i, status: 'done' })) })).toEqual([])
  })

  it('keeps a missed must up to and including the day of the test', () => {
    const topic = maths(WED)
    const s = testOnFriday(WED, [topic])
    const rev = s.items.find((i) => i.kind === 'revision')!
    expect(mustsToday({ ...s, today: THU })).toEqual([topic.id, rev.id])
    expect(mustsToday({ ...s, today: FRI })).toEqual([topic.id, rev.id])
    expect(mustsToday({ ...s, today: '2026-12-19' })).toEqual([])
  })

  it('leaves a missed topic that still fits to "Catch me up"', () => {
    expect(mustsToday(testOnFriday(TUE, [maths(MON)]))).toEqual([])
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { propose } from '../../shared/utils/engine'
import { autoParkMoves, reshuffleTargets, spreadOverDays } from '../../shared/utils/reshuffle'
import { dayLoadMinutes } from '../../shared/utils/workload'
import { TODAY, dayOverride, exam, item, resetIds, snap } from './helpers'

beforeEach(resetIds)
const YESTERDAY = '2026-12-13'

describe('autoParkMoves', () => {
  it('parks overdue homework and next-day prep only', () => {
    const hw = item({ scheduledDate: YESTERDAY })
    const prep = item({ scheduledDate: YESTERDAY, category: 'next_day_prep' })
    const ep = item({ scheduledDate: YESTERDAY, kind: 'exam_prep', examId: 1 })
    const todayHw = item()
    const done = item({ scheduledDate: YESTERDAY, status: 'done' })
    const moves = autoParkMoves(snap({ exams: [exam()], items: [hw, prep, ep, todayHw, done] }))
    expect(moves).toEqual([
      { itemId: hw.id, newStatus: 'spillover' },
      { itemId: prep.id, newStatus: 'spillover' }
    ])
  })
})

describe('reshuffleTargets', () => {
  it('returns overdue exam prep only', () => {
    const ep = item({ scheduledDate: YESTERDAY, kind: 'exam_prep', examId: 1 })
    const hw = item({ scheduledDate: YESTERDAY })
    expect(reshuffleTargets(snap({ exams: [exam()], items: [ep, hw] }))).toEqual([ep])
  })
  it('also includes pending exam prep scheduled on or after its exam date (e.g. exam moved earlier)', () => {
    const movedExam = exam({ id: 1, examDate: '2026-12-17' })
    const before = item({ scheduledDate: '2026-12-16', kind: 'exam_prep', examId: 1 })
    const onExamDay = item({ scheduledDate: '2026-12-17', kind: 'exam_prep', examId: 1 })
    const afterExam = item({ scheduledDate: '2026-12-18', kind: 'exam_prep', examId: 1 })
    const doneAfter = item({ scheduledDate: '2026-12-18', kind: 'exam_prep', examId: 1, status: 'done' })
    expect(reshuffleTargets(snap({ exams: [movedExam], items: [before, onExamDay, afterExam, doneAfter] }))).toEqual([onExamDay, afterExam])
  })
})

describe('coming back after missed days', () => {
  const missed = (examId: number, o = {}) => item({ scheduledDate: YESTERDAY, kind: 'exam_prep', examId, estMinutes: 40, ...o })
  const toChanges = (moves: ReturnType<typeof spreadOverDays>) =>
    moves.map((i) => ({ op: 'update_item' as const, itemId: i.id, patch: { scheduledDate: i.scheduledDate, status: 'pending' as const }, summary: '' }))

  it('leaves topics alone once their exam is today or over', () => {
    const exams = [exam({ id: 1 }), exam({ id: 2, examDate: '2026-12-12' }), exam({ id: 3, examDate: TODAY })]
    const open = missed(1)
    expect(reshuffleTargets(snap({ exams, items: [open, missed(2), missed(3)] }))).toEqual([open])
  })

  it('spreads six topics over the days before the exam, and the engine accepts that as it is', () => {
    const s = snap({ exams: [exam({ examDate: '2026-12-21' })], items: Array.from({ length: 6 }, () => missed(1)) })
    const moves = spreadOverDays(reshuffleTargets(s), s)
    expect(moves).toHaveLength(6)
    expect(moves.every((i) => i.scheduledDate >= TODAY && i.scheduledDate < '2026-12-21')).toBe(true)
    const days = [...new Set(moves.map((i) => i.scheduledDate))]
    expect(days.length).toBeGreaterThan(1)
    const after = { ...s, items: moves }
    for (const d of days) expect(dayLoadMinutes(d, after)).toBeLessThanOrEqual(130)
    const r = propose(toChanges(moves), s, {}, { locale: 'en' })
    expect(r.options[0]!.impact).toMatchObject({ usesExtended: false, usesMax: false })
  })

  it('does not pile the topics on one day when every day is busy already', () => {
    const exams = [exam({ examDate: '2026-12-18' }), exam({ id: 2, subject: 'Biology', examDate: '2027-01-20' })]
    const busy = [TODAY, '2026-12-15', '2026-12-16', '2026-12-17'].flatMap((d) => Array.from({ length: 4 }, () => missed(2, { subject: 'Biology', scheduledDate: d })))
    const topics = Array.from({ length: 6 }, () => missed(1))
    const perDay = new Map<string, number>()
    for (const i of spreadOverDays(topics, snap({ exams, items: [...busy, ...topics] }))) perDay.set(i.scheduledDate, (perDay.get(i.scheduledDate) ?? 0) + 1)
    expect([...perDay.values()].reduce((a, b) => a + b, 0)).toBe(6)
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(2)
  })

  it('still places every topic when only today is left', () => {
    const topics = Array.from({ length: 4 }, () => missed(1))
    expect(spreadOverDays(topics, snap({ exams: [exam({ examDate: '2026-12-15' })], items: topics })).map((i) => i.scheduledDate)).toEqual([TODAY, TODAY, TODAY, TODAY])
  })

  it('plans the nearest exam first', () => {
    const exams = [exam({ id: 1, examDate: '2026-12-21' }), exam({ id: 2, subject: 'Biology', examDate: '2026-12-16' })]
    const later = missed(1)
    const sooner = missed(2)
    const s = snap({ exams, items: [later, sooner] })
    expect(spreadOverDays([later, sooner], s).map((i) => i.id)).toEqual([sooner.id, later.id])
  })

  it('gives a topic that had no day a day again', () => {
    const left = missed(1, { status: 'spillover' })
    expect(spreadOverDays([left], snap({ exams: [exam()], items: [left] }))).toMatchObject([{ id: left.id, status: 'pending' }])
  })

  it('leaves out a topic when every day before the exam is a rest day', () => {
    const topic = missed(1)
    const overrides = [dayOverride({ date: TODAY, dayType: 'rest' }), dayOverride({ date: '2026-12-15', dayType: 'rest' })]
    expect(spreadOverDays([topic], snap({ exams: [exam({ examDate: '2026-12-16' })], items: [topic], overrides }))).toEqual([])
  })
})

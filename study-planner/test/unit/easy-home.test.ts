import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, StudyItem } from '../../shared/types/planner'
import { catchUpPlan, easyToday, examTiles, lastDayIsTomorrow, missedTopics, notFinishedPlan } from '../../shared/utils/easy-home'
import en from '../../i18n/locales/en.json'
import nl from '../../i18n/locales/nl.json'
import { exam, item, resetIds, snap } from './helpers'

// The week of Monday 14 December 2026. A school day has 130 minutes, the day before a test 170.
const SUN = '2026-12-13', MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18'

const maths = (date: IsoDate, p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, scheduledDate: date, ...p })
const homework = (date: IsoDate, estMinutes = 80) => item({ subject: 'English', scheduledDate: date, estMinutes })
const revision = (date: IsoDate) => maths(date, { kind: 'revision', estMinutes: 80 })
const ids = (list: StudyItem[]) => list.map((i) => i.id)

beforeEach(() => resetIds())

/** Maths test on Friday; Thursday is full. */
const testOnFriday = (today: IsoDate, items: StudyItem[]) => snap({ today, exams: [exam({ examDate: FRI })], items: [...items, revision(THU), homework(THU)] })

describe('easyToday', () => {
  it('splits today into homework, musts and suggestions', () => {
    const [hw, must, vocab] = [homework(WED), maths(WED), item({ kind: 'vocab', subject: 'French', scheduledDate: WED })]
    const r = easyToday(testOnFriday(WED, [hw, must, vocab]))
    expect([ids(r.homework), ids(r.musts), ids(r.suggestions)]).toEqual([[hw.id], [must.id], [vocab.id]])
  })

  it('a topic with room later is a suggestion', () => {
    const topic = maths(MON)
    const r = easyToday(testOnFriday(MON, [topic]))
    expect([ids(r.musts), ids(r.suggestions)]).toEqual([[], [topic.id]])
  })

  it('keeps a missed must on the list, before the ones of today', () => {
    const [now, missed] = [maths(WED), maths(TUE)]
    expect(ids(easyToday(testOnFriday(WED, [now, missed, homework(WED, 130)])).musts)).toEqual([missed.id, now.id])
  })

  it('the revision is a must', () => {
    const s = testOnFriday(THU, [])
    expect(easyToday(s).musts.map((i) => i.kind)).toEqual(['revision'])
  })

  it('a finished must keeps its place', () => {
    const done = maths(WED, { status: 'done' })
    const s = testOnFriday(WED, [done])
    expect(ids(easyToday(s, undefined, new Set([done.id])).musts)).toEqual([done.id])
    expect(ids(easyToday(s).suggestions)).toEqual([done.id])
  })

  it('shows every task of today exactly once', () => {
    const items = [homework(WED), maths(WED), maths(WED), item({ kind: 'vocab', scheduledDate: WED })]
    const r = easyToday(testOnFriday(WED, items))
    expect(ids([...r.homework, ...r.musts, ...r.suggestions]).sort()).toEqual(ids(items).sort())
  })
})

it('lastDayIsTomorrow warns one day ahead only', () => {
  const topic = maths(TUE)
  expect(lastDayIsTomorrow(testOnFriday(TUE, [topic]), topic)).toBe(true)
  const early = maths(MON)
  expect(lastDayIsTomorrow(snap({ exams: [exam({ examDate: '2026-12-24' })], items: [early] }), early)).toBe(false)
})

describe('examTiles', () => {
  it('nearest test first, open topics in study order, no past tests or tests of today', () => {
    const [a, b, done] = [maths(WED), maths(TUE), maths(MON, { status: 'done' })]
    const exams = [exam({ id: 2, subject: 'History', examDate: '2026-12-24' }), exam({ examDate: FRI }), exam({ id: 3, examDate: MON }), exam({ id: 4, examDate: SUN })]
    const tiles = examTiles(snap({ exams, items: [b, a, done, revision(THU)] }))
    expect(tiles.map((t) => [t.exam.id, t.daysLeft, t.total])).toEqual([[1, 4, 3], [2, 10, 0]])
    expect(ids(tiles[0]!.open)).toEqual([a.id, b.id])
  })
})

describe('catch up and not finished', () => {
  it('a missed topic that still fits gets a new day; one that does not is a must instead', () => {
    const missed = maths(SUN)
    const s = testOnFriday(MON, [missed])
    const list = missedTopics(s, easyToday(s).musts)
    expect(ids(list)).toEqual([missed.id])
    expect(catchUpPlan(s, list).moves.find((m) => m.itemId === missed.id)!.newDate! > MON).toBe(true)

    resetIds()
    const late = maths(TUE)
    const full = testOnFriday(WED, [late])
    expect(ids(easyToday(full).musts)).toEqual([late.id])
    expect(missedTopics(full, easyToday(full).musts)).toEqual([])
  })

  it('a parked topic gets a day again', () => {
    const parked = maths(SUN, { status: 'spillover' })
    const s = testOnFriday(MON, [parked])
    expect(ids(missedTopics(s, []))).toEqual([parked.id])
    expect(catchUpPlan(s, [parked])).toMatchObject({ stays: [], moves: [{ itemId: parked.id }] })
  })

  it('not finished: topics move, homework that cannot move stays', () => {
    const [topic, hw] = [maths(MON), homework(MON)]
    const r = notFinishedPlan(testOnFriday(MON, [topic, hw]))
    expect(r.moves.map((m) => m.itemId)).toEqual([topic.id])
    expect(r).toMatchObject({ homeworkMoved: [], homeworkStays: 1, stays: [] })
  })

  it('not finished on Friday: homework goes to the weekend', () => {
    const hw = homework(FRI)
    expect(notFinishedPlan(snap({ today: FRI, items: [hw] })).homeworkMoved).toEqual([{ id: hw.id, date: '2026-12-19' }])
  })
})

it('has the same easy home texts in both languages, without the banned words', () => {
  const flat = (o: object, p = ''): Record<string, string> => Object.assign({}, ...Object.entries(o).map(([k, v]) => (typeof v === 'string' ? { [p + k]: v } : flat(v, `${p}${k}.`))))
  const [e, n] = [flat(en.ui.easy), flat(nl.ui.easy)]
  expect(Object.keys(n)).toEqual(Object.keys(e))
  const params = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort()
  for (const k of Object.keys(e)) expect([k, params(n[k]!)]).toEqual([k, params(e[k]!)])
  expect(Object.values(e).filter((v) => /\bmust\b/i.test(v))).toEqual([])
  expect(Object.values(n).filter((v) => /\bmoet/i.test(v))).toEqual([])
})

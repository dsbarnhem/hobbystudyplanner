import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, ScheduleSnapshot, StudyItem } from '../../shared/types/planner'
import { decideHome, easyDay, planToday } from '../../shared/utils/engine-today'
import en from '../../i18n/locales/en.json'
import nl from '../../i18n/locales/nl.json'
import { exam, item, resetIds, snap as snapshot } from './helpers'

// Both engines have to pass the same tests (docs/design/10-engine-replacement.md).
describe.each([['old engine', false], ['new engine', true]])('%s', (_, newEngine) => {
  const snap = (p: Partial<ScheduleSnapshot> = {}) => snapshot({ newEngine, ...p })

  // The week of Monday 14 December 2026. A school day has 130 minutes, the day before a test 170.
  const SUN = '2026-12-13', MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18'

  const maths = (date: IsoDate, p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, scheduledDate: date, ...p })
  const homework = (date: IsoDate, estMinutes = 80) => item({ subject: 'English', scheduledDate: date, estMinutes })
  const revision = (date: IsoDate) => maths(date, { kind: 'revision', estMinutes: 80 })
  /** The groups of the page, with the ids in them. */
  const show = (s: ScheduleSnapshot, shownToday?: Set<number>) => {
    const d = easyDay(s, shownToday)
    return { homework: d.homework, musts: d.musts.map((m) => m.id), suggestions: d.suggestions.map((i) => i.id), vocab: d.vocab.ids }
  }
  const ids = (list: StudyItem[]) => list.map((i) => i.id)

  beforeEach(() => resetIds())

  /** Maths test on Friday; Thursday is full. */
  const testOnFriday = (today: IsoDate, items: StudyItem[]) => snap({ today, exams: [exam({ examDate: FRI })], items: [...items, revision(THU), homework(THU)] })

  describe('easyDay', () => {
    it('splits today into homework, musts, suggestions and vocab', () => {
      const [hw, must, vocab] = [homework(WED), maths(WED), item({ kind: 'vocab', subject: 'French', scheduledDate: WED })]
      const r = show(testOnFriday(WED, [hw, must, vocab]))
      expect([r.homework, r.musts, r.suggestions, r.vocab]).toEqual([[hw.id], [must.id], [], [vocab.id]])
    })

    it('a topic with room later is a suggestion', () => {
      const topic = maths(MON)
      const r = show(testOnFriday(MON, [topic]))
      expect([r.musts, r.suggestions]).toEqual([[], [topic.id]])
    })

    it('keeps a missed must on the list, before the ones of today', () => {
      const [now, missed] = [maths(WED), maths(TUE)]
      expect(show(testOnFriday(WED, [now, missed, homework(WED, 130)])).musts).toEqual([missed.id, now.id])
    })

    it('the revision is a must', () => {
      const s = testOnFriday(THU, [])
      expect(easyDay(s).musts).toMatchObject([{ revision: true, examDate: FRI }])
    })

    it('a finished must keeps its place', () => {
      const done = maths(WED, { status: 'done' })
      const s = testOnFriday(WED, [done])
      expect(show(s, new Set([done.id])).musts).toEqual([done.id])
      expect(show(s).suggestions).toEqual([done.id])
    })

    it('shows every task of today exactly once', () => {
      const items = [homework(WED), maths(WED), maths(WED), item({ kind: 'vocab', scheduledDate: WED })]
      const r = show(testOnFriday(WED, items))
      expect([...r.homework, ...r.musts, ...r.suggestions, ...r.vocab].sort()).toEqual(ids(items).sort())
    })
  })

  describe('examTiles', () => {
    it('nearest test first, open topics in study order, no past tests or tests of today', () => {
      const [a, b, done] = [maths(WED), maths(TUE), maths(MON, { status: 'done' })]
      const exams = [exam({ id: 2, subject: 'History', examDate: '2026-12-24' }), exam({ examDate: FRI }), exam({ id: 3, examDate: MON }), exam({ id: 4, examDate: SUN })]
      const { tiles } = easyDay(snap({ exams, items: [b, a, done, revision(THU)] }))
      expect(tiles.map((t) => [t.exam.id, t.daysLeft, t.total])).toEqual([[1, 4, 3], [2, 10, 0]])
      expect(tiles[0]!.open.map((i) => i.id)).toEqual([a.id, b.id])
    })
  })

  describe('the buttons', () => {
    it('+ puts the topic on today, also a parked one', () => {
      const [later, parked] = [maths(WED), maths(SUN, { status: 'spillover' })]
      const s = testOnFriday(MON, [later, parked])
      expect(decideHome(s, 'add', [later.id]).places).toEqual([{ id: later.id, date: MON }])
      expect(decideHome(s, 'add', [parked.id]).places).toEqual([{ id: parked.id, date: MON, status: 'pending' }])
    })

    it('not today on vocab skips it, and it leaves the list', () => {
      const vocab = item({ kind: 'vocab', language: 'French', subject: 'French', scheduledDate: MON })
      const s = testOnFriday(MON, [vocab])
      expect(decideHome(s, 'not_today', [vocab.id])).toMatchObject({ stays: [], places: [{ id: vocab.id, status: 'spillover' }] })
      expect(show({ ...s, items: s.items.map((i) => (i.id === vocab.id ? { ...i, status: 'spillover' as const } : i)) }).vocab).toEqual([])
    })

    it('catch up: a missed topic that still fits gets a new day; one that does not is a must instead', () => {
      const missed = maths(SUN)
      const s = testOnFriday(MON, [missed])
      expect(planToday(s).missed).toEqual([missed.id])
      const d = decideHome(s, 'catch_up', [])
      expect(d.asked).toEqual([missed.id])
      expect(d.places.find((x) => x.id === missed.id)!.date > MON).toBe(true)

      resetIds()
      const late = maths(TUE)
      const full = testOnFriday(WED, [late])
      expect(planToday(full).musts).toEqual([late.id])
      expect(planToday(full).missed).toEqual([])
    })

    it('catch up: a parked topic gets a day again', () => {
      const parked = maths(SUN, { status: 'spillover' })
      expect(decideHome(testOnFriday(MON, [parked]), 'catch_up', [])).toMatchObject({ stays: [], places: [{ id: parked.id, status: 'pending' }] })
    })

    it('not finished: topics move, homework that cannot move stays', () => {
      const topic = maths(MON)
      const d = decideHome(testOnFriday(MON, [topic, homework(MON)]), 'not_finished', [])
      expect(d.places.map((x) => x.id)).toEqual([topic.id])
      expect(d).toMatchObject({ homeworkTo: null, homeworkStays: 1, stays: [] })
    })

    it('not finished on Friday: homework goes to the weekend', () => {
      const hw = homework(FRI)
      expect(decideHome(snap({ today: FRI, items: [hw] }), 'not_finished', [])).toMatchObject({ homeworkTo: '2026-12-19', places: [{ id: hw.id, date: '2026-12-19' }] })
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
})

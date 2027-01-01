import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, ScheduleSnapshot, StudyItem } from '../../../shared/types/planner'
import { decideHome, easyDay, planToday, type HomeDecision } from '../../../shared/utils/engine-today'
import { calculate } from '../../../shared/utils/planner'
import { fromSnapshot } from '../../../shared/utils/planner/from-snapshot'
import { buildCalendar } from '../../../shared/utils/planner/room'
import fullWeeks from '../fixtures/full-weeks.json'
import { dayOverride, exam, item, resetIds, snap } from '../helpers'

// Monday 14 December 2026. A school day has room for one topic: 130 minutes, of which 80 are kept for homework.
const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18', SAT = '2026-12-19', SUN = '2026-12-20'
const maths = (date: IsoDate, p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, scheduledDate: date, ...p })
const history = (date: IsoDate, p: Partial<StudyItem> = {}) => maths(date, { subject: 'History', examId: 2, ...p })
const plan = (p: Partial<ScheduleSnapshot>) => snap({ newEngine: true, exams: [exam({ examDate: '2026-12-22' }), exam({ id: 2, subject: 'History', examDate: '2026-12-23' })], ...p })
const dayOf = (d: HomeDecision, i: StudyItem) => d.places.find((p) => p.id === i.id)?.date
const after = (s: ScheduleSnapshot, d: HomeDecision): ScheduleSnapshot => {
  const to = new Map(d.places.map((p) => [p.id, p.date]))
  return { ...s, items: s.items.map((i) => (to.has(i.id) ? { ...i, scheduledDate: to.get(i.id)!, status: 'pending' } : i)) }
}

beforeEach(resetIds)

describe('homework is kept free', () => {
  it('a school day with one topic is full, although no homework is on it yet', () => {
    const [topic, ...rest] = [maths(MON), maths(TUE), history(WED), maths(THU), history(FRI)]
    const s = plan({ items: [topic!, ...rest] })
    expect([SAT, SUN]).toContain(s.items.map((i) => dayOf(decideHome(s, 'not_today', [topic!.id]), i)).filter(Boolean).sort().at(-1))
  })

  it('"no homework today" makes room for more', () => {
    const items = [maths(MON)]
    const extra = history(SAT)
    const add = (overrides: ScheduleSnapshot['overrides']) => decideHome(plan({ items: [...items, extra], overrides }), 'add', [extra.id]).longDay
    expect(add([])).toBe(80)
    expect(add([dayOverride({ date: MON, noHomework: true })])).toBeNull()
  })
})

describe('too much for one day', () => {
  const tooMuch = (p: Partial<ScheduleSnapshot>) => easyDay(plan(p)).tooMuch
  // Maths on Wednesday: only Monday is left, because Tuesday is for the revision.
  const soon = [exam({ examDate: WED })]

  it('only when more has to be done than today has room for', () => {
    expect(tooMuch({ exams: soon, items: [maths(MON)] })).toBe(false)
    const many = Array.from({ length: 5 }, () => maths(MON))
    expect(tooMuch({ exams: soon, items: many })).toBe(true)
    expect(easyDay(plan({ exams: soon, items: many, newEngine: false })).tooMuch).toBe(false)
  })

  it('goes away when the student leaves enough out', () => {
    const many = Array.from({ length: 5 }, () => maths(MON))
    expect(tooMuch({ exams: soon, items: many.slice(0, 1) })).toBe(false)
  })

  it('not when it is only revision: there is nothing to leave out', () => {
    const exams = [1, 2, 3].map((id) => exam({ id, subject: `S${id}`, examDate: TUE }))
    expect(tooMuch({ exams, items: exams.map((e) => item({ kind: 'revision', examId: e.id, subject: e.subject, scheduledDate: MON, estMinutes: 80 })) })).toBe(false)
  })
})

describe('today', () => {
  it('+ never takes something else off today', () => {
    const [one, two] = [maths(MON), history(SAT)]
    expect(decideHome(plan({ items: [one, two] }), 'add', [two.id]).places).toEqual([{ id: two.id, date: MON }])
  })

  it('the most urgent subject comes first', () => {
    const relaxed = maths(MON, { examId: 3, subject: 'Biology' })
    const soon = history(MON)
    const s = plan({ exams: [exam({ id: 2, subject: 'History', examDate: THU }), exam({ id: 3, subject: 'Biology', examDate: '2027-01-08' })], items: [relaxed, soon] })
    expect(easyDay(s).suggestions.map((x) => x.id)).toEqual([soon.id, relaxed.id])
  })

  it('a topic put on a rest day by hand stays there', () => {
    const [topic, own] = [maths(MON), history(TUE)]
    const s = plan({ items: [topic, own], overrides: [dayOverride({ date: TUE, dayType: 'rest' })] })
    const d = decideHome(s, 'not_today', [topic.id])
    expect(dayOf(d, own)).toBeUndefined()
    expect(dayOf(d, topic)! > TUE).toBe(true)
  })

  it("another subject comes in its place, and the first topic of that subject", () => {
    // Every day until the exams is full.
    const full = [...[TUE, WED, THU].map((d) => maths(d)), history(FRI), history(SAT), history(SAT), history(SAT), history(SAT), maths(SUN), maths(SUN), maths(SUN), maths(SUN)]
    const topic = maths(MON)
    const s = plan({ items: [topic, ...full] , overrides: [dayOverride({ date: '2026-12-21', dayType: 'rest' })] })
    const d = decideHome(s, 'not_today', [topic.id])
    expect(d.instead).toBe(full[3]!.id)
  })

  it("respects the student's own rules", () => {
    const topic = maths(MON)
    const rules = [{ id: 1, action: 'never' as const, condition: 'task.subject == "Maths" and day.date != "2026-12-19"', remark: '' }]
    expect(dayOf(decideHome(plan({ items: [topic], rules }), 'not_today', [topic.id]), topic)).toBe(SAT)
  })
})

/** Made up plans: 2 or 3 exams, and what the planner itself would save for them. */
function madeUp(seed: number): ScheduleSnapshot {
  let n = seed + 1
  const rnd = (k: number) => (n = (n * 48271) % 2147483647) % k
  rnd(2)
  const days = [MON, TUE, WED, THU, FRI, SAT, SUN, '2026-12-21', '2026-12-22', '2026-12-23']
  const exams = ['Maths', 'History', 'Biology'].slice(0, 2 + rnd(2)).map((subject, k) => exam({ id: k + 1, subject, examDate: days[2 + rnd(8)]! }))
  const items = exams.flatMap((e) => Array.from({ length: 1 + rnd(4) }, () => maths(MON, { examId: e.id, subject: e.subject })))
  const s = plan({ exams, items })
  const best = calculate(fromSnapshot(s))
  return { ...s, items: items.map((i) => ({ ...i, scheduledDate: best.withExtraTime[i.id] ?? MON })) }
}

describe('any plan', () => {
  it('asks for the same minimum as the planner, when the plan fits in normal time', () => {
    let checked = 0
    for (let seed = 0; seed < 120; seed++) {
      const s = madeUp(seed)
      const whole = calculate(fromSnapshot(s), 'keep')
      if (whole.fits !== 'yes') continue
      const { musts, atLeast } = planToday(s)
      expect([seed, musts.length + atLeast]).toEqual([seed, whole.minimumToday])
      if (whole.minimumToday) checked++
    }
    expect(checked).toBeGreaterThan(10)
  })

  it('"not today" keeps every topic before its exam, and makes no day longer', () => {
    let pressed = 0
    for (let seed = 0; seed < 120; seed++) {
      const s = madeUp(seed)
      const { days } = buildCalendar(fromSnapshot(s))
      const load = (x: ScheduleSnapshot, date: IsoDate) => x.items.filter((i) => i.scheduledDate === date).length * 40
      for (const id of planToday(s).suggestions) {
        const next = after(s, decideHome(s, 'not_today', [id]))
        pressed++
        expect(next.items.find((i) => i.id === id)!.scheduledDate > MON).toBe(true)
        for (const i of next.items) expect(i.scheduledDate < s.exams.find((e) => e.id === i.examId)!.examDate).toBe(true)
        for (const d of days) expect(load(next, d.date), `${seed} ${d.date}`).toBeLessThanOrEqual(Math.max(d.left, load(s, d.date)))
      }
    }
    expect(pressed).toBeGreaterThan(40)
  })

  it('is fast enough to open Home with, also when every day is full', () => {
    const s = { ...(fullWeeks as unknown as ScheduleSnapshot), newEngine: true }
    const start = performance.now()
    easyDay(s)
    // 300 ms on its own; more here because the tests run next to each other.
    expect(performance.now() - start).toBeLessThan(1500)
  })
})

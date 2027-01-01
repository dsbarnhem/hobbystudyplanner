import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, ProposedChange, ScheduleSnapshot, StudyItem } from '../../../shared/types/planner'
import { executeTool } from '../../../server/agent/tools'
import { fingerprint, planSchedule, propose as proposeFor, type AgendaOption, type ProposeParams } from '../../../shared/utils/engine'
import { decideHome, easyDay, planToday } from '../../../shared/utils/engine-today'
import { pickSilentOption } from '../../../shared/utils/hand-edit'
import { proposedChangeSchema } from '../../../shared/utils/changes-schema'
import { daySessionMinutes } from '../../../shared/utils/workload'
import fullWeeks from '../fixtures/full-weeks.json'
import { dayOverride, exam, hasKey, collectKeys, item, resetIds, snap } from '../helpers'

// Monday 14 December 2026. A school day has room for one topic, a weekend day for more.
const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18', SAT = '2026-12-19'
const maths = (date: IsoDate, p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, scheduledDate: date, ...p })
const world = (p: Partial<ScheduleSnapshot> = {}) => snap({ newEngine: true, exams: [exam({ examDate: '2026-12-22' })], ...p })
const propose = (changes: ProposedChange[], s: ScheduleSnapshot, params: ProposeParams = {}) => proposeFor(changes, s, params, { locale: 'en' })
const ask = (changes: object[], s: ScheduleSnapshot, params: ProposeParams = {}) => propose(changes.map((c) => ({ summary: 'x', ...c }) as ProposedChange), s, params)
/** What is saved after a yes. Every option has to be one the server accepts, also after its trip over the wire. */
function save(o: AgendaOption, s: ScheduleSnapshot): ScheduleSnapshot {
  const r = planSchedule(o.changes.map((c) => proposedChangeSchema.parse(JSON.parse(JSON.stringify(c))) as ProposedChange), s, { locale: 'en' })
  if (!r.ok) throw new Error(r.error)
  return { ...r.plan.snapshot, newEngine: true }
}
const dayOf = (s: ScheduleSnapshot, i: { id: number }) => s.items.find((x) => x.id === i.id)?.scheduledDate
const move = (i: StudyItem, to: IsoDate) => ({ op: 'update_item', itemId: i.id, patch: { scheduledDate: to } })
const newExam = (examDate: IsoDate, topics: string[]) => ({ op: 'add_exam', exam: { subject: 'History', title: 'Ch 1', examDate, topics } })

beforeEach(resetIds)

describe('requests', () => {
  it('a new exam gets a day for every topic, and the saved plan has the same days', () => {
    const s = world()
    const [best] = ask([newExam('2026-12-23', ['A', 'B', 'C'])], s).options
    const after = save(best!, s)
    const topics = after.items.filter((i) => i.kind === 'exam_prep')
    expect(topics.map((i) => i.topicOrSection)).toEqual(['A', 'B', 'C'])
    expect(topics.every((i) => i.status === 'pending' && i.scheduledDate >= MON && i.scheduledDate < '2026-12-22')).toBe(true)
    expect(after.items.some((i) => i.kind === 'revision' && i.scheduledDate === '2026-12-22')).toBe(true)
  })

  it('topics are saved and planned in the order they were typed, exam after exam', () => {
    const names = ['Chapter 3', '4.1', '4.2', '4.4', '5.1', '5.2', '5.3']
    let s = world({ exams: [] })
    let id = 100
    for (const [n, subject] of ['History', 'Physics', 'French'].entries()) {
      const change = { op: 'add_exam', exam: { subject, title: 'Ch', examDate: `2027-01-1${n}`, topics: names } }
      const after = save(ask([change], s).options[0]!, s)
      // The database numbers new rows in the order they are saved.
      const examId = (old: number | null) => (old !== null && old < 0 ? 50 + n : old)
      s = { ...after, exams: after.exams.map((e) => ({ ...e, id: examId(e.id)! })), items: after.items.map((i) => ({ ...i, id: i.id < 0 ? id++ : i.id, examId: examId(i.examId) })) }
      for (const own of Map.groupBy(s.items.filter((i) => i.kind === 'exam_prep'), (i) => i.examId).values()) {
        const byId = [...own].sort((a, b) => a.id - b.id)
        expect(byId.map((i) => i.topicOrSection)).toEqual(names)
        expect(byId.map((i) => i.scheduledDate)).toEqual(byId.map((i) => i.scheduledDate).sort())
      }
    }
  })

  describe('a new exam groups everything again', () => {
    const dutch = (date: IsoDate, name: string) => item({ kind: 'exam_prep', examId: 2, subject: 'Dutch', scheduledDate: date, topicOrSection: name })
    const both = [exam({ id: 1, examDate: '2026-12-22' }), exam({ id: 2, subject: 'Dutch', examDate: '2026-12-23' })]
    /** What is left of adding one exam after another: mixed weekend days, and 2 before 1. */
    const messy = () => [maths(SAT, { topicOrSection: 'M2' }), dutch(SAT, 'D1'), maths('2026-12-20', { topicOrSection: 'M1' }), dutch('2026-12-20', 'D2')]

    it('one subject a day again, in study order', () => {
      const s = world({ exams: both, items: messy() })
      const after = save(ask([newExam('2026-12-24', ['A'])], s).options[0]!, s)
      const topics = after.items.filter((i) => i.kind === 'exam_prep')
      for (const day of Map.groupBy(topics, (i) => i.scheduledDate).values()) expect(new Set(day.map((i) => i.subject)).size).toBe(1)
      for (const own of Map.groupBy(topics, (i) => i.examId).values()) expect(own.map((i) => i.scheduledDate)).toEqual(own.map((i) => i.scheduledDate).sort())
    })

    it('but today and a topic on a rest day stay, and so does everything missed', () => {
      const [today, rest, missed] = [maths(MON), maths(WED), maths('2026-12-10')]
      const s = world({ exams: both, items: [today, rest, missed, ...messy()], overrides: [dayOverride({ date: WED, dayType: 'rest' })] })
      const after = save(ask([newExam('2026-12-24', ['A'])], s).options[0]!, s)
      expect([today, rest, missed].map((i) => dayOf(after, i))).toEqual([MON, WED, '2026-12-10'])
    })

    it('a day off still only moves what was on that day', () => {
      const items = messy()
      const s = world({ exams: both, items })
      const after = save(ask([{ op: 'set_day', startDate: SAT, endDate: SAT, dayType: 'rest' }], s).options[0]!, s)
      expect(items.slice(2).map((i) => dayOf(after, i))).toEqual(['2026-12-20', '2026-12-20'])
    })
  })

  it('new topics leave the days of the old ones alone', () => {
    const kept = maths(WED, { topicOrSection: 'Old' })
    const s = world({ items: [kept] })
    const after = save(ask([{ op: 'set_exam_scope', examId: 1, topics: ['Old', 'New'] }], s).options[0]!, s)
    expect(after.items.find((i) => i.topicOrSection === 'Old')!.scheduledDate).toBe(WED)
    expect(after.items.find((i) => i.topicOrSection === 'New')!.status).toBe('pending')
  })

  it('a day off moves its topics, and only those', () => {
    const [a, b] = [maths(TUE), maths(THU)]
    const s = world({ items: [a, b] })
    const after = save(ask([{ op: 'set_day', startDate: TUE, endDate: TUE, dayType: 'rest' }], s).options[0]!, s)
    expect(dayOf(after, a)).not.toBe(TUE)
    expect(dayOf(after, b)).toBe(THU)
  })

  it('a topic dragged to a free day through the engine is saved without a question', () => {
    const a = maths(MON)
    const changes = [{ summary: 'x', ...move(a, WED) }] as ProposedChange[]
    const s = world({ items: [a] })
    expect(pickSilentOption(changes, propose(changes, s))).not.toBeNull()
  })

  it('exactly as the student wants it stays on that day', () => {
    const [a, b] = [maths(MON), maths(WED)]
    const s = world({ items: [a, b] })
    expect(ask([move(a, WED)], s, { direct: true }).options[0]!.changes).toHaveLength(1)
  })

  it('missed topics stay as they are, until the student wants to catch up', () => {
    const [old, other] = [maths('2026-12-10'), maths(TUE)]
    const s = world({ items: [old, other] })
    const off = save(ask([{ op: 'set_day', startDate: TUE, endDate: TUE, dayType: 'rest' }], s).options[0]!, s)
    expect(dayOf(off, old)).toBe('2026-12-10')
    const after = save(ask([{ ...move(old, MON), anyDay: {} }], s).options[0]!, s)
    expect(dayOf(after, old)! >= MON).toBe(true)
  })

  it('the wishes for a free day count', () => {
    const missed = [1, 2, 3].map(() => maths('2026-12-10'))
    const s = world({ items: missed })
    const after = save(ask(missed.map((i) => ({ ...move(i, MON), anyDay: { from: WED, until: SAT, maxPerDay: 1 } })), s, { excludeWeekdays: ['thu'] }).options[0]!, s)
    expect(missed.map((i) => dayOf(after, i)).sort()).toEqual([WED, FRI, SAT])
  })

  it("never breaks one of the student's own rules", () => {
    const s = world({ items: [maths(TUE)], rules: [{ id: 1, action: 'never', condition: 'task.subject == "Maths" and day.weekday == "wed"', remark: '' }] })
    const after = save(ask([{ op: 'set_day', startDate: TUE, endDate: TUE, dayType: 'rest' }], s).options[0]!, s)
    expect(after.items[0]!.scheduledDate).not.toBe(WED)
  })
})

describe('longer days', () => {
  // Maths on Thursday: three days of one topic each.
  const tight = (n: number) => world({ exams: [exam({ examDate: THU })], items: Array.from({ length: n }, () => maths('2026-12-10')) })
  const catchUp = (s: ScheduleSnapshot) => ask(s.items.map((i) => ({ ...move(i, MON), anyDay: {} })), s)

  it('one option when it fits in normal time', () => {
    const r = catchUp(tight(2))
    expect(r.options).toHaveLength(1)
    expect(r.options[0]!.impact.longerDays).toBeUndefined()
  })

  it('longer days first, and then normal time with what does not fit', () => {
    const s = tight(4)
    const [longer, normal, ...more] = catchUp(s).options
    expect(more).toEqual([])
    expect(longer).toMatchObject({ recommended: true })
    expect(longer!.impact.longerDays!.length).toBeGreaterThan(0)
    expect(normal!.warnings.map((w) => w.code)).toContain('doesnt_fit')
    const after = save(longer!, s)
    expect(after.items.every((i) => i.status === 'pending' && i.scheduledDate >= MON && i.scheduledDate < THU)).toBe(true)
    for (const d of longer!.impact.longerDays!) expect(daySessionMinutes(d, after)).toBeGreaterThan(daySessionMinutes(d, s))
    for (const key of collectKeys(longer!.warnings)) expect([hasKey('en', key), hasKey('nl', key)]).toEqual([true, true])
  })

  it('an exception day is always shown as such', () => {
    const s = tight(11)
    const best = catchUp(s).options[0]!
    const over = best.changes.filter((c) => c.op === 'set_day').map((c) => (c.op === 'set_day' ? c.startDate : '')).filter((d) => daySessionMinutes(d, save(best, s)) > 240)
    expect(over.length).toBeGreaterThan(0)
    expect(best.impact.exceptionDays).toEqual(over)
    expect(best.warnings.filter((w) => w.code === 'exception_day')).toHaveLength(over.length)
  })
})

describe('the first plan', () => {
  it('plans everything again once, and leaves homework where it is', () => {
    const s = { ...(fullWeeks as unknown as ScheduleSnapshot), newEngine: true }
    const start = performance.now()
    const r = propose([], s, { rebuild: true })
    expect(performance.now() - start).toBeLessThan(2000)
    expect(r.options.length).toBeGreaterThan(0)
    expect(r.options.length).toBeLessThanOrEqual(2)
    const after = save(r.options[0]!, s)
    const homework = (x: ScheduleSnapshot) => x.items.filter((i) => i.kind === 'homework').map((i) => [i.id, i.scheduledDate, i.status])
    expect(homework(after)).toEqual(homework(s))
  })

  it('does not warn about a day that revision alone made too full', () => {
    const exams = [1, 2, 3].map((id) => exam({ id, subject: `S${id}`, examDate: '2026-12-22' }))
    const s = world({ exams, items: [...exams.map((e) => item({ kind: 'revision', examId: e.id, subject: e.subject, scheduledDate: '2026-12-21', estMinutes: 80 })), maths('2026-12-10', { subject: 'S1' })] })
    const [best] = propose([], s, { rebuild: true }).options
    expect(best!.warnings).toEqual([])
    expect(best!.impact.longerDays).toBeUndefined()
  })

  it('has nothing to ask when there are no topics', () => {
    expect(propose([], world(), { rebuild: true })).toMatchObject({ status: 'CONFIRM', options: [] })
  })
})

it('a waiting plan is out of date when "no homework" changes', () => {
  const of = (noHomework: boolean) => fingerprint(world({ overrides: [dayOverride({ date: MON, noHomework })] }))
  expect(of(true)).not.toBe(of(false))
})

describe('Levi, easy home and the plan screen agree', () => {
  /** Made up plans, saved by the engine itself. */
  function madeUp(seed: number): ScheduleSnapshot | null {
    let n = seed * 7919 + 1
    const rnd = (k: number) => (n = (n * 48271) % 2147483647) % k
    resetIds()
    const days = [WED, THU, FRI, SAT, '2026-12-22', '2026-12-23']
    const exams = [1, 2, 3].slice(0, 2 + rnd(2)).map((id) => exam({ id, subject: ['Maths', 'History', 'Biology'][id - 1]!, examDate: days[rnd(6)]! }))
    const s = world({ exams, items: exams.flatMap((e) => Array.from({ length: 1 + rnd(4) }, (_, t) => maths('2026-12-10', { examId: e.id, subject: e.subject, topicOrSection: `${e.subject} ${t}` }))) })
    const best = propose([], s, { rebuild: true }).options[0]
    return best ? save(best, s) : null
  }
  const profile = { name: 'Sam', schoolYear: '3 havo', locale: 'en' as const, subjects: ['Maths', 'History', 'Biology'], notes: '' }

  it('about what has to be done today, in 60 made up plans', () => {
    let musts = 0, free = 0
    const wrong: unknown[] = []
    for (let seed = 1; seed <= 60; seed++) {
      const s = madeUp(seed)
      if (!s) continue
      const home = planToday(s)
      expect(easyDay(s).musts.map((m) => m.id).sort()).toEqual([...home.musts].sort())
      for (const t of s.items.filter((i) => i.kind === 'exam_prep' && i.status === 'pending' && i.scheduledDate === MON)) {
        const must = home.musts.includes(t.id)
        must ? musts++ : free++
        const change = { ...move(t, TUE), anyDay: { from: TUE } }
        // Without longer days, and without taking the day from another topic.
        const fits = (options: AgendaOption[]) => options.some((o) => !o.impact.longerDays && !o.warnings.some((w) => w.code === 'doesnt_fit' || w.code === 'day_too_full'))
        const screen = fits(ask([change], s).options)
        const levi = executeTool('propose', { changes: [{ op: 'update_item', item_id: t.id, date: TUE }] }, { snapshot: s, profile })
        const leviFits = levi.ok && fits(propose(levi.proposal!.proposedChanges!, s).options)
        const button = decideHome(s, 'not_today', [t.id]).level
        if (screen !== !must || leviFits !== !must || (button === 'no_room') !== must) wrong.push({ seed, id: t.id, must, screen, leviFits, button })
      }
    }
    expect(wrong).toEqual([])
    expect(Math.min(musts, free)).toBeGreaterThan(5)
  })
})

describe("Levi's tool", () => {
  const profile = { name: 'Sam', schoolYear: '3 havo', locale: 'en' as const, subjects: ['Maths'], notes: '' }
  it('catches up and adds topics on the days the engine picks', () => {
    const missed = [maths('2026-12-10', { topicOrSection: 'A' }), maths('2026-12-10', { topicOrSection: 'B' })]
    const s = world({ items: missed })
    for (const op of [{ op: 'catch_up' }, { op: 'add_exam_topics', exam_id: 1, topics: ['C', 'D'] }]) {
      const r = executeTool('propose', { changes: [op] }, { snapshot: s, profile })
      expect(r.ok).toBe(true)
      const changes = r.proposal!.proposedChanges!
      const plan = save(propose(changes, s).options[0]!, s)
      for (const c of changes) {
        const told = c.op === 'update_item' ? c.patch.scheduledDate : c.op === 'add_item' ? c.item.date : null
        const saved = c.op === 'update_item' ? dayOf(plan, { id: c.itemId }) : plan.items.find((i) => c.op === 'add_item' && i.topicOrSection === c.item.topicOrSection)?.scheduledDate
        expect(told).toBe(saved)
      }
    }
  })
})

import { beforeAll, describe, expect, it } from 'vitest'
import type { ScheduleSnapshot, StudyItem } from '../../../shared/types/planner'
import { planSchedule, propose } from '../../../shared/utils/engine'
import { decideHome, easyDay, putOff, type DayLength, type Place } from '../../../shared/utils/engine-today'
import { replanAhead } from '../../../shared/utils/planner/ahead'
import { dayLoadMinutes, daySessionMinutes } from '../../../shared/utils/workload'
import fullWeeks from '../fixtures/full-weeks.json'

// The student does a topic of a later day today: the rest is planned again (docs/design/08-today-suggestions.md section 4).

/** What the server saves. */
function save(s: ScheduleSnapshot, places: Place[], days: DayLength[]): ScheduleSnapshot {
  const r = planSchedule([
    ...places.map((p) => ({ op: 'update_item' as const, summary: 'x', itemId: p.id, patch: { scheduledDate: p.date, ...(p.status ? { status: p.status } : {}) } })),
    ...days.map((d) => ({ op: 'set_day' as const, summary: 'x', startDate: d.date, endDate: d.date, extraMinutes: d.extraMinutes }))
  ], s, { locale: 'en' })
  if (!r.ok) throw new Error(r.error)
  return { ...r.plan.snapshot, newEngine: true }
}
const topics = (s: ScheduleSnapshot) => s.items.filter((i) => i.kind === 'exam_prep' && i.status === 'pending')
const later = (s: ScheduleSnapshot) => topics(s).filter((i) => i.scheduledDate > s.today).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
const extra = (s: ScheduleSnapshot) => s.overrides.reduce((sum, o) => sum + (o.extraMinutes ?? 0), 0)
const days = (items: StudyItem[]) => Object.fromEntries(items.map((i) => [i.id, i.scheduledDate]))

describe('a topic of a later day is done today', () => {
  /** 54 topics in three weeks, planned by the new engine with longer days. */
  let s: ScheduleSnapshot
  beforeAll(() => {
    const old = { ...(fullWeeks as unknown as ScheduleSnapshot), newEngine: true }
    const r = planSchedule(propose([], old, { rebuild: true }, { locale: 'en' }).options[0]!.changes, old, { locale: 'en' })
    if (!r.ok) throw new Error(r.error)
    s = { ...r.plan.snapshot, newEngine: true }
  })
  const pick = (from: ScheduleSnapshot, topic: StudyItem) => {
    const d = decideHome(from, 'add', [topic.id])
    return { d, after: save(from, d.places, d.ahead?.days ?? []) }
  }

  it('a whole day done ahead does not stay empty, and the later days hold less work above their normal length', () => {
    const tomorrow = later(s)[0]!.scheduledDate
    let now = s
    for (const t of later(s).filter((i) => i.scheduledDate === tomorrow)) {
      now = pick(now, t).after
      now = { ...now, items: now.items.map((i) => (i.id === t.id ? { ...i, status: 'done' as const } : i)) }
    }
    expect(topics(now).some((i) => i.scheduledDate === tomorrow)).toBe(true)
    const above = (x: ScheduleSnapshot) => later(x).map((i) => i.scheduledDate).filter((d, n, all) => all.indexOf(d) === n).reduce((sum, d) => sum + Math.max(0, dayLoadMinutes(d, x) - daySessionMinutes(d, x, 'normal')), 0)
    expect(above(now)).toBeLessThan(above(s))
    expect(extra(now)).toBeLessThanOrEqual(extra(s))
  })

  it('leaves today alone, and every topic keeps a day before its exam that is long enough', () => {
    const topic = later(s)[0]!
    const { after } = pick(s, topic)
    const today = (x: ScheduleSnapshot) => topics(x).filter((i) => i.scheduledDate === x.today).map((i) => i.id).sort()
    expect(today(after)).toEqual([...today(s), topic.id].sort())
    for (const i of later(after)) {
      expect(i.scheduledDate < after.exams.find((e) => e.id === i.examId)!.examDate).toBe(true)
      expect(dayLoadMinutes(i.scheduledDate, after)).toBeLessThanOrEqual(daySessionMinutes(i.scheduledDate, after))
    }
  })

  it('the picked topic does not have to be done today: it can still go back to a later day', () => {
    const topic = later(s)[0]!
    const { after } = pick(s, topic)
    const plain = save(s, [{ id: topic.id, date: s.today }], [])
    expect(easyDay(after).atLeast).toBe(easyDay(plain).atLeast)
    expect(easyDay(after).tooMuch).toBe(easyDay(plain).tooMuch)
    expect(putOff(after, [topic.id]).stays).toEqual([])
  })

  it('the hours of a long day count what is done already', () => {
    const done = { ...s, items: s.items.map((i) => (i.kind === 'exam_prep' && i.scheduledDate === s.today ? { ...i, status: 'done' as const } : i)) }
    const [first, second] = later(done)
    const { after } = pick(done, first!)
    const finished = after.items.filter((i) => i.scheduledDate === after.today && i.status === 'done').reduce((sum, i) => sum + i.estMinutes, 0)
    const { longDay } = pick(after, later(after).find((i) => i.id !== first!.id) ?? second!).d
    expect(longDay).toBeGreaterThanOrEqual(finished + 80)
  })

  it('Undo puts every topic and the length of every day back', () => {
    const { d, after } = pick(s, later(s)[0]!)
    const back = save(after, d.undo!, d.ahead!.undoDays)
    expect(days(topics(back))).toEqual(days(topics(s)))
    expect(extra(back)).toBe(extra(s))
  })

  it('a topic ticked off early does the same', () => {
    const topic = later(s)[0]!
    const r = replanAhead({ ...s, items: s.items.map((i) => (i.id === topic.id ? { ...i, scheduledDate: s.today, status: 'done' as const } : i)) })!
    expect(r.moves.map((m) => m.itemId)).not.toContain(topic.id)
  })

  it('never asks for more extra time without asking, and the old engine only moves the topic', () => {
    // This plan was never agreed to have longer days, and everything again would need them.
    const old = { ...(fullWeeks as unknown as ScheduleSnapshot), newEngine: true }
    for (const from of [old, { ...s, newEngine: false }]) {
      const d = decideHome(from, 'add', [later(from)[0]!.id])
      expect(d.ahead).toBeNull()
      expect(d.places).toHaveLength(1)
    }
  })
})

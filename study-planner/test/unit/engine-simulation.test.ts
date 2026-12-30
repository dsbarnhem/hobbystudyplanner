import { beforeEach, describe, expect, it } from 'vitest'
import type { ProposedChange, ScheduleSnapshot } from '../../shared/types/planner'
import { newlyFullDays } from '../../shared/utils/agenda'
import { planChanges } from '../../shared/utils/changes'
import { addDays } from '../../shared/utils/dates'
import { planSchedule, propose } from '../../shared/utils/engine'
import { overdueExamPrep } from '../../shared/utils/home'
import { spreadOverDays } from '../../shared/utils/reshuffle'
import { TODAY, resetIds, snap } from './helpers'

// Random students living through two weeks: exams, moves, days off, activities, missed days and catching up.
// The checks are written apart from the engine. The same seed always gives the same student.

const SUBJECTS = ['Maths', 'French', 'Biology', 'History', 'Physics']
const run = (changes: ProposedChange[], s: ScheduleSnapshot) => propose(changes, s, {}, { locale: 'en' })
const apply = (changes: ProposedChange[], s: ScheduleSnapshot) => {
  const r = planChanges(changes, s, { maxChanges: 100 })
  if (!r.ok) throw new Error(r.error)
  return r.snapshot
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Step { at: string; before: ScheduleSnapshot; changes: ProposedChange[]; result: ReturnType<typeof run> }

function live(seed: number): Step[] {
  const r = random(seed)
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
  const steps: Step[] = []
  let nextId = 100
  let s = snap({ overrides: r() < 0.3 ? [{ date: addDays(TODAY, int(2, 9)), dayType: 'rest', session: 'normal' }] : [] })
  const request = (body: Record<string, unknown>[]) => {
    const changes = body.map((c) => ({ summary: '', ...c })) as ProposedChange[]
    const result = run(changes, s)
    steps.push({ at: `seed ${seed}, ${s.today}, ${changes[0]!.op}`, before: s, changes, result })
    if (!result.options.length) return
    // What the database does: new rows get their own id.
    const after = apply(result.options[0]!.changes, s)
    const exams = new Map(after.exams.map((e) => [e.id, e.id < 0 ? nextId++ : e.id]))
    s = {
      ...after,
      exams: after.exams.map((e) => ({ ...e, id: exams.get(e.id)! })),
      items: after.items.map((i) => ({ ...i, id: i.id < 0 ? nextId++ : i.id, examId: i.examId == null ? null : (exams.get(i.examId) ?? null) }))
    }
  }
  for (let k = int(1, 5); k > 0; k--) {
    request([{ op: 'add_exam', exam: { subject: SUBJECTS[k - 1], title: 'Test', examDate: addDays(TODAY, int(3, 21)), topics: Array.from({ length: int(2, 7) }, (_, n) => `Topic ${n + 1}`) } }])
  }
  for (let day = 0; day < 10; day++) {
    const exam = s.exams.filter((e) => e.examDate > s.today)[0]
    const date = addDays(s.today, int(0, 8))
    const what = int(0, 5)
    if (what === 0 && exam) request([{ op: 'update_exam', examId: exam.id, patch: { examDate: addDays(s.today, int(1, 20)) } }])
    if (what === 1) request([{ op: 'set_day', startDate: date, endDate: date, dayType: 'rest' }])
    if (what === 2) request([{ op: 'add_commitment', commitment: { name: 'Sport', minutes: 90, weekday: int(0, 6), date: null } }])
    const doesWork = r() < 0.6
    s = { ...s, items: s.items.map((i) => (doesWork && i.scheduledDate === s.today && i.status === 'pending' ? { ...i, status: 'done' } : i)) }
    s = { ...s, today: addDays(s.today, 1) }
    const missed = spreadOverDays(overdueExamPrep(s), s).slice(0, 20)
    if (missed.length && r() < 0.6) request(missed.map((i) => ({ op: 'update_item', itemId: i.id, patch: { scheduledDate: i.scheduledDate, status: 'pending' } })))
  }
  return steps
}

const steps = Array.from({ length: 25 }, (_, seed) => live(seed)).flat()

describe('simulated students', () => {
  it('covers plenty of requests', () => expect(steps.length).toBeGreaterThan(150))

  it('offers 1 to 3 options with the recommended one first, or says why not', () => {
    for (const { at, result } of steps) {
      if (result.status === 'BLOCKED') expect(result.blocked?.reason, at).toBeDefined()
      else expect(result.options.map((o) => o.recommended), at).toEqual([true, false, false].slice(0, Math.max(1, result.options.length)))
    }
  })

  it('every option can be saved, keeps finished work and loses nothing', () => {
    for (const { at, before, result } of steps) {
      for (const o of result.options) {
        expect(planSchedule(o.changes, before).ok, at).toBe(true)
        const after = new Map(apply(o.changes, before).items.map((i) => [i.id, i]))
        for (const i of before.items) {
          const now = after.get(i.id)
          expect(now, at).toBeDefined()
          if (i.status === 'done') expect(now, at).toEqual(i)
          if (i.status === 'pending' && now!.status === 'spillover') expect(o.warnings.map((w) => w.code), at).toContain('doesnt_fit')
        }
      }
    }
  })

  it('never plans in the past, on or after the exam, or a moved topic on a rest day; revision is on the day before', () => {
    for (const { at, before, result } of steps) {
      const was = new Map(before.items.map((i) => [i.id, i.scheduledDate]))
      for (const o of result.options) {
        const after = apply(o.changes, before)
        for (const i of after.items) {
          if (i.status !== 'pending' || was.get(i.id) === i.scheduledDate) continue
          const examDate = after.exams.find((e) => e.id === i.examId)!.examDate
          expect(i.scheduledDate >= before.today && i.scheduledDate < examDate, at).toBe(true)
          expect(after.overrides.find((d) => d.date === i.scheduledDate)?.dayType, at).not.toBe('rest')
          if (i.kind === 'revision') expect(i.scheduledDate, at).toBe(addDays(examDate, -1))
        }
      }
    }
  })

  it('an option that makes a day too full always says so', () => {
    for (const { at, before, result } of steps) {
      for (const o of result.options) {
        if (newlyFullDays(before, apply(o.changes, before)).length) expect(o.warnings.map((w) => w.code), at).toEqual(expect.arrayContaining([expect.stringMatching(/day_too_full|doesnt_fit/)]))
      }
    }
  })
})

describe('a topic that is called "Review ..." or "Herhaling ..."', () => {
  beforeEach(resetIds)
  it('is a normal topic, and the exam still gets its revision on the day before', () => {
    const add = { op: 'add_exam', summary: '', exam: { subject: 'Maths', title: 'Test', examDate: '2026-12-24', topics: ['Fractions', 'Review chapter 3', 'Herhaling H4'] } } as ProposedChange
    const after = apply(run([add], snap()).options[0]!.changes, snap())
    expect(after.items.filter((i) => i.kind === 'revision').map((i) => i.scheduledDate)).toEqual(['2026-12-23'])
  })
})

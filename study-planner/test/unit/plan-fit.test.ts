import { beforeEach, describe, expect, it } from 'vitest'
import { studentReport } from '../../server/utils/student-report'
import { scheduleSummaryText } from '../../server/agent/context'
import { executeTool } from '../../server/agent/tools'
import type { ScheduleSnapshot } from '../../shared/types/planner'
import { propose } from '../../shared/utils/engine'
import { planToday } from '../../shared/utils/engine-today'
import { planFit } from '../../shared/utils/plan-fit'
import { dayOverride, exam, item, resetIds, snap } from './helpers'

// Monday 14 December 2026. A school day has room for one topic.
const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17'
/** Maths on Thursday with n topics, not planned yet. */
const maths = (n: number, p: Partial<ScheduleSnapshot> = {}) =>
  snap({ newEngine: true, exams: [exam({ examDate: THU })], items: Array.from({ length: n }, (_, i) => item({ kind: 'exam_prep', examId: 1, topicOrSection: `T${i}`, status: 'spillover' })), ...p })
const level = (s: ScheduleSnapshot) => planFit(s)!.exams[0]?.level
const profile = { name: 'Sam', schoolYear: '3 havo', locale: 'en' as const, subjects: ['Maths'], notes: '' }

beforeEach(resetIds)

describe('planFit', () => {
  it('is only for the new engine', () => {
    expect(planFit({ ...maths(2), newEngine: false })).toBeNull()
  })

  it('goes from on time to does not fit', () => {
    expect(level(maths(1, { exams: [exam({ examDate: '2027-01-08' })] }))).toBe(1)
    expect(level(maths(1))).toBe(2)
    expect(level(maths(4))).toBe(4)
    expect(level(maths(30))).toBe(5)
    expect(planFit(maths(0))!.exams).toEqual([])
  })

  it('says how many topics to leave out, and that is enough', () => {
    const s = maths(5)
    const { leaveOut, exams, longerDays } = planFit(s)!
    expect(leaveOut).toBeGreaterThan(0)
    expect(exams[0]).toMatchObject({ open: 5, noRoom: leaveOut, noRoomLongest: 0 })
    expect(longerDays.length).toBeGreaterThan(0)
    const less = { ...s, items: s.items.slice(leaveOut) }
    expect(planFit(less)).toMatchObject({ leaveOut: 0, longerDays: [] })
    expect(level({ ...s, items: s.items.slice(leaveOut - 1) })).toBe(4)
  })

  it('counts the days of more than 4 hours of this month only', () => {
    const long = { dayType: 'weekend' as const, extraMinutes: 100 }
    const s = maths(1, { overrides: [dayOverride({ date: '2026-12-12', ...long }), dayOverride({ date: '2026-11-28', ...long }), dayOverride({ date: '2026-12-13', dayType: 'weekend', extraMinutes: 40 })] })
    expect(planFit(s)!.exceptionsThisMonth).toEqual(['2026-12-12'])
  })

  it('has the same minimum for today as easy home', () => {
    const s = maths(3)
    s.items = s.items.map((i, n) => ({ ...i, status: 'pending', scheduledDate: [MON, TUE, WED][n]! }))
    const today = planToday(s)
    expect(planFit(s)).toMatchObject({ minimumToday: today.musts.length + today.atLeast, onlyToday: today.musts })
  })
})

describe('who uses it', () => {
  it('admin and Levi get the same verdict', () => {
    for (const [n, risk, words] of [[1, 'ok', 'urgency 2 of 5'], [4, 'tight', 'fits only with longer days'], [30, 'at_risk', 'does NOT fit']] as const) {
      const report = studentReport(maths(n))
      expect(report.exams[0]!.risk).toBe(risk)
      expect(report.fit!.exams).toHaveLength(1)
      expect(scheduleSummaryText(maths(n))).toContain(words)
    }
  })

  it('leaving out the topics the student picked makes the rest fit', () => {
    const s = maths(5)
    const n = planFit(s)!.leaveOut
    const changes = [...s.items.slice(0, n).map((i) => ({ op: 'delete_item', item_id: i.id })), { op: 'catch_up' }]
    const said = 'Which ones do you already know best? Then we leave them out.\nT0 and T1 and T2'
    const r = executeTool('propose', { changes }, { snapshot: s, profile, studentSaid: said })
    expect(r.ok).toBe(true)
    expect(r.result).toMatchObject({ still_to_leave_out: 0 })
    const one = executeTool('propose', { changes: changes.slice(0, 1) }, { snapshot: s, profile, studentSaid: said })
    expect(one.result).toMatchObject({ still_to_leave_out: n - 1 })
    const [best] = propose(r.proposal!.proposedChanges!, s, {}, { locale: 'en' }).options
    expect(best!.impact.longerDays).toBeUndefined()
    expect(best!.warnings.map((w) => w.code)).not.toContain('doesnt_fit')
  })

  it('without talk about leaving out, nothing is removed', () => {
    const s = maths(5)
    const r = executeTool('propose', { changes: [{ op: 'delete_item', item_id: s.items[0]!.id }] }, { snapshot: s, profile, studentSaid: 'I am tired today' })
    expect(r.ok).toBe(false)
  })
})

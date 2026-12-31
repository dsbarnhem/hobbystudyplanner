import { describe, expect, it } from 'vitest'
import type { CalendarDayOverride, ProposedChange } from '../../shared/types/planner'
import { planChanges } from '../../shared/utils/changes'
import { dayBudgetMinutes, daySessionMinutes } from '../../shared/utils/workload'
import { dayOverride, snap, TODAY } from './helpers'

const day = (p: Partial<CalendarDayOverride>) => snap({ overrides: [dayOverride({ date: TODAY, ...p })] })

describe('extra minutes in the old engine', () => {
  it('come on top of the normal length', () => {
    expect(daySessionMinutes(TODAY, day({ extraMinutes: 40 }))).toBe(170)
    expect(daySessionMinutes(TODAY, day({ extraMinutes: 40 }), 'normal')).toBe(130)
    expect(daySessionMinutes(TODAY, day({ extraMinutes: 40, dayType: 'rest' }))).toBe(0)
  })

  it('a longer session never makes the day shorter, and does not add up', () => {
    expect(daySessionMinutes(TODAY, day({ extraMinutes: 190, session: 'extended' }))).toBe(320)
    expect(daySessionMinutes(TODAY, day({ extraMinutes: 190 }), 'max')).toBe(320)
    expect(daySessionMinutes(TODAY, day({ extraMinutes: 40, session: 'max' }))).toBe(240)
  })

  it('sports still take their time', () => {
    const s = { ...day({ extraMinutes: 40 }), commitments: [{ id: 1, name: 'Hockey', minutes: 60, weekday: 1, date: null }] }
    expect(dayBudgetMinutes(TODAY, s)).toBe(110)
  })
})

describe('changing a day', () => {
  const both = { extraMinutes: 40, noHomework: true }
  const after = (p: Partial<ProposedChange>) => {
    const r = planChanges([{ op: 'set_day', summary: '', startDate: TODAY, endDate: TODAY, ...p } as ProposedChange], day(both))
    if (!r.ok) throw new Error(r.error)
    return r.snapshot.overrides[0]!
  }

  it('keeps both when something else changes', () => {
    expect(after({ remark: 'Party' })).toMatchObject({ ...both, remark: 'Party' })
    expect(after({ session: 'max' })).toMatchObject({ ...both, session: 'max' })
  })

  it('a rest day or back to normal ends the extra minutes', () => {
    expect(after({ dayType: 'rest' }).extraMinutes).toBeUndefined()
    expect(after({ session: 'normal' }).extraMinutes).toBeUndefined()
  })

  it('no homework is saved on its own', () => {
    const r = planChanges([{ op: 'set_day', summary: '', startDate: TODAY, endDate: TODAY, noHomework: true }], snap())
    expect(r.ok && r.snapshot.overrides).toEqual([{ date: TODAY, dayType: 'school', session: 'normal', noHomework: true }])
    expect(r.ok && r.steps).toMatchObject([{ kind: 'set_day', noHomework: true }])
  })
})

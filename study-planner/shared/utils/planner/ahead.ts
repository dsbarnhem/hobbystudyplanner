import type { IsoDate, ItemMove, ScheduleSnapshot } from '../../types/planner'
import { planChanges } from '../changes'
import { MAX_SCHEDULE_CHANGES } from '../plan-options'
import { daySessionMinutes, resolveSettings } from '../workload'
import { answer } from './propose'

// The student is ahead: a topic of a later day is done today. That leaves a gap, so everything after today is planned
// again. Nobody is asked, so the new plan may never ask more of the student than the old one did.

/** The extra minutes of a day, on top of its normal length. */
export interface DayLength { date: IsoDate; extraMinutes: number }

export interface Replan {
  moves: ItemMove[]
  /** Every day that gets another length, and how long it was. */
  days: DayLength[]
  undo: ItemMove[]
  undoDays: DayLength[]
}

/** `s`: the plan with the topic on today already. Null: the rest stays as it is. */
export function replanAhead(s: ScheduleSnapshot): Replan | null {
  if (!s.newEngine) return null
  // Longer days are chosen again too: they may not be needed any more.
  const normal = { ...s, overrides: s.overrides.map((o) => (o.date > s.today && o.extraMinutes ? { ...o, extraMinutes: 0 } : o)) }
  const r = answer([], normal, {}, { locale: 'en' }, 'ahead')
  const best = r.ok && r.options.find((o) => !o.parked && !o.full)
  if (!best) return null
  const { changes } = best.option
  const plan = changes.length ? planChanges(changes, normal, { locale: 'en', maxChanges: MAX_SCHEDULE_CHANGES }) : { ok: true as const, snapshot: normal }
  if (!plan.ok) return null

  const extra = (x: ScheduleSnapshot, date: IsoDate) => x.overrides.find((o) => o.date === date)?.extraMinutes ?? 0
  const dates = [...new Set([...s.overrides, ...plan.snapshot.overrides].map((o) => o.date))].filter((d) => d > s.today).sort()
  const total = (x: ScheduleSnapshot) => dates.reduce((sum, d) => sum + extra(x, d), 0)
  const { maxSessionMinutes } = resolveSettings(s.settings)
  const exceptions = (x: ScheduleSnapshot) => dates.filter((d) => daySessionMinutes(d, x) > maxSessionMinutes).length
  if (total(plan.snapshot) > total(s) || exceptions(plan.snapshot) > exceptions(s)) return null

  const was = new Map(s.items.map((i) => [i.id, i.scheduledDate]))
  const moved = plan.snapshot.items.filter((i) => was.get(i.id) !== i.scheduledDate)
  // The topic may still not get done today. The extra time that is not needed any more stays, so it can go back to a later day.
  let spare = total(s) - total(plan.snapshot)
  const length = new Map(dates.map((d) => {
    const kept = Math.min(spare, Math.max(0, extra(s, d) - extra(plan.snapshot, d)))
    spare -= kept
    return [d, extra(plan.snapshot, d) + kept]
  }))
  const changed = dates.filter((d) => extra(s, d) !== length.get(d))
  if (!moved.length && !changed.length) return null
  return {
    moves: moved.map((i) => ({ itemId: i.id, newDate: i.scheduledDate, newStatus: 'pending' })),
    days: changed.map((date) => ({ date, extraMinutes: length.get(date)! })),
    undo: moved.map((i) => ({ itemId: i.id, newDate: was.get(i.id)!, newStatus: 'pending' })),
    undoDays: changed.map((date) => ({ date, extraMinutes: extra(s, date) }))
  }
}

import type { IsoDate, ScheduleSnapshot } from '../types/planner'
import { planToday } from './engine-today'
import { calculate, type Level } from './planner'
import { fromSnapshot } from './planner/from-snapshot'
import { daySessionMinutes, resolveSettings } from './workload'

// Does everything still fit, and how urgent is it (docs/design/09-engine-rules.md, calculation 6)? The same facts for Levi and
// the admin, so nobody else works them out. Only for students on the new engine.

export interface ExamFit {
  examId: number
  /** Topics that still have to be done, before the test. */
  open: number
  /** Of its most urgent topic: 1 on time, 2 soon, 3 today, 4 only with longer days, 5 does not fit. */
  level: Level
  /** Do one of its topics on this day at the latest. Null when it does not fit anyway, or when there is no such day. */
  lastSafeDay: IsoDate | null
  /** Topics without a place in normal study time. */
  noRoom: number
  /** Topics without a place even with longer days. */
  noRoomLongest: number
}

export interface PlanFit {
  /** Nearest first, only exams with open topics. */
  exams: ExamFit[]
  /** How many topics have to be left out when the student wants no longer days. */
  leaveOut: number
  /** With these longer days as much as possible fits. `total` = study minutes of that day. */
  longerDays: { date: IsoDate; total: number; exception: boolean }[]
  /** Days of more than 4 hours in this calendar month that the student said yes to. */
  exceptionsThisMonth: IsoDate[]
  /** Exam topics that have to be done today, and the ones that can be done on no other day. Same as easy home. */
  minimumToday: number
  onlyToday: number[]
}

const known = new WeakMap<ScheduleSnapshot, PlanFit>()

export function planFit(s: ScheduleSnapshot): PlanFit | null {
  if (!s.newEngine) return null
  const before = known.get(s)
  if (before) return before
  const plan = calculate(fromSnapshot(s), 'keep')
  const longest = resolveSettings(s.settings).maxSessionMinutes
  const today = planToday(s)
  const examOf = new Map(s.items.map((i) => [i.id, i.examId]))
  const exams = [...s.exams].sort((a, b) => a.examDate.localeCompare(b.examDate) || a.id - b.id).flatMap((e): ExamFit[] => {
    const topics = plan.topics.filter((t) => examOf.get(t.id) === e.id)
    if (!topics.length) return []
    return [{
      examId: e.id,
      open: topics.length,
      level: Math.max(...topics.map((t) => t.level)) as Level,
      lastSafeDay: topics.map((t) => t.lastSafeDay).filter((d) => d !== null).sort()[0] ?? null,
      noRoom: topics.filter((t) => !t.date).length,
      noRoomLongest: topics.filter((t) => !plan.withExtraTime[t.id]).length
    }]
  })
  const fit: PlanFit = {
    exams,
    leaveOut: plan.topics.filter((t) => !t.date).length,
    longerDays: plan.extraTime.map((d) => ({ date: d.date, total: d.total, exception: d.total > longest })),
    exceptionsThisMonth: s.overrides.map((o) => o.date).filter((d) => d.slice(0, 7) === s.today.slice(0, 7) && daySessionMinutes(d, s) > longest).sort(),
    minimumToday: today.musts.length + today.atLeast,
    onlyToday: today.musts
  }
  known.set(s, fit)
  return fit
}

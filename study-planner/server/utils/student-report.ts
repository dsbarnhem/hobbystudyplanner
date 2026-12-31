import type { IsoDate, ScheduleSnapshot, StudyItem } from '#shared/types/planner'
import { addDays, weekday } from '#shared/utils/dates'
import { examInsights, type ExamInsight } from '#shared/utils/insights'
import { planFit, type PlanFit } from '#shared/utils/plan-fit'
import { itemsOn, overdueItems } from '#shared/utils/rules'
import { computeStreak } from '#shared/utils/streak'

/** How a student is doing, for the admin. Pure and only from the agenda; the notes stay out. */

const WEEKS = 4
const DAYS_AHEAD = 7

export type ReportTask = Pick<StudyItem, 'id' | 'scheduledDate' | 'subject' | 'kind' | 'topicOrSection' | 'status'>
/** `date` is the Monday. Up to and including today. Vocab is apart: it comes by itself every day and would hide the rest. */
export interface ReportWeek { from: IsoDate; total: number; done: number; vocabTotal: number; vocabDone: number }

export interface StudentReport {
  streak: number
  today: { total: number; done: number }
  exams: ExamInsight[]
  /** Null for a student on the old engine. */
  fit: PlanFit | null
  overdue: ReportTask[]
  /** Oldest first, the last one is this week so far. */
  weeks: ReportWeek[]
}

const task = ({ id, scheduledDate, subject, kind, topicOrSection, status }: StudyItem): ReportTask => ({ id, scheduledDate, subject, kind, topicOrSection, status })
const done = (items: StudyItem[]) => items.filter((i) => i.status === 'done').length

export function studentReport(s: ScheduleSnapshot): StudentReport {
  const monday = addDays(s.today, -((weekday(s.today) + 6) % 7))
  const now = itemsOn(s.today, s.items)
  return {
    streak: computeStreak(s.items, s.today, s.overrides),
    today: { total: now.length, done: done(now) },
    exams: examInsights(s),
    fit: planFit(s),
    overdue: overdueItems(s).map(task),
    weeks: Array.from({ length: WEEKS }, (_, n) => {
      const from = addDays(monday, (n - WEEKS + 1) * 7)
      const items = s.items.filter((i) => i.scheduledDate >= from && i.scheduledDate < addDays(from, 7) && i.scheduledDate <= s.today)
      const vocab = items.filter((i) => i.kind === 'vocab')
      const study = items.filter((i) => i.kind !== 'vocab')
      return { from, total: study.length, done: done(study), vocabTotal: vocab.length, vocabDone: done(vocab) }
    })
  }
}

export interface StudentDetail extends StudentReport {
  /** The tasks behind each upcoming exam, by exam id. */
  examTasks: Record<number, ReportTask[]>
  ahead: ReportTask[]
}

export function studentDetail(s: ScheduleSnapshot): StudentDetail {
  const report = studentReport(s)
  return {
    ...report,
    examTasks: Object.fromEntries(report.exams.map((e) => [e.id, s.items.filter((i) => i.examId === e.id).map(task)])),
    ahead: s.items.filter((i) => i.scheduledDate >= s.today && i.scheduledDate < addDays(s.today, DAYS_AHEAD)).map(task)
  }
}

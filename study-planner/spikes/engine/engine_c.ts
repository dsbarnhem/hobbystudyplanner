// SPIKE, engine C: the engine the app uses now, called the way the app does it: exams are added one by one
// (planWithRevision, the exam screen), and a change goes through `propose`. Nothing is copied or changed.
import type { ProposedChange, ScheduleSnapshot, StudyItem } from '../../shared/types/planner'
import { weekday } from '../../shared/utils/dates'
import { propose } from '../../shared/utils/engine'
import { planWithRevision } from '../../shared/utils/exam-plan'
import { findOptions } from '../../shared/utils/replan'
import { isRevisionName } from '../../shared/utils/workload'
import type { Ctx } from './engine'

export interface PlanC { snapshot: ScheduleSnapshot; dates: Map<number, number>; ms: number }

/** `homework` false = as it is today: the engine doesn't know the homework that is still to come. */
function start(ctx: Ctx, homework: boolean): ScheduleSnapshot {
  const { input, days } = ctx
  let id = 1_000_000
  const task = (date: string, kind: StudyItem['kind'], subject: string, estMinutes: number): StudyItem =>
    ({ id: id++, scheduledDate: date, subject, kind, topicOrSection: subject, status: 'pending', examId: null, notes: '', estMinutes, ...(kind === 'vocab' ? { language: subject } : {}) })
  return {
    today: input.today,
    overrides: days.map((d) => ({ date: d.date, dayType: d.type, session: 'normal' })),
    exams: [],
    items: days.flatMap((d) => [
      ...(homework && d.homework ? [task(d.date, 'homework', 'Homework', d.homework)] : []),
      ...(d.vocab ? [task(d.date, 'vocab', 'Vocab', d.vocab)] : [])
    ]),
    commitments: days.flatMap((d, i) => (d.sports + d.done ? [{ id: i + 1, name: 'Sports', minutes: d.sports + d.done, weekday: null, date: d.date }] : [])),
    rules: (input.rules ?? []).flatMap((r) => days.filter((d) => (r.date === undefined || r.date === d.date) && (r.weekday === undefined || r.weekday === weekday(d.date)))
      .map((d) => ({ action: r.action, condition: `task.subject == "${r.subject}" and day.date == "${d.date}"`, remark: 'rule' }))).map((r, i) => ({ id: i + 1, ...r }))
  }
}

const datesOf = (ctx: Ctx, s: ScheduleSnapshot) => {
  const index = new Map(ctx.days.map((d, i) => [d.date, i]))
  const topics = new Set(ctx.topics.map((t) => t.id))
  return new Map(s.items.flatMap((i): [number, number][] => (topics.has(i.id) && i.status === 'pending' && index.has(i.scheduledDate) ? [[i.id, index.get(i.scheduledDate)!]] : [])))
}

export function engineC(ctx: Ctx, options: { homework: boolean; rebalance: boolean }): PlanC {
  const begin = performance.now()
  let s = start(ctx, options.homework)
  let id = 2_000_000
  for (const exam of [...ctx.input.exams].filter((e) => e.date > ctx.input.today).sort((a, b) => a.date.localeCompare(b.date))) {
    const topics = ctx.topics.filter((t) => t.examId === exam.id).sort((a, b) => a.order - b.order)
    const draft = planWithRevision(topics.map((t) => ({ name: `#${t.id}`, estMinutes: t.minutes })), { subject: exam.subject, title: exam.subject, examDate: exam.date }, s, 'en')
    const moved = new Map((draft.displaced ?? []).map((m) => [m.itemId, m.toDate]))
    const items = s.items.map((i) => (!moved.has(i.id) ? i : moved.get(i.id) ? { ...i, scheduledDate: moved.get(i.id)! } : { ...i, status: 'spillover' as const }))
    for (const d of draft.items) {
      if (!d.scheduledDate) continue
      const revision = isRevisionName(d.topicOrSection)
      items.push({ id: revision ? id++ : Number(d.topicOrSection.slice(1)), scheduledDate: d.scheduledDate, subject: exam.subject, kind: revision ? 'revision' : 'exam_prep', topicOrSection: d.topicOrSection, status: 'pending', examId: exam.id, notes: '', estMinutes: d.estMinutes ?? (revision ? 80 : 40) })
    }
    s = { ...s, exams: [...s.exams, { id: exam.id, subject: exam.subject, title: exam.subject, examDate: exam.date, color: '#fff' }], items }
  }
  if (options.rebalance) {
    const best = findOptions(s).options[0]
    if (best) {
      const moves = new Map(best.moves.map((m) => [m.itemId, m]))
      s = { ...s, items: s.items.map((i) => { const m = moves.get(i.id); return !m ? i : m.newDate ? { ...i, scheduledDate: m.newDate } : { ...i, status: 'spillover' as const } }) }
    }
  }
  return { snapshot: s, dates: datesOf(ctx, s), ms: performance.now() - begin }
}

/** Sports get in the way: take the option the app recommends. Null = the app has no answer. */
export function sportsC(ctx: Ctx, plan: PlanC, date: string, minutes: number): Map<number, number> | null {
  const change: ProposedChange = { op: 'add_commitment', summary: '', commitment: { name: 'Match', minutes, weekday: null, date } }
  const option = propose([change], plan.snapshot, {}, { locale: 'en' }).options[0]
  if (!option) return null
  const patch = new Map(option.changes.flatMap((c) => (c.op === 'update_item' ? [[c.itemId, c.patch] as const] : [])))
  return datesOf(ctx, { ...plan.snapshot, items: plan.snapshot.items.map((i) => ({ ...i, ...(patch.get(i.id) ?? {}) }) as StudyItem) })
}

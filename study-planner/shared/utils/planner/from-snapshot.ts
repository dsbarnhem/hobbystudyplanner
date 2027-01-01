import type { Exam, IsoDate, ScheduleSnapshot, StudyItem } from '../../types/planner'
import { breaksNeverRule } from '../agenda'
import { buildContext, matchRules, type RuleAction, type RuleContext } from '../agenda-rules'
import { addDays } from '../dates'
import { defaultTasks } from '../default-tasks'
import { effectiveDayType, examById, SEARCH_HORIZON_DAYS } from '../rules'
import { dayCommitmentsMinutes, daySessionMinutes, isVocabSession, resolveSettings } from '../workload'
import type { Input, PlannerHomework, PlannerTopic, Wish } from './types'

// The only place that knows both the app's data and the planner's input.

/** An exam topic the planner may give a day, also when it is done or parked. */
export function isTopic(i: StudyItem, s: ScheduleSnapshot): boolean {
  return i.kind === 'exam_prep' && !isVocabSession(i) && !!examById(i.examId, s.exams)
}

/** The order the student typed them in. Topics that are not saved yet count down: -1, -2, ... */
const inStudyOrder = (a: StudyItem, b: StudyItem) => Number(a.id < 0) - Number(b.id < 0) || Math.abs(a.id) - Math.abs(b.id)

/** Look for a limit up to this far above the longest day. */
const SEARCH_ABOVE = 80

const isBeforeExam = (i: StudyItem, exam: Exam | undefined) => !!exam && i.scheduledDate === addDays(exam.examDate, -1)
const add = (to: Record<IsoDate, number>, date: IsoDate, minutes: number) => { to[date] = (to[date] ?? 0) + minutes }

export function fromSnapshot(s: ScheduleSnapshot): Input {
  const settings = resolveSettings(s.settings)
  const last = s.exams.map((e) => e.examDate).reduce((a, b) => (a > b ? a : b), s.today)
  const topics = s.items.filter((i) => isTopic(i, s)).sort(inStudyOrder)
  const counted = s.items.filter((i) => i.status !== 'spillover')

  const dayTypes: Input['dayTypes'] = {}
  for (let d = addDays(s.today, -SEARCH_HORIZON_DAYS); d <= addDays(last, SEARCH_HORIZON_DAYS); d = addDays(d, 1)) dayTypes[d] = effectiveDayType(d, s.overrides)

  const busy: Record<IsoDate, number> = {}
  const vocab: Record<IsoDate, number> = {}
  for (let d = s.today; d <= last; d = addDays(d, 1)) {
    add(busy, d, dayCommitmentsMinutes(d, s))
    vocab[d] = 0
  }
  for (const i of [...counted.filter((x) => x.kind === 'vocab'), ...defaultTasks(s).map((t) => ({ ...t, scheduledDate: t.date }))]) add(vocab, i.scheduledDate, i.estMinutes)
  // Whatever is on a day and is no topic, homework, vocab or revision on its own day still takes time.
  for (const i of counted) {
    if (i.kind === 'homework' || i.kind === 'vocab' || isTopic(i, s)) continue
    if (i.kind === 'revision' && isBeforeExam(i, examById(i.examId, s.exams))) continue
    add(busy, i.scheduledDate, i.estMinutes)
  }

  const longerDays: Record<IsoDate, number> = {}
  for (const o of s.overrides) {
    const more = daySessionMinutes(o.date, s) - daySessionMinutes(o.date, s, 'normal')
    if (more > 0) longerDays[o.date] = more
  }

  const names = new Map<string, string>()
  const subjectOf = (subject: string) => {
    const key = subject.trim().toLowerCase()
    return names.get(key) ?? names.set(key, subject.trim()).get(key)!
  }
  const { wishes, limits } = studentRules(s, topics.filter((i) => i.status !== 'done'))
  return {
    today: s.today,
    exams: s.exams.map((e) => {
      const revision = counted.find((i) => i.kind === 'revision' && i.examId === e.id && isBeforeExam(i, e))
      return { id: e.id, subject: subjectOf(e.subject), date: e.examDate, ...(revision ? { revision: revision.estMinutes } : {}) }
    }),
    topics: topics.map((i): PlannerTopic => ({
      id: i.id, examId: i.examId!, name: i.topicOrSection, minutes: i.estMinutes,
      // A topic finished before its day was moved to the day it was done.
      ...(i.status === 'done' ? { doneOn: i.scheduledDate } : { date: i.status === 'pending' ? i.scheduledDate : null }),
      ...(wishes.has(i.id) ? { wishes: wishes.get(i.id) } : {})
    })),
    dayTypes,
    busy,
    homework: homeworkPerSchoolDay(s, dayTypes, settings.homeworkMinutes),
    vocab,
    noHomework: s.overrides.filter((o) => o.noHomework).map((o) => o.date),
    limits,
    longerDays,
    numbers: {
      school: settings.schoolSessionMinutes, free: settings.weekendSessionMinutes, beforeExam: settings.revisionDayMinutes, longest: settings.maxSessionMinutes,
      topic: settings.topicMinutes, homework: settings.homeworkMinutes, revision: settings.revisionMinutes, vocab: settings.vocabMinutes
    }
  }
}

/**
 * All homework of one school day together. Tasks nobody gave a time share one block, so three small ones are not three blocks.
 * Parked homework takes no time any more, but it was given, so nothing is reserved for that day.
 */
function homeworkPerSchoolDay(s: ScheduleSnapshot, dayTypes: NonNullable<Input['dayTypes']>, block: number): PlannerHomework[] {
  const given = (date: IsoDate) => {
    let d = date
    while (dayTypes[d] && dayTypes[d] !== 'school') d = addDays(d, -1)
    return dayTypes[d] ? d : date
  }
  const from = given(s.today)
  const groups = Map.groupBy(s.items.filter((i) => i.kind === 'homework' && i.scheduledDate >= from), (i) => given(i.scheduledDate))
  return [...groups].flatMap(([day, items]) => {
    const open = items.filter((i) => i.status === 'pending')
    const active = items.filter((i) => i.status !== 'spillover')
    if (!active.length) return [{ given: day, date: day, minutes: 0 }]
    const known = active.filter((i) => i.estMinutes !== block)
    const out = known.map((i): PlannerHomework => ({ given: day, date: i.scheduledDate, minutes: i.estMinutes, done: i.status === 'done' }))
    const rest = block - known.reduce((sum, i) => sum + i.estMinutes, 0)
    const standard = active.filter((i) => i.estMinutes === block)
    if (!standard.length || rest <= 0) return out
    // The block is on the first day where something is still open.
    const date = (open.some((i) => i.estMinutes === block) ? open.filter((i) => i.estMinutes === block) : standard).map((i) => i.scheduledDate).sort()[0]!
    return [...out, { given: day, date, minutes: rest, done: !open.length }]
  })
}

/**
 * The student's own rules, checked by the app's rule code. "No Spanish on Wednesday" becomes a wish per topic.
 * "At most 60 minutes on Wednesday" becomes a limit, when it counts for every topic that could be there.
 * Rules about the other tasks on a day can't be known before planning: see `brokenRules`.
 */
function studentRules(s: ScheduleSnapshot, topics: StudyItem[]): { wishes: Map<number, Record<IsoDate, Wish>>; limits: Record<IsoDate, number> } {
  const wishes = new Map<number, Record<IsoDate, Wish>>()
  const limits: Record<IsoDate, number> = {}
  const rules = s.rules ?? []
  if (!rules.length || !topics.length) return { wishes, limits }

  const uses = (name: string) => rules.some((r) => r.condition.includes(name))
  const own = new Set(topics.map((i) => i.id))
  const others = { ...s, items: s.items.filter((i) => !own.has(i.id)) }
  const most = resolveSettings(s.settings).maxSessionMinutes + SEARCH_ABOVE
  const actionOf = (ctx: RuleContext): RuleAction | undefined => {
    const hit = matchRules(ctx, rules)
    return (['never', 'avoid', 'prefer'] as const).find((a) => hit[a].length)
  }
  const perDay = new Map<IsoDate, number[]>()
  for (const group of Map.groupBy(topics, (i) => [i.examId, i.subject, i.estMinutes, uses('task.topic') ? i.topicOrSection : '', uses('task.date') ? i.scheduledDate : ''].join('|')).values()) {
    const i = group[0]!
    const wish: Record<IsoDate, Wish> = {}
    const exam = examById(i.examId, s.exams)!
    for (let d = s.today; d < exam.examDate; d = addDays(d, 1)) {
      const ctx = buildContext({ id: i.id, subject: i.subject, topic: i.topicOrSection, kind: i.kind, minutes: i.estMinutes, date: i.scheduledDate, examId: i.examId }, d, others)
      const at = (minutes: number) => actionOf({ ...ctx, day: { ...ctx.day, minutes } })
      const never = (minutes: number) => at(minutes) === 'never'
      const action = at(i.estMinutes)
      if (action) wish[d] = action
      if (action === 'never') continue
      let limit = Infinity
      if (uses('day.minutes')) for (let m = i.estMinutes + 10; m <= most && limit === Infinity; m += 10) if (never(m)) limit = m - 10
      perDay.set(d, [...(perDay.get(d) ?? []), limit])
    }
    if (Object.keys(wish).length) for (const t of group) wishes.set(t.id, wish)
  }
  for (const [date, all] of perDay) if (all.every(Number.isFinite)) limits[date] = Math.max(...all)
  return { wishes, limits }
}
/** Topics that would break a `never` rule of the student on their new day. `dates` as in `Plan.withExtraTime`. */
export function brokenRules(s: ScheduleSnapshot, dates: Record<number, IsoDate | null>): number[] {
  const after = { ...s, items: s.items.map((i) => (dates[i.id] ? { ...i, scheduledDate: dates[i.id]!, status: 'pending' as const } : i)) }
  return after.items.filter((i) => dates[i.id] && breaksNeverRule(i, after)).map((i) => i.id)
}

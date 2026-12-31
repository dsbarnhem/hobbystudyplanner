import type { IsoDate, ProposedChange, ScheduleSnapshot, StudyItem, SyllabusDraft, UiText } from '../types/planner'
import { breaksNeverRule } from './agenda'
import { evaluateRules } from './agenda-rules'
import { resolveItemPatch } from './changes'
import type { AgendaOption, AgendaWarning, ProposeResult } from './engine'
import { sanitizeDraft } from './exam-plan'
import { clampItemMinutes, DEFAULT_ITEM_MINUTES } from './workload'

/**
 * Changes the student makes by hand go through the same engine as Levi's proposals. This decides when there is
 * nothing to ask, and checks the two batch writes that have their own route (exam plan, catch-up) against the
 * student's `never` rules. Used by both the client (to show the card) and the server (to reject without a yes).
 */

/** Key order does not matter: the server echoes the request back in schema order. */
const sortKeys = (_key: string, value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value
/** Is this change what was asked for? A day the engine was free to pick does not count. */
export function isRequested(request: ProposedChange, change: ProposedChange | undefined): boolean {
  if (!change) return false
  const anyDay = 'anyDay' in request && !!request.anyDay
  const key = (c: ProposedChange) => {
    const { summary: _summary, ...body } = toPlain(c) as Record<string, any>
    delete body.anyDay
    delete body.days
    delete body.exam?.days
    if (anyDay) {
      delete body.item?.date
      delete body.patch?.scheduledDate
      delete body.patch?.status
    }
    return JSON.stringify(body, sortKeys)
  }
  return key(request) === key(change)
}
const toPlain = <T>(value: T): T => JSON.parse(JSON.stringify(value))

/** The option that may be saved without showing anything: exactly what was asked, no warnings, no knock-on. */
export function pickSilentOption(requested: readonly ProposedChange[], result: ProposeResult): AgendaOption | null {
  const best = result.options[0]
  if (!best || result.assessment.status !== 'clean') return null
  if (!best.recommended || best.warnings.length > 0) return null
  return best.changes.length === requested.length && requested.every((c, n) => isRequested(c, best.changes[n])) ? best : null
}

export interface BatchCheck {
  /** Items (negative id = not saved yet) that one of the student's `never` rules rules out where they would land. */
  itemIds: number[]
  warnings: AgendaWarning[]
}

function neverConflicts(placedIds: readonly number[], after: ScheduleSnapshot): BatchCheck {
  const itemIds: number[] = []
  const texts = new Map<string, UiText>()
  for (const id of placedIds) {
    const item = after.items.find((i) => i.id === id)
    if (!item || item.status !== 'pending' || item.kind === 'homework' || !breaksNeverRule(item, after)) continue
    itemIds.push(id)
    const task = { id: item.id, subject: item.subject, topic: item.topicOrSection, kind: item.kind, minutes: item.estMinutes, date: item.scheduledDate, examId: item.examId }
    for (const rule of evaluateRules(task, item.scheduledDate, after, after.rules ?? []).never) {
      texts.set(rule.remark, rule.remark ? { text: rule.remark } : { key: 'error.student_rule' })
    }
  }
  return { itemIds, warnings: [...texts.values()].map((text) => ({ code: 'student_rule', text })) }
}

export interface ExamPlanInput extends SyllabusDraft {
  moves?: readonly { itemId: number; toDate: IsoDate }[]
}

export interface ExamPlanCheck extends BatchCheck {
  /** The rows that will be saved, in order. Row n has id -(n + 1) in `itemIds`. */
  kept: { topicOrSection: string; scheduledDate: IsoDate; estMinutes: number }[]
  droppedTopics: string[]
  /** The displaced moves that pass the placement rules. */
  moves: { id: number; date: IsoDate }[]
}

/** What saving a new exam plan would write, plus its conflicts with the student's `never` rules. */
export function checkExamPlanRules(plan: ExamPlanInput, snapshot: ScheduleSnapshot): ExamPlanCheck {
  const clean = sanitizeDraft({ subject: plan.subject, title: plan.title, examDate: plan.examDate, items: plan.items }, snapshot)
  const kept = clean.items.flatMap((i) => (i.scheduledDate ? [{ topicOrSection: i.topicOrSection, scheduledDate: i.scheduledDate, estMinutes: clampItemMinutes(i.estMinutes ?? DEFAULT_ITEM_MINUTES) }] : []))
  const droppedTopics = clean.items.filter((i) => !i.scheduledDate).map((i) => i.topicOrSection)

  const moves: { id: number; date: IsoDate }[] = []
  for (const m of plan.moves ?? []) {
    const item = snapshot.items.find((i) => i.id === m.itemId)
    if (!item || item.kind !== 'exam_prep' || item.status !== 'pending') continue
    if (resolveItemPatch(item, { scheduledDate: m.toDate }, snapshot).ok) moves.push({ id: item.id, date: m.toDate })
  }

  const examId = Math.min(0, ...snapshot.exams.map((e) => e.id)) - 1
  const created: StudyItem[] = kept.map((k, n) => ({ id: -(n + 1), scheduledDate: k.scheduledDate, subject: plan.subject, kind: 'exam_prep', topicOrSection: k.topicOrSection, status: 'pending', examId, notes: '', estMinutes: k.estMinutes }))
  const moved = new Map(moves.map((m) => [m.id, m.date]))
  const after: ScheduleSnapshot = {
    ...snapshot,
    exams: [...snapshot.exams, { id: examId, subject: plan.subject, title: plan.title, examDate: plan.examDate, color: '' }],
    items: [...snapshot.items.map((i) => (moved.has(i.id) ? { ...i, scheduledDate: moved.get(i.id)! } : i)), ...created]
  }
  return { kept, droppedTopics, moves, ...neverConflicts([...moved.keys(), ...created.map((i) => i.id)], after) }
}

import type { IsoDate, ScheduleSnapshot, StudyItem } from '../types/planner'
import { addDays, daysBetween } from './dates'
import { fitNowhere, planToday } from './engine-today'
import { examById } from './rules'
import { dayBudgetMinutes, isVocabSession } from './workload'

// The alert to the admin (08-today-suggestions.md section 8): which topics were not done while there was no other day, and why. No AI.

/** What the student did on easy home, oldest first. */
export interface HomeChoiceRow {
  day: IsoDate
  action: string
  topicIds: number[]
}

export type MissedReason = 'planning' | 'late' | 'put_off' | 'not_opened' | 'unclear'

export interface MissedFacts {
  reasons: MissedReason[]
  /** Everything planned on that day, and how long the day was. */
  minutes: number
  budget: number
  /** How many topics had to be done that day. */
  musts: number
  /** Days on which the student moved this topic away or did not finish it. */
  putOffOn: IsoDate[]
  othersDone: number
  othersTotal: number
}

export interface MissedMust {
  itemId: number
  subject: string
  topic: string
  examDate: IsoDate
  dueDate: IsoDate
  facts: MissedFacts
}

/** Older ones are not news any more. Also keeps the first check from reporting the whole past. */
const LOOK_BACK_DAYS = 7
/** Added this short before the test: there was hardly any room to begin with. */
const LATE_DAYS = 3

/** `createdOn`: the day each task was added. `easyHome`: without it, nobody saw a must, so that says nothing. */
export function missedMusts(s: ScheduleSnapshot, choices: readonly HomeChoiceRow[], createdOn: ReadonlyMap<number, IsoDate>, easyHome: boolean): MissedMust[] {
  const from = addDays(s.today, -LOOK_BACK_DAYS)
  const missed = s.items.filter((i) => i.scheduledDate >= from && i.scheduledDate < s.today && i.status !== 'done' && (i.kind === 'exam_prep' || i.kind === 'revision') && !isVocabSession(i) && examById(i.examId, s.exams))
  if (!missed.length) return []
  // A parked topic is one the planner found no day for: look at it like any other.
  const ids = new Set(missed.map((i) => i.id))
  const plan = { ...s, items: s.items.map((i) => (ids.has(i.id) ? { ...i, status: 'pending' as const } : i)) }
  const nowhere = new Set(fitNowhere(plan))
  const shown = (i: StudyItem, day: IsoDate) => choices.some((c) => c.action === 'must_shown' && c.day === day && c.topicIds.includes(i.id))
  const mustsOf = new Map<IsoDate, number[]>()
  for (const day of new Set(missed.map((i) => i.scheduledDate))) mustsOf.set(day, planToday({ ...plan, today: day }).musts)

  return missed
    .filter((i) => i.kind === 'revision' || examById(i.examId, s.exams)!.examDate <= s.today || shown(i, i.scheduledDate) || nowhere.has(i.id))
    .map((i) => {
      const exam = examById(i.examId, s.exams)!
      return { itemId: i.id, subject: i.subject, topic: i.topicOrSection, examDate: exam.examDate, dueDate: i.scheduledDate, facts: factsOf(i, exam.examDate) }
    })

  function factsOf(item: StudyItem, examDate: IsoDate): MissedFacts {
    const day = item.scheduledDate
    const onDay = s.items.filter((i) => i.scheduledDate === day)
    const others = onDay.filter((i) => i.id !== item.id)
    const mustIds = mustsOf.get(day)!
    const wasMust = shown(item, day) || mustIds.includes(item.id)
    const facts = {
      minutes: onDay.reduce((sum, i) => sum + i.estMinutes, 0),
      budget: dayBudgetMinutes(day, s),
      musts: new Set([...mustIds, ...onDay.filter((i) => shown(i, day)).map((i) => i.id)]).size,
      putOffOn: putOffDays(item.id, day),
      othersDone: others.filter((i) => i.status === 'done').length,
      othersTotal: others.length
    }
    const added = createdOn.get(item.id)
    const late = !!added && daysBetween(added, examDate) <= LATE_DAYS
    const usedBefore = choices.some((c) => c.day <= day)
    const reasons: MissedReason[] = []
    // The revision always sits on its last possible day: that alone is no mistake.
    const plannedLast = item.kind !== 'revision' && wasMust && !late && !facts.putOffOn.length
    if (facts.minutes > facts.budget || facts.musts >= 3 || plannedLast) reasons.push('planning')
    if (late) reasons.push('late')
    if (facts.putOffOn.length) reasons.push('put_off')
    if (easyHome && usedBefore && wasMust && !shown(item, day)) reasons.push('not_opened')
    return { reasons: reasons.length ? reasons : ['unclear'], ...facts }
  }

  /** Up to the day it was due. What the student took back with Undo does not count. */
  function putOffDays(id: number, due: IsoDate): IsoDate[] {
    const days: IsoDate[] = []
    for (const c of choices) {
      if (c.day > due || !c.topicIds.includes(id)) continue
      if (c.action === 'not_today' || c.action === 'not_finished') days.push(c.day)
      else if (c.action === 'undo') days.pop()
    }
    return [...new Set(days)]
  }
}

import type { Locale, ProposedChange, ScheduleSnapshot } from '../../shared/types/planner'
import { planFit } from '../../shared/utils/plan-fit'
import type { OpenProposal } from './types'

// Topics the student picked to leave out, on a plan that still waits for a yes. Nothing is removed until then.

const isOpenTopic = (s: ScheduleSnapshot, id: number) => s.items.some((i) => i.id === id && i.kind === 'exam_prep' && i.status !== 'done')

/** The picks on the plan on screen. The ids come from the client, so anything that is no open exam topic is ignored. */
export function openPicks(open: OpenProposal | undefined, s: ScheduleSnapshot): number[] {
  return [...new Set(open?.leftOut ?? [])].filter((id) => isOpenTopic(s, id))
}

export function picksIn(changes: ProposedChange[] | undefined, s: ScheduleSnapshot): number[] {
  return (changes ?? []).flatMap((c) => (c.op === 'delete_item' && isOpenTopic(s, c.itemId) ? [c.itemId] : []))
}

/** How many topics more have to go once these are out. Null on the old engine, which does not know. */
export function stillToLeaveOut(picks: number[], s: ScheduleSnapshot): number | null {
  return planFit({ ...s, items: s.items.filter((i) => !picks.includes(i.id)) })?.leaveOut ?? null
}

/** For Levi: what is picked, that it is not saved, and the number that counts now. */
export function openPicksText(open: OpenProposal | undefined, s: ScheduleSnapshot): string {
  const picks = openPicks(open, s)
  if (!picks.length) return ''
  const still = stillToLeaveOut(picks, s)
  return [
    '## Topics picked to leave out, waiting for a yes',
    ...picks.map((id) => {
      const i = s.items.find((x) => x.id === id)!
      return `- #${id} ${i.subject} ${JSON.stringify(i.topicOrSection)}`
    }),
    'They are still in the plan until the student says yes to the card. Never say they are left out already.',
    ...(still === null ? [] : [still ? `After a yes, ${still} more topic(s) still do NOT fit without longer days. This number counts now, not the one under "Exam readiness". Say the number, never "a few" or "almost".` : 'After a yes, everything that is left fits without longer days.'])
  ].join('\n')
}

/** Instead of an answer that keeps saying they are gone already. */
export function notLeftOutYet(picks: number[], s: ScheduleSnapshot, locale: Locale): string {
  const n = picks.length
  const still = stillToLeaveOut(picks, s)
  if (locale === 'nl') {
    const first = n === 1 ? 'Dat onderwerp gaat er pas uit als je ja zegt op het plan.' : `Die ${n} onderwerpen gaan er pas uit als je ja zegt op het plan.`
    return still === null ? first : `${first} ${still ? `Daarna ${still === 1 ? 'past er nog 1' : `passen er nog ${still}`} niet.` : 'Daarna past alles!'}`
  }
  const first = n === 1 ? 'That topic only goes out when you say yes to the plan.' : `Those ${n} topics only go out when you say yes to the plan.`
  return still === null ? first : `${first} ${still ? `After that, ${still} still ${still === 1 ? "doesn't" : "don't"} fit.` : 'After that, everything fits!'}`
}

import type { IsoDate, ItemMove, ProposedChange, ScheduleSnapshot, StudentProfile } from '#shared/types/planner'
import { summarizeChange } from '#shared/utils/change-summary'
import { planSchedule } from '#shared/utils/engine'
import { decideHome, type HomeAction, type HomeDecision, type HomeUndo, type Place } from '#shared/utils/engine-today'
import { replanAhead, type DayLength } from '#shared/utils/planner/ahead'
import { loadProfile, loadSnapshot } from '../utils/db'
import { saveHomeChoice, type HomeChoice } from '../utils/easy-home'
import { applySteps } from '../utils/mutations'
import type { ServiceResult } from './student'

/** A button on easy home: the engine decides, this saves it and writes down what the student chose. */
export async function runHomeAction(profileId: number, today: IsoDate, action: HomeAction, topicIds: number[]): Promise<ServiceResult<HomeDecision>> {
  const [snapshot, profile] = await Promise.all([loadSnapshot(profileId, today), loadProfile(profileId)])
  const decision = decideHome(snapshot, action, topicIds)
  const saved = await savePlaces(profileId, snapshot, profile, decision.places, decision.ahead?.days)
  if (!saved.ok) return saved
  if (decision.asked.length) await writeDown(profileId, today, { action, ...(action === 'add' ? {} : { level: decision.level }), topicIds: decision.asked.slice(0, 100) })
  return { ok: true, data: decision }
}

/** Puts back what an action moved. The student chose this exactly, so only the hard rules count. */
export async function undoHomeAction(profileId: number, today: IsoDate, { places, days }: HomeUndo): Promise<ServiceResult<null>> {
  const [snapshot, profile] = await Promise.all([loadSnapshot(profileId, today), loadProfile(profileId)])
  const saved = await savePlaces(profileId, snapshot, profile, places, days, true)
  if (saved.ok) await writeDown(profileId, today, { action: 'undo', topicIds: places.map((p) => p.id) })
  return saved
}

async function savePlaces(profileId: number, snapshot: ScheduleSnapshot, profile: StudentProfile | null, places: Place[], days: DayLength[] = [], direct = false): Promise<ServiceResult<null>> {
  if (!places.length && !days.length) return { ok: true, data: null }
  const locale = profile?.locale ?? 'en'
  const moves = places.map(({ id, date, status }): ProposedChange => {
    const body = { op: 'update_item' as const, itemId: id, patch: status === 'spillover' ? { status } : { scheduledDate: date, ...(status ? { status } : {}) } }
    return { ...body, summary: summarizeChange(body, snapshot, locale).slice(0, 300) }
  })
  const lengths = days.map(({ date, extraMinutes }): ProposedChange => {
    const body = { op: 'set_day' as const, startDate: date, endDate: date, extraMinutes }
    return { ...body, summary: summarizeChange(body, snapshot, locale).slice(0, 300) }
  })
  const res = planSchedule([...moves, ...lengths], snapshot, { subjects: profile?.subjects, locale: profile?.locale, direct })
  if (!res.ok) return { ok: false, error: res.error, index: res.index }
  await applySteps(profileId, res.plan.steps)
  return { ok: true, data: null }
}

/**
 * A topic of a later day is ticked off today: everything after today is planned again. The tick is saved already, so when
 * this fails the plan just stays as it was. Returns the way back, null when nothing changed.
 */
export async function replanAfterEarlyDone(profileId: number, after: ScheduleSnapshot): Promise<HomeUndo | null> {
  try {
    const replan = replanAhead(after)
    if (!replan) return null
    const places = (moves: ItemMove[]): Place[] => moves.map((m) => ({ id: m.itemId, date: m.newDate! }))
    const saved = await savePlaces(profileId, after, await loadProfile(profileId), places(replan.moves), replan.days)
    if (saved.ok) return { places: places(replan.undo), days: replan.undoDays }
    await logError({ source: 'replan_ahead', code: saved.error, message: 'The plan after an early tick was not saved' })
  } catch (err) {
    await logError({ source: 'replan_ahead', code: 'not_saved', message: errorText(err) })
  }
  return null
}

/** Only the log for the trial: the plan is saved already, so this may fail. */
async function writeDown(profileId: number, today: IsoDate, choice: HomeChoice): Promise<void> {
  await saveHomeChoice(profileId, today, choice).catch((err) => logError({ source: 'home_choice', code: 'not_saved', message: errorText(err) }))
}

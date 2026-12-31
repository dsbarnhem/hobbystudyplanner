import type { IsoDate, ProposedChange, ScheduleSnapshot, StudentProfile } from '#shared/types/planner'
import { summarizeChange } from '#shared/utils/change-summary'
import { planSchedule } from '#shared/utils/engine'
import { decideHome, type HomeAction, type HomeDecision, type Place } from '#shared/utils/engine-today'
import { loadProfile, loadSnapshot } from '../utils/db'
import { saveHomeChoice, type HomeChoice } from '../utils/easy-home'
import { applySteps } from '../utils/mutations'
import type { ServiceResult } from './student'

/** A button on easy home: the engine decides, this saves it and writes down what the student chose. */
export async function runHomeAction(profileId: number, today: IsoDate, action: HomeAction, topicIds: number[]): Promise<ServiceResult<HomeDecision>> {
  const [snapshot, profile] = await Promise.all([loadSnapshot(profileId, today), loadProfile(profileId)])
  const decision = decideHome(snapshot, action, topicIds)
  const saved = await savePlaces(profileId, snapshot, profile, decision.places)
  if (!saved.ok) return saved
  if (decision.asked.length) await writeDown(profileId, today, { action, ...(action === 'add' ? {} : { level: decision.level }), topicIds: decision.asked.slice(0, 100) })
  return { ok: true, data: decision }
}

/** Puts back what an action moved. The student chose this exactly, so only the hard rules count. */
export async function undoHomeAction(profileId: number, today: IsoDate, places: Place[]): Promise<ServiceResult<null>> {
  const [snapshot, profile] = await Promise.all([loadSnapshot(profileId, today), loadProfile(profileId)])
  const saved = await savePlaces(profileId, snapshot, profile, places, true)
  if (saved.ok) await writeDown(profileId, today, { action: 'undo', topicIds: places.map((p) => p.id) })
  return saved
}

async function savePlaces(profileId: number, snapshot: ScheduleSnapshot, profile: StudentProfile | null, places: Place[], direct = false): Promise<ServiceResult<null>> {
  if (!places.length) return { ok: true, data: null }
  const changes: ProposedChange[] = places.map(({ id, date, status }) => {
    const body = { op: 'update_item' as const, itemId: id, patch: status === 'spillover' ? { status } : { scheduledDate: date, ...(status ? { status } : {}) } }
    return { ...body, summary: summarizeChange(body, snapshot, profile?.locale ?? 'en').slice(0, 300) }
  })
  const res = planSchedule(changes, snapshot, { subjects: profile?.subjects, locale: profile?.locale, direct })
  if (!res.ok) return { ok: false, error: res.error, index: res.index }
  await applySteps(profileId, res.plan.steps)
  return { ok: true, data: null }
}

/** Only the log for the trial: the plan is saved already, so this may fail. */
async function writeDown(profileId: number, today: IsoDate, choice: HomeChoice): Promise<void> {
  await saveHomeChoice(profileId, today, choice).catch((err) => logError({ source: 'home_choice', code: 'not_saved', message: errorText(err) }))
}

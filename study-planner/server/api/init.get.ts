import { z } from 'zod'
import { autoParkMoves } from '#shared/utils/reshuffle'
import { easyDay } from '#shared/utils/engine-today'
import { computeStreak } from '#shared/utils/streak'
import { AgendaService } from '../services'
import { ensureDefaultTasks } from '../utils/db'
import { loadShownMusts, saveHomeChoice } from '../utils/easy-home'
import { checkMissedMusts } from '../utils/missed-musts'
import { isOn, needsFirstPlan } from '../utils/switches'

export default defineApiHandler(async (event) => {
  const profileId = requireProfileId(event)
  const { today } = parseQuery(event, z.object({ today: isoDateSchema }))
  const [loaded, profile, easyHome, firstPlan] = await Promise.all([loadSnapshot(profileId, today), loadProfile(profileId), isOn('easy_home', profileId), needsFirstPlan(profileId)])
  let snapshot = loaded
  // For the admin, once a day. The student does not wait for it.
  event.waitUntil(checkMissedMusts(event))

  // Top up default vocab tasks through the horizon (idempotent).
  const createdDefaults = await ensureDefaultTasks(profileId, snapshot)
  if (createdDefaults > 0) snapshot = await loadSnapshot(profileId, today)

  // Overdue homework and vocab are parked automatically as spillover.
  const parkIds = autoParkMoves(snapshot).map((m) => m.itemId)
  if (parkIds.length > 0) {
    await AgendaService.parkTasks(profileId, parkIds)
    const parked = new Set(parkIds)
    snapshot = { ...snapshot, items: snapshot.items.map((i) => (parked.has(i.id) ? { ...i, status: 'spillover' as const } : i)) }
  }

  const agentEnabled = Boolean(useRuntimeConfig().public.agentEnabled && serverConfig().geminiApiKey)
  const day = easyHome ? easyDay(snapshot, await loadShownMusts(profileId, today)) : null
  const musts = day?.musts.map((m) => m.id) ?? []
  // For the alert to the admin: this student has seen what had to be done.
  if (musts.length) event.waitUntil(saveHomeChoice(profileId, today, { action: 'must_shown', topicIds: musts }).catch((err) => logError({ source: 'home_choice', code: 'not_saved', message: errorText(err) }, { event })))
  return ok({ snapshot, streak: computeStreak(snapshot.items, today, snapshot.overrides), profile, agentEnabled, easyDay: day, firstPlan })
})

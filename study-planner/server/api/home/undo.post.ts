import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { MAX_ITEM_MINUTES } from '#shared/utils/workload'
import { undoHomeAction } from '../../services/home'

const bodySchema = z.object({
  today: isoDateSchema,
  places: z.array(z.object({ id: z.number().int().positive(), date: isoDateSchema, status: z.literal('pending').optional() }).strict()).min(1).max(250),
  days: z.array(z.object({ date: isoDateSchema, extraMinutes: z.number().int().min(0).max(MAX_ITEM_MINUTES) }).strict()).max(100).default([])
}).strict()

/** Undo on easy home: everything the last button moved goes back to its old day, and the days get their old length. */
export default defineApiHandler(async (event) => {
  const { today, ...undo } = await parseBody(event, bodySchema)
  const res = await undoHomeAction(requireProfileId(event), today, undo)
  return res.ok ? ok(res.data) : fail(event, errorStatus(res.error), res.error)
})

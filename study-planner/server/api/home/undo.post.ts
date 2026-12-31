import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { undoHomeAction } from '../../services/home'

const bodySchema = z.object({
  today: isoDateSchema,
  places: z.array(z.object({ id: z.number().int().positive(), date: isoDateSchema, status: z.literal('pending').optional() }).strict()).min(1).max(100)
}).strict()

/** Undo on easy home: everything the last button moved goes back to its old day. */
export default defineApiHandler(async (event) => {
  const { today, places } = await parseBody(event, bodySchema)
  const res = await undoHomeAction(requireProfileId(event), today, places)
  return res.ok ? ok(res.data) : fail(event, errorStatus(res.error), res.error)
})

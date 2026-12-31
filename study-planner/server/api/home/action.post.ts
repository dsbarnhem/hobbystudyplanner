import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { runHomeAction } from '../../services/home'

const bodySchema = z.object({
  today: isoDateSchema,
  action: z.enum(['add', 'not_today', 'not_finished', 'catch_up']),
  topicIds: z.array(z.number().int().positive()).max(100).default([])
}).strict()

/** A button on easy home. The engine decides what moves; it is saved straight away. */
export default defineApiHandler(async (event) => {
  const { today, action, topicIds } = await parseBody(event, bodySchema)
  const res = await runHomeAction(requireProfileId(event), today, action, topicIds)
  return res.ok ? ok(res.data) : fail(event, errorStatus(res.error), res.error)
})

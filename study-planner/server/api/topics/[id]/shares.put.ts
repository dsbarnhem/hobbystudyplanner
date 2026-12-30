import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { SocialService } from '../../../services'

const bodySchema = z.object({ friendIds: z.array(z.number().int().positive()).max(100) }).strict()

export default defineApiHandler(async (event) => {
  const { friendIds } = await parseBody(event, bodySchema)
  const res = await SocialService.shareTopic(requireProfileId(event), parseId(event), friendIds)
  if (!res.ok) return fail(event, errorStatus(res.error), res.error)
  return ok(res.data)
})

import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { SocialService } from '../../../services'

const bodySchema = z.object({ profileId: z.number().int().positive() }).strict()

export default defineApiHandler(async (event) => {
  const { profileId: otherId } = await parseBody(event, bodySchema)
  const res = await SocialService.requestFriend(requireProfileId(event), otherId)
  if (!res.ok) return fail(event, errorStatus(res.error), res.error)
  return ok(res.data)
})

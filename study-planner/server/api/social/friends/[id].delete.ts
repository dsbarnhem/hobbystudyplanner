import { errorStatus } from '#shared/utils/changes'
import { SocialService } from '../../../services'

export default defineApiHandler(async (event) => {
  const res = await SocialService.removeFriend(requireProfileId(event), parseId(event))
  if (!res.ok) return fail(event, errorStatus(res.error), res.error)
  return ok(res.data)
})

import { errorStatus } from '#shared/utils/changes'
import { SocialService } from '../../../services'

/** "Got it" on a message from the parent. */
export default defineApiHandler(async (event) => {
  const res = await SocialService.markMessageSeen(requireProfileId(event), parseId(event))
  if (!res.ok) return fail(event, errorStatus(res.error), res.error)
  return ok(res.data)
})

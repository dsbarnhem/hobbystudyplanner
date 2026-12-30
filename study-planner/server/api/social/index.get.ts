import { SocialService } from '../../services'

export default defineApiHandler(async (event) => {
  const res = await SocialService.getOverview(requireProfileId(event))
  if (!res.ok) return fail(event, 400, res.error)
  return ok(res.data)
})

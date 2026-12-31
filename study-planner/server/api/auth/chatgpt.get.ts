import { backToChatGpt } from '../../mcp/oauth'

// The connect page asks first if the request is a good one, and where "No" goes.
export default defineApiHandler((event) => {
  const { request, origin } = checkLoginRequest(event, getQuery(event))
  return ok({ cancelUrl: backToChatGpt(request, origin, { error: 'access_denied' }) })
})

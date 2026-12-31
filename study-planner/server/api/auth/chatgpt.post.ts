import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { backToChatGpt, CODE_SECONDS, expiresIn, sign } from '../../mcp/oauth'

const bodySchema = z.object({ profileId: z.number().int().positive(), pin: z.string().max(64), request: z.record(z.string(), z.unknown()) })

// The student says yes on the connect page. Always with the PIN, also when somebody is logged in on this device.
export default defineApiHandler(async (event) => {
  const body = await parseBody(event, bodySchema)
  const { request, origin } = checkLoginRequest(event, body.request)
  ;(event.context as { logProfileId?: number }).logProfileId = body.profileId
  if (!isValidPinFormat(body.pin)) return fail(event, 401, 'bad_pin')
  const profile = await checkPinAttempt(body.profileId, body.pin)
  const code = sign(
    'code',
    {
      id: randomUUID(),
      profileId: profile.id,
      clientId: request.client_id,
      redirectUri: request.redirect_uri,
      challenge: request.code_challenge,
      resource: request.resource,
      exp: expiresIn(CODE_SECONDS)
    },
    signingSecret()
  )
  return ok({ url: backToChatGpt(request, origin, { code }) })
})

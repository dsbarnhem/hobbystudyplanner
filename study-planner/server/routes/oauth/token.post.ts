import { ACCESS_SECONDS, challengeMatches, expiresIn, isChatGpt, open, sign } from '../../mcp/oauth'
import { ChatGptService } from '../../services'

// ChatGPT trades in the code from the connect page, and later its refresh token, for a new access token. Answers as OAuth prescribes.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const refuse = (error: string) => {
    setResponseStatus(event, 400)
    return { error }
  }
  const body = ((await readBody(event).catch(() => null)) ?? {}) as Record<string, unknown>
  const secret = signingSecret()
  const tokens = (id: string, generation: number, resource: string) => ({
    access_token: sign('access', { id, resource, exp: expiresIn(ACCESS_SECONDS) }, secret),
    token_type: 'Bearer',
    expires_in: ACCESS_SECONDS,
    refresh_token: sign('refresh', { id, generation, resource }, secret)
  })

  if (!isChatGpt(body.client_id)) return refuse('invalid_client')
  try {
    if (body.grant_type === 'authorization_code') {
      const code = open('code', body.code, secret)
      if (!code || code.clientId !== body.client_id || code.redirectUri !== body.redirect_uri) return refuse('invalid_grant')
      if (body.resource !== undefined && body.resource !== code.resource) return refuse('invalid_target')
      if (!challengeMatches(body.code_verifier, code.challenge)) return refuse('invalid_grant')
      if (!(await ChatGptService.addConnection(code.id, code.profileId))) return refuse('invalid_grant')
      return tokens(code.id, 0, code.resource)
    }
    if (body.grant_type === 'refresh_token') {
      const refresh = open('refresh', body.refresh_token, secret)
      if (!refresh) return refuse('invalid_grant')
      if (body.resource !== undefined && body.resource !== refresh.resource) return refuse('invalid_target')
      const generation = await ChatGptService.renewConnection(refresh.id, refresh.generation)
      return generation === null ? refuse('invalid_grant') : tokens(refresh.id, generation, refresh.resource)
    }
    return refuse('unsupported_grant_type')
  } catch (err) {
    void logError({ source: 'mcp', route: '/oauth/token', method: 'POST', status: 500, code: 'server_error', message: errorText(err) }, { event })
    setResponseStatus(event, 500)
    return { error: 'server_error' }
  }
})

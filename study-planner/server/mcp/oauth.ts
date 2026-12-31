import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

// The login behind the ChatGPT connection: OAuth 2.1 with PKCE, as MCP asks for it. Only what ChatGPT needs, and only for ChatGPT.
// Pure: the secret and the time are passed in. Codes and tokens are signed text; what can be withdrawn is in chatgpt_connections.

export const CODE_SECONDS = 120
export const ACCESS_SECONDS = 60 * 60

/** The address of this site is the login server; its /mcp address is what the tokens are for. */
export const resourceOf = (origin: string) => `${origin}/mcp`

export const resourceMetadata = (origin: string) => ({
  resource: resourceOf(origin),
  authorization_servers: [origin],
  bearer_methods_supported: ['header'],
  resource_name: 'Study Planner'
})

export const loginServerMetadata = (origin: string) => ({
  issuer: origin,
  authorization_response_iss_parameter_supported: true,
  authorization_endpoint: `${origin}/connect`,
  token_endpoint: `${origin}/oauth/token`,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  client_id_metadata_document_supported: true
})

/** Tells ChatGPT where to log in. */
export const loginChallenge = (origin: string, invalidToken: boolean) =>
  `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"${invalidToken ? ', error="invalid_token", error_description="Connect the Study Planner again"' : ''}`

// ChatGPT names itself with an address on chatgpt.com and only gets the student back on chatgpt.com. Every other app is refused.
const CLIENT = /^https:\/\/chatgpt\.com\/oauth\/(?:[A-Za-z0-9_-]{1,128}\/)?client\.json$/
const REDIRECT = /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[A-Za-z0-9_-]{1,128})$/

export const isChatGpt = (clientId: unknown): boolean => typeof clientId === 'string' && CLIENT.test(clientId)

/** What ChatGPT puts in the address of the connect page. */
export const loginRequestSchema = z.object({
  response_type: z.literal('code'),
  client_id: z.string().regex(CLIENT),
  redirect_uri: z.string().regex(REDIRECT),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal('S256'),
  resource: z.string().max(300),
  state: z.string().max(2000).optional()
})
export type LoginRequest = z.infer<typeof loginRequestSchema>

/** Back to ChatGPT with a code, or with an error when the student said no. */
export function backToChatGpt(request: LoginRequest, origin: string, answer: { code: string } | { error: string }): string {
  const url = new URL(request.redirect_uri)
  for (const [key, value] of Object.entries(answer)) url.searchParams.set(key, value)
  if (request.state !== undefined) url.searchParams.set('state', request.state)
  url.searchParams.set('iss', origin)
  return url.toString()
}

interface Payloads {
  code: { id: string; profileId: number; clientId: string; redirectUri: string; challenge: string; resource: string; exp: number }
  access: { id: string; resource: string; exp: number }
  refresh: { id: string; generation: number; resource: string }
}

const signature = (kind: string, body: string, secret: string) => createHmac('sha256', secret).update(`chatgpt-${kind}:${body}`).digest()

export function sign<K extends keyof Payloads>(kind: K, payload: Payloads[K], secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${body}.${signature(kind, body, secret).toString('base64url')}`
}

/** The content of a code or token we signed ourselves, or null when it is changed, of another kind, or expired. */
export function open<K extends keyof Payloads>(kind: K, token: unknown, secret: string, now = Date.now()): Payloads[K] | null {
  if (typeof token !== 'string' || token.length > 2000) return null
  const [body, given, extra] = token.split('.')
  if (!body || !given || extra !== undefined) return null
  const expected = signature(kind, body, secret)
  const actual = Buffer.from(given, 'base64url')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as Payloads[K]
  return 'exp' in payload && payload.exp <= now / 1000 ? null : payload
}

export const expiresIn = (seconds: number, now = Date.now()) => Math.floor(now / 1000) + seconds

/** PKCE: whoever trades in the code is the one who asked for it. */
export function challengeMatches(verifier: unknown, challenge: string): boolean {
  if (typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false
  return createHash('sha256').update(verifier).digest('base64url') === challenge
}

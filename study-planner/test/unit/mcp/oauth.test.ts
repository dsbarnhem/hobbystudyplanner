import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { backToChatGpt, challengeMatches, isChatGpt, loginRequestSchema, loginServerMetadata, open, resourceMetadata, sign } from '../../../server/mcp/oauth'

const ORIGIN = 'https://planner.test'
const SECRET = 'secret'
const NOW = Date.parse('2026-12-30T12:00:00Z')
const REQUEST = {
  response_type: 'code' as const,
  client_id: 'https://chatgpt.com/oauth/client.json',
  redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect',
  code_challenge: 'a'.repeat(43),
  code_challenge_method: 'S256' as const,
  resource: `${ORIGIN}/mcp`,
  state: 's&1'
}

describe('who may ask for a connection', () => {
  it('accepts the addresses ChatGPT uses', () => {
    expect(loginRequestSchema.safeParse(REQUEST).success).toBe(true)
    expect(loginRequestSchema.safeParse({ ...REQUEST, client_id: 'https://chatgpt.com/oauth/abc-1/client.json', redirect_uri: 'https://chatgpt.com/connector/oauth/abc-1' }).success).toBe(true)
  })

  it.each([
    ['client_id', 'https://evil.test/oauth/client.json'],
    ['client_id', 'https://chatgpt.com.evil.test/oauth/client.json'],
    ['client_id', undefined],
    ['redirect_uri', 'https://evil.test/connector_platform_oauth_redirect'],
    ['redirect_uri', 'https://chatgpt.com@evil.test/connector/oauth/a'],
    ['redirect_uri', 'https://chatgpt.com/connector/oauth/../../evil'],
    ['redirect_uri', 'https://chatgpt.com/connector_platform_oauth_redirect\n'],
    ['code_challenge_method', 'plain'],
    ['code_challenge', undefined],
    ['response_type', 'token'],
    ['state', ['a', 'b']]
  ])('refuses %s = %j', (key, value) => {
    expect(loginRequestSchema.safeParse({ ...REQUEST, [key]: value }).success).toBe(false)
  })

  it('knows ChatGPT by its own address only', () => {
    expect(isChatGpt(REQUEST.client_id)).toBe(true)
    expect(isChatGpt('chatgpt')).toBe(false)
    expect(isChatGpt(undefined)).toBe(false)
  })
})

describe('back to ChatGPT', () => {
  it('always carries the state and who answers', () => {
    const yes = new URL(backToChatGpt(REQUEST, ORIGIN, { code: 'c' }))
    expect(yes.origin + yes.pathname).toBe(REQUEST.redirect_uri)
    expect(Object.fromEntries(yes.searchParams)).toEqual({ code: 'c', state: 's&1', iss: ORIGIN })
    expect(new URL(backToChatGpt(REQUEST, ORIGIN, { error: 'access_denied' })).searchParams.get('iss')).toBe(ORIGIN)
  })
})

describe('signed codes and tokens', () => {
  const access = { id: 'x', resource: REQUEST.resource, exp: NOW / 1000 + 60 }
  const token = sign('access', access, SECRET)

  it('opens what we signed', () => {
    expect(open('access', token, SECRET, NOW)).toEqual(access)
  })

  it('refuses it when expired, changed, signed by another, or used as another kind', () => {
    expect(open('access', token, SECRET, NOW + 60_000)).toBeNull()
    const other = Buffer.from(JSON.stringify({ ...access, id: 'y' })).toString('base64url')
    expect(open('access', `${other}.${token.split('.')[1]}`, SECRET, NOW)).toBeNull()
    expect(open('access', token, 'other', NOW)).toBeNull()
    expect(open('refresh', token, SECRET, NOW)).toBeNull()
    for (const bad of [undefined, '', 'a.b', `${token}.x`, 'x'.repeat(3000)]) expect(open('access', bad, SECRET, NOW)).toBeNull()
  })
})

describe('PKCE', () => {
  it('only the one who asked can trade in the code', () => {
    const verifier = 'v'.repeat(50)
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    expect(challengeMatches(verifier, challenge)).toBe(true)
    expect(challengeMatches('w'.repeat(50), challenge)).toBe(false)
    expect(challengeMatches(undefined, challenge)).toBe(false)
  })
})

describe('what ChatGPT reads first', () => {
  it('names the same login server in both documents, with S256', () => {
    const login = loginServerMetadata(ORIGIN)
    expect(resourceMetadata(ORIGIN)).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [login.issuer] })
    expect(login.code_challenge_methods_supported).toEqual(['S256'])
  })
})

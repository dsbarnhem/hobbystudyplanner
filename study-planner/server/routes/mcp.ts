import { answerMcp } from '../mcp/answer'
import { loginChallenge, open, resourceOf } from '../mcp/oauth'
import { ChatGptService } from '../services'

// The address for "Add custom MCP server" in ChatGPT. The token says which connection it is, the database whose that is.
export default defineEventHandler(async (event) => {
  const origin = getRequestURL(event).origin
  const token = /^Bearer (\S+)$/i.exec(getRequestHeader(event, 'authorization') ?? '')?.[1]
  const access = open('access', token, signingSecret())
  const profileId = access?.resource === resourceOf(origin) ? await ChatGptService.profileOfConnection(access.id) : null
  if (profileId === null) {
    setResponseHeader(event, 'WWW-Authenticate', loginChallenge(origin, token !== undefined))
    setResponseStatus(event, 401)
    return { error: 'invalid_token' }
  }
  return answerMcp(event, profileId)
})

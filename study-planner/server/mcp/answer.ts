import type { H3Event } from 'h3'
import { dutchDay } from '../utils/daily'
import { errorText, logError } from '../utils/error-log'
import { handleRpc } from './protocol'
import { plannerMcpServer } from './tools'

/** Answers one MCP request for the student the connection belongs to. */
export async function answerMcp(event: H3Event, profileId: number) {
  if (event.method !== 'POST') {
    setResponseHeader(event, 'Allow', 'POST')
    throw createError({ statusCode: 405 })
  }
  const message = await readBody(event).catch(() => null)
  try {
    const answer = await handleRpc(message, plannerMcpServer(profileId, dutchDay()))
    if (answer) return answer
    setResponseStatus(event, 202)
    return ''
  } catch (err) {
    // The route is written out: the test address holds a secret code.
    void logError({ source: 'mcp', route: '/mcp', method: 'POST', status: 500, code: 'server_error', message: errorText(err), profileId }, { event })
    setResponseStatus(event, 500)
    return { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } }
  }
}

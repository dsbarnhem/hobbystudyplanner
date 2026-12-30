import { handleRpc } from '../../../mcp/protocol'
import { TEST_PROFILE, testCodeMatches } from '../../../mcp/test-access'
import { plannerMcpServer } from '../../../mcp/tools'

// The address for "Add custom MCP server" in ChatGPT: /connect/<MCP_TEST_CODE>/mcp
export default defineEventHandler(async (event) => {
  if (!testCodeMatches(getRouterParam(event, 'code'), process.env.MCP_TEST_CODE)) throw createError({ statusCode: 404 })
  if (event.method !== 'POST') {
    setResponseHeader(event, 'Allow', 'POST')
    throw createError({ statusCode: 405 })
  }

  const message = await readBody(event).catch(() => null)
  try {
    // Name as well as id: another database may have a real student under this number.
    const rows = await useDb()`SELECT 1 FROM student_profile WHERE id = ${TEST_PROFILE.id} AND name = ${TEST_PROFILE.name}`
    if (rows.length === 0) throw new Error('Test profile not found')
    const answer = await handleRpc(message, plannerMcpServer(TEST_PROFILE.id, dutchDay()))
    if (answer) return answer
    setResponseStatus(event, 202)
    return ''
  } catch (err) {
    // The route is written out: the real path holds the code.
    void logError({ source: 'mcp', route: '/connect/mcp', method: 'POST', status: 500, code: 'server_error', message: errorText(err), profileId: TEST_PROFILE.id }, { event })
    setResponseStatus(event, 500)
    return { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } }
  }
})

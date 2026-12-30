import { answerMcp } from '../../../mcp/answer'
import { TEST_PROFILE, testCodeMatches } from '../../../mcp/test-access'

// TEST ONLY, to be removed when the login (/mcp) works in ChatGPT: /connect/<MCP_TEST_CODE>/mcp
export default defineEventHandler(async (event) => {
  if (!testCodeMatches(getRouterParam(event, 'code'), process.env.MCP_TEST_CODE)) throw createError({ statusCode: 404 })
  // Name as well as id: another database may have a real student under this number.
  const rows = await useDb()`SELECT 1 FROM student_profile WHERE id = ${TEST_PROFILE.id} AND name = ${TEST_PROFILE.name}`
  if (rows.length === 0) throw createError({ statusCode: 404 })
  return answerMcp(event, TEST_PROFILE.id)
})

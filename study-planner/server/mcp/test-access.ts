import { timingSafeEqual } from 'node:crypto'

// TEST ONLY: one fixed profile with made-up data, behind a long code in the address. Real students need a login first.
export const TEST_PROFILE = { id: 18, name: 'Eren' }
const MIN_CODE_LENGTH = 32

/** Whether the code in the address is the configured one. Without a (long enough) MCP_TEST_CODE the connection is off. */
export function testCodeMatches(given: string | undefined, configured: string | undefined): boolean {
  const expected = Buffer.from((configured ?? '').trim())
  const actual = Buffer.from(given ?? '')
  return expected.length >= MIN_CODE_LENGTH && actual.length === expected.length && timingSafeEqual(actual, expected)
}

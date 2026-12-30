import { loadRun } from '../../../utils/admin-runs'

/** One AI run with every request and answer. */
export default defineAdminHandler(async (event) => {
  const run = await loadRun(parseId(event))
  return run ? ok(run) : fail(event, 404, 'not_found')
})

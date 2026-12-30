import { z } from 'zod'
import { loadRuns, RUN_RESULTS, RUNS_PAGE } from '../../../utils/admin-runs'

const querySchema = z.object({
  offset: z.coerce.number().int().min(0).default(0),
  feature: z.string().max(32).optional(),
  profileId: z.coerce.number().int().positive().optional(),
  sessionId: z.guid().optional(),
  result: z.enum(RUN_RESULTS).optional()
})

/** AI runs, newest first. */
export default defineAdminHandler(async (event) => {
  const { offset, ...filter } = parseQuery(event, querySchema)
  const rows = await loadRuns(filter, offset)
  return ok({ rows: rows.slice(0, RUNS_PAGE), pageSize: RUNS_PAGE, hasMore: rows.length > RUNS_PAGE })
})

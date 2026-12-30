import { z } from 'zod'

const PAGE = 25
const querySchema = z.object({ offset: z.coerce.number().int().min(0).default(0), profileId: z.coerce.number().int().positive().optional() })

/** Levi chats, newest first; of all students or of one. */
export default defineAdminHandler(async (event) => {
  const { offset, profileId } = parseQuery(event, querySchema)
  const rows = await useDb()`
    SELECT s.id, COALESCE(p.name, 'Deleted profile ' || s.profile_id) AS student, s.created_at, s.updated_at,
      (SELECT COUNT(*)::int FROM agent_turns t WHERE t.session_id = s.id) AS turns,
      (SELECT LEFT(t.user_text, 120) FROM agent_turns t WHERE t.session_id = s.id ORDER BY t.turn_index LIMIT 1) AS title
    FROM agent_sessions s LEFT JOIN student_profile p ON p.id = s.profile_id
    WHERE ${profileId ?? null}::int IS NULL OR s.profile_id = ${profileId ?? null}
    ORDER BY s.updated_at DESC, s.id LIMIT ${PAGE + 1} OFFSET ${offset}`
  return ok({ rows: rows.slice(0, PAGE), pageSize: PAGE, hasMore: rows.length > PAGE })
})

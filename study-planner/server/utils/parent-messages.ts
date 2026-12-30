import { useDb } from './db'

export interface ParentMessageRow {
  id: number
  student: string
  body: string
  createdAt: string
  seenAt: string | null
}

/** Newest first. */
export async function listParentMessages(): Promise<ParentMessageRow[]> {
  return (await useDb()`
    SELECT m.id, p.name AS student, m.body, m.created_at AS "createdAt", m.seen_at AS "seenAt"
    FROM parent_messages m JOIN student_profile p ON p.id = m.profile_id
    ORDER BY m.id DESC LIMIT 20`) as unknown as ParentMessageRow[]
}

/** To one student, or to everyone (null). Returns how many students get it. */
export async function sendParentMessage(profileId: number | null, body: string): Promise<number> {
  const rows = await useDb()`
    INSERT INTO parent_messages (profile_id, body)
    SELECT p.id, ${body} FROM student_profile p WHERE ${profileId}::int IS NULL OR p.id = ${profileId}
    RETURNING id`
  return rows.length
}

/** Takes it back; a student who did not read it yet will not see it. */
export async function deleteParentMessage(id: number): Promise<boolean> {
  return (await useDb()`DELETE FROM parent_messages WHERE id = ${id} RETURNING id`).length > 0
}

import { useDb } from '../utils/db'

// A student's connection with ChatGPT. One row per connection; without the row every token of it is worthless.

/** Unused for this long, it has to be made again. */
const MAX_IDLE_DAYS = 90
/** ChatGPT may ask twice at once, or miss an answer: the previous token still works this long. */
const RETRY_SECONDS = 120

/** False when this code was already used. */
export async function addConnection(id: string, profileId: number): Promise<boolean> {
  const rows = await useDb()`INSERT INTO chatgpt_connections (id, profile_id) VALUES (${id}::uuid, ${profileId}) ON CONFLICT (id) DO NOTHING RETURNING id`
  return rows.length > 0
}

/** Whose connection this is, or null when it was disconnected. */
export async function profileOfConnection(id: string): Promise<number | null> {
  const rows = await useDb()`SELECT profile_id FROM chatgpt_connections WHERE id = ${id}::uuid`
  return rows[0] ? Number(rows[0].profile_id) : null
}

/** Trades in refresh token number `generation`: the number of the next one, or null. An old number means the token leaked, so the connection ends. */
export async function renewConnection(id: string, generation: number): Promise<number | null> {
  const sql = useDb()
  const next = await sql`
    UPDATE chatgpt_connections SET generation = generation + 1, renewed_at = NOW()
    WHERE id = ${id}::uuid AND generation = ${generation} AND renewed_at > NOW() - make_interval(days => ${MAX_IDLE_DAYS})
    RETURNING generation`
  if (next[0]) return Number(next[0].generation)
  const again = await sql`
    SELECT generation FROM chatgpt_connections
    WHERE id = ${id}::uuid AND generation = ${generation + 1} AND renewed_at > NOW() - make_interval(secs => ${RETRY_SECONDS})`
  if (again[0]) return Number(again[0].generation)
  await sql`DELETE FROM chatgpt_connections WHERE id = ${id}::uuid`
  return null
}

export async function isConnected(profileId: number): Promise<boolean> {
  return (await useDb()`SELECT 1 FROM chatgpt_connections WHERE profile_id = ${profileId} LIMIT 1`).length > 0
}

/** Ends every ChatGPT connection of the student, at once. */
export async function disconnect(profileId: number): Promise<void> {
  await useDb()`DELETE FROM chatgpt_connections WHERE profile_id = ${profileId}`
}

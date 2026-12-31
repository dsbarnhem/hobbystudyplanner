import type { IsoDate } from '#shared/types/planner'
import type { HomeAction, PutOffLevel } from '#shared/utils/engine-today'
import { useDb } from './db'

// Easy home (docs/design/08-today-suggestions.md section 9): the hidden switch per student and the log of what they chose.

/** One app_config row with the ids of the students who have it on: {"18": true}. No row = off for everyone. */
const KEY = 'easy_home'

export async function hasEasyHome(profileId: number): Promise<boolean> {
  return (await useDb()`SELECT 1 FROM app_config WHERE key = ${KEY} AND value ? ${String(profileId)}::text`).length > 0
}

/** False when there is no such student. */
export async function setEasyHome(profileId: number, on: boolean): Promise<boolean> {
  const sql = useDb()
  const id = String(profileId)
  if (!(await sql`SELECT 1 FROM student_profile WHERE id = ${profileId}`).length) return false
  if (on) {
    await sql`INSERT INTO app_config (key, value) VALUES (${KEY}, jsonb_build_object(${id}::text, true))
      ON CONFLICT (key) DO UPDATE SET value = app_config.value || EXCLUDED.value`
  } else await sql`UPDATE app_config SET value = value - ${id}::text WHERE key = ${KEY}`
  return true
}

export interface HomeChoice {
  action: HomeAction | 'must_shown' | 'undo'
  /** What the engine said, for actions that moved something away. */
  level?: PutOffLevel
  topicIds: number[]
}

/** What this student has seen today as "finish today". */
export async function loadShownMusts(profileId: number, day: IsoDate): Promise<Set<number>> {
  const rows = await useDb()`
    SELECT DISTINCT (t->>'id')::int AS id FROM home_choices, jsonb_array_elements(topics) t
    WHERE profile_id = ${profileId} AND day = ${day}::date AND action = 'must_shown'`
  return new Set(rows.map((r) => Number(r.id)))
}

/** Keeps the names and dates too: a topic can be moved or deleted later. A must is written once a day. Returns false when none of the topics are theirs. */
export async function saveHomeChoice(profileId: number, day: IsoDate, { action, level, topicIds }: HomeChoice): Promise<boolean> {
  const rows = await useDb()`
    WITH t AS (
      SELECT id, jsonb_build_object('id', id, 'examId', exam_id, 'subject', subject, 'topic', topic_or_section, 'date', scheduled_date::text) AS topic
      FROM study_items s
      WHERE profile_id = ${profileId} AND id = ANY(${topicIds}::int[])
    ), saved AS (
      INSERT INTO home_choices (profile_id, day, action, level, topics)
      SELECT ${profileId}, ${day}::date, ${action}, ${level ?? null}, jsonb_agg(topic ORDER BY id) FROM t
      WHERE ${action} <> 'must_shown' OR NOT EXISTS (
        SELECT 1 FROM home_choices c WHERE c.profile_id = ${profileId} AND c.day = ${day}::date AND c.action = 'must_shown' AND c.topics @> jsonb_build_array(jsonb_build_object('id', t.id))
      )
      HAVING COUNT(*) > 0
    )
    SELECT 1 FROM t`
  return rows.length > 0
}

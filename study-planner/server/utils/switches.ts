import { useDb } from './db'

// Hidden switches per student. One app_config row per switch, with the ids of the students who have it on: {"18": true}. No row = off for everyone.

/** `easy_home`: docs/design/08-today-suggestions.md. `new_engine`: docs/design/10-engine-replacement.md. */
export const SWITCHES = ['easy_home', 'new_engine'] as const
export type Switch = (typeof SWITCHES)[number]

export async function isOn(name: Switch, profileId: number): Promise<boolean> {
  return (await useDb()`SELECT 1 FROM app_config WHERE key = ${name} AND value ? ${String(profileId)}::text`).length > 0
}

/** The first plan of the new engine is a plan to say yes to. Until then `new_engine` holds true for this student, after it "planned". */
export async function needsFirstPlan(profileId: number): Promise<boolean> {
  return (await useDb()`SELECT 1 FROM app_config WHERE key = 'new_engine' AND value -> ${String(profileId)}::text = 'true'::jsonb`).length > 0
}

export async function firstPlanDone(profileId: number): Promise<void> {
  const id = String(profileId)
  await useDb()`UPDATE app_config SET value = value || jsonb_build_object(${id}::text, 'planned') WHERE key = 'new_engine' AND value ? ${id}::text`
}

/** False when there is no such student. */
export async function setSwitch(name: Switch, profileId: number, on: boolean): Promise<boolean> {
  const sql = useDb()
  const id = String(profileId)
  if (!(await sql`SELECT 1 FROM student_profile WHERE id = ${profileId}`).length) return false
  if (on) {
    await sql`INSERT INTO app_config (key, value) VALUES (${name}, jsonb_build_object(${id}::text, true))
      ON CONFLICT (key) DO UPDATE SET value = app_config.value || EXCLUDED.value`
  } else await sql`UPDATE app_config SET value = value - ${id}::text WHERE key = ${name}`
  return true
}

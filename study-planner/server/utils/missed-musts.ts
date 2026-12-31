import type { H3Event } from 'h3'
import type { IsoDate } from '#shared/types/planner'
import { missedMusts, type HomeChoiceRow, type MissedFacts } from '#shared/utils/missed-musts'
import { dutchDay } from './daily'
import { isOn } from './switches'

// The alert to the admin about topics that had to be done and were not (docs/design/08-today-suggestions.md section 8).

export interface MissedMustRow {
  id: number
  profileId: number
  student: string
  subject: string
  topic: string
  examDate: IsoDate
  dueDate: IsoDate
  facts: MissedFacts
}

const JOB = 'missed_musts'

/** Someone still studying after midnight has not missed anything yet. */
const DAY_STARTS_AT_HOUR = 4

/** This server's check of the day, so other requests wait for it or skip it without asking the database. */
let latest: { day: IsoDate; done: Promise<void> } | null = null

/** Looks for new ones of all students, once a day. Never throws: it runs along with a normal request. */
export function checkMissedMusts(event: H3Event): Promise<void> {
  const day = dutchDay(new Date(Date.now() - DAY_STARTS_AT_HOUR * 3_600_000))
  if (latest?.day !== day) {
    latest = {
      day,
      done: findNew(day).catch((err) => logError({ source: 'missed_musts', code: 'check_failed', message: errorText(err) }, { event, background: true }))
    }
  }
  return latest.done
}

async function findNew(day: IsoDate): Promise<void> {
  if (!(await claimDay(JOB, day))) return
  try {
    const students = await useDb()`SELECT id FROM student_profile ORDER BY id`
    const results = await Promise.allSettled(students.map(({ id }) => findNewOf(Number(id), day)))
    const failed = results.find((r) => r.status === 'rejected')
    if (failed) throw failed.reason
  } catch (err) {
    // This alert may not get lost: give the day back, so the next server that starts tries again. What was found stays.
    await saveDaily(JOB, { day: '' })
    throw err
  }
}

async function findNewOf(profileId: number, day: IsoDate): Promise<void> {
  const sql = useDb()
  const [snapshot, easyHome, choices, added] = await Promise.all([
    loadSnapshot(profileId, day),
    isOn('easy_home', profileId),
    sql`SELECT day::text AS day, action, (SELECT array_agg((t->>'id')::int) FROM jsonb_array_elements(topics) t) AS "topicIds"
        FROM home_choices WHERE profile_id = ${profileId} AND day > ${day}::date - 60 ORDER BY id`,
    sql`SELECT id, created_at::date::text AS day FROM study_items WHERE profile_id = ${profileId} AND scheduled_date BETWEEN ${day}::date - 7 AND ${day}::date`
  ])
  const missed = missedMusts(snapshot, choices as unknown as HomeChoiceRow[], new Map(added.map((r) => [Number(r.id), r.day as IsoDate])), easyHome)
  if (!missed.length) return
  await sql`
    INSERT INTO missed_musts (profile_id, item_id, due_date, subject, topic, exam_date, facts)
    SELECT ${profileId}, m."itemId", m."dueDate", m.subject, m.topic, m."examDate", m.facts
    FROM jsonb_to_recordset(${JSON.stringify(missed)}::jsonb) AS m("itemId" int, "dueDate" date, subject text, topic text, "examDate" date, facts jsonb)
    ON CONFLICT (item_id, due_date) DO NOTHING`
}

/** What the admin has not pressed Seen on yet, newest day first. */
export async function listMissedMusts(): Promise<MissedMustRow[]> {
  return (await useDb()`
    SELECT m.id, m.profile_id AS "profileId", p.name AS student, m.subject, m.topic, m.exam_date::text AS "examDate", m.due_date::text AS "dueDate", m.facts
    FROM missed_musts m JOIN student_profile p ON p.id = m.profile_id
    WHERE m.seen_at IS NULL ORDER BY m.due_date DESC, p.name, m.id`) as unknown as MissedMustRow[]
}

export async function markMissedSeen(id: number): Promise<boolean> {
  return (await useDb()`UPDATE missed_musts SET seen_at = COALESCE(seen_at, NOW()) WHERE id = ${id} RETURNING id`).length > 0
}

import type { NoteComment, NoteDiscussion, OwnNoteRef, Person, SharedNoteRef, SocialOverview } from '#shared/types/social'
import { useDb } from '../utils/db'
import type { ServiceResult } from './student'

type Row = Record<string, any>
const person = (id: unknown, name: unknown): Person => ({ id: Number(id), name: String(name) })

/** Everything about friends and shared notes in one read: for the home screen, the profile page and the notebook. */
export async function getOverview(profileId: number): Promise<ServiceResult<SocialOverview>> {
  const sql = useDb()
  const [people, shared, own, messages] = await Promise.all([
    sql`SELECT p.id, p.name, f.status, f.requester_id
        FROM student_profile p
        LEFT JOIN friendships f ON (f.requester_id = p.id AND f.addressee_id = ${profileId}) OR (f.addressee_id = p.id AND f.requester_id = ${profileId})
        WHERE p.id <> ${profileId} ORDER BY p.name, p.id`,
    sql`SELECT t.id, t.subject, t.name, o.id AS owner_id, o.name AS owner_name, r.seen_at IS NULL AS is_new,
          (SELECT COUNT(*) FROM topic_comments c WHERE c.topic_id = t.id AND c.profile_id <> ${profileId} AND c.created_at > r.seen_at)::int AS unread,
          (SELECT json_build_object('id', c.id, 'author', p.name) FROM topic_comments c JOIN student_profile p ON p.id = c.profile_id
           WHERE c.topic_id = t.id AND c.profile_id <> ${profileId} ORDER BY c.id DESC LIMIT 1) AS latest
        FROM topic_shares s
        JOIN topics t ON t.id = s.topic_id
        JOIN student_profile o ON o.id = t.profile_id
        LEFT JOIN topic_reads r ON r.topic_id = t.id AND r.profile_id = ${profileId}
        WHERE s.profile_id = ${profileId} ORDER BY t.subject, t.name, t.id`,
    sql`SELECT t.id, t.subject, t.name,
          (SELECT COALESCE(json_agg(json_build_object('id', p.id, 'name', p.name) ORDER BY p.name), '[]'::json)
           FROM topic_shares s JOIN student_profile p ON p.id = s.profile_id WHERE s.topic_id = t.id) AS shared_with,
          (SELECT COUNT(*) FROM topic_comments c WHERE c.topic_id = t.id)::int AS comments,
          (SELECT COUNT(*) FROM topic_comments c WHERE c.topic_id = t.id AND c.profile_id <> ${profileId}
             AND c.created_at > COALESCE(r.seen_at, '-infinity'::timestamptz))::int AS unread,
          (SELECT json_build_object('id', c.id, 'author', p.name) FROM topic_comments c JOIN student_profile p ON p.id = c.profile_id
           WHERE c.topic_id = t.id AND c.profile_id <> ${profileId} ORDER BY c.id DESC LIMIT 1) AS latest
        FROM topics t
        LEFT JOIN topic_reads r ON r.topic_id = t.id AND r.profile_id = ${profileId}
        WHERE t.profile_id = ${profileId}
          AND (EXISTS (SELECT 1 FROM topic_shares s WHERE s.topic_id = t.id) OR EXISTS (SELECT 1 FROM topic_comments c WHERE c.topic_id = t.id))
        ORDER BY t.subject, t.name, t.id`,
    sql`SELECT id, body FROM parent_messages WHERE profile_id = ${profileId} AND seen_at IS NULL ORDER BY id`
  ])
  const pick = (test: (r: Row) => boolean) => people.filter(test).map((r) => person(r.id, r.name))
  return {
    ok: true,
    data: {
      me: profileId,
      friends: pick((r) => r.status === 'accepted'),
      incoming: pick((r) => r.status === 'pending' && Number(r.requester_id) !== profileId),
      outgoing: pick((r) => r.status === 'pending' && Number(r.requester_id) === profileId),
      others: pick((r) => r.status == null),
      sharedWithMe: shared.map((r): SharedNoteRef => ({ topicId: Number(r.id), subject: r.subject, name: r.name, owner: person(r.owner_id, r.owner_name), isNew: r.is_new, unread: r.unread, latest: r.latest })),
      myNotes: own.map((r): OwnNoteRef => ({ topicId: Number(r.id), subject: r.subject, name: r.name, sharedWith: r.shared_with, comments: r.comments, unread: r.unread, latest: r.latest })),
      messages: messages.map((r) => ({ id: Number(r.id), body: r.body as string }))
    }
  }
}

export async function markMessageSeen(profileId: number, messageId: number): Promise<ServiceResult<{ seen: true }>> {
  const rows = await useDb()`UPDATE parent_messages SET seen_at = COALESCE(seen_at, NOW()) WHERE id = ${messageId} AND profile_id = ${profileId} RETURNING id`
  return rows.length ? { ok: true, data: { seen: true } } : { ok: false, error: 'not_found' }
}

/** Asks someone to be friends. When they already asked this student, that is a yes. Asking twice changes nothing. */
export async function requestFriend(profileId: number, otherId: number): Promise<ServiceResult<{ requested: true }>> {
  if (otherId === profileId) return { ok: false, error: 'validation' }
  const sql = useDb()
  const known = await sql`SELECT 1 FROM student_profile WHERE id = ${otherId}`
  if (!known.length) return { ok: false, error: 'not_found' }
  await sql`INSERT INTO friendships (requester_id, addressee_id) VALUES (${profileId}, ${otherId})
    ON CONFLICT (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id))
    DO UPDATE SET status = 'accepted' WHERE friendships.addressee_id = ${profileId}`
  return { ok: true, data: { requested: true } }
}

/** Only the student who was asked can say yes. */
export async function acceptFriend(profileId: number, otherId: number): Promise<ServiceResult<{ accepted: true }>> {
  const rows = await useDb()`UPDATE friendships SET status = 'accepted' WHERE requester_id = ${otherId} AND addressee_id = ${profileId} RETURNING id`
  return rows.length ? { ok: true, data: { accepted: true } } : { ok: false, error: 'not_found' }
}

/** Says no, takes a request back or ends a friendship. Notes shared between the two are not shared any more. */
export async function removeFriend(profileId: number, otherId: number): Promise<ServiceResult<{ removed: true }>> {
  const forget = [
    [profileId, otherId],
    [otherId, profileId]
  ] as const
  await useDb().transaction((txn) => [
    txn`DELETE FROM friendships WHERE (requester_id = ${profileId} AND addressee_id = ${otherId}) OR (requester_id = ${otherId} AND addressee_id = ${profileId})`,
    ...forget.flatMap(([owner, reader]) => [
      txn`DELETE FROM topic_shares s USING topics t WHERE t.id = s.topic_id AND t.profile_id = ${owner} AND s.profile_id = ${reader}`,
      txn`DELETE FROM topic_reads r USING topics t WHERE t.id = r.topic_id AND t.profile_id = ${owner} AND r.profile_id = ${reader}`
    ])
  ])
  return { ok: true, data: { removed: true } }
}

/** Shares an own note with exactly these friends. Anyone who is not a friend is left out. */
export async function shareTopic(profileId: number, topicId: number, friendIds: number[]): Promise<ServiceResult<{ shared: number }>> {
  const sql = useDb()
  const mine = await sql`SELECT 1 FROM topics WHERE id = ${topicId} AND profile_id = ${profileId}`
  if (!mine.length) return { ok: false, error: 'not_found' }
  const results = await sql.transaction((txn) => [
    txn`DELETE FROM topic_shares WHERE topic_id = ${topicId} AND NOT (profile_id = ANY(${friendIds}::int[]))`,
    txn`DELETE FROM topic_reads WHERE topic_id = ${topicId} AND profile_id <> ${profileId} AND NOT (profile_id = ANY(${friendIds}::int[]))`,
    txn`INSERT INTO topic_shares (topic_id, profile_id)
        SELECT ${topicId}, p.id FROM student_profile p
        JOIN friendships f ON f.status = 'accepted'
          AND ((f.requester_id = p.id AND f.addressee_id = ${profileId}) OR (f.addressee_id = p.id AND f.requester_id = ${profileId}))
        WHERE p.id = ANY(${friendIds}::int[])
        ON CONFLICT DO NOTHING`,
    txn`SELECT profile_id FROM topic_shares WHERE topic_id = ${topicId}`
  ])
  return { ok: true, data: { shared: results[3]!.length } }
}

/** The topic when this student may see it: their own, or shared with them. Anything else does not exist for them. */
async function visibleTopic(profileId: number, topicId: number): Promise<Row | null> {
  // An old task can still hold the note itself (noteOf in shared/utils/notes.ts).
  const rows = await useDb()`
    SELECT t.id, t.subject, t.name, t.profile_id, o.name AS owner_name,
      COALESCE(NULLIF(btrim(t.study_note), ''),
        (SELECT i.notes FROM study_items i WHERE i.topic_id = t.id AND i.kind <> 'revision' AND btrim(i.notes) <> '' ORDER BY i.id LIMIT 1), '') AS study_note
    FROM topics t JOIN student_profile o ON o.id = t.profile_id
    WHERE t.id = ${topicId}
      AND (t.profile_id = ${profileId} OR EXISTS (SELECT 1 FROM topic_shares s WHERE s.topic_id = t.id AND s.profile_id = ${profileId}))`
  return rows[0] ?? null
}

/** The note with its comments. Opening it counts as having read them. */
export async function openDiscussion(profileId: number, topicId: number): Promise<ServiceResult<NoteDiscussion>> {
  const topic = await visibleTopic(profileId, topicId)
  if (!topic) return { ok: false, error: 'not_found' }
  const [comments] = await useDb().transaction((txn) => [
    txn`SELECT c.id, c.parent_id, c.body, c.created_at, c.profile_id, p.name
        FROM topic_comments c JOIN student_profile p ON p.id = c.profile_id
        WHERE c.topic_id = ${topicId} ORDER BY c.id`,
    txn`INSERT INTO topic_reads (topic_id, profile_id) VALUES (${topicId}, ${profileId})
        ON CONFLICT (topic_id, profile_id) DO UPDATE SET seen_at = NOW()`
  ])
  const owner = person(topic.profile_id, topic.owner_name)
  return {
    ok: true,
    data: {
      topicId,
      subject: topic.subject,
      name: topic.name,
      owner,
      studyNote: topic.study_note,
      comments: comments!.map((r): NoteComment => ({
        id: Number(r.id),
        parentId: r.parent_id == null ? null : Number(r.parent_id),
        author: person(r.profile_id, r.name),
        body: r.body,
        createdAt: new Date(r.created_at).toISOString(),
        canDelete: owner.id === profileId || Number(r.profile_id) === profileId
      }))
    }
  }
}

/** Adds a comment, or a reply to one. A reply to a reply goes under the same comment. */
export async function addComment(profileId: number, topicId: number, input: { body: string; parentId?: number }): Promise<ServiceResult<{ id: number }>> {
  if (!(await visibleTopic(profileId, topicId))) return { ok: false, error: 'not_found' }
  const sql = useDb()
  const rows = input.parentId == null
    ? await sql`INSERT INTO topic_comments (topic_id, profile_id, body) VALUES (${topicId}, ${profileId}, ${input.body}) RETURNING id`
    : await sql`INSERT INTO topic_comments (topic_id, profile_id, parent_id, body)
        SELECT ${topicId}, ${profileId}, COALESCE(c.parent_id, c.id), ${input.body} FROM topic_comments c
        WHERE c.id = ${input.parentId} AND c.topic_id = ${topicId} RETURNING id`
  return rows[0] ? { ok: true, data: { id: Number(rows[0].id) } } : { ok: false, error: 'not_found' }
}

/** Own comments, and any comment on an own note. Its replies go with it. */
export async function deleteComment(profileId: number, commentId: number): Promise<ServiceResult<{ deleted: true }>> {
  const rows = await useDb()`
    DELETE FROM topic_comments c USING topics t
    WHERE c.id = ${commentId} AND t.id = c.topic_id AND (t.profile_id = ${profileId}
      OR (c.profile_id = ${profileId} AND EXISTS (SELECT 1 FROM topic_shares s WHERE s.topic_id = t.id AND s.profile_id = ${profileId})))
    RETURNING c.id`
  return rows.length ? { ok: true, data: { deleted: true } } : { ok: false, error: 'not_found' }
}

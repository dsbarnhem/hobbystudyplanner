import type { SocialOverview } from '../types/social'

/** Longest message a parent can send. */
export const MAX_PARENT_MESSAGE_CHARS = 300

/** One message of the parent, or one thing a friend did that this student has not looked at yet. `key` changes when there is something newer to tell. */
export type SocialNews =
  | { kind: 'message'; key: string; id: number; body: string }
  | { kind: 'request'; key: string; name: string }
  | { kind: 'note'; key: string; name: string; topicId: number; topic: string; subject: string }
  | { kind: 'comments'; key: string; name: string; topicId: number; topic: string; subject: string; own: boolean; count: number; commentId: number }

export function socialNews(o: SocialOverview): SocialNews[] {
  const list: SocialNews[] = o.messages.map((m) => ({ kind: 'message', key: `message-${m.id}`, id: m.id, body: m.body }))
  for (const p of o.incoming) list.push({ kind: 'request', key: `request-${p.id}`, name: p.name })
  for (const n of o.sharedWithMe) {
    if (n.isNew) list.push({ kind: 'note', key: `note-${n.topicId}`, name: n.owner.name, topicId: n.topicId, topic: n.name, subject: n.subject })
  }
  for (const [own, notes] of [[false, o.sharedWithMe], [true, o.myNotes]] as const) {
    for (const n of notes) {
      if (n.unread && n.latest) list.push({ kind: 'comments', key: `comment-${n.latest.id}`, name: n.latest.author, topicId: n.topicId, topic: n.name, subject: n.subject, own, count: n.unread, commentId: n.latest.id })
    }
  }
  return list
}

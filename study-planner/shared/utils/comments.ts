import type { NoteComment } from '../types/social'

export const MAX_COMMENT_CHARS = 1_000

export interface CommentThread extends NoteComment {
  replies: NoteComment[]
}

/** Comments with their replies, oldest first. A reply whose comment is gone is left out. */
export function commentThreads(comments: readonly NoteComment[]): CommentThread[] {
  const sorted = [...comments].sort((a, b) => a.id - b.id)
  return sorted.filter((c) => c.parentId == null).map((c) => ({ ...c, replies: sorted.filter((r) => r.parentId === c.id) }))
}

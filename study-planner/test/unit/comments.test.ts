import { describe, expect, it } from 'vitest'
import en from '../../i18n/locales/en.json'
import nl from '../../i18n/locales/nl.json'
import type { NoteComment } from '../../shared/types/social'
import { commentThreads } from '../../shared/utils/comments'

const comment = (id: number, parentId: number | null = null): NoteComment => ({
  id, parentId, author: { id: 1, name: 'Eren' }, body: `c${id}`, createdAt: '2026-12-14T10:00:00.000Z', canDelete: true
})

describe('commentThreads', () => {
  it('puts replies under their comment, oldest first', () => {
    const threads = commentThreads([comment(5, 1), comment(2), comment(1), comment(3, 1)])
    expect(threads.map((t) => [t.id, t.replies.map((r) => r.id)])).toEqual([[1, [3, 5]], [2, []]])
  })
  it('leaves out a reply whose comment is gone', () => {
    expect(commentThreads([comment(4, 9)])).toEqual([])
  })
})

it('has the same friends texts in both languages', () => {
  expect(Object.keys(nl.ui.social)).toEqual(Object.keys(en.ui.social))
})

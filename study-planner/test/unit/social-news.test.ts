import { describe, expect, it } from 'vitest'
import type { SocialOverview } from '../../shared/types/social'
import { socialNews } from '../../shared/utils/social-news'

const empty: SocialOverview = { me: 1, friends: [], incoming: [], outgoing: [], others: [], sharedWithMe: [], myNotes: [], messages: [] }
const ben = { id: 2, name: 'Ben' }
const shared = { topicId: 7, subject: 'Biology', name: 'Cells', owner: ben, isNew: false, unread: 0, latest: null }
const own = { topicId: 8, subject: 'Maths', name: 'Fractions', sharedWith: [ben], comments: 4, unread: 0, latest: null }

describe('socialNews', () => {
  it('has nothing to tell when all is read', () => {
    expect(socialNews({ ...empty, friends: [ben], outgoing: [ben], sharedWithMe: [shared], myNotes: [own] })).toEqual([])
  })
  it('tells messages of the parent first, then requests, new notes and comments', () => {
    const news = socialNews({
      ...empty,
      messages: [{ id: 5, body: 'Good luck!' }],
      incoming: [ben],
      sharedWithMe: [{ ...shared, isNew: true }, { ...shared, topicId: 9, unread: 1, latest: { id: 30, author: 'Cas' } }],
      myNotes: [{ ...own, unread: 2, latest: { id: 31, author: 'Ben' } }]
    })
    expect(news.map((n) => n.key)).toEqual(['message-5', 'request-2', 'note-7', 'comment-30', 'comment-31'])
    expect(news[4]).toMatchObject({ own: true, count: 2, name: 'Ben', commentId: 31 })
  })
  it('gets a new key when a newer comment comes in, so it is told again', () => {
    const key = (id: number) => socialNews({ ...empty, myNotes: [{ ...own, unread: 1, latest: { id, author: 'Ben' } }] })[0]!.key
    expect(key(1)).not.toBe(key(2))
  })
})

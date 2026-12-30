/** Friends, shared notes and their comments. */

export interface Person {
  id: number
  name: string
}

/** A note of a friend that this student may read. */
export interface SharedNoteRef {
  topicId: number
  subject: string
  name: string
  owner: Person
  /** Never opened yet. */
  isNew: boolean
  /** Comments of others since the last look. */
  unread: number
  /** The newest of those. */
  latest: { id: number; author: string } | null
}

/** One of the student's own notes that is shared or has comments. */
export interface OwnNoteRef {
  topicId: number
  subject: string
  name: string
  sharedWith: Person[]
  comments: number
  unread: number
  /** The newest of those. */
  latest: { id: number; author: string } | null
}

export interface SocialOverview {
  /** This student's own id. */
  me: number
  friends: Person[]
  /** They asked this student. */
  incoming: Person[]
  /** This student asked them. */
  outgoing: Person[]
  /** Everyone else in the app. */
  others: Person[]
  sharedWithMe: SharedNoteRef[]
  myNotes: OwnNoteRef[]
  /** From the parent (admin), not read yet. */
  messages: { id: number; body: string }[]
}

export interface NoteComment {
  id: number
  parentId: number | null
  author: Person
  body: string
  createdAt: string
  /** Own comments, and every comment on an own note. */
  canDelete: boolean
}

export interface NoteDiscussion {
  topicId: number
  subject: string
  name: string
  owner: Person
  studyNote: string
  comments: NoteComment[]
}

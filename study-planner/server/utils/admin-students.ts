import type { IsoDate, StudentMemory } from '#shared/types/planner'
import { loadMemories } from '../agent/memory'
import { loadSnapshot, useDb } from './db'
import { isOn } from './switches'
import { studentDetail, studentReport, type StudentDetail, type StudentReport } from './student-report'

interface StudentFacts {
  id: number
  name: string
  schoolYear: string
  lastChat: string | null
  /** The last 30 days. */
  questions: number
  cost: number
}
export interface AdminComment {
  id: number
  author: string
  owner: string
  topic: string
  body: string
  createdAt: string
}
export type AdminStudent = StudentFacts & StudentReport
export type AdminStudentDetail = StudentFacts & StudentDetail & { memories: StudentMemory[]; friends: string[]; comments: AdminComment[]; easyHome: boolean; newEngine: boolean }

/** All students, or the one with this id. */
async function loadFacts(id: number | null): Promise<StudentFacts[]> {
  return (await useDb()`
    SELECT p.id, p.name, p.school_year AS "schoolYear",
      (SELECT MAX(s.updated_at) FROM agent_sessions s WHERE s.profile_id = p.id) AS "lastChat",
      COUNT(u.id) FILTER (WHERE u.feature = 'chat')::int AS questions, COALESCE(SUM(u.cost), 0)::float8 AS cost
    FROM student_profile p LEFT JOIN ai_usage u ON u.profile_id = p.id AND u.created_at > NOW() - INTERVAL '30 days'
    WHERE ${id}::int IS NULL OR p.id = ${id}
    GROUP BY p.id ORDER BY p.name`) as unknown as StudentFacts[]
}

export const listAdminStudents = async (today: IsoDate): Promise<AdminStudent[]> =>
  Promise.all((await loadFacts(null)).map(async (f) => ({ ...f, ...studentReport(await loadSnapshot(f.id, today)) })))

async function loadFriendNames(id: number): Promise<string[]> {
  const rows = await useDb()`SELECT p.name FROM friendships f JOIN student_profile p ON p.id IN (f.requester_id, f.addressee_id) AND p.id <> ${id}
    WHERE f.status = 'accepted' AND ${id} IN (f.requester_id, f.addressee_id) ORDER BY p.name`
  return rows.map((r) => r.name as string)
}

/** The newest comments this student wrote, or that others wrote on their notes. */
async function loadComments(id: number): Promise<AdminComment[]> {
  return (await useDb()`
    SELECT c.id, a.name AS author, o.name AS owner, t.name AS topic, c.body, c.created_at AS "createdAt"
    FROM topic_comments c JOIN topics t ON t.id = c.topic_id
    JOIN student_profile a ON a.id = c.profile_id JOIN student_profile o ON o.id = t.profile_id
    WHERE c.profile_id = ${id} OR t.profile_id = ${id}
    ORDER BY c.id DESC LIMIT 50`) as unknown as AdminComment[]
}

export async function loadAdminStudent(id: number, today: IsoDate): Promise<AdminStudentDetail | null> {
  const [[facts], snapshot, memories, friends, comments, easyHome] = await Promise.all([loadFacts(id), loadSnapshot(id, today), loadMemories(id), loadFriendNames(id), loadComments(id), isOn('easy_home', id)])
  return facts ? { ...facts, ...studentDetail(snapshot), memories, friends, comments, easyHome, newEngine: snapshot.newEngine ?? false } : null
}

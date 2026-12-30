import { z } from 'zod'
import { countRecentProblems } from '../../utils/admin-runs'
import { listAdminStudents } from '../../utils/admin-students'

/** The numbers on the admin tabs: what needs a look now. */
export default defineAdminHandler(async (event) => {
  const { today } = parseQuery(event, z.object({ today: isoDateSchema }))
  const [students, problems] = await Promise.all([listAdminStudents(today), countRecentProblems()])
  return ok({ students: students.filter((s) => s.overdue.length || s.exams.some((e) => e.risk === 'at_risk')).length, ...problems })
})

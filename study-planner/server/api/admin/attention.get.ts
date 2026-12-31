import { z } from 'zod'
import { countRecentProblems } from '../../utils/admin-runs'
import { listAdminStudents } from '../../utils/admin-students'
import { checkMissedMusts, listMissedMusts } from '../../utils/missed-musts'

/** The numbers on the admin tabs: what needs a look now. */
export default defineAdminHandler(async (event) => {
  const { today } = parseQuery(event, z.object({ today: isoDateSchema }))
  await checkMissedMusts(event)
  const [students, problems, missed] = await Promise.all([listAdminStudents(today), countRecentProblems(), listMissedMusts()])
  return ok({ students: students.filter((s) => s.overdue.length || s.exams.some((e) => e.risk === 'at_risk')).length, missed: missed.length, ...problems })
})

import type { H3Event } from 'h3'
import { z } from 'zod'
import { countRecentProblems } from '../../utils/admin-runs'
import { listAdminStudents } from '../../utils/admin-students'
import { checkMissedMusts, listMissedMusts } from '../../utils/missed-musts'

/** The other numbers stay visible when this one fails. The Students tab itself shows the error. */
const missedCount = (event: H3Event) =>
  listMissedMusts().then((m) => m.length, (err) => {
    logError({ source: 'missed_musts', code: 'list_failed', message: errorText(err) }, { event, background: true })
    return 0
  })

/** The numbers on the admin tabs: what needs a look now. */
export default defineAdminHandler(async (event) => {
  const { today } = parseQuery(event, z.object({ today: isoDateSchema }))
  await checkMissedMusts(event)
  const [students, problems, missed] = await Promise.all([listAdminStudents(today), countRecentProblems(), missedCount(event)])
  return ok({ students: students.filter((s) => s.overdue.length || s.exams.some((e) => e.risk === 'at_risk')).length, missed, ...problems })
})

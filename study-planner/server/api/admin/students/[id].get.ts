import { z } from 'zod'
import { loadAdminStudent } from '../../../utils/admin-students'

export default defineAdminHandler(async (event) => {
  const { today } = parseQuery(event, z.object({ today: isoDateSchema }))
  const student = await loadAdminStudent(parseId(event), today)
  return student ? ok(student) : fail(event, 404, 'not_found')
})

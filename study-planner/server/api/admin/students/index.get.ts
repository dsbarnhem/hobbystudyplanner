import { z } from 'zod'
import { listAdminStudents } from '../../../utils/admin-students'

/** Every student with how they are doing. */
export default defineAdminHandler(async (event) => {
  const { today } = parseQuery(event, z.object({ today: isoDateSchema }))
  return ok({ students: await listAdminStudents(today) })
})

import { markMissedSeen } from '../../../../utils/missed-musts'

export default defineAdminHandler(async (event) => {
  const id = parseId(event)
  return (await markMissedSeen(id)) ? ok({ id }) : fail(event, 404, 'not_found')
})

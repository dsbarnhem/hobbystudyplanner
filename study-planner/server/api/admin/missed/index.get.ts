import { checkMissedMusts, listMissedMusts } from '../../../utils/missed-musts'

/** Topics that had to be done and were not, until the admin has seen them. */
export default defineAdminHandler(async (event) => {
  await checkMissedMusts(event)
  return ok({ missed: await listMissedMusts() })
})

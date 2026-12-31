import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { CalendarService } from '../../services'

const bodySchema = z.object({ today: isoDateSchema }).strict()

/** "Skip for today" on the homework card: no homework from today, on every device. */
export default defineApiHandler(async (event) => {
  const profileId = requireProfileId(event)
  const { today } = await parseBody(event, bodySchema)
  const res = await CalendarService.setNoHomework(profileId, today)
  if (!res.ok) return fail(event, errorStatus(res.error), res.error)
  return ok(res.data)
})

import { z } from 'zod'
import { setSwitch, SWITCHES } from '../../../../utils/switches'

const bodySchema = z.object({ name: z.enum(SWITCHES), on: z.boolean() }).strict()

export default defineAdminHandler(async (event) => {
  const { name, on } = await parseBody(event, bodySchema)
  return (await setSwitch(name, parseId(event), on)) ? ok({ on }) : fail(event, 404, 'not_found')
})

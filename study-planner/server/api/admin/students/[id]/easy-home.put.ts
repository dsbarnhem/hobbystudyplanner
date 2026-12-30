import { z } from 'zod'
import { setEasyHome } from '../../../../utils/easy-home'

const bodySchema = z.object({ on: z.boolean() }).strict()

export default defineAdminHandler(async (event) => {
  const { on } = await parseBody(event, bodySchema)
  return (await setEasyHome(parseId(event), on)) ? ok({ on }) : fail(event, 404, 'not_found')
})

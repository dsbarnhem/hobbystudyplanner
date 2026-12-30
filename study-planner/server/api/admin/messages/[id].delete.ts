import { deleteParentMessage } from '../../../utils/parent-messages'

export default defineAdminHandler(async (event) => {
  const id = parseId(event)
  return (await deleteParentMessage(id)) ? ok({ deletedId: id }) : fail(event, 404, 'not_found')
})

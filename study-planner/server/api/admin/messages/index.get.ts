import { listParentMessages } from '../../../utils/parent-messages'

export default defineAdminHandler(async () => ok({ messages: await listParentMessages() }))

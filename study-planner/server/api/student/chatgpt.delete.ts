import { ChatGptService } from '../../services'

export default defineApiHandler(async (event) => {
  await ChatGptService.disconnect(requireProfileId(event))
  return ok({ connected: false })
})

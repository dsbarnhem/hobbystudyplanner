import { ChatGptService } from '../../services'

export default defineApiHandler(async (event) => ok({ connected: await ChatGptService.isConnected(requireProfileId(event)) }))

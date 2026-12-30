import { loadSentPrompts } from '../../../../utils/admin-runs'

/** The instructions this agent sent, as logged. */
export default defineAdminHandler(async (event) => ok({ prompts: await loadSentPrompts(getRouterParam(event, 'feature') ?? '') }))

import { loadAgentSums } from '../../../utils/admin-runs'

/** What each agent did in the last 30 days, also per version of its instructions. */
export default defineAdminHandler(async () => ok(await loadAgentSums()))

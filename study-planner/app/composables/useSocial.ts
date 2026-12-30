import type { SocialOverview } from '#shared/types/social'
import { ApiError } from '~/composables/useApi'

/** Friends, shared notes and new comments. One overview for every place that shows a part of it. */
export function useSocial() {
  const api = useApi()
  const { t } = useI18n()
  const { notify } = usePlanner()
  const { errorText } = useUiText()
  const overview = useState<SocialOverview | null>('social.overview', () => null)
  /** Bumped when all state is wiped (logout), so an answer for the previous student is dropped. */
  const epoch = useState<number>('planner.planEpoch', () => 0)

  /** False when it did not work. What was loaded before stays on screen. */
  async function load(): Promise<boolean> {
    const started = epoch.value
    try {
      const data = await api.getSocial()
      if (started === epoch.value) overview.value = data
      return true
    } catch (e) {
      reportClientError('caught', e)
      return false
    }
  }

  /** Runs a change and reads the overview again. A failure shows as a toast. */
  async function change(action: () => Promise<unknown>, done = ''): Promise<boolean> {
    try {
      await action()
    } catch (e) {
      reportClientError('caught', e)
      const code = e instanceof ApiError ? e.code : 'network'
      if (code !== 'pin_required') notify(errorText(code))
      return false
    }
    if (done) notify(done)
    await load()
    return true
  }

  return {
    overview,
    load,
    change,
    ask: (p: { id: number; name: string }) => change(() => api.requestFriend(p.id), t('ui.social.sent', { name: p.name })),
    accept: (p: { id: number; name: string }) => change(() => api.acceptFriend(p.id), t('ui.social.nowFriends', { name: p.name })),
    gotMessage: (id: number) => change(() => api.markMessageSeen(id)),
    remove: (p: { id: number }) => change(() => api.removeFriend(p.id))
  }
}

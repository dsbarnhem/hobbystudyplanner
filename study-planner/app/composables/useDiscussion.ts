import type { NoteDiscussion } from '#shared/types/social'

/** One note with its comments. Loading it marks them as read, so the overview is read again after it. */
export function useDiscussion(topicId: () => number | null) {
  const api = useApi()
  const { load: loadOverview } = useSocial()
  const discussion = ref<NoteDiscussion | null>(null)
  const failed = ref(false)

  async function load() {
    const id = topicId()
    if (id == null) return
    failed.value = false
    try {
      const data = await api.getDiscussion(id)
      if (topicId() !== id) return // another note was opened meanwhile
      discussion.value = data
      void loadOverview()
    } catch (e) {
      reportClientError('caught', e)
      if (topicId() === id) failed.value = true
    }
  }

  return { discussion, failed, load }
}

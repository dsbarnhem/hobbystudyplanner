import { socialNews, type SocialNews } from '#shared/utils/social-news'

export interface NewsLine {
  key: string
  kind: SocialNews['kind']
  icon: string
  text: string
  /** Where it is to be seen. A message has no place: it is read right here. */
  to?: { path: string; query: Record<string, string> }
  messageId?: number
}

/** Messages of the parent and what friends did, not looked at yet, as lines to show: on Home and in Levi's bubble. */
export function useFriendNews() {
  const { t } = useI18n()
  const { overview } = useSocial()

  function line(n: SocialNews): NewsLine {
    if (n.kind === 'message') return { key: n.key, kind: n.kind, icon: '💌', text: n.body, messageId: n.id }
    if (n.kind === 'request') return { key: n.key, kind: n.kind, icon: '👋', text: t('ui.social.wants', { name: n.name }), to: { path: '/profile', query: {} } }
    if (n.kind === 'note') return { key: n.key, kind: n.kind, icon: '📝', text: t('ui.social.newNote', { name: n.name, topic: n.topic, subject: n.subject }), to: { path: '/notes', query: { shared: String(n.topicId) } } }
    const place: Record<string, string> = n.own ? { subject: n.subject, topic: String(n.topicId) } : { shared: String(n.topicId) }
    return {
      key: n.key,
      kind: n.kind,
      icon: '💬',
      text: n.count === 1 ? t('ui.social.newComment', { name: n.name, topic: n.topic }) : t('ui.social.newComments', { count: n.count, topic: n.topic }),
      to: { path: '/notes', query: { ...place, comment: String(n.commentId) } }
    }
  }

  return computed(() => (overview.value ? socialNews(overview.value).map(line) : []))
}

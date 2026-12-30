<script setup lang="ts">
import type { NoteComment, NoteDiscussion } from '#shared/types/social'
import { commentThreads, MAX_COMMENT_CHARS } from '#shared/utils/comments'

// The comments on one note, for its owner and for the friends it is shared with.
const props = defineProps<{ discussion: NoteDiscussion }>()
const emit = defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const api = useApi()
const { change } = useSocial()

const threads = computed(() => commentThreads(props.discussion.comments))
const text = ref('')
const replyText = ref('')
const replyTo = ref<number | null>(null)
const busy = ref(false)

const when = (iso: string) => new Intl.DateTimeFormat(locale.value, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

async function run(action: () => Promise<unknown>): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  const ok = await change(action)
  busy.value = false
  if (ok) emit('changed')
  return ok
}

async function send() {
  const body = text.value.trim()
  if (body && (await run(() => api.addComment(props.discussion.topicId, body)))) text.value = ''
}

async function sendReply(parentId: number) {
  const body = replyText.value.trim()
  if (body && (await run(() => api.addComment(props.discussion.topicId, body, parentId)))) replyTo.value = null
}

const listEl = ref<HTMLElement | null>(null)
const route = useRoute()
// A link to a new comment goes to that comment.
onMounted(() => listEl.value?.querySelector(`[data-comment="${Number(route.query.comment)}"]`)?.scrollIntoView({ block: 'center' }))

function openReply(id: number) {
  replyTo.value = replyTo.value === id ? null : id
  replyText.value = ''
}

function removeComment(c: NoteComment) {
  if (window.confirm(t('ui.social.confirmDelete'))) void run(() => api.deleteComment(c.id))
}
</script>

<template>
  <section class="space-y-3" :aria-label="t('ui.social.comments')">
    <h3 class="font-bold">💬 {{ t('ui.social.comments') }}</h3>
    <p v-if="!threads.length" class="text-sm text-slate-500">{{ t('ui.social.noComments') }}</p>
    <ul ref="listEl" class="space-y-3">
      <li v-for="thread in threads" :key="thread.id" class="space-y-2">
        <div v-for="c in [thread, ...thread.replies]" :key="c.id" :data-comment="c.id" class="rounded-2xl bg-slate-50 px-4 py-2" :class="{ 'ml-6': c.parentId != null }">
          <p class="flex flex-wrap items-baseline gap-x-2">
            <span class="font-bold">{{ c.author.name }}</span>
            <span class="text-xs text-slate-500">{{ when(c.createdAt) }}</span>
          </p>
          <p class="break-words whitespace-pre-wrap">{{ c.body }}</p>
          <button v-if="c.canDelete" type="button" class="min-h-11 text-sm font-semibold text-slate-500 hover:underline" :disabled="busy" @click="removeComment(c)">{{ t('ui.social.delete') }}</button>
        </div>
        <button v-if="replyTo !== thread.id" type="button" class="ml-6 min-h-11 text-sm font-semibold text-indigo-700 hover:underline" @click="openReply(thread.id)">↩ {{ t('ui.social.reply') }}</button>
        <form v-else class="ml-6 flex flex-wrap gap-2" :data-ui-saved="!replyText.trim()" @submit.prevent="sendReply(thread.id)">
          <textarea v-model="replyText" class="input min-w-48 flex-1" rows="1" :maxlength="MAX_COMMENT_CHARS" :placeholder="t('ui.social.replyPlaceholder')" :aria-label="t('ui.social.replyPlaceholder')" />
          <button class="btn btn-soft" type="button" @click="openReply(thread.id)">{{ t('ui.cancel') }}</button>
          <button class="btn btn-primary" type="submit" :disabled="busy || !replyText.trim()">{{ t('ui.social.send') }}</button>
        </form>
      </li>
    </ul>
    <form class="flex flex-wrap gap-2" :data-ui-saved="!text.trim()" @submit.prevent="send">
      <textarea v-model="text" class="input min-w-48 flex-1" rows="2" :maxlength="MAX_COMMENT_CHARS" :placeholder="t('ui.social.commentPlaceholder')" :aria-label="t('ui.social.commentLabel')" />
      <button class="btn btn-primary self-end" type="submit" :disabled="busy || !text.trim()">{{ t('ui.social.send') }}</button>
    </form>
  </section>
</template>

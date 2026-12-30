<script setup lang="ts">
// Above an own note: share it with friends, and read and answer their comments. Levi does not read along (data-ui-ignore).
const props = defineProps<{ topicId: number }>()

const { t } = useI18n()
const api = useApi()
const { closeModal } = usePlanner()
const { overview, load, change } = useSocial()
const { discussion, failed, load: loadComments } = useDiscussion(() => props.topicId)

const open = ref<'share' | 'comments' | null>(null)
const picked = ref<number[]>([])
const saving = ref(false)

const note = computed(() => overview.value?.myNotes.find((n) => n.topicId === props.topicId))
const sharedWith = computed(() => note.value?.sharedWith ?? [])
const names = (people: { name: string }[]) => people.map((p) => p.name).join(', ')
const pickChanged = computed(() => [...picked.value].sort().join() !== sharedWith.value.map((p) => p.id).sort().join())

function toggle(panel: 'share' | 'comments') {
  open.value = open.value === panel ? null : panel
  if (open.value === 'share') {
    picked.value = sharedWith.value.map((p) => p.id)
    if (!overview.value) void load()
  }
  if (open.value === 'comments') void loadComments()
}

async function save() {
  if (saving.value) return
  saving.value = true
  const chosen = (overview.value?.friends ?? []).filter((f) => picked.value.includes(f.id))
  const ok = await change(() => api.shareTopic(props.topicId, chosen.map((f) => f.id)), chosen.length ? t('ui.social.shareSaved', { names: names(chosen) }) : t('ui.social.shareStopped'))
  saving.value = false
  if (ok) open.value = null
}

const route = useRoute()
onMounted(() => {
  if (!overview.value) void load()
  // A link to a new comment opens the comments right away.
  if (route.query.comment && route.query.topic === String(props.topicId)) toggle('comments')
})
</script>

<template>
  <div class="space-y-2" data-ui-ignore>
    <div class="flex flex-wrap gap-2">
      <button class="btn max-w-full" :class="open === 'share' ? 'btn-primary' : 'btn-soft'" type="button" :aria-expanded="open === 'share'" @click="toggle('share')">
        <span aria-hidden="true">👥</span> <span class="truncate">{{ sharedWith.length ? t('ui.social.sharedWith', { names: names(sharedWith) }) : t('ui.social.share') }}</span>
      </button>
      <button v-if="sharedWith.length || note?.comments" class="btn" :class="open === 'comments' ? 'btn-primary' : 'btn-soft'" type="button" :aria-expanded="open === 'comments'" @click="toggle('comments')">
        <span aria-hidden="true">💬</span> {{ note?.comments ? t('ui.social.commentCount', { count: note.comments }, note.comments) : t('ui.social.comments') }}
        <span v-if="note?.unread" class="rounded-full bg-indigo-600 px-2 text-xs text-white">{{ note.unread }}<span class="sr-only"> {{ t('ui.social.new') }}</span></span>
      </button>
    </div>

    <form v-if="open === 'share' && overview" class="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3" @submit.prevent="save">
      <template v-if="overview.friends.length">
        <p class="font-bold">{{ t('ui.social.shareTitle') }}</p>
        <label v-for="f in overview.friends" :key="f.id" class="flex min-h-11 items-center gap-3 rounded-xl bg-white px-3 font-semibold">
          <input v-model="picked" type="checkbox" class="size-5 shrink-0" :value="f.id" />
          <span class="min-w-0 truncate">{{ f.name }}</span>
        </label>
        <p class="text-sm text-slate-600">{{ t('ui.social.shareHint') }}</p>
        <div class="flex justify-end gap-2">
          <button class="btn btn-soft" type="button" @click="open = null">{{ t('ui.cancel') }}</button>
          <button class="btn btn-primary" type="submit" :disabled="saving || !pickChanged">{{ t('ui.save') }}</button>
        </div>
      </template>
      <div v-else class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-slate-600">{{ t('ui.social.needFriendHint') }}</p>
        <NuxtLink to="/profile" class="btn btn-primary" @click="closeModal()">{{ t('ui.social.needFriend') }}</NuxtLink>
      </div>
    </form>

    <div v-if="open === 'comments'" class="max-h-[60dvh] overflow-y-auto rounded-2xl border border-indigo-200 bg-white p-3">
      <NoteComments v-if="discussion" :discussion="discussion" @changed="loadComments" />
      <div v-else-if="failed" class="flex flex-wrap items-center gap-2" role="alert">
        <p class="text-sm">{{ t('ui.social.loadFailed') }}</p>
        <button class="btn btn-soft" type="button" @click="loadComments">{{ t('ui.retry') }}</button>
      </div>
      <div v-else class="h-12 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />
    </div>
  </div>
</template>

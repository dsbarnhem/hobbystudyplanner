<script setup lang="ts">
import { parseNoteBlocks, serializeNoteBlocks } from '#shared/utils/notes'

// Notes page, "Shared with me": the notes of friends on the left, the picked one with its comments on the right. Read only.
const props = defineProps<{ topicId?: number }>()

const { t } = useI18n()
const { overview } = useSocial()
const notes = computed(() => overview.value?.sharedWithMe ?? [])

const pickedId = ref<number | null>(props.topicId ?? null)
/** Phone: the list and the note take turns, like in the notebook. */
const noteOpen = ref(props.topicId != null)
const openId = computed(() => (notes.value.some((n) => n.topicId === pickedId.value) ? pickedId.value : null))
const { discussion, failed, load } = useDiscussion(() => openId.value)

/** Rebuilt from safe blocks: this text was written by someone else. */
const content = computed(() => serializeNoteBlocks(parseNoteBlocks(discussion.value?.studyNote)))

watch(
  openId,
  (id) => {
    discussion.value = null
    if (id != null) void load()
    else noteOpen.value = false
  },
  { immediate: true }
)

function open(id: number) {
  pickedId.value = id
  noteOpen.value = true
}
</script>

<template>
  <section class="card grid gap-5 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]" data-ui-ignore>
    <ul class="space-y-3 p-1" :class="{ 'max-md:hidden': noteOpen }">
      <li v-for="n in notes" :key="n.topicId">
        <button
          type="button"
          class="flex min-h-16 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition"
          :class="n.topicId === openId ? 'bg-indigo-100 text-indigo-900 ring-indigo-400' : 'bg-slate-50 ring-slate-200 hover:bg-slate-100'"
          :aria-current="n.topicId === openId ? 'true' : undefined"
          @click="open(n.topicId)"
        >
          <span class="min-w-0 flex-1">
            <span class="block font-semibold break-words hyphens-auto">{{ n.name }}</span>
            <span class="block truncate text-sm text-slate-500">{{ n.subject }} · {{ t('ui.social.by', { name: n.owner.name }) }}</span>
          </span>
          <span v-if="n.isNew" class="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{{ t('ui.social.new') }}</span>
          <span v-else-if="n.unread" class="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">
            <span aria-hidden="true">💬 {{ n.unread }}</span><span class="sr-only">{{ t('ui.social.unreadMark', { count: n.unread }, n.unread) }}</span>
          </span>
        </button>
      </li>
    </ul>

    <div v-if="openId != null" class="min-w-0 space-y-4" :class="{ 'max-md:hidden': !noteOpen }">
      <button class="btn btn-soft md:!hidden" type="button" @click="noteOpen = false">‹ {{ t('ui.social.back') }}</button>
      <template v-if="discussion">
        <div>
          <p class="text-xs font-bold uppercase tracking-wide text-slate-500">{{ discussion.subject }}</p>
          <h2 class="text-xl font-extrabold break-words">{{ discussion.name }}</h2>
          <p class="text-sm text-slate-500">{{ t('ui.social.readOnly', { name: discussion.owner.name }) }}</p>
        </div>
        <RichNoteView v-if="content" :content="content" class="rounded-2xl border-2 border-slate-200 px-5 py-4 !text-base" />
        <p v-else class="rounded-2xl bg-slate-50 px-5 py-4 text-slate-500">{{ t('ui.social.emptyNote', { name: discussion.owner.name }) }}</p>
        <NoteComments :key="discussion.topicId" :discussion="discussion" @changed="load" />
      </template>
      <div v-else-if="failed" class="flex flex-wrap items-center gap-2" role="alert">
        <p class="text-sm">{{ t('ui.social.loadFailed') }}</p>
        <button class="btn btn-soft" type="button" @click="load">{{ t('ui.retry') }}</button>
      </div>
      <div v-else class="h-40 animate-pulse rounded-2xl bg-slate-100" aria-busy="true" />
    </div>
  </section>
</template>

<script setup lang="ts">
// Topic list: this own note is shared, and how many new comments it has.
const props = defineProps<{ topicId: number }>()
const { t } = useI18n()
const { overview } = useSocial()
const note = computed(() => overview.value?.myNotes.find((n) => n.topicId === props.topicId))
</script>

<template>
  <span v-if="note?.unread" class="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">
    <span aria-hidden="true">💬 {{ note.unread }}</span><span class="sr-only">{{ t('ui.social.unreadMark', { count: note.unread }, note.unread) }}</span>
  </span>
  <span v-else-if="note?.sharedWith.length" class="shrink-0" :title="t('ui.social.sharedMark')"><span aria-hidden="true">👥</span><span class="sr-only">{{ t('ui.social.sharedMark') }}</span></span>
</template>

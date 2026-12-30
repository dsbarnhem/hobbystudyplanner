<script setup lang="ts">
// Home: messages from the parent, friend requests, newly shared notes and new comments. Nothing new = not there.
const { t } = useI18n()
const { overview, load, gotMessage } = useSocial()
/** A request has its own buttons here. */
const lines = useFriendNews()
const news = computed(() => lines.value.filter((n) => n.to && n.kind !== 'request'))
const messages = computed(() => lines.value.filter((n) => n.kind === 'message'))

onMounted(load)
</script>

<template>
  <section v-if="news.length || messages.length || overview?.incoming.length" class="card space-y-2">
    <h2 class="text-lg font-bold">{{ t('ui.social.newsTitle') }}</h2>
    <ul v-if="messages.length" class="space-y-2">
      <li v-for="m in messages" :key="m.key" class="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 px-4 py-2">
        <span class="min-w-0 flex-1 basis-48">
          <span class="block text-sm font-bold text-slate-600">{{ m.icon }} {{ t('ui.social.fromParent') }}</span>
          <span class="block font-semibold break-words whitespace-pre-wrap">{{ m.text }}</span>
        </span>
        <button class="btn btn-soft" type="button" @click="gotMessage(m.messageId!)">{{ t('ui.social.gotIt') }}</button>
      </li>
    </ul>
    <FriendRequests />
    <ul v-if="news.length" class="space-y-2">
      <li v-for="n in news" :key="n.key">
        <NuxtLink :to="n.to" class="flex min-h-11 items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2 font-semibold hover:bg-slate-100">
          <span aria-hidden="true">{{ n.icon }}</span>
          <span class="min-w-0 flex-1 break-words">{{ n.text }}</span>
          <span aria-hidden="true">›</span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

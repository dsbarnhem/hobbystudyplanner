<script setup lang="ts">
import type { Person } from '#shared/types/social'

// Profile page: who your friends are, who asked, and everyone you can still ask.
const { t } = useI18n()
const { overview, load, ask, remove } = useSocial()
const busy = ref(false)
const failed = ref(false)

async function refresh() {
  failed.value = !(await load())
}

async function run(action: () => Promise<boolean>) {
  if (busy.value) return
  busy.value = true
  await action()
  busy.value = false
}

function unfriend(p: Person) {
  if (window.confirm(t('ui.social.confirmRemove', { name: p.name }))) void run(() => remove(p))
}

onMounted(refresh)
</script>

<template>
  <section class="card space-y-3">
    <div>
      <h2 class="text-lg font-bold">👥 {{ t('ui.social.title') }}</h2>
      <p class="text-sm text-slate-500">{{ t('ui.social.hint') }}</p>
    </div>
    <template v-if="overview">
      <FriendRequests />
      <p v-if="!overview.friends.length && overview.others.length" class="text-sm text-slate-500">{{ t('ui.social.none') }}</p>
      <ul class="space-y-2">
        <li v-for="p in overview.friends" :key="p.id" class="flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2">
          <span class="min-w-0 flex-1 truncate font-semibold">{{ p.name }}</span>
          <button class="btn btn-soft" type="button" :disabled="busy" :aria-label="`${t('ui.social.remove')}: ${p.name}`" @click="unfriend(p)">{{ t('ui.social.remove') }}</button>
        </li>
        <li v-for="p in overview.outgoing" :key="p.id" class="flex items-center gap-2 rounded-2xl bg-slate-50 px-4 py-2">
          <span class="min-w-0 flex-1">
            <span class="block truncate font-semibold">{{ p.name }}</span>
            <span class="block text-sm text-slate-500">{{ t('ui.social.asked') }}</span>
          </span>
          <button class="btn btn-soft" type="button" :disabled="busy" :aria-label="`${t('ui.social.cancelAsk')}: ${p.name}`" @click="run(() => remove(p))">{{ t('ui.social.cancelAsk') }}</button>
        </li>
        <li v-for="p in overview.others" :key="p.id" class="flex items-center gap-2 px-4 py-2">
          <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
          <button class="btn btn-soft" type="button" :disabled="busy" :aria-label="`${t('ui.social.add')}: ${p.name}`" @click="run(() => ask(p))">+ {{ t('ui.social.add') }}</button>
        </li>
      </ul>
      <p v-if="!overview.friends.length && !overview.others.length && !overview.incoming.length && !overview.outgoing.length" class="text-sm text-slate-500">{{ t('ui.social.nobody') }}</p>
    </template>
    <div v-else-if="failed" class="flex flex-wrap items-center gap-2" role="alert">
      <p class="text-sm">{{ t('ui.social.loadFailed') }}</p>
      <button class="btn btn-soft" type="button" @click="refresh">{{ t('ui.retry') }}</button>
    </div>
    <div v-else class="h-12 animate-pulse rounded-xl bg-slate-100" aria-busy="true" />
  </section>
</template>

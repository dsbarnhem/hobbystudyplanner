<script setup lang="ts">
import type { Person } from '#shared/types/social'

// Students who asked to be friends: on the home screen and on the profile page.
const { t } = useI18n()
const { overview, accept, remove } = useSocial()
const busy = ref(false)

async function answer(person: Person, yes: boolean) {
  if (busy.value) return
  busy.value = true
  await (yes ? accept(person) : remove(person))
  busy.value = false
}
</script>

<template>
  <ul v-if="overview?.incoming.length" class="space-y-2">
    <li v-for="p in overview.incoming" :key="p.id" class="flex flex-wrap items-center gap-2 rounded-2xl bg-indigo-50 px-4 py-2">
      <span class="min-w-0 flex-1 font-semibold break-words">👋 {{ t('ui.social.wants', { name: p.name }) }}</span>
      <span class="flex gap-2">
        <button class="btn btn-soft" type="button" :disabled="busy" @click="answer(p, false)">{{ t('ui.social.decline') }}</button>
        <button class="btn btn-primary" type="button" :disabled="busy" @click="answer(p, true)">{{ t('ui.social.accept') }}</button>
      </span>
    </li>
  </ul>
</template>

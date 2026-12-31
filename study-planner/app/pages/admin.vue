<script setup lang="ts">
import { ApiError } from '~/composables/useApi'
import type { AdminAttention } from '~/composables/useAdminApi'

// Admin area (English only, for the parent/developer). The child pages only load after the admin login.
definePageMeta({ layout: false })

const TABS = [
  { to: '/admin', label: 'Students', count: 'students', means: 'students need a look' },
  { to: '/admin/agents', label: 'Agents', count: 'failedRuns', means: 'failed runs in 24 hours' },
  { to: '/admin/system', label: 'System', count: 'errors', means: 'errors in 24 hours' }
] as const

const { loggedIn, errorText, me, login, logout, getAttention } = useAdminApi()
const route = useRoute()
const pin = ref('')
const error = ref('')
const busy = ref(false)

const isActive = (to: string) => (to === '/admin' ? route.path.replace(/\/$/, '') === to || route.path.startsWith('/admin/students') : route.path.startsWith(to))

/** The numbers on the tabs. Without them the tabs just work. */
const attention = ref<AdminAttention | null>(null)
async function count() {
  if (!loggedIn.value) return
  try {
    attention.value = await getAttention()
  } catch (e) {
    reportClientError('caught', e)
    attention.value = null
  }
}
watch([loggedIn, () => route.path], count)

async function submit() {
  if (busy.value || !pin.value.trim()) return
  busy.value = true
  error.value = ''
  try {
    await login(pin.value.trim())
    loggedIn.value = true
  } catch (e) {
    reportClientError('caught', e)
    error.value = errorText(e)
  } finally {
    pin.value = ''
    busy.value = false
  }
}

async function leave() {
  try {
    await logout()
    error.value = ''
    loggedIn.value = false
  } catch (e) {
    reportClientError('caught', e)
    error.value = errorText(e)
  }
}

onMounted(async () => {
  try {
    await me()
    loggedIn.value = true
  } catch (e) {
    reportClientError('caught', e)
    // Not logged in yet is the normal case, not an error.
    if (!(e instanceof ApiError && e.code === 'admin_required')) error.value = errorText(e)
    loggedIn.value = false
  }
})
</script>

<template>
  <div class="min-h-screen" lang="en">
    <p v-if="loggedIn === null" class="p-8 text-center text-slate-500">Loading…</p>

    <div v-else-if="!loggedIn" class="px-4 py-10">
      <form class="card mx-auto max-w-sm space-y-4" @submit.prevent="submit">
        <h1 class="text-xl font-bold">Admin login</h1>
        <label class="block text-sm font-semibold">
          Admin PIN
          <input v-model="pin" class="input mt-1" type="password" inputmode="numeric" autocomplete="off" maxlength="64" autofocus />
        </label>
        <p v-if="error" class="text-sm font-medium text-rose-600" role="alert">{{ error }}</p>
        <button class="btn btn-primary w-full" type="submit" :disabled="busy || !pin.trim()">Log in</button>
        <NuxtLink to="/pin" class="btn btn-soft w-full">Back to the planner</NuxtLink>
      </form>
    </div>

    <template v-else>
      <header class="border-b border-slate-200 bg-white">
        <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2">
          <span class="mr-2 font-extrabold text-indigo-600">Admin</span>
          <nav class="flex flex-wrap gap-1" aria-label="Admin pages">
            <NuxtLink v-for="tab in TABS" :key="tab.to" :to="tab.to" class="btn" :class="isActive(tab.to) ? 'btn-primary' : 'btn-soft'">
              {{ tab.label }}
              <span v-if="tab.count === 'students' && attention?.missed" class="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white" title="Missed topics">⚠ {{ attention.missed }}<span class="sr-only"> missed topics</span></span>
              <span v-if="attention?.[tab.count]" class="rounded-full px-2 py-0.5 text-xs font-bold" :class="tab.count === 'students' ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-700'" :title="`${attention[tab.count]} ${tab.means}`">{{ attention[tab.count] }}<span class="sr-only"> {{ tab.means }}</span></span>
            </NuxtLink>
          </nav>
          <button class="btn btn-soft ml-auto" type="button" @click="leave">Log out</button>
        </div>
      </header>
      <main class="mx-auto max-w-6xl px-4 py-4">
        <p v-if="error" class="mb-3 text-sm font-medium text-rose-600" role="alert">{{ error }}</p>
        <NuxtPage @attention="count" />
      </main>
    </template>
  </div>
</template>

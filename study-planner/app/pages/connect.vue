<script setup lang="ts">
import { ApiError, type ProfileSummary } from '~/composables/useApi'

// ChatGPT sends the student here to connect: pick your name, PIN, allow, and back to ChatGPT.
definePageMeta({ layout: false })

const { t } = useI18n()
const route = useRoute()
const api = useApi()
const { errorText } = useUiText()

const request = { ...route.query }
const profiles = ref<ProfileSummary[]>([])
const cancelUrl = ref('')
const loading = ref(true)
const loadFailed = ref('')
const selected = ref<ProfileSummary | null>(null)
const pin = ref('')
const error = ref('')
const busy = ref(false)
const shake = ref(false)

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'network')
const leave = (url: string) => navigateTo(url, { external: true })

async function load() {
  loading.value = true
  loadFailed.value = ''
  try {
    cancelUrl.value = (await api.checkChatGptRequest(request)).cancelUrl
    profiles.value = (await api.listProfiles()).profiles
  } catch (e) {
    reportClientError('caught', e)
    loadFailed.value = errorText(codeOf(e))
  } finally {
    loading.value = false
  }
}

function choose(p: ProfileSummary | null) {
  selected.value = p
  pin.value = ''
  error.value = ''
}

async function allow() {
  if (!selected.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await leave((await api.allowChatGpt(selected.value.id, pin.value, request)).url)
  } catch (e) {
    reportClientError('caught', e)
    busy.value = false
    error.value = errorText(codeOf(e))
    shake.value = true
    setTimeout(() => {
      shake.value = false
      pin.value = ''
    }, 450)
  }
}

onMounted(load)
</script>

<template>
  <div class="min-h-screen px-4 py-6">
    <p class="mb-4 text-center text-lg font-extrabold tracking-tight text-indigo-600 dark:text-indigo-300">{{ t('ui.appName') }}</p>
    <main class="card mx-auto max-w-sm space-y-4 text-center">
      <div v-if="loading" class="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-700" aria-busy="true" />

      <div v-else-if="loadFailed" class="space-y-3" role="alert">
        <p class="text-sm font-medium text-rose-600 dark:text-rose-300">{{ loadFailed }}</p>
        <button class="btn btn-primary" type="button" @click="load">{{ t('ui.retry') }}</button>
      </div>

      <template v-else-if="!selected">
        <h1 class="text-xl font-bold">{{ t('ui.chatgpt.connectTitle') }}</h1>
        <p class="text-sm text-slate-600 dark:text-slate-300">{{ t('ui.chatgpt.can') }}</p>
        <p class="font-semibold">{{ t('ui.chatgpt.who') }}</p>
        <ul class="grid grid-cols-2 gap-3">
          <li v-for="p in profiles" :key="p.id">
            <button
              type="button"
              class="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 transition hover:border-indigo-400 hover:shadow dark:border-slate-700 dark:bg-slate-800 dark:hover:border-indigo-300"
              @click="choose(p)"
            >
              <ProfileAvatar :profile="p" />
              <span class="w-full truncate text-sm font-semibold">{{ p.name }}</span>
            </button>
          </li>
        </ul>
        <button class="btn btn-soft w-full" type="button" @click="leave(cancelUrl)">{{ t('ui.chatgpt.no') }}</button>
      </template>

      <template v-else>
        <ProfileAvatar class="mx-auto" :profile="selected" large />
        <h1 class="text-xl font-bold">{{ t('ui.pin.hello', { name: selected.name }) }}</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400">{{ t('ui.chatgpt.enterPin') }}</p>
        <PinPad v-model="pin" :disabled="busy" :shake="shake" />
        <p v-if="error" class="text-sm font-medium text-rose-600 dark:text-rose-300" role="alert">{{ error }}</p>
        <button class="btn btn-primary w-full" type="button" :disabled="busy || pin.length < 4" @click="allow">{{ t('ui.chatgpt.allow') }}</button>
        <button class="btn btn-soft w-full" type="button" :disabled="busy" @click="choose(null)">{{ t('ui.pin.back') }}</button>
      </template>
    </main>
  </div>
</template>

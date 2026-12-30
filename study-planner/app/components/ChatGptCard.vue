<script setup lang="ts">
import { ApiError } from '~/composables/useApi'

// Only there when ChatGPT is connected: connecting starts in ChatGPT, stopping is done here.
const { t } = useI18n()
const api = useApi()
const { notify } = usePlanner()
const { errorText } = useUiText()

const connected = ref(false)
const busy = ref(false)

async function disconnect() {
  if (busy.value || !confirm(t('ui.chatgpt.confirm'))) return
  busy.value = true
  try {
    connected.value = (await api.disconnectChatGpt()).connected
    notify(t('ui.chatgpt.disconnected'))
  } catch (e) {
    reportClientError('caught', e)
    notify(errorText(e instanceof ApiError ? e.code : 'network'))
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  try {
    connected.value = (await api.chatGptStatus()).connected
  } catch (e) {
    reportClientError('caught', e)
  }
})
</script>

<template>
  <section v-if="connected" class="card space-y-3">
    <h2 class="text-lg font-bold">{{ t('ui.chatgpt.title') }}</h2>
    <p class="text-sm text-slate-600 dark:text-slate-300">{{ t('ui.chatgpt.can') }}</p>
    <button class="btn btn-soft w-full" type="button" :disabled="busy" @click="disconnect">{{ t('ui.chatgpt.disconnect') }}</button>
  </section>
</template>

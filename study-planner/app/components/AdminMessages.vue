<script setup lang="ts">
import { MAX_PARENT_MESSAGE_CHARS } from '#shared/utils/social-news'

// Admin, Students: a short message to one student or everyone. Levi shows it as "Message from your parent".
defineProps<{ students: { id: number; name: string }[] }>()

const { listMessages, sendMessage, deleteMessage, errorText, formatTime } = useAdminApi()
const { data: messages, error: loadError, load } = useAdminLoad(async () => (await listMessages()).messages)
const to = ref<number | null>(null)
const body = ref('')
const busy = ref(false)
const error = ref('')

async function run(action: () => Promise<unknown>): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  error.value = ''
  try {
    await action()
    await load()
    return true
  } catch (e) {
    reportClientError('caught', e)
    error.value = errorText(e)
    return false
  } finally {
    busy.value = false
  }
}

async function send() {
  const text = body.value.trim()
  if (text && (await run(() => sendMessage(to.value, text)))) body.value = ''
}

function remove(id: number, student: string) {
  if (window.confirm(`Delete this message to ${student}?`)) void run(() => deleteMessage(id))
}
</script>

<template>
  <section class="card space-y-3">
    <h2 class="text-lg font-bold">Message via Levi</h2>
    <form class="space-y-2" @submit.prevent="send">
      <label class="block text-sm font-semibold">
        To
        <select v-model="to" class="input mt-1">
          <option :value="null">All students</option>
          <option v-for="s in students" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>
      <label class="block text-sm font-semibold">
        Message
        <textarea v-model="body" class="input mt-1" rows="2" :maxlength="MAX_PARENT_MESSAGE_CHARS" placeholder="Good luck with your test tomorrow!" />
      </label>
      <div class="flex justify-end"><button class="btn btn-primary" type="submit" :disabled="busy || !body.trim()">Send</button></div>
    </form>
    <p v-if="error || loadError" class="text-sm font-medium text-rose-600" role="alert">{{ error || loadError }}</p>
    <details v-if="messages?.length">
      <summary class="min-h-11 cursor-pointer py-2 text-sm font-semibold text-slate-600">Sent messages</summary>
      <ul class="space-y-2 text-sm">
        <li v-for="m in messages" :key="m.id" class="flex items-center gap-2 border-t border-slate-100 pt-2">
          <span class="min-w-0 flex-1">
            <span class="block break-words whitespace-pre-wrap">{{ m.body }}</span>
            <span class="text-slate-500">{{ m.student }}, {{ formatTime(m.createdAt) }}, {{ m.seenAt ? `read ${formatTime(m.seenAt)}` : 'not read yet' }}</span>
          </span>
          <button class="btn btn-soft" type="button" :disabled="busy" :aria-label="`Delete message to ${m.student}`" @click="remove(m.id, m.student)">Delete</button>
        </li>
      </ul>
    </details>
  </section>
</template>

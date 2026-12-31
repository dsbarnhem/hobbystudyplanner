<script setup lang="ts">
import type { MissedReason } from '#shared/utils/missed-musts'
import type { MissedMustRow } from '~~/server/utils/missed-musts'

// Admin, Students: a topic that had to be done and was not. Stays until Seen. Shows why, so we can help or fix the planning.
const emit = defineEmits<{ seen: [] }>()
const { listMissed, markMissedSeen, errorText } = useAdminApi()
const { data: missed, error: loadError, load } = useAdminLoad(async () => (await listMissed()).missed)
const busy = ref(false)
const error = ref('')

const REASONS: Record<MissedReason, string> = {
  planning: 'Our planning',
  late: 'Too little time: added shortly before the test',
  put_off: 'Student put it off',
  not_opened: 'App not opened that day',
  unclear: 'Not clear, best to ask'
}

function details({ facts: f }: MissedMustRow): string {
  const parts = [`${f.minutes} min planned that day, room for ${f.budget}`]
  if (f.musts > 1) parts.push(`${f.musts} topics had to be done that day`)
  if (f.putOffOn.length) parts.push(`put off on ${f.putOffOn.map(adminDay).join(', ')}`)
  if (f.othersTotal) parts.push(`${f.othersDone} of ${f.othersTotal} other tasks done`)
  return parts.join(' · ')
}

async function seen(id: number) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await markMissedSeen(id)
    await load()
    emit('seen')
  } catch (e) {
    reportClientError('caught', e)
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section v-if="missed?.length" class="space-y-3 rounded-3xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950" role="alert">
    <h2 class="text-lg font-bold">⚠ Missed: {{ missed.length }} {{ missed.length === 1 ? 'topic' : 'topics' }} that had to be done</h2>
    <ul class="space-y-2">
      <li v-for="m in missed" :key="m.id" class="flex flex-wrap items-start gap-3 rounded-2xl bg-white p-3">
        <div class="min-w-0 flex-1 basis-60 space-y-1">
          <p class="font-semibold break-words"><NuxtLink :to="`/admin/students/${m.profileId}`" class="underline underline-offset-2">{{ m.student }}</NuxtLink>: {{ m.topic }}</p>
          <p class="text-sm">{{ m.subject }}, was due {{ adminDay(m.dueDate) }}, test {{ adminDay(m.examDate) }}</p>
          <p class="text-sm"><strong>Likely reason:</strong> {{ m.facts.reasons.map((r) => REASONS[r]).join('; ') }}</p>
          <p class="text-xs text-slate-600">{{ details(m) }}</p>
        </div>
        <button class="btn btn-soft" type="button" :disabled="busy" :aria-label="`Seen: ${m.topic} of ${m.student}`" @click="seen(m.id)">Seen</button>
      </li>
    </ul>
  </section>
  <p v-if="error || loadError" class="text-sm font-medium text-rose-600" role="alert">Missed topics: {{ error || loadError }}</p>
</template>

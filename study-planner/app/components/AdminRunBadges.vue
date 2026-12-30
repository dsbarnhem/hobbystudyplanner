<script setup lang="ts">
import type { RunRow } from '~~/server/utils/admin-runs'

/** How a run ended, and what the student did with the plan in it. */
const props = defineProps<{ run: Pick<RunRow, 'status' | 'failed' | 'requests' | 'intent' | 'outcome'> }>()

// Runs from before the log have no status.
const failed = computed(() => props.run.status === 'failed' || (props.run.status === null && props.run.failed >= props.run.requests))
const plan = computed(() => {
  if (props.run.outcome) return `Plan ${props.run.outcome}`
  return props.run.intent && props.run.intent !== 'chat_only' ? 'Plan, no answer' : ''
})
const COLORS: Record<string, string> = { accepted: 'bg-emerald-100 text-emerald-800', rejected: 'bg-amber-100 text-amber-800' }
</script>

<template>
  <span v-if="failed" class="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">Failed</span>
  <span v-if="plan" class="rounded-full px-2 py-0.5 text-xs font-bold" :class="COLORS[run.outcome ?? ''] ?? 'bg-slate-100 text-slate-700'">{{ plan }}</span>
</template>

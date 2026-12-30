<script setup lang="ts">
import type { AgentSum } from '~~/server/utils/admin-runs'

defineProps<{ sum: AgentSum }>()
</script>

<template>
  <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
    <dt class="text-slate-500">Runs</dt><dd>{{ num(sum.runs) }}<span v-if="sum.failed" class="font-semibold text-rose-600">, {{ num(sum.failed) }} failed</span></dd>
    <dt class="text-slate-500">Cost</dt><dd>{{ usd(sum.cost) }}, {{ usd(sum.cost / sum.runs) }} per run</dd>
    <dt class="text-slate-500">Per run</dt><dd>{{ num(Math.round(sum.tokens / sum.runs)) }} tokens, {{ (sum.requests / sum.runs).toFixed(1) }} requests<template v-if="sum.ms !== null">, {{ seconds(sum.ms) }}</template></dd>
    <template v-if="sum.proposals">
      <dt class="text-slate-500">Plans</dt><dd>{{ sum.accepted }} of {{ sum.proposals }} accepted, {{ sum.rejected }} rejected</dd>
    </template>
  </dl>
</template>

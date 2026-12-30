<script setup lang="ts">
import type { ReportTask } from '~~/server/utils/student-report'

defineProps<{ tasks: ReportTask[]; empty: string }>()
const KINDS = { homework: 'Homework', vocab: 'Vocab', exam_prep: 'Exam topic', revision: 'Revision' }
const STATUS = { pending: 'To do', done: 'Done', spillover: 'Not done in time' }
</script>

<template>
  <p v-if="!tasks.length" class="text-sm text-slate-500">{{ empty }}</p>
  <ul v-else class="divide-y divide-slate-100 text-sm">
    <li v-for="t in tasks" :key="t.id" class="flex flex-wrap gap-x-3 py-1.5">
      <span class="w-24 text-slate-500">{{ adminDay(t.scheduledDate) }}</span>
      <span class="min-w-0 flex-1 break-words"><strong>{{ t.subject }}</strong> {{ t.topicOrSection }} <span class="text-slate-500">({{ KINDS[t.kind] }})</span></span>
      <span :class="t.status === 'done' ? 'text-emerald-700' : 'text-slate-600'">{{ STATUS[t.status] }}</span>
    </li>
  </ul>
</template>

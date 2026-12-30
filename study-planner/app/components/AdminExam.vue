<script setup lang="ts">
import type { ExamInsight } from '#shared/utils/insights'

/** One upcoming exam: days left, progress and whether it will fit. */
const props = defineProps<{ exam: ExamInsight }>()
const state = computed(() => {
  const e = props.exam
  if (e.noPlan) return { text: 'No topics yet', color: 'bg-amber-100 text-amber-800' }
  if (e.risk === 'at_risk') return { text: 'Will not fit', color: 'bg-rose-100 text-rose-700' }
  if (e.risk === 'tight') return { text: 'Tight', color: 'bg-amber-100 text-amber-800' }
  return { text: 'On track', color: 'bg-emerald-100 text-emerald-800' }
})
</script>

<template>
  <div class="space-y-1 text-sm">
    <p class="flex flex-wrap items-center gap-2">
      <strong>{{ exam.subject }}</strong><span class="min-w-0 break-words">{{ exam.title }}</span>
      <span class="rounded-full px-2 py-0.5 text-xs font-bold" :class="state.color">{{ state.text }}</span>
    </p>
    <p class="text-slate-600">
      {{ adminDay(exam.examDate) }}, {{ exam.daysLeft === 0 ? 'today' : `${exam.daysLeft} ${exam.daysLeft === 1 ? 'day' : 'days'} left` }}<template v-if="exam.prepTotal">, {{ exam.prepDone }} of {{ exam.prepTotal }} tasks done</template><template v-if="exam.overdue">, {{ exam.overdue }} overdue</template>
    </p>
    <div v-if="exam.prepTotal" class="h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
      <div class="h-full rounded-full bg-indigo-600" :style="{ width: `${(exam.prepDone / exam.prepTotal) * 100}%` }" />
    </div>
  </div>
</template>

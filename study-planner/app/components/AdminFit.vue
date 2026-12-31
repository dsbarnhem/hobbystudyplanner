<script setup lang="ts">
import type { ExamInsight } from '#shared/utils/insights'
import type { ExamFit, PlanFit } from '#shared/utils/plan-fit'

// Admin: does everything still fit for this student? Quiet while there is still time, clear when longer days are needed, red when it does not fit.
// Goes away by itself when it fits again.
const props = defineProps<{ fit: PlanFit; exams: ExamInsight[] }>()
const topics = (n: number) => `${n} ${n === 1 ? 'topic' : 'topics'}`
const line = (f: ExamFit) => {
  const e = props.exams.find((x) => x.id === f.examId)
  return `${e?.subject ?? 'Exam'}, exam ${e ? adminDay(e.examDate) : ''}: ${topics(f.open)} open`
}
const at = (...levels: number[]) => props.fit.exams.filter((f) => levels.includes(f.level))
const red = computed(() => at(5))
const clear = computed(() => at(4))
const quiet = computed(() => at(2, 3))
/** More than normal study time on these days. */
const longer = computed(() => props.fit.longerDays.map((d) => `${adminDay(d.date)} (${d.total} min)`).join(', '))
</script>

<template>
  <div v-if="red.length || clear.length || quiet.length || fit.exceptionsThisMonth.length" class="space-y-2 text-sm">
    <div v-if="red.length" class="space-y-1 rounded-2xl border-2 border-rose-300 bg-rose-50 p-3 text-rose-950" role="alert">
      <p class="font-bold">⚠ Does not fit, not even with longer days</p>
      <p v-for="f in red" :key="f.examId">{{ line(f) }}<template v-if="f.noRoomLongest">, no place for {{ f.noRoomLongest }}</template></p>
    </div>
    <div v-if="clear.length" class="space-y-1 rounded-2xl bg-amber-50 p-3 text-amber-950">
      <p class="font-bold">Fits only with longer days</p>
      <p v-for="f in clear" :key="f.examId">{{ line(f) }}<template v-if="f.noRoom">, {{ f.noRoom }} without a place in normal time</template></p>
      <details v-if="longer"><summary class="cursor-pointer py-1 font-semibold">{{ fit.longerDays.length }} longer {{ fit.longerDays.length === 1 ? 'day' : 'days' }} needed</summary>{{ longer }}</details>
    </div>
    <div v-if="quiet.length" class="space-y-1 text-slate-600">
      <p v-for="f in quiet" :key="f.examId">{{ line(f) }}<template v-if="f.lastSafeDay">, last safe day {{ adminDay(f.lastSafeDay) }}</template></p>
    </div>
    <p v-if="fit.exceptionsThisMonth.length" class="text-slate-600">Days of more than 4 hours this month: {{ fit.exceptionsThisMonth.map(adminDay).join(', ') }}</p>
  </div>
</template>

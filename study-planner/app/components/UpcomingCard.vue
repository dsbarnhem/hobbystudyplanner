<script setup lang="ts">
import { daysBetween } from '#shared/utils/dates'

// Home "Coming up": the next 7 days as big tiles and the next exams.
const { t } = useI18n()
const { snapshot, today } = usePlanner()

/** The exam's own name, unless it only repeats "Exam" or the subject. */
function ownName(e: { subject: string; title: string }): string {
  const title = e.title.trim()
  return ['exam', 'toets', e.subject.trim().toLowerCase()].includes(title.toLowerCase()) ? '' : title
}

const exams = computed(() =>
  [...(snapshot.value?.exams ?? [])]
    .filter((e) => today.value && e.examDate >= today.value)
    .sort((a, b) => a.examDate.localeCompare(b.examDate))
    .slice(0, 4)
    .map((e) => ({ ...e, name: ownName(e), days: daysBetween(today.value, e.examDate) }))
)

function daysText(d: number) {
  if (d === 0) return t('ui.examDashboard.today')
  if (d === 1) return t('ui.examDashboard.tomorrow')
  return t('ui.examDashboard.inDays', { count: d })
}
</script>

<template>
  <section class="card space-y-5" :class="{ 'max-lg:hidden': !exams.length }" v-bind="uiWidget('UpcomingCard')">
    <h2 class="text-lg font-extrabold"><span class="max-lg:hidden">{{ t('ui.upcoming.title') }}</span><span class="lg:hidden">{{ t('ui.upcoming.exams') }}</span></h2>

    <!-- Phone and tablet have the days as a strip above the tasks (SurfaceRenderer). -->
    <DayTiles class="max-lg:hidden" />

    <div v-if="exams.length" class="space-y-3 border-slate-200 lg:border-t lg:pt-4 dark:border-slate-700">
      <h3 class="text-sm font-bold max-lg:hidden text-slate-700 dark:text-slate-200">{{ t('ui.upcoming.exams') }}</h3>
      <NuxtLink
        v-for="e in exams"
        :key="e.id"
        to="/exams"
        class="flex min-h-14 items-center gap-3 rounded-2xl border-l-8 bg-slate-50 px-4 py-3 hover:bg-slate-100 dark:bg-slate-900/50 dark:hover:bg-slate-700/60"
        :style="{ borderLeftColor: e.color }"
      >
        <span class="min-w-0 flex-1">
          <span class="block truncate font-semibold">{{ e.subject }}</span>
          <span v-if="e.name" class="block truncate text-xs text-slate-500 dark:text-slate-400">{{ e.name }}</span>
        </span>
        <span
          class="shrink-0 rounded-full px-3 py-1 text-xs font-bold"
          :class="e.days <= 3 ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200' : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200'"
        >
          {{ daysText(e.days) }}
        </span>
      </NuxtLink>
    </div>
  </section>
</template>

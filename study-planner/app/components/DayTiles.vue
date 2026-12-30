<script setup lang="ts">
import type { IsoDate } from '#shared/types/planner'
import { addDays } from '#shared/utils/dates'
import { colorForSubject } from '#shared/utils/palette'
import { effectiveDayType, visibleItemsOn } from '#shared/utils/rules'

// The next 7 days; tap one to see that day's tasks. `strip`: one row of small tiles, for above the tasks on a phone or tablet.
defineProps<{ strip?: boolean }>()

const { t, locale } = useI18n()
const { snapshot, home, today, dispatch } = usePlanner()

const weekday = computed(() => new Intl.DateTimeFormat(locale.value, { weekday: 'short', timeZone: 'UTC' }))
const dayMonth = computed(() => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short', timeZone: 'UTC' }))
const utc = (d: IsoDate) => new Date(`${d}T00:00:00Z`)

const colorOf = (subject: string) => snapshot.value?.exams.find((e) => e.subject === subject)?.color ?? colorForSubject(subject)

const days = computed(() => {
  const s = snapshot.value
  if (!s || !today.value) return []
  return Array.from({ length: 7 }, (_, n) => {
    const date = addDays(today.value, n)
    const items = visibleItemsOn(date, s).filter((i) => i.status !== 'spillover')
    const subjects = [...new Set(items.map((i) => i.subject))]
    const type = effectiveDayType(date, s.overrides)
    return {
      date,
      name: n === 0 ? t('ui.examDashboard.today') : weekday.value.format(utc(date)),
      short: weekday.value.format(utc(date)),
      label: dayMonth.value.format(utc(date)),
      count: items.length,
      left: items.filter((i) => i.status !== 'done').length,
      dots: subjects.slice(0, 5).map(colorOf),
      exams: s.exams.filter((e) => e.examDate === date),
      icon: type === 'vacation' ? '🏖' : type === 'rest' ? '😴' : ''
    }
  })
})
</script>

<template>
  <div v-if="strip" class="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" role="group" :aria-label="t('ui.upcoming.title')">
    <button
      v-for="d in days"
      :key="d.date"
      v-bind="uiRefs({ date: d.date })"
      type="button"
      class="flex min-h-20 min-w-16 flex-1 shrink-0 flex-col items-center gap-1 rounded-2xl border-2 px-2 py-2 text-center transition"
      :class="home?.focusDate === d.date ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white'"
      :aria-pressed="home?.focusDate === d.date"
      :aria-label="[d.name, d.label, ...d.exams.map((e) => `${t('ui.preview.legendExam')}: ${e.subject}`), d.count ? (d.left ? t('ui.upcoming.tasks', { count: d.left }) : t('ui.upcoming.allDone')) : t('ui.upcoming.free')].join(', ')"
      @click="dispatch({ type: 'date_selected', date: d.date })"
    >
      <span class="text-xs font-bold first-letter:uppercase">{{ d.short }}</span>
      <span class="text-lg font-extrabold leading-none">{{ Number(d.date.slice(8)) }}</span>
      <span v-if="d.exams.length" class="text-sm leading-none">🎯</span>
      <span v-else-if="d.icon && !d.count" class="text-sm leading-none">{{ d.icon }}</span>
      <span v-else-if="d.count && !d.left" class="text-sm font-bold leading-none">✓</span>
      <span v-else class="flex gap-0.5">
        <span v-for="(c, i) in d.dots.slice(0, 4)" :key="i" class="size-2 rounded-full ring-1 ring-white" :style="{ backgroundColor: c }" />
      </span>
    </button>
  </div>
  <div v-else class="grid grid-cols-2 gap-3 xl:grid-cols-3">
    <button
      v-for="d in days"
      :key="d.date"
      v-bind="uiRefs({ date: d.date })"
      type="button"
      class="flex min-h-28 flex-col items-start gap-1.5 rounded-2xl border-2 p-4 text-left transition"
      :class="
        home?.focusDate === d.date
          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
          : 'border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800'
      "
      :aria-pressed="home?.focusDate === d.date"
      @click="dispatch({ type: 'date_selected', date: d.date })"
    >
      <span class="block">
        <span class="block text-lg font-extrabold capitalize leading-tight">{{ d.name }}</span>
        <span class="block text-xs text-slate-500 dark:text-slate-400">{{ d.label }}</span>
      </span>
      <span v-for="e in d.exams" :key="e.id" class="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800 dark:bg-rose-900/40 dark:text-rose-200">
        📝 {{ e.subject }}
      </span>
      <span v-if="d.icon && !d.count" class="text-2xl" aria-hidden="true">{{ d.icon }}</span>
      <template v-else-if="d.count">
        <span class="flex gap-1" aria-hidden="true">
          <span v-for="(c, i) in d.dots" :key="i" class="size-3 rounded-full" :style="{ backgroundColor: c }" />
        </span>
        <span class="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {{ d.left === 0 ? `✓ ${t('ui.upcoming.allDone')}` : t('ui.upcoming.tasks', { count: d.left }) }}
        </span>
      </template>
      <span v-else class="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{{ t('ui.upcoming.free') }}</span>
    </button>
  </div>
</template>

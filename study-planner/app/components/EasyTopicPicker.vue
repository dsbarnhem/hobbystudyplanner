<script setup lang="ts">
import type { StudyItem } from '#shared/types/planner'
import type { ExamTile } from '#shared/utils/engine-today'

// Easy home: the tests still to come. Open one to put any of its topics on today.
const props = defineProps<{ tiles: ExamTile[]; busy: boolean; nothingToday: boolean }>()
const emit = defineEmits<{ add: [item: StudyItem] }>()

const { t } = useI18n()
const { snapshot } = usePlanner()

const SHOWN = 3
const showAll = ref(false)
const openId = ref<number | null>(null)
const shown = computed(() => (showAll.value ? props.tiles : props.tiles.slice(0, SHOWN)))
const topicsOf = (tile: ExamTile) => tile.open.flatMap((o) => {
  const item = snapshot.value?.items.find((i) => i.id === o.id)
  return item ? [{ ...o, item }] : []
})

const leftText = (tile: ExamTile) => (!tile.total ? t('ui.easy.noTopics') : !tile.open.length ? t('ui.easy.allDone') : t('ui.easy.topicsLeft', { count: tile.open.length }, tile.open.length))
const daysText = (days: number) => (days === 1 ? t('ui.examDashboard.tomorrow') : t('ui.examDashboard.inDays', { count: days }))
</script>

<template>
  <section class="card space-y-3" v-bind="uiWidget('EasyTopicPicker')">
    <div>
      <h2 class="text-lg font-bold">{{ t('ui.easy.pickTitle') }}</h2>
      <p v-if="nothingToday && tiles.length" class="text-sm text-slate-600 dark:text-slate-300">{{ t('ui.easy.nothingToday') }}</p>
    </div>

    <template v-if="!tiles.length">
      <p class="text-sm text-slate-600 dark:text-slate-300">{{ t('ui.easy.noExams') }}</p>
      <NuxtLink to="/exams" class="btn btn-soft">{{ t('ui.easy.toExams') }}</NuxtLink>
    </template>

    <div v-for="tile in shown" :key="tile.exam.id" class="overflow-hidden rounded-2xl border-l-8 bg-slate-50 dark:bg-slate-900/50" :style="{ borderLeftColor: tile.exam.color }" v-bind="uiRefs({ examId: tile.exam.id })">
      <component
        :is="tile.open.length ? 'button' : resolveComponent('NuxtLink')"
        v-bind="tile.open.length ? { type: 'button', 'aria-expanded': openId === tile.exam.id } : { to: '/exams' }"
        class="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition hover:bg-slate-100 dark:hover:bg-slate-700/60"
        @click="tile.open.length && (openId = openId === tile.exam.id ? null : tile.exam.id)"
      >
        <span class="min-w-0 flex-1">
          <span class="block font-semibold break-words">{{ tile.exam.subject }}</span>
          <span class="block text-xs text-slate-600 dark:text-slate-300">{{ leftText(tile) }}</span>
        </span>
        <span class="shrink-0 rounded-full px-3 py-1 text-xs font-bold" :class="tile.soon ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200' : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200'">
          {{ daysText(tile.daysLeft) }}
        </span>
        <span v-if="tile.open.length" class="text-slate-500 transition-transform" :class="{ 'rotate-180': openId === tile.exam.id }" aria-hidden="true">▾</span>
      </component>

      <ul v-if="openId === tile.exam.id" class="border-t border-slate-200 dark:border-slate-700">
        <li v-for="{ item, onToday, nextUp } in topicsOf(tile)" :key="item.id" v-bind="uiRefs({ taskId: item.id })">
          <p v-if="onToday" class="flex min-h-11 items-center gap-3 px-4 py-1.5 text-sm text-slate-500 dark:text-slate-400">
            <span class="min-w-0 flex-1 break-words">{{ item.topicOrSection }}</span>
            <span class="shrink-0 text-xs font-semibold">✓ {{ t('ui.today') }}</span>
          </p>
          <button
            v-else
            type="button"
            class="flex min-h-11 w-full items-center gap-3 px-4 py-1.5 text-left text-sm transition hover:bg-indigo-50 disabled:opacity-60 dark:hover:bg-indigo-950/50"
            :disabled="busy"
            :aria-label="t('ui.easy.addTopic', { topic: item.topicOrSection })"
            @click="emit('add', item)"
          >
            <span class="min-w-0 flex-1 font-medium break-words">{{ item.topicOrSection }}</span>
            <span v-if="nextUp" class="shrink-0 text-xs text-slate-500 dark:text-slate-400">{{ t('ui.easy.nextUp') }}</span>
            <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200" aria-hidden="true">+</span>
          </button>
        </li>
      </ul>
    </div>

    <button v-if="tiles.length > SHOWN" class="btn btn-soft w-full" type="button" @click="showAll = !showAll">{{ showAll ? t('ui.easy.showLess') : t('ui.easy.showAll') }}</button>
  </section>
</template>

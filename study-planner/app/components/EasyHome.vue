<script setup lang="ts">
import DayChecklist from './widgets/DayChecklist.vue'

// Easy home (docs/design/08-today-suggestions.md): what has to happen today, some suggestions, and any other topic to pick.
const { t } = useI18n()
const router = useRouter()
const { home, today, agentEnabled, openTaskBook } = usePlanner()
const { tt } = useUiText()
const { list, tiles, missed, lastDayTomorrow, answer, busy, canUndo, reason, notToday, add, cantToday, notFinished, catchUp, undo, closeAnswer, talkToLevi } = useEasyHome()

// Other days live in the calendar. Only Levi opens one from here.
watch(
  () => home.value?.focusDate,
  (date) => {
    if (date && today.value && date !== today.value) router.push('/calendar')
  },
  { immediate: true }
)

const sections = computed(() => {
  const { homework, musts, suggestions } = list.value
  return [
    { key: 'homework', title: t('ui.kind.homework'), items: homework },
    { key: 'musts', title: t('ui.easy.musts'), items: musts },
    { key: 'suggestions', title: homework.length || musts.length ? t('ui.easy.also') : t('ui.easy.shallWe'), items: suggestions }
  ]
})
const nothingToday = computed(() => ![...list.value.musts, ...list.value.suggestions].some((i) => i.examId != null))
const isMust = (id: number) => list.value.musts.some((i) => i.id === id)

/** The calm lines of the normal home page. Missed topics have their own line here. */
const banner = computed(() => {
  const b = home.value?.banner
  return b && !('key' in b && b.key.startsWith('banner.behind')) ? tt(b) : ''
})

// Levi's answer can be above the fold on a phone, while the button was at the bottom.
const answerCard = ref<HTMLElement | null>(null)
watch(answer, async (a) => {
  if (!a) return
  await nextTick()
  answerCard.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
})
</script>

<template>
  <div class="space-y-4">
    <div v-if="missed.length" class="flex flex-wrap items-center gap-3 rounded-3xl bg-indigo-50 p-4 text-indigo-900 ring-1 ring-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-100 dark:ring-indigo-800" role="status">
      <p class="flex-1 text-sm font-medium sm:text-base">{{ t('banner.behind', { count: missed.length }) }}</p>
      <button class="btn btn-soft !min-h-11" type="button" :disabled="busy" @click="catchUp">{{ t('ui.surface.catchUp') }}</button>
    </div>
    <p v-else-if="banner && !answer" class="rounded-3xl bg-indigo-50 p-4 text-sm font-medium text-indigo-900 ring-1 ring-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-100 dark:ring-indigo-800" role="status">{{ banner }}</p>

    <div ref="answerCard" class="scroll-my-24" aria-live="polite">
      <section v-if="answer?.text" class="card flex flex-wrap items-start gap-3 border-2 border-indigo-200 dark:border-indigo-800">
        <span class="size-11 shrink-0"><ValMascot /></span>
        <div class="min-w-0 flex-1 basis-52 space-y-1">
          <p class="font-medium">{{ answer.text }}</p>
          <p v-if="answer.stays" class="text-xs text-slate-600 dark:text-slate-300">{{ t('ui.easy.parentSees') }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <template v-if="answer.stays">
            <button class="btn btn-primary" type="button" @click="openTaskBook(answer.stays.id, 'day')">{{ t('ui.easy.tryIt') }}</button>
            <button v-if="agentEnabled" class="btn btn-soft" type="button" @click="talkToLevi">{{ t('ui.easy.talk') }}</button>
          </template>
          <button v-if="canUndo" class="btn btn-soft" type="button" :disabled="busy" @click="undo">{{ t('ui.easy.undo') }}</button>
          <button class="btn btn-soft !px-3" type="button" :aria-label="t('ui.dismiss')" @click="closeAnswer">✕</button>
        </div>
      </section>
    </div>

    <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,60fr)_minmax(0,40fr)] lg:items-start">
      <DayChecklist :date="today" :sections="sections" :busy="busy" @not-finished="notFinished">
        <template #topic-action="{ item }">
          <button v-if="item.status === 'pending' && !isMust(item.id)" class="btn btn-soft shrink-0 !min-h-11 !px-3 text-xs" type="button" :disabled="busy" @click="notToday(item)">{{ t('ui.easy.notToday') }}</button>
        </template>
        <template #under="{ item }">
          <div v-if="item.status === 'pending' && isMust(item.id)" class="flex flex-wrap items-center gap-x-3 pl-13 text-xs sm:pl-14">
            <p class="font-medium text-slate-700 dark:text-slate-200">{{ reason(item) }}</p>
            <button class="min-h-11 text-slate-500 underline underline-offset-2 hover:text-slate-700 dark:text-slate-400" type="button" :disabled="busy" @click="cantToday(item)">{{ t('ui.easy.cantToday') }}</button>
          </div>
          <p v-else-if="lastDayTomorrow.has(item.id)" class="pb-1 pl-13 text-xs font-medium text-slate-700 sm:pl-14 dark:text-slate-200">{{ t('ui.easy.lastTomorrow') }}</p>
        </template>
      </DayChecklist>
      <EasyTopicPicker :tiles="tiles" :busy="busy" :nothing-today="nothingToday" @add="add" />
    </div>
  </div>
</template>

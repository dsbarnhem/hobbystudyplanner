<script setup lang="ts">
import type { IsoDate } from '#shared/types/planner'
import type { AgendaOption } from '#shared/utils/engine'

// The options of the open proposal (04-components.md), the same for a change by the student and one by Levi.
const { t } = useI18n()
const { today, activeProposal, answerProposal, dismissProposal, agentEnabled, assistantOpen, chatLog } = usePlanner()
const { lineText, warningTexts, shownChanges } = useAgendaText()
const levi = useLeviExplain()

const sortedOptions = computed(() => shownOptions(activeProposal.value?.options ?? []))
const title = computed(() => activeProposal.value?.title ?? t('ui.assistant.changesTitle'))
const error = computed(() => activeProposal.value?.error ?? '')
const busy = computed(() => activeProposal.value?.busy ?? false)
const selectedId = ref<string | null>(null)
const pickedDate = ref<IsoDate>('')

watch(
  () => activeProposal.value?.options,
  () => {
    selectedId.value = sortedOptions.value[0]?.id ?? null
  },
  { immediate: true }
)
const selectedOption = computed(() => sortedOptions.value.find((o) => o.id === selectedId.value) ?? null)

/** Levi already talks about his own proposals in the chat. The student's own changes he explains here. */
const byHand = computed(() => activeProposal.value?.source === 'human')

/** Levi's words replace the change lists (for the student's own changes, where he explains). */
const explained = (idx: number) => Boolean(byHand.value && (levi.loading.value || levi.perOption.value[idx] || levi.text.value))

/** Not everything fits in normal time, and longer days are not a must: Levi helps to choose what to leave out. */
const canLeaveOut = computed(() => agentEnabled.value && sortedOptions.value.some((o) => o.impact?.longerDays?.length || o.warnings.some((w) => w.code === 'doesnt_fit')))

/** Opens the chat with his question in it. AI only runs when the student answers. */
function chooseWithLevi() {
  const text = t('ui.assistant.plan.leaveOutAsk')
  if (chatLog.value.at(-1)?.text !== text) chatLog.value.push({ role: 'assistant', text })
  assistantOpen.value = true
}

const SHORT_LINES = 2
/** What every option does (usually the request itself): shown once above the options, not on each card. */
const commonLines = computed(() => {
  if (sortedOptions.value.length < 2) return [] as string[]
  const [first, ...rest] = sortedOptions.value.map((o) => shownChanges(o).map(lineText))
  return first!.filter((l) => rest.every((r) => r.includes(l)))
})
const ownLines = (o: AgendaOption) => {
  const own = shownChanges(o).map(lineText).filter((l) => !commonLines.value.includes(l))
  return own.length ? own : shownChanges(o).map(lineText)
}
const shortLines = (o: AgendaOption) => ownLines(o).slice(0, SHORT_LINES)
const moreCount = (o: AgendaOption) => Math.max(0, ownLines(o).length - SHORT_LINES)

watch(
  () => (byHand.value ? activeProposal.value?.options : null),
  (options) => {
    if (options?.length) void levi.explain(shownOptions(options))
    else levi.cancel()
  },
  { immediate: true }
)
onBeforeUnmount(levi.cancel)

function submitDate() {
  if (pickedDate.value) answerProposal({ dates: [pickedDate.value] })
}
</script>

<template>
  <div class="@container flex flex-col gap-3" v-bind="uiWidget('AgendaOptions')">
    <template v-if="activeProposal?.status === 'NEEDS_DATES'">
      <p class="font-bold">{{ title }}</p>
      <p class="text-sm text-slate-600 dark:text-slate-300">{{ t('ui.handChange.needsDates') }}</p>
      <div class="flex flex-wrap gap-2">
        <input v-model="pickedDate" type="date" class="input flex-1" :min="today" />
        <button class="btn btn-primary !min-h-11" type="button" :disabled="busy || !pickedDate" @click="submitDate">
          {{ t('ui.save') }}
        </button>
      </div>
    </template>

    <template v-else-if="sortedOptions.length">
      <div class="grid gap-4">
        <div class="flex min-w-0 flex-col gap-3">
          <p class="font-bold">{{ sortedOptions.length > 1 ? t('ui.assistant.plan.pick') : title }}</p>
          <div v-if="commonLines.length && !explained(0)" class="rounded-2xl bg-slate-50 p-3 text-sm dark:bg-slate-900/40">
            <p class="font-semibold">{{ t('ui.assistant.plan.allOptions') }}</p>
            <ul class="mt-1 space-y-0.5">
              <li v-for="l in commonLines.slice(0, SHORT_LINES)" :key="l">{{ l }}</li>
              <li v-if="commonLines.length > SHORT_LINES" class="text-slate-500 dark:text-slate-400">{{ t('ui.assistant.plan.more', { count: commonLines.length - SHORT_LINES }) }}</li>
            </ul>
          </div>
          <component
            :is="sortedOptions.length > 1 ? 'label' : 'div'"
            v-for="(o, idx) in sortedOptions"
            :key="o.id"
            class="block rounded-2xl border-2 bg-white p-3 dark:bg-slate-800"
            :class="[o.id === selectedId ? 'border-indigo-600 dark:border-indigo-400' : 'border-indigo-100 dark:border-slate-600', { 'cursor-pointer': sortedOptions.length > 1 }]"
          >
            <div class="mb-1 flex flex-wrap items-center gap-2">
              <span v-if="sortedOptions.length > 1" class="flex min-h-10 items-center gap-2 font-semibold">
                <input v-model="selectedId" type="radio" name="val-agenda-option" class="size-5 shrink-0" :value="o.id" :disabled="busy" />
                <span>{{ t('ui.assistant.plan.option', { n: idx + 1 }) }}</span>
              </span>
              <span v-if="o.recommended && sortedOptions.length > 1" class="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200">
                {{ t('ui.assistant.plan.best') }}
              </span>
              <span v-if="o.impact?.exceptionDays?.length" class="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">
                {{ t('ui.session.exception') }}
              </span>
              <span v-else-if="o.impact?.longerDays?.length" class="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                {{ t('ui.session.longer') }}
              </span>
              <span v-else-if="o.impact?.usesMax" class="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">
                {{ t('ui.session.max') }}
              </span>
              <span v-else-if="o.impact?.usesExtended" class="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                {{ t('ui.session.extended') }}
              </span>
              <span v-if="warningTexts(o).length" class="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                ⚠️ {{ t('ui.assistant.plan.check') }}
              </span>
            </div>
            <div v-if="byHand && levi.loading.value" class="flex items-center gap-2 pb-1 text-sm text-slate-600 dark:text-slate-300" aria-live="polite">
              <span class="size-8 shrink-0"><ValMascot mood="thinking" /></span>
              <span class="flex gap-1" aria-hidden="true">
                <span class="inline-block size-2 rounded-full bg-indigo-500 motion-safe:animate-bounce" />
                <span class="inline-block size-2 rounded-full bg-indigo-500 motion-safe:animate-bounce [animation-delay:150ms]" />
                <span class="inline-block size-2 rounded-full bg-indigo-500 motion-safe:animate-bounce [animation-delay:300ms]" />
              </span>
            </div>
            <div v-else-if="byHand && (levi.perOption.value[idx] || (idx === 0 && levi.text.value && !levi.perOption.value.length))" class="flex items-start gap-2 pb-1">
              <span class="size-8 shrink-0"><ValMascot mood="happy" /></span>
              <p class="whitespace-pre-line text-sm">{{ levi.perOption.value[idx] || levi.text.value }}</p>
            </div>
            <ul v-if="!explained(idx)" class="space-y-0.5 text-sm">
              <li v-for="(l, i) in shortLines(o)" :key="i">{{ l }}</li>
              <li v-if="moreCount(o)" class="text-slate-500 dark:text-slate-400">{{ t('ui.assistant.plan.more', { count: moreCount(o) }) }}</li>
            </ul>
            <p v-for="w in warningTexts(o)" :key="w" class="mt-1 text-sm text-amber-800 dark:text-amber-200">⚠️ {{ w }}</p>
          </component>

        </div>
      </div>
      <ExamPlanStrips v-if="selectedOption" :key="selectedOption.id" :changes="selectedOption.changes" />
      <button v-if="selectedOption" class="btn btn-primary !min-h-11 w-full" type="button" :disabled="busy" @click="answerProposal({ option: selectedOption })">
        {{ t('ui.assistant.plan.apply') }}
      </button>
      <button v-if="canLeaveOut" class="btn btn-soft !min-h-11 w-full" type="button" :disabled="busy" @click="chooseWithLevi">💬 {{ t('ui.assistant.plan.leaveOut') }}</button>
    </template>

    <p v-if="error" class="font-medium text-rose-700 dark:text-rose-300" role="alert">{{ error }}</p>
    <button class="btn btn-soft !min-h-11 w-full" type="button" :disabled="busy" @click="dismissProposal">{{ t('ui.cancel') }}</button>
  </div>
</template>

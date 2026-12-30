<script setup lang="ts">
// A plan that is not on screen: Levi's check-in idea, or one the student left for later.
const { t } = useI18n()
const { activeProposal, showPlan, dismissProposal } = usePlanner()
</script>

<template>
  <div
    v-if="activeProposal"
    class="flex flex-wrap items-center gap-3 rounded-3xl bg-indigo-50 p-4 text-indigo-900 ring-1 ring-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-100 dark:ring-indigo-800"
    role="status"
  >
    <p class="flex-1 text-sm font-medium sm:text-base">🗓 {{ t(activeProposal.source === 'agent' ? 'ui.plan.waitingLevi' : 'ui.plan.waiting') }}</p>
    <button class="btn btn-primary !min-h-11" type="button" @click="showPlan">{{ t('ui.plan.see') }}</button>
    <button class="btn btn-soft !min-h-11 !px-3" type="button" :aria-label="t('ui.dismiss')" :disabled="activeProposal.busy" @click="dismissProposal">✕</button>
  </div>
</template>

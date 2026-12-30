<script setup lang="ts">
// A change to the plan fills the page, whoever asked for it: the student (a form, a button) or Levi (the chat).
const { t } = useI18n()
const { activeProposal, planOpen, hidePlan } = usePlanner()

const heading = ref<HTMLElement | null>(null)
const focusHeading = () => planOpen.value && heading.value?.focus({ preventScroll: true })
onMounted(focusHeading)
watch(planOpen, focusHeading, { flush: 'post' })
</script>

<template>
  <section class="card space-y-4" aria-labelledby="plan-screen-title">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h1 id="plan-screen-title" ref="heading" tabindex="-1" class="text-xl font-extrabold outline-none">🗓 {{ t('ui.plan.title') }}</h1>
      <button class="btn btn-soft !min-h-11" type="button" @click="hidePlan">{{ t('ui.plan.back') }}</button>
    </div>
    <AgendaOptions :key="activeProposal?.id" />
  </section>
</template>

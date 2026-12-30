<script setup lang="ts">
import type { ComponentName } from '#shared/ui/components'
import ExamManager from '~/components/ExamManager.vue'
import ProfileCard from '~/components/ProfileCard.vue'
import RichNoteView from '~/components/RichNoteView.vue'
import SpecialDayCard from '~/components/SpecialDayCard.vue'
import TaskBookCard from '~/components/TaskBookCard.vue'
import Calendar from '~/components/widgets/Calendar.vue'
import DayChecklist from '~/components/widgets/DayChecklist.vue'
import ExamProgressCard from '~/components/widgets/ExamProgressCard.vue'

const MODAL_COMPONENTS: Record<Exclude<ComponentName, 'AgendaOptions'>, Component> = {
  Calendar,
  DayChecklist,
  ExamProgressCard,
  ExamManager,
  TaskBookCard,
  RichNoteView,
  SpecialDayCard,
  ProfileCard
}

const NAV_ITEMS = [
  { to: '/', icon: '🏠', key: 'ui.nav.home' },
  { to: '/calendar', icon: '📅', key: 'ui.nav.calendar' },
  { to: '/exams', icon: '🎯', key: 'ui.nav.exams' },
  { to: '/notes', icon: '📝', key: 'ui.nav.notes' },
  { to: '/profile', icon: '⚙', key: 'ui.nav.profile' }
] as const

const { t } = useI18n()
const { streak, toast, profile, agentEnabled, activeScreen, closeModal, logout, engineThinking, assistantOpen, activeProposal, planOpen, hidePlan, chatSpace } = usePlanner()
const route = useRoute()

const modalSpec = computed(() => (activeScreen.value?.layout === 'modal' ? activeScreen.value.components[0] ?? null : null))
const modalComponent = computed(() => (modalSpec.value && modalSpec.value.name !== 'AgendaOptions' ? MODAL_COMPONENTS[modalSpec.value.name] : null))
// The notebook gets nearly the whole screen: big writing space for kids.
const wideModal = computed(() => modalSpec.value?.name === 'TaskBookCard')

// A proposal fills the page (PlanScreen); the page underneath stays alive, so a half-filled form is still there after.
const planShown = computed(() => planOpen.value && activeProposal.value !== null)
let pageScroll = 0
watch(planShown, (shown) => {
  if (shown) pageScroll = window.scrollY
}, { flush: 'sync' })
watch(planShown, (shown) => {
  window.scrollTo({ top: shown ? 0 : pageScroll })
  // The calendar measures itself, which it cannot do while hidden.
  if (!shown) window.dispatchEvent(new Event('resize'))
}, { flush: 'post' })
watch(() => route.path, hidePlan, { flush: 'sync' })

/** The menu always leads to the page, also to the one under the plan. */
function onMenu(e: MouseEvent) {
  if ((e.target as Element).closest('a')) hidePlan()
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && modalSpec.value) closeModal()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="min-h-screen">
    <header @click="onMenu" class="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-700 dark:bg-slate-900/90">
      <div class="mx-auto flex max-w-[92rem] items-center gap-3 px-4 py-2">
        <NuxtLink to="/" class="inline-flex min-h-11 min-w-0 items-center text-lg font-extrabold tracking-tight text-indigo-600 dark:text-indigo-300"><span class="truncate">{{ profile && route.path === '/' ? t('ui.hi', { name: profile.name }) : t('ui.appName') }}</span></NuxtLink>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <nav class="hidden items-center gap-1 lg:flex" aria-label="Views">
            <NuxtLink
              v-for="item in NAV_ITEMS.slice(0, 4)"
              :key="item.to"
              :to="item.to"
              class="btn !min-h-11 !px-3.5 text-sm"
              :class="route.path === item.to ? 'btn-primary' : 'btn-soft'"
            >
              {{ item.icon }} {{ t(item.key) }}
            </NuxtLink>
          </nav>
          <span
            class="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800 sm:text-sm dark:bg-amber-900/40 dark:text-amber-200"
            :title="t('ui.streak')"
          >
            🔥 {{ t('ui.streakBadge', { count: streak }) }}
          </span>
          <NuxtLink
            to="/profile"
            class="btn btn-soft !min-h-11 !px-3.5 max-lg:!hidden"
            :class="route.path === '/profile' ? '!bg-indigo-100 !text-indigo-800 dark:!bg-indigo-900/50 dark:!text-indigo-200' : ''"
            :aria-label="t('ui.profile.title')"
          >
            ⚙
          </NuxtLink>
          <button
            type="button"
            class="btn btn-soft !min-h-11 !px-3.5 text-sm"
            :title="t('ui.logout.button')"
            :aria-label="t('ui.logout.button')"
            @click="logout"
          >
            <span aria-hidden="true">⇄</span>
            <span class="hidden md:inline">{{ t('ui.logout.short') }}</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Wide, but ends before the Levi button in the bottom-right corner. -->
    <div :style="planShown && chatSpace ? { paddingRight: `${chatSpace}px` } : undefined">
      <main class="mx-auto max-w-[92rem] px-4 py-4 pb-36 lg:pb-28">
        <!-- Kept while it waits, so Levi does not have to explain the options again. -->
        <PlanScreen v-if="activeProposal" v-show="planShown" />
        <div v-show="!planShown">
          <PlanWaitingBar v-if="activeProposal" class="mb-4" />
          <slot />
        </div>
      </main>
    </div>

    <!-- Bottom navigation bar: phones and tablets, where the thumbs are. A laptop has the links in the header. -->
    <nav
      class="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-slate-700 dark:bg-slate-900/95"
      aria-label="Mobile navigation"
      @click="onMenu"
    >
      <div class="mx-auto grid max-w-lg grid-cols-5 gap-1 px-2 py-1.5">
        <NuxtLink
          v-for="item in NAV_ITEMS"
          :key="item.to"
          :to="item.to"
          class="flex min-h-12 flex-col items-center justify-center rounded-2xl text-xs font-semibold transition"
          :class="route.path === item.to ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200' : 'text-slate-600 dark:text-slate-300'"
        >
          <span class="text-base leading-none">{{ item.icon }}</span>
          <span class="mt-0.5">{{ t(item.key) }}</span>
        </NuxtLink>
      </div>
    </nav>

    <CornerAssistant v-if="agentEnabled" />
    <LeviNewsBubble v-if="profile" />

    <!-- The engine is checking a change the kid made: Levi says so, so a slow answer never looks like nothing happened. -->
    <Transition name="levi-pop">
      <div
        v-if="engineThinking"
        class="fixed bottom-24 z-40 flex max-w-[min(22rem,92vw)] items-end gap-2 lg:bottom-6"
        :class="assistantOpen ? 'left-3 sm:left-6' : 'right-3 sm:right-6'"
        role="status"
        aria-live="polite"
      >
        <span class="size-12 shrink-0"><ValMascot mood="thinking" /></span>
        <p class="flex flex-col gap-1 rounded-2xl rounded-bl-sm border border-indigo-100 bg-white px-4 py-3 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-800">
          <span class="font-semibold">{{ t('ui.engineThinking.title') }}</span>
          <span class="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span class="flex shrink-0 items-center gap-1" aria-hidden="true">
              <span class="inline-block size-2 rounded-full bg-indigo-500 motion-safe:animate-bounce" />
              <span class="inline-block size-2 rounded-full bg-indigo-500 motion-safe:animate-bounce [animation-delay:150ms]" />
              <span class="inline-block size-2 rounded-full bg-indigo-500 motion-safe:animate-bounce [animation-delay:300ms]" />
            </span>
            {{ t('ui.engineThinking.body') }}
          </span>
        </p>
      </div>
    </Transition>

    <!-- Unified modal layout (05-layouts.md, 07-pages.md): works over any page -->
    <div
      v-if="modalSpec && modalComponent"
      class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      @click.self="closeModal()"
    >
      <div
        class="relative w-full overflow-y-auto rounded-3xl bg-white p-4 pt-14 shadow-2xl sm:p-6 sm:pt-14 dark:bg-slate-900"
        :class="wideModal ? 'max-h-[96dvh] min-h-[85dvh] max-w-7xl' : 'max-h-[90dvh] max-w-2xl'"
        role="dialog"
        aria-modal="true"
      >
        <button
          class="btn btn-soft absolute top-3 right-3 !min-h-11 !px-4 text-base"
          type="button"
          :aria-label="t('ui.dismiss')"
          @click="closeModal()"
        >
          ✕
        </button>
        <div class="modal-body">
          <component :is="modalComponent" v-bind="modalSpec.props" />
        </div>
      </div>
    </div>

    <Transition name="toast">
      <div
        v-if="toast"
        :key="toast.id"
        role="status"
        class="fixed left-1/2 top-16 z-50 max-w-[90vw] -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg dark:bg-slate-100 dark:text-slate-900"
      >
        {{ toast.text }}
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
// Levi passes on a message from the parent and tells that a friend did something, on every page but Home (the news card is there). The app writes the text, no AI.
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { agentEnabled, assistantOpen, engineThinking, planOpen, activeProposal, activeScreen } = usePlanner()
const { overview, load, gotMessage } = useSocial()
const news = useFriendNews()

const POLL_MS = 60_000
/** Nobody at the device: stop asking, so an open tab does not keep the database awake. */
const AWAY_MS = 5 * POLL_MS

// --- What was told already, per student. Only what is still news is kept, so the list stays short. ---
const told = ref<string[]>([])
const storageKey = computed(() => `val.leviNews.${overview.value?.me}`)

function remember(keys: string[]) {
  told.value = keys
  try {
    window.localStorage.setItem(storageKey.value, JSON.stringify(keys))
  } catch {
    // ignore storage errors
  }
}

function recall(): string[] {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(storageKey.value) ?? '[]')
    return Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

const tellAll = () => remember(news.value.map((n) => n.key))

const atHome = computed(() => route.path === '/')
watch(
  [overview, atHome],
  () => {
    if (!import.meta.client || !overview.value) return
    // On Home everything is on the news card.
    if (atHome.value) tellAll()
    else remember(recall().filter((k) => news.value.some((n) => n.key === k)))
  },
  { immediate: true }
)

const fresh = computed(() => news.value.filter((n) => !told.value.includes(n.key)))
const only = computed(() => (fresh.value.length === 1 ? fresh.value[0]! : null))
const text = computed(() => (only.value ? only.value.text : t('ui.social.manyNews', { count: fresh.value.length })))

// --- Not while the student is in the middle of something ---
const typing = ref(false)
function checkTyping() {
  // After Vue has updated the page, so an unsaved note is seen as unsaved.
  setTimeout(() => {
    const el = document.activeElement
    typing.value = !!el?.matches('input, textarea, select, [contenteditable="true"]') || !!document.querySelector('[data-ui-saved="false"]')
  })
}
const busy = computed(() => typing.value || assistantOpen.value || engineThinking.value || activeScreen.value?.layout === 'modal' || (planOpen.value && !!activeProposal.value))
const visible = computed(() => !atHome.value && fresh.value.length > 0 && !busy.value)

function look() {
  const one = only.value
  tellAll()
  if (one?.messageId) void gotMessage(one.messageId)
  else void router.push(one?.to ?? '/')
}

// --- Asking the server ---
let lastActive = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
const active = () => (lastActive = Date.now())
const refresh = () => {
  if (document.visibilityState === 'visible' && navigator.onLine) void load()
}
function poll() {
  if (Date.now() - lastActive < AWAY_MS) refresh()
}
function onVisible() {
  if (document.visibilityState !== 'visible') return
  active()
  refresh()
}

/** These pages read the news themselves when they open. */
const LOADS_ITSELF = ['/', '/notes', '/profile']
function onPage() {
  checkTyping()
  if (!LOADS_ITSELF.includes(route.path)) refresh()
}
watch(() => route.path, onPage)

const TYPING_EVENTS = ['focusin', 'focusout', 'input', 'click'] as const
const ACTIVE_EVENTS = ['pointerdown', 'keydown'] as const
onMounted(() => {
  onPage()
  timer = setInterval(poll, POLL_MS)
  document.addEventListener('visibilitychange', onVisible)
  for (const e of TYPING_EVENTS) document.addEventListener(e, checkTyping)
  for (const e of ACTIVE_EVENTS) document.addEventListener(e, active)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
  for (const e of TYPING_EVENTS) document.removeEventListener(e, checkTyping)
  for (const e of ACTIVE_EVENTS) document.removeEventListener(e, active)
})
</script>

<template>
  <Transition name="levi-pop">
    <div
      v-if="visible"
      class="fixed right-3 z-30 flex max-w-[min(22rem,92vw)] items-end gap-2 sm:right-6"
      :class="agentEnabled ? 'bottom-44 lg:bottom-28' : 'bottom-24 lg:bottom-6'"
      role="status"
      data-ui-ignore
    >
      <span v-if="!agentEnabled" class="size-12 shrink-0"><ValMascot /></span>
      <div class="space-y-2 rounded-2xl rounded-br-sm border border-indigo-200 bg-white px-4 py-3 shadow-lg">
        <p v-if="only?.kind === 'message'" class="text-sm font-bold text-slate-600">{{ only.icon }} {{ t('ui.social.fromParent') }}</p>
        <p class="font-semibold break-words whitespace-pre-wrap">{{ text }}</p>
        <div class="flex justify-end gap-2">
          <button class="btn btn-soft" type="button" @click="tellAll">{{ t('ui.social.later') }}</button>
          <button class="btn btn-primary" type="button" @click="look">{{ t(only?.kind === 'message' ? 'ui.social.gotIt' : 'ui.social.look') }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

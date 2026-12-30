<script setup lang="ts">
import { notePreviewText } from '#shared/utils/notes'
import { colorForSubject } from '#shared/utils/palette'
import { isStudyTopic } from '#shared/utils/workload'

// 07-pages.md: Notes page = subject pills + that subject's book (TaskBookCard: topics left, note right).
// "Shared with me" is one more pill, only there when a friend shared something (SharedNotesCard).
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { snapshot, status, init, onOpenTarget } = usePlanner()

const { overview, load: loadSocial } = useSocial()

onMounted(async () => {
  void loadSocial()
  if (!snapshot.value && status.value === 'idle') await init()
})

const subjects = computed(() => {
  const s = snapshot.value
  if (!s) return []
  const names = new Map<string, string>()
  const add = (name: string) => {
    const key = name.toLowerCase()
    if (!names.has(key)) names.set(key, name)
  }
  for (const i of s.items) if (isStudyTopic(i)) add(i.subject)
  for (const tp of s.topics ?? []) if (notePreviewText(tp.studyNote)) add(tp.subject)
  return [...names.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name, color: s.exams.find((e) => e.subject === name)?.color ?? colorForSubject(name) }))
})

const picked = ref(typeof route.query.subject === 'string' ? route.query.subject.trim() : '')
const subject = computed(() => subjects.value.find((s) => s.name.toLowerCase() === picked.value.toLowerCase())?.name ?? subjects.value[0]?.name ?? '')

const idIn = (value: unknown) => (/^\d+$/.test(String(value)) ? Number(value) : undefined)
/** The note a link leads to (Home, Levi's bubble). The page can be open already, so it follows the address. */
const link = ref<{ shared?: number; topic?: number; comment?: number }>({})
const wantsShared = ref(false)
watch(
  () => route.query,
  (q) => {
    const to = { shared: idIn(q.shared), topic: idIn(q.topic), comment: idIn(q.comment) }
    if (route.path !== '/notes' || (!to.shared && !to.topic)) return
    link.value = to
    wantsShared.value = !!to.shared
    if (typeof q.subject === 'string') picked.value = q.subject.trim()
  },
  { immediate: true }
)

const hasShared = computed(() => !!overview.value?.sharedWithMe.length)
const sharedNews = computed(() => overview.value?.sharedWithMe.some((n) => n.isNew || n.unread) ?? false)
/** Also when there is nothing else to show yet. */
const showShared = computed(() => hasShared.value && (wantsShared.value || subjects.value.length === 0))

function pick(name: string) {
  wantsShared.value = false
  link.value = {}
  picked.value = name
  router.replace({ query: { subject: name } })
}
function pickShared() {
  wantsShared.value = true
  router.replace({ query: { shared: '' } })
}
onOpenTarget('notes', (target) => {
  wantsShared.value = false
  link.value = {}
  picked.value = target.subject
})
</script>

<template>
  <div class="space-y-5">
    <h1 class="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">{{ t('ui.notes.pageTitle') }}</h1>

    <p v-if="snapshot && subjects.length === 0 && !hasShared" class="card py-8 text-center text-slate-500 dark:text-slate-400">{{ t('ui.notes.empty') }}</p>

    <template v-else-if="subject || hasShared">
      <div class="flex flex-wrap gap-3" role="tablist" :aria-label="t('ui.notes.pageTitle')">
        <button
          v-for="s in subjects"
          :key="s.name"
          type="button"
          role="tab"
          :aria-selected="!showShared && s.name === subject"
          class="inline-flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-sm font-bold transition"
          :class="!showShared && s.name === subject ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'"
          @click="pick(s.name)"
        >
          <span class="size-3 rounded-full ring-2 ring-white/70" :style="{ backgroundColor: s.color }" />
          {{ s.name }}
        </button>
        <button
          v-if="hasShared"
          type="button"
          role="tab"
          :aria-selected="showShared"
          class="inline-flex min-h-12 items-center gap-2 rounded-full border-2 px-4 text-sm font-bold transition"
          :class="showShared ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'"
          @click="pickShared"
        >
          <span aria-hidden="true">👥</span> {{ t('ui.social.sharedWithMe') }}
          <span v-if="sharedNews" class="rounded-full bg-amber-300 px-2 py-0.5 text-xs text-amber-950">{{ t('ui.social.new') }}</span>
        </button>
      </div>

      <SharedNotesCard v-if="showShared" :key="`${link.shared}|${link.comment}`" :topic-id="link.shared" />
      <TaskBookCard v-else :key="`${subject}|${link.topic}|${link.comment}`" scope="subject" :subject="subject" :topic-id="link.topic" />
    </template>
  </div>
</template>

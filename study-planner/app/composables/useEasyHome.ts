import type { IsoDate, StudyItem } from '#shared/types/planner'
import { summarizeChange } from '#shared/utils/change-summary'
import { daysBetween } from '#shared/utils/dates'
import { catchUpPlan, easyToday, examTiles, lastDayIsTomorrow, missedTopics, notFinishedPlan } from '#shared/utils/easy-home'
import { fingerprint, MAX_SCHEDULE_CHANGES } from '#shared/utils/engine'
import { mustsToday, putOff, type PutOffResult } from '#shared/utils/put-off'
import { examById } from '#shared/utils/rules'
import { dayBudgetMinutes, dayLoadMinutes } from '#shared/utils/workload'

interface Place {
  id: number
  date: IsoDate
  status?: 'pending'
}

/** What Levi says on the page after an action. */
interface EasyAnswer {
  text: string
  /** Set when something fits nowhere: the topic to start with. */
  stays?: StudyItem
}

const VARIANTS = 4

/** Easy home (08-today-suggestions.md): what is on it, and what its buttons do. Saves without asking when everything fits. */
export function useEasyHome() {
  const { t, locale } = useI18n()
  const api = useApi()
  const { snapshot, today, saveDirect, dispatch, notify, chatLog, assistantOpen } = usePlanner()
  const { formatDate } = useUiText()

  /** The plain data: the search reads it so often that Vue's tracking makes it ten times slower. Every save brings a whole new snapshot. */
  const plan = computed(() => toRaw(snapshot.value))
  const busy = ref(false)
  const answer = ref<EasyAnswer | null>(null)
  /** Where everything was before the last action, and the plan right after it. */
  const undoTo = ref<{ places: Place[]; after: string } | null>(null)
  const wereMusts = ref(new Set<number>())

  const mustIds = computed(() => (plan.value ? mustsToday(plan.value) : []))
  const list = computed(() => (plan.value ? easyToday(plan.value, mustIds.value, wereMusts.value) : { homework: [], musts: [], suggestions: [] }))
  const tiles = computed(() => (plan.value ? examTiles(plan.value) : []))
  const missed = computed(() => (plan.value ? missedTopics(plan.value, list.value.musts) : []))
  const lastDayTomorrow = computed(() => new Set(plan.value ? list.value.suggestions.filter((i) => lastDayIsTomorrow(plan.value!, i)).map((i) => i.id) : []))
  /** Gone as soon as anything else in the plan changes. */
  const canUndo = computed(() => !!undoTo.value && !!plan.value && fingerprint(plan.value) === undoTo.value.after)

  watch(
    () => list.value.musts.filter((i) => i.status !== 'done').map((i) => i.id),
    (ids) => {
      const fresh = ids.filter((id) => !wereMusts.value.has(id))
      if (!fresh.length) return
      wereMusts.value = new Set([...wereMusts.value, ...fresh])
      api.saveHomeChoice({ action: 'must_shown', topicIds: fresh })
    },
    { immediate: true }
  )

  // ----- Words -----

  /** "tomorrow", "Thursday", or the full date from a week ahead. */
  function dayName(iso: IsoDate): string {
    const days = daysBetween(today.value, iso)
    if (days === 0) return t('ui.easy.today')
    if (days === 1) return t('ui.easy.tomorrow')
    if (days > 1 && days < 7) return new Intl.DateTimeFormat(locale.value, { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
    return formatDate(iso, 'long')
  }

  const say = (key: string, params: Record<string, string | number> = {}) => t(`ui.easy.say.${key}.v${1 + Math.floor(Math.random() * VARIANTS)}`, params)
  const joinDays = (days: IsoDate[]) => new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(days.map(dayName))
  const examDay = (i: StudyItem) => dayName(examById(i.examId, plan.value?.exams ?? [])?.examDate ?? today.value)

  /** Why this has to be done today. */
  function reason(i: StudyItem): string {
    const why = i.kind === 'revision' ? t('ui.easy.whyRevision', { day: examDay(i) }) : t('ui.easy.whyTopic', { day: examDay(i) })
    return i.scheduledDate < today.value ? `${t('ui.easy.stillOpen', { day: dayName(i.scheduledDate) })} ${why}` : why
  }

  function leviOn(topic: StudyItem, fullDays: IsoDate[], more = 0): EasyAnswer {
    const parts = [say('no_room', { topic: topic.topicOrSection, day: examDay(topic) })]
    if (fullDays.length && fullDays.length <= 3) parts.push(t('ui.easy.full', { days: joinDays(fullDays) }))
    if (more) parts.push(t('ui.easy.moreStay', { count: more }, more))
    return { text: parts.join(' '), stays: topic }
  }

  /** The answer to "not today" and its bigger brothers. */
  function answerFor(r: PutOffResult, before: StudyItem[], putOffIds: number[]): EasyAnswer {
    const find = (id: number) => before.find((i) => i.id === id)!
    if (r.stays.length) {
      const levi = leviOn(find(r.stays[0]!), r.fullDays, r.stays.length - 1)
      const moved = putOffIds.length - r.stays.length
      return moved ? { ...levi, text: `${t('ui.easy.someMoved', { count: moved }, moved)} ${levi.text}` } : levi
    }
    const main = r.moves.find((m) => putOffIds.includes(m.itemId))
    if (!main) return { text: '' }
    const subject = find(main.itemId).subject
    const others = r.moves.filter((m) => find(m.itemId).subject !== subject && !putOffIds.includes(m.itemId))
    const texts = [putOffIds.length > 1 ? say('many', { count: putOffIds.length }) : say(r.level === 'last_chance' ? 'last_chance' : 'fits', { subject, day: dayName(main.newDate!) })]
    if (r.level === 'last_chance' && putOffIds.length > 1) texts.push(t('ui.easy.lastDay', { day: dayName(r.lastDay!) }))
    if (others.length) texts.push(t('ui.easy.alsoMoved', { subject: find(others[0]!.itemId).subject, day: dayName(others[0]!.newDate!) }))
    return { text: texts.join(' ') }
  }

  // ----- Saving -----

  /** All in one go. The server refuses when the plan changed meanwhile, or when a hard rule is broken. */
  async function savePlaces(places: Place[], direct = false): Promise<boolean> {
    const s = plan.value
    if (!s) return false
    const changes = places.map((p) => {
      const body = { op: 'update_item' as const, itemId: p.id, patch: { scheduledDate: p.date, ...(p.status ? { status: p.status } : {}) } }
      return { ...body, summary: summarizeChange(body, s, locale.value === 'nl' ? 'nl' : 'en').slice(0, 300) }
    })
    if (!(await saveDirect(() => api.agendaSchedule({ changes, fingerprint: fingerprint(s), ...(direct ? { direct: true } : {}) }), true))) return false
    dispatch({ type: 'task_changed' })
    return true
  }

  /** Moves, and remembers the way back. A topic that was parked or missed has no way back. */
  async function move(places: Place[]): Promise<boolean> {
    const before = plan.value!.items
    if (!(await savePlaces(places.slice(0, MAX_SCHEDULE_CHANGES)))) return false
    const old = places.map((p) => before.find((i) => i.id === p.id)!)
    undoTo.value = old.every((i) => i.status === 'pending' && i.scheduledDate >= today.value)
      ? { places: old.map((i) => ({ id: i.id, date: i.scheduledDate })), after: fingerprint(plan.value!) }
      : null
    return true
  }

  /** One action at a time, so a double tap does nothing. */
  async function once(work: () => Promise<void>) {
    if (busy.value || !plan.value) return
    busy.value = true
    // Let the button show it is busy before the search starts.
    await new Promise((resolve) => setTimeout(resolve, 20))
    try {
      await work()
    } finally {
      busy.value = false
    }
  }

  // ----- Buttons -----

  const notToday = (item: StudyItem) =>
    once(async () => {
      const s = plan.value!
      const r = putOff(s, [item.id])
      if (r.moves.length && !(await move(r.moves.map((m) => ({ id: m.itemId, date: m.newDate! }))))) return
      if (!r.moves.length) undoTo.value = null
      api.saveHomeChoice({ action: 'not_today', level: r.level, topicIds: [item.id] })
      answer.value = answerFor(r, s.items, [item.id])
    })

  const add = (item: StudyItem) =>
    once(async () => {
      if (!(await move([{ id: item.id, date: today.value, ...(item.status === 'spillover' ? { status: 'pending' as const } : {}) }]))) return
      api.saveHomeChoice({ action: 'add', topicIds: [item.id] })
      const minutes = dayLoadMinutes(today.value, plan.value!)
      const long = minutes > dayBudgetMinutes(today.value, plan.value!)
      const hours = new Intl.NumberFormat(locale.value).format(Math.round(minutes / 30) / 2)
      answer.value = { text: [say('add', { topic: item.topicOrSection }), ...(long ? [t('ui.easy.longDay', { hours })] : [])].join(' ') }
    })

  function cantToday(item: StudyItem) {
    if (busy.value || !plan.value) return
    const { fullDays } = putOff(plan.value, [item.id])
    undoTo.value = null
    api.saveHomeChoice({ action: 'cant_today', level: 'no_room', topicIds: [item.id] })
    answer.value = leviOn(item, fullDays)
  }

  const notFinished = () =>
    once(async () => {
      const s = plan.value!
      const r = notFinishedPlan(s)
      const ids = s.items.filter((i) => i.scheduledDate === s.today && i.kind === 'exam_prep' && i.status === 'pending').map((i) => i.id)
      const places = [...r.homeworkMoved, ...r.moves.map((m) => ({ id: m.itemId, date: m.newDate! }))]
      const tip = r.homeworkStays ? t('ui.checklist.homeworkStays') : ''
      if (!places.length && !r.stays.length) return notify(tip || t('banner.nothingToMove'))
      if (places.length && !(await move(places))) return
      if (!places.length) undoTo.value = null
      if (ids.length) api.saveHomeChoice({ action: 'not_finished', level: r.level, topicIds: ids })
      const home = r.homeworkMoved[0] ? t('ui.easy.homeworkMoved', { day: dayName(r.homeworkMoved[0].date) }) : ''
      const main = answerFor(r, s.items, ids)
      answer.value = { ...main, text: [home, main.text, tip].filter(Boolean).join(' ') }
    })

  const catchUp = () =>
    once(async () => {
      const s = plan.value!
      const ids = missed.value.map((i) => i.id)
      const r = catchUpPlan(s, missed.value)
      const parked = new Set(missed.value.filter((i) => i.status === 'spillover').map((i) => i.id))
      if (r.moves.length && !(await move(r.moves.map((m) => ({ id: m.itemId, date: m.newDate!, ...(parked.has(m.itemId) ? { status: 'pending' as const } : {}) }))))) return
      undoTo.value = null
      api.saveHomeChoice({ action: 'catch_up', level: r.level, topicIds: ids })
      answer.value = answerFor(r, s.items, ids)
    })

  const undo = () =>
    once(async () => {
      if (!canUndo.value) return
      const { places } = undoTo.value!
      if (!(await savePlaces(places, true))) return
      undoTo.value = null
      api.saveHomeChoice({ action: 'undo', topicIds: places.map((p) => p.id) })
      answer.value = { text: t('ui.easy.undone') }
    })

  function closeAnswer() {
    answer.value = null
    undoTo.value = null
  }

  /** Opens the chat with what Levi just said in it. AI only runs when the student types something. */
  function talkToLevi() {
    if (answer.value && chatLog.value.at(-1)?.text !== answer.value.text) chatLog.value.push({ role: 'assistant', text: answer.value.text })
    assistantOpen.value = true
  }

  return { list, tiles, missed, lastDayTomorrow, answer, busy, canUndo, reason, dayName, notToday, add, cantToday, notFinished, catchUp, undo, closeAnswer, talkToLevi }
}

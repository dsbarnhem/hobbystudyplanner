import type { IsoDate, StudyItem } from '#shared/types/planner'
import { daysBetween } from '#shared/utils/dates'
import { fingerprint } from '#shared/utils/engine'
import type { HomeAction, HomeDecision, HomeUndo } from '#shared/utils/engine-today'
import { examById } from '#shared/utils/rules'

/** What Levi says on the page after an action. */
interface EasyAnswer {
  text: string
  /** Set when something fits nowhere: the topic to start with. */
  stays?: StudyItem
}

const VARIANTS = 4

/** Easy home (08-today-suggestions.md): puts what the engine says into words, and passes the buttons on to it. Decides nothing itself. */
export function useEasyHome() {
  const { t, locale } = useI18n()
  const api = useApi()
  const { snapshot, easyDay, today, saveDirect, dispatch, notify, chatLog, assistantOpen } = usePlanner()
  const { formatDate } = useUiText()

  const busy = ref(false)
  const answer = ref<EasyAnswer | null>(null)
  /** Where everything was before the last action, and the plan right after it. */
  const undoTo = ref<{ back: HomeUndo; after: string } | null>(null)

  const find = (id: number, items = snapshot.value?.items ?? []) => items.find((i) => i.id === id)
  const tasks = (ids: number[]) => ids.flatMap((id) => find(id) ?? [])
  /** The groups of the engine, with their titles. */
  const sections = computed(() => {
    const d = easyDay.value
    if (!d) return []
    return [
      { key: 'homework', title: t('ui.easy.homework'), items: tasks(d.homework) },
      { key: 'musts', title: t('ui.easy.musts'), items: tasks(d.musts.map((m) => m.id)) },
      { key: 'suggestions', title: t('ui.easy.suggestions'), note: d.atLeast ? t('ui.easy.atLeast', { count: d.atLeast }, d.atLeast) : '', items: tasks(d.suggestions.map((i) => i.id)) },
      { key: 'vocab', title: t('ui.easy.vocab', { minutes: d.vocab.minutes, language: d.vocab.languages.join(', ') }), items: tasks(d.vocab.ids) }
    ]
  })
  /** Gone as soon as anything else in the plan changes. */
  const canUndo = computed(() => !!undoTo.value && !!snapshot.value && fingerprint(snapshot.value) === undoTo.value.after)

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
  const examDay = (i: StudyItem) => dayName(examById(i.examId, snapshot.value?.exams ?? [])?.examDate ?? today.value)

  /** The line under a topic: why it is for today, or that tomorrow is the last day. */
  function lineUnder(id: number): string {
    const must = easyDay.value?.musts.find((m) => m.id === id)
    const suggestion = easyDay.value?.suggestions.find((i) => i.id === id)
    const missedOn = must?.missedOn ?? suggestion?.missedOn
    return [
      missedOn ? t('ui.easy.stillOpen', { day: dayName(missedOn) }) : '',
      must ? t(must.revision ? 'ui.easy.whyRevision' : 'ui.easy.whyTopic', { day: dayName(must.examDate) }) : '',
      suggestion?.lastTomorrow ? t('ui.easy.lastTomorrow') : ''
    ].filter(Boolean).join(' ')
  }

  /** What the engine decided, in words. */
  function answerFor(d: HomeDecision, before: StudyItem[]): EasyAnswer {
    const was = (id: number) => find(id, before)!
    if (d.stays.length) {
      const topic = was(d.stays[0]!)
      const [moved, more] = [d.asked.length - d.stays.length, d.stays.length - 1]
      return {
        text: [
          moved ? t('ui.easy.someMoved', { count: moved }, moved) : '',
          say('no_room', { topic: topic.topicOrSection, day: examDay(topic) }),
          more ? t('ui.easy.moreStay', { count: more }, more) : ''
        ].filter(Boolean).join(' '),
        stays: topic
      }
    }
    const main = d.places.find((p) => d.asked.includes(p.id))
    if (!main) return { text: '' }
    if (main.status === 'spillover') return { text: t('ui.easy.vocabSkipped') }
    const { subject } = was(main.id)
    if (d.instead != null) return { text: say('swap', { subject, day: dayName(main.date), topic: was(d.instead).topicOrSection }) }
    if (d.asked.length > 1) return { text: [say('many', { count: d.asked.length }), d.lastDay ? t('ui.easy.lastDay', { day: dayName(d.lastDay) }) : ''].filter(Boolean).join(' ') }
    const moved = say(d.lastDay ? 'last_chance' : 'fits', { subject, day: dayName(main.date) })
    return { text: [moved, d.alsoMoved ? t('ui.easy.alsoMoved', { subject: was(d.alsoMoved.id).subject, day: dayName(d.alsoMoved.date) }) : ''].filter(Boolean).join(' ') }
  }

  // ----- Buttons -----

  /** One at a time, so a double tap does nothing. The server lets the engine decide and saves it. */
  async function press(action: HomeAction, topicIds: number[], words: (d: HomeDecision, before: StudyItem[]) => EasyAnswer | null) {
    if (busy.value || !snapshot.value) return
    busy.value = true
    const before = snapshot.value.items
    let decision: HomeDecision | undefined
    try {
      if (!(await saveDirect(async () => (decision = await api.homeAction(action, topicIds)), true)) || !decision) return
      dispatch({ type: 'task_changed' })
      undoTo.value = decision.undo && { back: { places: decision.undo, days: decision.ahead?.undoDays ?? [] }, after: fingerprint(snapshot.value!) }
      answer.value = words(decision, before)
    } finally {
      busy.value = false
    }
  }

  const notToday = (item: StudyItem) => press('not_today', [item.id], answerFor)
  const catchUp = () => press('catch_up', [], answerFor)

  const add = (item: StudyItem) =>
    press('add', [item.id], (d) => {
      const hours = d.longDay && new Intl.NumberFormat(locale.value).format(Math.round(d.longDay / 30) / 2)
      const rest = d.ahead ? t('ui.easy.replanned') : ''
      return { text: [say('add', { topic: item.topicOrSection }), rest, hours ? t('ui.easy.longDay', { hours }) : ''].filter(Boolean).join(' ') }
    })

  const notFinished = () =>
    press('not_finished', [], (d, before) => {
      const tip = d.homeworkStays ? t('ui.checklist.homeworkStays') : ''
      if (!d.places.length && !d.stays.length) {
        notify(tip || t('banner.nothingToMove'))
        return null
      }
      const home = d.homeworkTo ? t('ui.easy.homeworkMoved', { day: dayName(d.homeworkTo) }) : ''
      const main = answerFor(d, before)
      return { ...main, text: [home, main.text, tip].filter(Boolean).join(' ') }
    })

  async function undo() {
    const back = canUndo.value ? undoTo.value?.back : null
    if (busy.value || !back) return
    busy.value = true
    try {
      if (!(await saveDirect(() => api.homeUndo(back), true))) return
      dispatch({ type: 'task_changed' })
      undoTo.value = null
      answer.value = { text: t('ui.easy.undone') }
    } finally {
      busy.value = false
    }
  }

  function closeAnswer() {
    answer.value = null
    undoTo.value = null
  }

  /** Opens the chat with what Levi just said in it. AI only runs when the student types something. */
  function talkToLevi() {
    if (answer.value && chatLog.value.at(-1)?.text !== answer.value.text) chatLog.value.push({ role: 'assistant', text: answer.value.text })
    assistantOpen.value = true
  }

  return { easyDay, sections, answer, busy, canUndo, lineUnder, notToday, add, notFinished, catchUp, undo, closeAnswer, talkToLevi }
}

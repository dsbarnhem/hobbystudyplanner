import type { IsoDate } from '../../types/planner'
import { addDays } from '../dates'
import { SEARCH_HORIZON_DAYS } from '../rules'
import { pack } from './fit'
import { compare, NUMBERS, roomPerDay, slotsIn, typeOf, type Calendar, type Day, type Input, type Numbers, type OpenTopic } from './types'

// Calculation 1 and 2 (09-engine-rules.md section 11): room per day, with homework, revision and vocab reserved.

export function studyMinutes(input: Input, numbers: Numbers, date: IsoDate): number {
  const type = typeOf(input, date)
  if (type === 'rest') return 0
  const own = type === 'school' ? numbers.school : numbers.free
  const beforeExam = input.exams.some((e) => e.date === addDays(date, 1))
  return (beforeExam ? Math.max(own, numbers.beforeExam) : own) + (input.longerDays?.[date] ?? 0)
}

function baseDays(input: Input, numbers: Numbers): Day[] {
  const { today } = input
  const last = input.exams.map((e) => e.date).filter((d) => d > today).sort().at(-1) ?? addDays(today, 1)
  const days: Day[] = []
  for (let date = today; date < last; date = addDays(date, 1)) {
    const type = typeOf(input, date)
    const tomorrow = input.exams.filter((e) => e.date === addDays(date, 1))
    const busy = input.busy?.[date] ?? 0
    const study = studyMinutes(input, numbers, date)
    const vocab = type === 'rest' ? 0 : input.vocab?.[date] ?? numbers.vocab
    const done = input.topics.filter((t) => t.doneOn === date).reduce((sum, t) => sum + (t.minutes ?? numbers.topic), 0)
    const homework = (input.homework ?? []).filter((h) => h.date === date).reduce((sum, h) => sum + h.minutes, 0)
    const day: Day = { date, type, study, busy, homework, revision: tomorrow.reduce((sum, e) => sum + (e.revision ?? numbers.revision), 0), vocab, done, left: 0, leftLongest: 0, revisionFor: tomorrow.map((e) => e.subject) }
    days.push(withLeft(day, input, numbers))
  }
  return days
}

function withLeft(d: Day, input: Input, numbers: Numbers): Day {
  const used = d.busy + d.homework + d.revision + d.vocab + d.done
  // On a rest day only real homework or revision can make it "too much"; sports there cost no study time.
  if (d.type === 'rest') return { ...d, left: 0 - d.homework - d.revision, leftLongest: 0 }
  // A limit of the student leaves less room for topics. It never makes a day "too full" by itself.
  const most = Math.max(0, (input.limits?.[d.date] ?? Infinity) - used)
  return { ...d, left: Math.min(d.study - used, most), leftLongest: Math.min(Math.max(d.study, numbers.longest) - used, most) }
}

/** One homework block per school day that has no real homework yet, with the days it can be done on. */
function homeworkBlocks(input: Input, days: Day[]): string[][] {
  const out: string[][] = []
  const end = days.at(-1)!.date
  let given = input.today
  while (typeOf(input, given) !== 'school' && given > addDays(input.today, -SEARCH_HORIZON_DAYS)) given = addDays(given, -1)
  for (; given <= end; given = addDays(given, 1)) {
    if (typeOf(input, given) !== 'school') continue
    if (input.noHomework?.includes(given) || input.homework?.some((h) => h.given === given)) continue
    const window: string[] = []
    for (let d = given; d === given || (typeOf(input, d) !== 'school' && d < addDays(given, SEARCH_HORIZON_DAYS)); d = addDays(d, 1)) {
      if (d >= input.today && typeOf(input, d) !== 'rest') window.push(d)
    }
    if (window.length) out.push(window)
  }
  return out
}

/** Calculation 1 and 2: the room on every day, and the days every topic may be on. */
export function buildCalendar(input: Input): Calendar {
  const numbers = { ...NUMBERS, ...input.numbers }
  const base = baseDays(input, numbers)
  const index = new Map(base.map((d, i) => [d.date, i]))
  const topics = openTopics(input, numbers, base)
  const blocks = homeworkBlocks(input, base)
  const chosen = blocks.map((w) => w[0]!)
  const build = (on: string[]) => {
    const days = base.map((d) => ({ ...d }))
    for (const date of on) { const i = index.get(date); if (i !== undefined) days[i]!.homework += numbers.homework }
    return days.map((d) => withLeft(d, input, numbers))
  }
  const dates = [...new Set(topics.map((t) => t.exam))].sort()
  const score = (on: string[]) => {
    const days = build(on)
    const over = days.reduce((sum, d) => sum + Math.max(0, -d.left), 0)
    const missing = pack(topics, roomPerDay(days)).missing
    // Nearest exam first: the number without a place up to each exam date. With nothing missing that is all 0.
    const near = dates.map((date) => (missing ? pack(topics.filter((t) => t.exam <= date), roomPerDay(days)).missing : 0))
    return [over, missing, ...near, -days.reduce((sum, d) => sum + slotsIn(d.left, numbers), 0)]
  }
  // Every block that has a choice of days: take the best one, and look again until nothing improves.
  for (let round = 0, changed = true; changed && round < 3; round++) {
    changed = false
    blocks.forEach((window, b) => {
      if (window.length < 2) return
      let best = score(chosen)
      for (const date of window) {
        const next = chosen.with(b, date)
        const s = score(next)
        if (compare(s, best) < 0) { best = s; chosen[b] = date; changed = true }
      }
    })
  }
  return { input, numbers, days: build(chosen), topics }
}

function openTopics(input: Input, numbers: Numbers, days: Day[]): OpenTopic[] {
  const exams = new Map(input.exams.map((e) => [e.id, e]))
  return input.topics.flatMap((t, order) => {
    const exam = exams.get(t.examId)
    if (!exam || t.doneOn || exam.date <= input.today) return []
    // Calculation 2: the days this topic is allowed on.
    const allowed = days.flatMap((d, i) => {
      if (d.date >= exam.date || d.type === 'rest') return []
      if (d.revisionFor.length && !d.revisionFor.includes(exam.subject)) return []
      return t.wishes?.[d.date] === 'never' ? [] : [i]
    })
    const minutes = t.minutes ?? numbers.topic
    const wish = days.map((d) => ({ prefer: -1, avoid: 1, never: 0 })[t.wishes?.[d.date] ?? 'never'])
    // Topics with other wishes can't change places.
    const own = t.wishes ? `:${allowed.join()}:${wish.join()}` : ''
    return [{ id: t.id, examId: t.examId, subject: exam.subject, name: t.name, exam: exam.date, minutes, order, allowed, wish, key: `${t.examId}:${minutes}${own}` }]
  })
}

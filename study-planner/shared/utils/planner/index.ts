import { extraTime, withExceptions } from './extra-time'
import { pack } from './fit'
import { keep, place } from './place'
import { buildCalendar } from './room'
import { longestRoomPerDay, roomPerDay, slotsIn, type Input, type OpenTopic, type Plan } from './types'
import { urgency } from './urgency'

export { addToday, notToday, save, type Change } from './changes'
export type { Input, Level, Plan, TopicResult } from './types'

/** The whole answer. `rebuild` chooses every day again, `keep` only moves what can't stay where it is. */
export function calculate(input: Input, mode: 'rebuild' | 'keep' = 'rebuild'): Plan {
  const cal = buildCalendar(input)
  const none = cal.days.map(() => 0)
  const room = roomPerDay(cal.days)
  const { missing, sure } = pack(cal.topics, room)
  const longest = pack(cal.topics, longestRoomPerDay(cal.days))
  const dates = mode === 'keep' ? keep(cal, none) : place(cal, none)

  let extra = none
  let extended = dates
  if (dates.size < cal.topics.length) {
    const longer = (longest.missing && withExceptions(cal)) || cal
    const room = extraTime(longer, missing)
    extended = mode === 'keep' ? keep(longer, room) : place(longer, room)
    if (mode === 'keep' && extended.size < cal.topics.length) extended = place(longer, room)
    // Better grouping may use other days than the first idea, with the same total.
    extra = cal.days.map((day, d) => Math.max(0, cal.topics.reduce((sum, t) => sum + (extended.get(t.id) === d ? t.minutes : 0), 0) - Math.max(0, day.left)))
  }

  // Today's minimum: the fewest topics today with which nothing more gets lost than has to.
  let minimumToday = 0
  while (minimumToday < slotsIn(room[0]!, cal.numbers) && pack(cal.topics, room.with(0, minimumToday * cal.numbers.topic)).missing > missing) minimumToday++

  const levels = new Map<string, ReturnType<typeof urgency>>()
  const levelOf = (t: OpenTopic) => levels.get(t.key) ?? levels.set(t.key, urgency(cal, t)).get(t.key)!
  const at = (d: number | undefined) => (d === undefined ? null : cal.days[d]!.date)
  const exams = new Map(input.exams.map((e) => [e.id, e]))

  const extraDays = extra.flatMap((minutes, d) => (minutes ? [{ date: cal.days[d]!.date, minutes, total: cal.days[d]!.study + minutes }] : []))
  const exceptions = extraDays.filter((e) => e.total > cal.numbers.longest).map((e) => e.date)
  return {
    days: cal.days,
    topics: cal.topics.map((t) => {
      const open = t.allowed.filter((d) => room[d]! >= t.minutes)
      return { id: t.id, subject: t.subject, name: t.name, examDate: t.exam, date: at(dates.get(t.id)), allowed: open.map((d) => cal.days[d]!.date), onlyToday: open.length === 1 && open[0] === 0, ...levelOf(t) }
    }),
    fits: dates.size === cal.topics.length ? 'yes' : extended.size === cal.topics.length ? (exceptions.length ? 'exception' : 'extra time') : sure && longest.sure ? 'no' : 'not sure',
    minimumToday,
    missing,
    missingLongest: longest.missing,
    extraTime: extraDays,
    exceptions,
    withExtraTime: Object.fromEntries(cal.topics.map((t) => [t.id, at(extended.get(t.id))])),
    late: input.topics.filter((t) => !t.doneOn && (exams.get(t.examId)?.date ?? '9') <= input.today).map((t) => t.id),
    overfull: cal.days.filter((d) => d.left < 0).map((d) => ({ date: d.date, minutes: -d.left }))
  }
}

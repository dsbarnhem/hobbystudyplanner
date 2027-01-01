import { pack } from './fit'
import { place } from './place'
import { studyMinutes } from './room'
import { compare, roomPerDay, slotsIn, type Calendar, type Day } from './types'

// Calculation 5: longer days, only when it doesn't fit.

/** Study time without longer days the student agreed to before: a school day that got longer is still a school day. */
const ownTime = (cal: Calendar, day: Day) => day.study - (cal.input.longerDays?.[day.date] ?? 0)

/** Extra minutes per day, as few as possible. `missing` = topics without a place in normal time. */
export function extraTime(cal: Calendar, missing: number): number[] {
  const extra = cal.days.map(() => 0)
  const room = () => roomPerDay(cal.days).map((m, d) => m + extra[d]!)
  const grow = (lost: () => number, now: number) => {
    while (now > 0) {
      const options = cal.days.flatMap((day, d) => {
        const free = room()[d]!
        return [1, 2, 3].flatMap((n) => {
          const minutes = (slotsIn(free, cal.numbers) + n) * cal.numbers.topic - free
          const real = minutes + extra[d]! + Math.max(0, day.left)
          return real <= day.leftLongest ? [{ d, minutes, key: [minutes, day.revision ? 1 : 0, -ownTime(cal, day), d] }] : []
        })
      }).sort((a, b) => compare(a.key, b.key))
      const hit = options.find((o) => {
        extra[o.d]! += o.minutes
        if (lost() < now) return true
        extra[o.d]! -= o.minutes
        return false
      })
      if (!hit) return
      now = lost()
    }
  }
  grow(() => pack(cal.topics, room()).missing, missing)
  const unplaced = () => cal.topics.length - place(cal, extra).size
  const left = unplaced()
  if (left > pack(cal.topics, room()).missing) grow(unplaced, left)
  return extra
}

/**
 * The rare exception: when even days of 240 minutes are not enough, a few days may get 80 minutes more.
 * As few days as possible, at most 4 per calendar month, and only when everything fits then. Null = no way.
 */
export function withExceptions(cal: Calendar): Calendar | null {
  const month = (date: string) => date.slice(0, 7)
  const used = new Map<string, number>()
  const count = (date: string) => used.set(month(date), (used.get(month(date)) ?? 0) + 1)
  // Exceptions the student agreed to before, also on days that are over.
  for (const [date, minutes] of Object.entries(cal.input.longerDays ?? {})) {
    if (minutes && studyMinutes(cal.input, cal.numbers, date) > cal.numbers.longest) count(date)
  }
  const extra = cal.days.map((d) => (d.type === 'rest' || cal.input.limits?.[d.date] !== undefined || d.study > cal.numbers.longest ? 0 : cal.numbers.exception))
  const chosen: number[] = []
  const missing = (on: number[]) => pack(cal.topics, cal.days.map((d, i) => Math.max(0, d.leftLongest + (on.includes(i) ? extra[i]! : 0)))).missing
  for (let now = missing([]); now > 0;) {
    const best = cal.days.flatMap((day, d) => {
      if (!extra[d] || chosen.includes(d) || (used.get(month(day.date)) ?? 0) >= cal.numbers.exceptionsPerMonth) return []
      const left = missing([...chosen, d])
      return left < now ? [{ d, left, key: [left, day.revision ? 1 : 0, -ownTime(cal, day), d] }] : []
    }).sort((a, b) => compare(a.key, b.key))[0]
    if (!best) return null
    chosen.push(best.d)
    count(cal.days[best.d]!.date)
    now = best.left
  }
  const needed = chosen.reduce((on, d) => (missing(on.filter((x) => x !== d)) ? on : on.filter((x) => x !== d)), chosen)
  return { ...cal, days: cal.days.map((d, i) => (needed.includes(i) ? { ...d, leftLongest: d.leftLongest + extra[i]! } : d)) }
}

import { compare, lockedIds, type Calendar, type Dates, type OpenTopic } from './types'

// One topic on a day: how good is that day (calculation 4), and who has to make room (calculation 7)?

/** The questions of calculation 4, first difference decides. Null = too many subjects on that day. */
export function dayKey(cal: Calendar, t: OpenTopic, d: number, room: number[], extra: number[], dates: Dates, without?: number, most = cal.numbers.maxSubjects): number[] | null {
  const there = new Set(cal.topics.filter((x) => x.id !== without && dates.get(x.id) === d).map((x) => x.subject))
  const count = new Set([...there, t.subject]).size
  if (count > most) return null
  const kind = count > 1 ? count : there.size ? 0 : 1
  const study = cal.days[d]!.study + extra[d]!
  const nextTo = cal.topics.some((x) => x.id !== without && x.id !== t.id && x.subject === t.subject && Math.abs((dates.get(x.id) ?? -9) - d) === 1)
  return [kind, t.wish[d]!, nextTo ? 1 : 0, Math.round(1000 * (study - room[d]! + t.minutes) / study), d]
}

/**
 * Give `t` a place while moving as few others as possible: to a day with room, or push one topic on,
 * which pushes the next one on, until one lands on a day with room. A swap is the same thing with one push.
 */
export function chain(cal: Calendar, t: OpenTopic, dates: Dates, extra: number[], notOn = -1, stay: ReadonlySet<number> = new Set()): boolean {
  return [cal.numbers.maxSubjects, cal.numbers.lastResortSubjects].some((most) => push(cal, t, dates, extra, notOn, stay, most))
}

function push(cal: Calendar, t: OpenTopic, dates: Dates, extra: number[], notOn: number, stay: ReadonlySet<number>, most: number): boolean {
  const locked = new Set([...stay, ...lockedIds(cal.input)])
  const load = (d: number) => cal.topics.reduce((sum, x) => sum + (dates.get(x.id) === d ? x.minutes : 0), 0)
  const room = cal.days.map((day, d) => Math.max(0, day.left) + extra[d]! - load(d))
  let level: { t: OpenTopic; path: [number, number][] }[] = [{ t, path: [] }]
  const seen = new Set<number>()
  while (level.length) {
    const ends: { path: [number, number][]; key: number[] }[] = []
    const next: typeof level = []
    for (const step of level) {
      for (const d of step.t.allowed) {
        if (seen.has(d) || (step.t === t && d === notOn)) continue
        const direct = room[d]! >= step.t.minutes ? dayKey(cal, step.t, d, room, extra, dates, undefined, most) : null
        if (direct) ends.push({ path: [...step.path, [step.t.id, d]], key: direct })
      }
    }
    if (ends.length) {
      for (const [id, d] of ends.sort((a, b) => compare(a.key, b.key))[0]!.path) dates.set(id, d)
      return true
    }
    for (const step of level) {
      for (const d of step.t.allowed) {
        if (seen.has(d) || (step.t === t && d === notOn)) continue
        const pushed = cal.topics.filter((x) => dates.get(x.id) === d && x !== step.t && !locked.has(x.id) && room[d]! + x.minutes >= step.t.minutes && dayKey(cal, step.t, d, room, extra, dates, x.id, most))
        if (!pushed.length) continue
        seen.add(d)
        for (const x of pushed) next.push({ t: x, path: [...step.path, [step.t.id, d]] })
      }
    }
    level = next
  }
  return false
}

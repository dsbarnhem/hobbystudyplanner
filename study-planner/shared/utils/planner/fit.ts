import type { OpenTopic } from './types'

// Calculation 3: the fit check. Everything else asks this: do these topics fit in this room?

/** Counted in steps, never in time: a time limit would give another answer on a slower computer. */
const SEARCH_STEPS = 4000

type Fitting = Pick<OpenTopic, 'allowed' | 'minutes' | 'key'>

/** How many topics get no place. `sure` is false only when long topics made the search too big. */
export function pack(topics: readonly Fitting[], minutes: readonly number[]): { missing: number; sure: boolean } {
  if (!topics.length) return { missing: 0, sure: true }
  const size = topics[0]!.minutes
  return topics.every((t) => t.minutes === size) ? match(topics, minutes.map((m) => Math.floor(m / size))) : search(topics, minutes)
}

function match(topics: readonly Pick<Fitting, 'allowed'>[], room: readonly number[]): { missing: number; sure: boolean } {
  const on: number[][] = room.map(() => [])
  const give = (t: number, seen: Set<number>): boolean => {
    for (const d of topics[t]!.allowed) {
      if (seen.has(d) || !room[d]) continue
      seen.add(d)
      if (on[d]!.length < room[d]!) { on[d]!.push(t); return true }
      for (let k = 0; k < on[d]!.length; k++) if (give(on[d]![k]!, seen)) { on[d]![k] = t; return true }
    }
    return false
  }
  return { missing: topics.filter((_, t) => !give(t, new Set())).length, sure: true }
}

function search(topics: readonly Fitting[], minutes: readonly number[]): { missing: number; sure: boolean } {
  const list = [...topics].sort((a, b) => b.minutes - a.minutes || a.allowed.length - b.allowed.length || a.key.localeCompare(b.key))
  const left = [...minutes]
  let best = list.length
  let steps = 0
  const go = (i: number, skipped: number, from: number) => {
    if (skipped >= best || best === 0 || steps++ > SEARCH_STEPS) return
    if (i === list.length) { best = skipped; return }
    const t = list[i]!
    // Equal topics are interchangeable, so only try them in day order.
    const start = i > 0 && list[i - 1]!.key === t.key ? from : 0
    for (const d of t.allowed) {
      if (d < start || left[d]! < t.minutes) continue
      left[d]! -= t.minutes
      go(i + 1, skipped, d)
      left[d]! += t.minutes
    }
    go(i + 1, skipped + 1, Infinity)
  }
  go(0, 0, 0)
  return { missing: best, sure: best === 0 || steps <= SEARCH_STEPS }
}

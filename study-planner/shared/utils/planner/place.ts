import { pack } from './fit'
import { chain, dayKey } from './push'
import { compare, lockedIds, roomPerDay, type Calendar, type Dates, type OpenTopic } from './types'

// Calculation 4: a day for every topic. `extra` = extra minutes per day.

const inOrder = (topics: OpenTopic[]) => [...topics].sort((a, b) => a.allowed.length - b.allowed.length || a.exam.localeCompare(b.exam) || a.order - b.order)

/**
 * Which topics get a place when not all of them fit: nearest exam first. A later exam never takes the place of
 * a nearer one, and it still is the highest possible number of topics.
 */
function withPlace(topics: OpenTopic[], room: number[]): OpenTopic[] {
  if (!pack(topics, room).missing) return topics
  const kept: OpenTopic[] = []
  for (const t of [...topics].sort((a, b) => a.exam.localeCompare(b.exam) || a.order - b.order)) if (!pack([...kept, t], room).missing) kept.push(t)
  return kept
}

export function place(cal: Calendar, extra: number[]): Dates {
  const room = roomPerDay(cal.days).map((m, d) => m + extra[d]!)
  const dates: Dates = new Map()
  const chosen = withPlace(cal.topics, room)
  const todo = inOrder(chosen)
  while (todo.length) {
    const best = pack(todo, room).missing
    const t = todo.shift()!
    const options = t.allowed.flatMap((d) => {
      if (room[d]! < t.minutes) return []
      const key = dayKey(cal, t, d, room, extra, dates)
      return key ? [key] : []
    }).sort(compare)
    const day = options.find((key) => {
      const d = key.at(-1)!
      room[d]! -= t.minutes
      const ok = pack(todo, room).missing <= best
      room[d]! += t.minutes
      return ok
    })?.at(-1)
    if (day === undefined) continue
    dates.set(t.id, day)
    room[day]! -= t.minutes
  }
  // Only a 4th subject was in the way: let another topic make room, or else allow it.
  for (const t of [...inOrder(chosen), ...inOrder(cal.topics)]) if (!dates.has(t.id)) chain(cal, t, dates, extra)
  return handOut(cal, improve(cal, dates))
}

/**
 * Placing one topic at a time never sees the whole plan. So look at the whole plan afterwards: move or swap
 * topics (one, or all of a subject together) and keep the best plan by the wishes in `wishes`, in that order.
 * The dice are fixed, so the same situation always gives the same plan.
 */
function improve(cal: Calendar, dates: Dates): Dates {
  const locked = lockedIds(cal.input)
  const groups = [...Map.groupBy(cal.topics.filter((t) => dates.has(t.id)), (t) => (locked.has(t.id) ? `locked ${t.id}` : t.key)).values()]
  if (!groups.some((g) => !locked.has(g[0]!.id))) return dates
  const days = cal.days.length
  const subjects = [...new Set(groups.map((g) => g[0]!.subject))]
  const info = groups.map((g) => ({
    size: g[0]!.minutes, subject: subjects.indexOf(g[0]!.subject), fixed: locked.has(g[0]!.id), allowed: g[0]!.allowed,
    wish: g[0]!.wish
  }))
  const left = roomPerDay(cal.days)
  const longest = cal.days.map((d, i) => Math.max(left[i]!, d.leftLongest))
  const count = groups.map((g) => cal.days.map((_, d) => g.filter((t) => dates.get(t.id) === d).length))
  const load = cal.days.map((_, d) => count.reduce((sum, c, g) => sum + c[d]! * info[g]!.size, 0))
  const on = subjects.map((_, s) => cal.days.map((_, d) => count.reduce((sum, c, g) => sum + (info[g]!.subject === s ? c[d]! : 0), 0)))

  /** Lower is better, the first difference decides. Null = a rule is broken. */
  const wishes = (): number[] | null => {
    let extra = 0, crowded = 0, schoolNight = 0, mixed = 0, wish = 0, repeats = 0, evening = 0, subjectDays = 0, uneven = 0
    for (let d = 0; d < days; d++) {
      if (!load[d]) continue
      if (load[d]! > longest[d]!) return null
      let there = 0
      for (const s of on) if (s[d]) { there++; if (s[d + 1]) repeats++ }
      if (there > cal.numbers.lastResortSubjects) return null
      crowded += Math.max(0, there - cal.numbers.maxSubjects)
      const over = Math.max(0, load[d]! - left[d]!)
      extra += over
      if (cal.days[d]!.type === 'school') schoolNight += over
      if (cal.days[d]!.revision) evening += over
      mixed += there - 1
      subjectDays += there
      const study = cal.days[d]!.study
      uneven += ((study - left[d]! + load[d]!) / study) ** 2
    }
    for (let g = 0; g < info.length; g++) for (let d = 0; d < days; d++) if (count[g]![d]) wish += count[g]![d]! * info[g]!.wish[d]!
    return [extra, crowded, schoolNight, mixed, wish, repeats, evening, subjectDays, Math.round(uneven * 1000)]
  }
  // Only for walking around: which worse plans may be tried on the way. The best plan is chosen without it.
  const height = (w: number[]) => w[0]! * 100 + w[1]! * 900 + w[2]! * 10 + w[3]! * 300 + w[4]! * 60 + w[5]! * 60 + w[6]! + w[7]! * 10 + w[8]! / 200

  let state = 1
  const dice = (n: number) => { state = (state * 48271) % 2147483647; return state % n }
  const shift = (g: number, from: number, to: number, n: number) => {
    const { size, subject } = info[g]!
    count[g]![from]! -= n; count[g]![to]! += n
    load[from]! -= n * size; load[to]! += n * size
    on[subject]![from]! -= n; on[subject]![to]! += n
  }
  let now = wishes()
  if (!now) return dates
  let best = now
  let bestCount = count.map((c) => [...c])
  const steps = Math.min(200_000, 80 * dates.size ** 2 + 1000)
  for (let step = 0; step < steps; step++) {
    const g = dice(info.length)
    const me = info[g]!
    if (me.fixed) continue
    const from = dice(days), to = me.allowed[dice(me.allowed.length)]!
    const have = count[g]![from]!
    if (!have || from === to) continue
    const n = dice(2) ? have : 1 + dice(have)
    let back = -1, m = 0
    if (dice(2)) {
      back = dice(info.length)
      const other = count[back]![to]!
      if (back === g || !other || info[back]!.fixed || !info[back]!.allowed.includes(from)) continue
      m = dice(2) ? other : 1 + dice(other)
    }
    shift(g, from, to, n)
    if (m) shift(back, to, from, m)
    const next = wishes()
    const heat = 300 * (1 - step / steps) ** 2 + 1
    if (next && next[0]! <= best[0]! && height(next) - height(now) < heat * -Math.log((dice(9999) + 1) / 10000)) {
      now = next
      if (compare(next, best) < 0) { best = next; bestCount = count.map((c) => [...c]) }
    } else {
      if (m) shift(back, from, to, m)
      shift(g, to, from, n)
    }
  }
  return new Map(groups.flatMap((g, i) => bestCount[i]!.flatMap((n, d) => Array<number>(n).fill(d)).map((d, k): [number, number] => [g[k]!.id, d])))
}

/** Give the chosen days of one exam to its topics in study order. */
function handOut(cal: Calendar, dates: Dates): Dates {
  const locked = lockedIds(cal.input)
  const groups = Map.groupBy(cal.topics.filter((t) => dates.has(t.id) && !locked.has(t.id)), (t) => t.key)
  for (const group of groups.values()) {
    const chosen = group.map((t) => dates.get(t.id)!).sort((a, b) => a - b)
    group.sort((a, b) => a.order - b.order).forEach((t, i) => dates.set(t.id, chosen[i]!))
  }
  return dates
}

/** Keep every topic on its day; only what no longer can stay, or has no day yet, gets a new one. */
export function keep(cal: Calendar, extra: number[]): Dates {
  const index = new Map(cal.days.map((d, i) => [d.date, i]))
  const wanted = new Map(cal.input.topics.map((t) => [t.id, t.date ? index.get(t.date) : undefined]))
  const locked = lockedIds(cal.input)
  const room = roomPerDay(cal.days).map((m, d) => m + extra[d]!)
  const dates: Dates = new Map()
  const chosen = new Set(withPlace(cal.topics, room))
  const order = inOrder(cal.topics).sort((a, b) => Number(chosen.has(b)) - Number(chosen.has(a))).sort((a, b) => Number(locked.has(b.id)) - Number(locked.has(a.id)))
  for (const t of order) {
    const d = wanted.get(t.id)
    if (d === undefined || !chosen.has(t) || !t.allowed.includes(d) || room[d]! < t.minutes) continue
    dates.set(t.id, d)
    room[d]! -= t.minutes
  }
  for (const t of order) if (!dates.has(t.id)) chain(cal, t, dates, extra)
  return dates
}

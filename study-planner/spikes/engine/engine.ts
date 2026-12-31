// SPIKE, not used by the app: the rules of docs/design/09-engine-rules.md as one small pure engine.
// Numbers in comments (calculation 1 to 7) are the ones of section 11 in that document.
import { addDays, weekday } from '../../shared/utils/dates'

export type DayType = 'school' | 'weekend' | 'vacation' | 'rest'
export interface Exam { id: number; subject: string; date: string }
export interface Topic { id: number; examId: number; name: string; minutes?: number; doneOn?: string; date?: string | null; locked?: boolean }
/** `given` = the school day it was received, `date` = the day the student does it. */
export interface Homework { given: string; date: string; minutes: number; done?: boolean }
export interface Rule { subject: string; action: 'never' | 'avoid' | 'prefer'; weekday?: number; date?: string }
export interface Input {
  today: string
  exams: Exam[]
  topics: Topic[]
  dayTypes?: Record<string, DayType>
  sports?: Record<string, number>
  homework?: Homework[]
  noHomework?: string[]
  vocabSkipped?: string[]
  rules?: Rule[]
  /** Extra minutes the student said yes to. */
  longerDays?: Record<string, number>
}

export interface Day {
  date: string; type: DayType; study: number; sports: number; homework: number; revision: number; vocab: number; done: number
  /** Minutes left for exam topics; below 0 = homework and revision alone are already too much. */
  left: number
  /** The same when the day is made as long as possible (240 minutes). */
  leftLongest: number
  revisionFor: string[]
}
export type Level = 1 | 2 | 3 | 4 | 5
export interface TopicResult {
  id: number; subject: string; name: string; examDate: string
  date: string | null; allowed: string[]; onlyToday: boolean
  level: Level; lastSafeDay: string | null; spareDays: number
}
export interface Plan {
  days: Day[]
  topics: TopicResult[]
  fits: 'yes' | 'extra time' | 'exception' | 'no' | 'not sure'
  minimumToday: number
  missing: number
  missingLongest: number
  extraTime: { date: string; minutes: number; total: number }[]
  /** Days in `extraTime` of more than 240 minutes: the rare exception, at most 4 a month. */
  exceptions: string[]
  /** The plan if the student says yes to the longer days. Same as the topic dates when nothing is needed. */
  withExtraTime: Record<number, string | null>
  late: number[]
  overfull: { date: string; minutes: number }[]
}

export const RULES = { school: 130, free: 170, longest: 240, topic: 40, homework: 80, revision: 80, vocab: 10, maxSubjects: 3, lastResortSubjects: 4, exception: 80, exceptionsPerMonth: 4 }
/** Counted in steps, never in time: a time limit would give another answer on a slower phone. */
const SEARCH_STEPS = 4000

const typeOf = (input: Input, date: string): DayType =>
  input.dayTypes?.[date] ?? (weekday(date) === 0 || weekday(date) === 6 ? 'weekend' : 'school')

// ---------- What the calculations work with ----------

export interface T { id: number; examId: number; subject: string; name: string; exam: string; minutes: number; order: number; allowed: number[]; key: string }

export interface Ctx { input: Input; days: Day[]; topics: T[] }

function openTopics(input: Input, days: Day[]): T[] {
  const exams = new Map(input.exams.map((e) => [e.id, e]))
  return input.topics.flatMap((t, order) => {
    const exam = exams.get(t.examId)
    if (!exam || t.doneOn || exam.date <= input.today) return []
    // Calculation 2: the days this topic is allowed on.
    const allowed = days.flatMap((d, i) => {
      if (d.date >= exam.date || d.type === 'rest') return []
      if (d.revisionFor.length && !d.revisionFor.includes(exam.subject)) return []
      return ruleFor(input, exam.subject, d.date) === 'never' ? [] : [i]
    })
    const minutes = t.minutes ?? RULES.topic
    return [{ id: t.id, examId: t.examId, subject: exam.subject, name: t.name, exam: exam.date, minutes, order, allowed, key: `${t.examId}:${minutes}` }]
  })
}

function ruleFor(input: Input, subject: string, date: string): Rule['action'] | null {
  const hits = (input.rules ?? []).filter((r) => r.subject === subject && (r.date === undefined || r.date === date) && (r.weekday === undefined || r.weekday === weekday(date)))
  return (['never', 'avoid', 'prefer'] as const).find((a) => hits.some((r) => r.action === a)) ?? null
}

// ---------- Calculation 1: room per day ----------

function studyMinutes(input: Input, date: string): number {
  const type = typeOf(input, date)
  if (type === 'rest') return 0
  const beforeExam = input.exams.some((e) => e.date === addDays(date, 1))
  return (type === 'school' && !beforeExam ? RULES.school : RULES.free) + (input.longerDays?.[date] ?? 0)
}

function baseDays(input: Input): Day[] {
  const { today } = input
  const last = input.exams.map((e) => e.date).filter((d) => d > today).sort().at(-1) ?? addDays(today, 1)
  const days: Day[] = []
  for (let date = today; date < last; date = addDays(date, 1)) {
    const type = typeOf(input, date)
    const tomorrow = input.exams.filter((e) => e.date === addDays(date, 1))
    const sports = input.sports?.[date] ?? 0
    const study = studyMinutes(input, date)
    const vocab = type === 'rest' || input.vocabSkipped?.includes(date) ? 0 : RULES.vocab
    const done = input.topics.filter((t) => t.doneOn === date).reduce((sum, t) => sum + (t.minutes ?? RULES.topic), 0)
    const homework = (input.homework ?? []).filter((h) => h.date === date).reduce((sum, h) => sum + h.minutes, 0)
    const day: Day = { date, type, study, sports, homework, revision: tomorrow.length * RULES.revision, vocab, done, left: 0, leftLongest: 0, revisionFor: tomorrow.map((e) => e.subject) }
    days.push(withLeft(day))
  }
  return days
}

function withLeft(d: Day): Day {
  const used = d.sports + d.homework + d.revision + d.vocab + d.done
  // On a rest day only real homework or revision can make it "too much"; sports there cost no study time.
  if (d.type === 'rest') return { ...d, left: 0 - d.homework - d.revision, leftLongest: 0 }
  return { ...d, left: d.study - used, leftLongest: Math.max(d.study, RULES.longest) - used }
}

/** One homework block per school day that has no real homework yet, with the days it can be done on. */
function homeworkBlocks(input: Input, days: Day[]): string[][] {
  const out: string[][] = []
  const end = days.at(-1)!.date
  let given = input.today
  while (typeOf(input, given) !== 'school' && given > addDays(input.today, -60)) given = addDays(given, -1)
  for (; given <= end; given = addDays(given, 1)) {
    if (typeOf(input, given) !== 'school') continue
    if (input.noHomework?.includes(given) || input.homework?.some((h) => h.given === given)) continue
    const window: string[] = []
    for (let d = given; d === given || (typeOf(input, d) !== 'school' && d < addDays(given, 60)); d = addDays(d, 1)) {
      if (d >= input.today && typeOf(input, d) !== 'rest') window.push(d)
    }
    if (window.length) out.push(window)
  }
  return out
}

/** Calculation 1 and 2. Exported so that the A/B test gives both engines the same room and the same allowed days. */
export function buildCalendar(input: Input): Ctx {
  const base = baseDays(input)
  const index = new Map(base.map((d, i) => [d.date, i]))
  const topics = openTopics(input, base)
  const blocks = homeworkBlocks(input, base)
  const chosen = blocks.map((w) => w[0]!)
  const build = (on: string[]) => {
    const days = base.map((d) => ({ ...d }))
    for (const date of on) { const i = index.get(date); if (i !== undefined) days[i]!.homework += RULES.homework }
    return days.map(withLeft)
  }
  const dates = [...new Set(topics.map((t) => t.exam))].sort()
  const score = (on: string[]) => {
    const days = build(on)
    const over = days.reduce((sum, d) => sum + Math.max(0, -d.left), 0)
    const missing = pack(topics, caps(days)).missing
    // Nearest exam first: the number without a place up to each exam date. With nothing missing that is all 0.
    const near = dates.map((date) => (missing ? pack(topics.filter((t) => t.exam <= date), caps(days)).missing : 0))
    return [over, missing, ...near, -days.reduce((sum, d) => sum + slots(d.left), 0)]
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
  return { input, days: build(chosen), topics }
}

const slots = (minutes: number) => Math.max(0, Math.floor(minutes / RULES.topic))
const caps = (days: Day[]) => days.map((d) => Math.max(0, d.left))
function compare(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!
  return 0
}

// ---------- Calculation 3: the fit check ----------

/** How many topics get no place. `sure` is false only when long topics made the search too big. */
export function pack(topics: readonly Pick<T, 'allowed' | 'minutes' | 'key'>[], minutes: readonly number[]): { missing: number; sure: boolean } {
  if (!topics.length) return { missing: 0, sure: true }
  const size = topics[0]!.minutes
  return topics.every((t) => t.minutes === size) ? match(topics, minutes.map((m) => Math.floor(m / size))) : search(topics, minutes)
}

function match(topics: readonly Pick<T, 'allowed'>[], room: readonly number[]): { missing: number; sure: boolean } {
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

function search(topics: readonly Pick<T, 'allowed' | 'minutes' | 'key'>[], minutes: readonly number[]): { missing: number; sure: boolean } {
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

// ---------- Calculation 4: a day for each topic ----------

type Dates = Map<number, number>

/** The questions of calculation 4, first difference decides. Null = too many subjects on that day. */
function dayKey(ctx: Ctx, t: T, d: number, room: number[], extra: number[], dates: Dates, without?: number, most = RULES.maxSubjects): number[] | null {
  const there = new Set(ctx.topics.filter((x) => x.id !== without && dates.get(x.id) === d).map((x) => x.subject))
  const count = new Set([...there, t.subject]).size
  if (count > most) return null
  const kind = count > 1 ? count : there.size ? 0 : 1
  const wish = { prefer: 0, neutral: 1, avoid: 2, never: 3 }[ruleFor(ctx.input, t.subject, ctx.days[d]!.date) ?? 'neutral']
  const study = ctx.days[d]!.study + extra[d]!
  const nextTo = ctx.topics.some((x) => x.id !== without && x.id !== t.id && x.subject === t.subject && Math.abs((dates.get(x.id) ?? -9) - d) === 1)
  return [kind, wish, nextTo ? 1 : 0, Math.round(1000 * (study - room[d]! + t.minutes) / study), d]
}

const inOrder = (topics: T[]) => [...topics].sort((a, b) => a.allowed.length - b.allowed.length || a.exam.localeCompare(b.exam) || a.order - b.order)

/**
 * Which topics get a place when not all of them fit: nearest exam first. A later exam never takes the place of
 * a nearer one, and it still is the highest possible number of topics.
 */
function withPlace(topics: T[], room: number[]): T[] {
  if (!pack(topics, room).missing) return topics
  const kept: T[] = []
  for (const t of [...topics].sort((a, b) => a.exam.localeCompare(b.exam) || a.order - b.order)) if (!pack([...kept, t], room).missing) kept.push(t)
  return kept
}

function place(ctx: Ctx, extra: number[]): Dates {
  const room = caps(ctx.days).map((m, d) => m + extra[d]!)
  const dates: Dates = new Map()
  const chosen = withPlace(ctx.topics, room)
  const todo = inOrder(chosen)
  while (todo.length) {
    const best = pack(todo, room).missing
    const t = todo.shift()!
    const options = t.allowed.flatMap((d) => {
      if (room[d]! < t.minutes) return []
      const key = dayKey(ctx, t, d, room, extra, dates)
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
  for (const t of [...inOrder(chosen), ...inOrder(ctx.topics)]) if (!dates.has(t.id)) chain(ctx, t, dates, extra)
  return handOut(ctx, improve(ctx, dates))
}

/**
 * Placing one topic at a time never sees the whole plan. So look at the whole plan afterwards: move or swap
 * topics (one, or all of a subject together) and keep the best plan by the wishes in `wishes`, in that order.
 * The dice are fixed, so the same situation always gives the same plan.
 */
function improve(ctx: Ctx, dates: Dates): Dates {
  const locked = new Set(ctx.input.topics.filter((t) => t.locked).map((t) => t.id))
  const groups = [...Map.groupBy(ctx.topics.filter((t) => dates.has(t.id)), (t) => (locked.has(t.id) ? `locked ${t.id}` : t.key)).values()]
  if (!groups.some((g) => !locked.has(g[0]!.id))) return dates
  const days = ctx.days.length
  const subjects = [...new Set(groups.map((g) => g[0]!.subject))]
  const info = groups.map((g) => ({
    size: g[0]!.minutes, subject: subjects.indexOf(g[0]!.subject), fixed: locked.has(g[0]!.id), allowed: g[0]!.allowed,
    wish: ctx.days.map((d) => ({ prefer: -1, avoid: 1, never: 0 })[ruleFor(ctx.input, g[0]!.subject, d.date) ?? 'never'])
  }))
  const left = caps(ctx.days)
  const longest = ctx.days.map((d, i) => Math.max(left[i]!, d.leftLongest))
  const count = groups.map((g) => ctx.days.map((_, d) => g.filter((t) => dates.get(t.id) === d).length))
  const load = ctx.days.map((_, d) => count.reduce((sum, c, g) => sum + c[d]! * info[g]!.size, 0))
  const on = subjects.map((_, s) => ctx.days.map((_, d) => count.reduce((sum, c, g) => sum + (info[g]!.subject === s ? c[d]! : 0), 0)))

  /** Lower is better, the first difference decides. Null = a rule is broken. */
  const wishes = (): number[] | null => {
    let extra = 0, crowded = 0, mixed = 0, wish = 0, repeats = 0, evening = 0, subjectDays = 0, uneven = 0
    for (let d = 0; d < days; d++) {
      if (!load[d]) continue
      if (load[d]! > longest[d]!) return null
      let there = 0
      for (const s of on) if (s[d]) { there++; if (s[d + 1]) repeats++ }
      if (there > RULES.lastResortSubjects) return null
      crowded += Math.max(0, there - RULES.maxSubjects)
      const over = Math.max(0, load[d]! - left[d]!)
      extra += over
      if (ctx.days[d]!.revision) evening += over
      mixed += there - 1
      subjectDays += there
      const study = ctx.days[d]!.study
      uneven += ((study - left[d]! + load[d]!) / study) ** 2
    }
    for (let g = 0; g < info.length; g++) for (let d = 0; d < days; d++) if (count[g]![d]) wish += count[g]![d]! * info[g]!.wish[d]!
    return [extra, crowded, mixed, wish, repeats, evening, subjectDays, Math.round(uneven * 1000)]
  }
  // Only for walking around: which worse plans may be tried on the way. The best plan is chosen without it.
  const height = (w: number[]) => w[0]! * 100 + w[1]! * 900 + w[2]! * 300 + w[3]! * 60 + w[4]! * 60 + w[5]! + w[6]! * 10 + w[7]! / 200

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
function handOut(ctx: Ctx, dates: Dates): Dates {
  const locked = new Set(ctx.input.topics.filter((t) => t.locked).map((t) => t.id))
  const groups = Map.groupBy(ctx.topics.filter((t) => dates.has(t.id) && !locked.has(t.id)), (t) => t.key)
  for (const group of groups.values()) {
    const chosen = group.map((t) => dates.get(t.id)!).sort((a, b) => a - b)
    group.sort((a, b) => a.order - b.order).forEach((t, i) => dates.set(t.id, chosen[i]!))
  }
  return dates
}

// ---------- Calculation 5: as little extra time as possible ----------

function extraTime(ctx: Ctx, missing: number): number[] {
  const extra = ctx.days.map(() => 0)
  const room = () => caps(ctx.days).map((m, d) => m + extra[d]!)
  const grow = (lost: () => number, now: number) => {
    while (now > 0) {
      const options = ctx.days.flatMap((day, d) => {
        const free = room()[d]!
        return [1, 2, 3].flatMap((n) => {
          const minutes = (slots(free) + n) * RULES.topic - free
          const real = minutes + extra[d]! + Math.max(0, day.left)
          return real <= day.leftLongest ? [{ d, minutes, key: [minutes, day.revision ? 1 : 0, -day.study, d] }] : []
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
  grow(() => pack(ctx.topics, room()).missing, missing)
  const unplaced = () => ctx.topics.length - place(ctx, extra).size
  const left = unplaced()
  if (left > pack(ctx.topics, room()).missing) grow(unplaced, left)
  return extra
}

/**
 * The rare exception: when even days of 240 minutes are not enough, a few days may get 80 minutes more.
 * As few days as possible, at most 4 per calendar month, and only when everything fits then. Null = no way.
 */
function withExceptions(ctx: Ctx): Ctx | null {
  const month = (date: string) => date.slice(0, 7)
  const used = new Map<string, number>()
  const count = (date: string) => used.set(month(date), (used.get(month(date)) ?? 0) + 1)
  // Exceptions the student agreed to before, also on days that are over.
  for (const [date, minutes] of Object.entries(ctx.input.longerDays ?? {})) {
    if (minutes && studyMinutes(ctx.input, date) > RULES.longest) count(date)
  }
  const extra = ctx.days.map((d) => (d.type === 'rest' || d.study > RULES.longest ? 0 : RULES.exception))
  const chosen: number[] = []
  const missing = (on: number[]) => pack(ctx.topics, ctx.days.map((d, i) => Math.max(0, d.leftLongest + (on.includes(i) ? extra[i]! : 0)))).missing
  for (let now = missing([]); now > 0;) {
    const best = ctx.days.flatMap((day, d) => {
      if (!extra[d] || chosen.includes(d) || (used.get(month(day.date)) ?? 0) >= RULES.exceptionsPerMonth) return []
      const left = missing([...chosen, d])
      return left < now ? [{ d, left, key: [left, day.revision ? 1 : 0, -day.study, d] }] : []
    }).sort((a, b) => compare(a.key, b.key))[0]
    if (!best) return null
    chosen.push(best.d)
    count(ctx.days[best.d]!.date)
    now = best.left
  }
  const needed = chosen.reduce((on, d) => (missing(on.filter((x) => x !== d)) ? on : on.filter((x) => x !== d)), chosen)
  return { ...ctx, days: ctx.days.map((d, i) => (needed.includes(i) ? { ...d, leftLongest: d.leftLongest + extra[i]! } : d)) }
}

// ---------- Calculation 6: urgency level ----------

function urgency(ctx: Ctx, t: T): Pick<TopicResult, 'level' | 'lastSafeDay' | 'spareDays'> {
  const others = ctx.topics.filter((x) => x !== t)
  const partOfProblem = (room: number[]) => {
    const missing = pack(ctx.topics, room).missing
    return missing > 0 && pack(others, room).missing < missing
  }
  const normal = caps(ctx.days)
  if (partOfProblem(normal)) {
    const longest = ctx.days.map((d) => Math.max(0, d.leftLongest))
    return { level: partOfProblem(longest) ? 5 : 4, lastSafeDay: null, spareDays: 0 }
  }
  const room = [...normal]
  let spareDays = 0
  for (let d = 0; d < room.length; d++) {
    const had = slots(room[d]!) > 0
    room[d] = 0
    if (partOfProblem(room)) return { level: d === 0 ? 3 : spareDays <= 2 ? 2 : 1, lastSafeDay: ctx.days[d]!.date, spareDays }
    if (had) spareDays++
  }
  return { level: 1, lastSafeDay: null, spareDays }
}

// ---------- The answer ----------

export function calculate(input: Input, mode: 'rebuild' | 'keep' = 'rebuild'): Plan {
  const ctx = buildCalendar(input)
  const none = ctx.days.map(() => 0)
  const room = caps(ctx.days)
  const { missing, sure } = pack(ctx.topics, room)
  const longest = pack(ctx.topics, ctx.days.map((d) => Math.max(0, d.leftLongest)))
  const dates = mode === 'keep' ? keep(ctx, none) : place(ctx, none)

  let extra = none
  let extended = dates
  if (dates.size < ctx.topics.length) {
    const longer = (longest.missing && withExceptions(ctx)) || ctx
    const room = extraTime(longer, missing)
    extended = mode === 'keep' ? keep(longer, room) : place(longer, room)
    if (mode === 'keep' && extended.size < ctx.topics.length) extended = place(longer, room)
    // Better grouping may use other days than the first idea, with the same total.
    extra = ctx.days.map((day, d) => Math.max(0, ctx.topics.reduce((sum, t) => sum + (extended.get(t.id) === d ? t.minutes : 0), 0) - Math.max(0, day.left)))
  }

  // Today's minimum: the fewest topics today with which nothing more gets lost than has to.
  let minimumToday = 0
  while (minimumToday < slots(room[0]!) && pack(ctx.topics, room.with(0, minimumToday * RULES.topic)).missing > missing) minimumToday++

  const levels = new Map<string, ReturnType<typeof urgency>>()
  const levelOf = (t: T) => levels.get(t.key) ?? levels.set(t.key, urgency(ctx, t)).get(t.key)!
  const at = (d: number | undefined) => (d === undefined ? null : ctx.days[d]!.date)
  const exams = new Map(input.exams.map((e) => [e.id, e]))

  const extraDays = extra.flatMap((minutes, d) => (minutes ? [{ date: ctx.days[d]!.date, minutes, total: ctx.days[d]!.study + minutes }] : []))
  const exceptions = extraDays.filter((e) => e.total > RULES.longest).map((e) => e.date)
  return {
    days: ctx.days,
    topics: ctx.topics.map((t) => {
      const open = t.allowed.filter((d) => room[d]! >= t.minutes)
      return { id: t.id, subject: t.subject, name: t.name, examDate: t.exam, date: at(dates.get(t.id)), allowed: open.map((d) => ctx.days[d]!.date), onlyToday: open.length === 1 && open[0] === 0, ...levelOf(t) }
    }),
    fits: dates.size === ctx.topics.length ? 'yes' : extended.size === ctx.topics.length ? (exceptions.length ? 'exception' : 'extra time') : sure && longest.sure ? 'no' : 'not sure',
    minimumToday,
    missing,
    missingLongest: longest.missing,
    extraTime: extraDays,
    exceptions,
    withExtraTime: Object.fromEntries(ctx.topics.map((t) => [t.id, at(extended.get(t.id))])),
    late: input.topics.filter((t) => !t.doneOn && (exams.get(t.examId)?.date ?? '9') <= input.today).map((t) => t.id),
    overfull: ctx.days.filter((d) => d.left < 0).map((d) => ({ date: d.date, minutes: -d.left }))
  }
}

// ---------- Calculation 7: when something changes ----------

/**
 * Give `t` a place while moving as few others as possible: to a day with room, or push one topic on,
 * which pushes the next one on, until one lands on a day with room. A swap is the same thing with one push.
 */
function chain(ctx: Ctx, t: T, dates: Dates, extra: number[], notOn = -1, stay: ReadonlySet<number> = new Set()): boolean {
  return [RULES.maxSubjects, RULES.lastResortSubjects].some((most) => push(ctx, t, dates, extra, notOn, stay, most))
}

function push(ctx: Ctx, t: T, dates: Dates, extra: number[], notOn: number, stay: ReadonlySet<number>, most: number): boolean {
  const locked = new Set([...stay, ...ctx.input.topics.filter((x) => x.locked).map((x) => x.id)])
  const load = (d: number) => ctx.topics.reduce((sum, x) => sum + (dates.get(x.id) === d ? x.minutes : 0), 0)
  const room = ctx.days.map((day, d) => Math.max(0, day.left) + extra[d]! - load(d))
  let level: { t: T; path: [number, number][] }[] = [{ t, path: [] }]
  const seen = new Set<number>()
  while (level.length) {
    const ends: { path: [number, number][]; key: number[] }[] = []
    const next: typeof level = []
    for (const step of level) {
      for (const d of step.t.allowed) {
        if (seen.has(d) || (step.t === t && d === notOn)) continue
        const direct = room[d]! >= step.t.minutes ? dayKey(ctx, step.t, d, room, extra, dates, undefined, most) : null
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
        const pushed = ctx.topics.filter((x) => dates.get(x.id) === d && x !== step.t && !locked.has(x.id) && room[d]! + x.minutes >= step.t.minutes && dayKey(ctx, step.t, d, room, extra, dates, x.id, most))
        if (!pushed.length) continue
        seen.add(d)
        for (const x of pushed) next.push({ t: x, path: [...step.path, [step.t.id, d]] })
      }
    }
    level = next
  }
  return false
}

/** Keep every topic on its day; only what no longer can stay, or has no day yet, gets a new one. */
function keep(ctx: Ctx, extra: number[]): Dates {
  const index = new Map(ctx.days.map((d, i) => [d.date, i]))
  const wanted = new Map(ctx.input.topics.map((t) => [t.id, t.date ? index.get(t.date) : undefined]))
  const locked = new Set(ctx.input.topics.filter((t) => t.locked).map((t) => t.id))
  const room = caps(ctx.days).map((m, d) => m + extra[d]!)
  const dates: Dates = new Map()
  const chosen = new Set(withPlace(ctx.topics, room))
  const order = inOrder(ctx.topics).sort((a, b) => Number(chosen.has(b)) - Number(chosen.has(a))).sort((a, b) => Number(locked.has(b.id)) - Number(locked.has(a.id)))
  for (const t of order) {
    const d = wanted.get(t.id)
    if (d === undefined || !chosen.has(t) || !t.allowed.includes(d) || room[d]! < t.minutes) continue
    dates.set(t.id, d)
    room[d]! -= t.minutes
  }
  for (const t of order) if (!dates.has(t.id)) chain(ctx, t, dates, extra)
  return dates
}

export interface Change { ok: boolean; moves: { id: number; from: string | null; to: string }[]; input: Input }

function changed(ctx: Ctx, before: Dates, after: Dates, ok: boolean): Change {
  const moves = !ok ? [] : ctx.topics.flatMap((t) => {
    const [a, b] = [before.get(t.id), after.get(t.id)]
    return b === undefined || a === b ? [] : [{ id: t.id, from: a === undefined ? null : ctx.days[a]!.date, to: ctx.days[b]!.date }]
  })
  const to = new Map(moves.map((m) => [m.id, m.to]))
  return { ok, moves, input: { ...ctx.input, topics: ctx.input.topics.map((t) => (to.has(t.id) ? { ...t, date: to.get(t.id)! } : t)) } }
}

/** The input with the days of a plan filled in, ready for the next change. */
export function save(input: Input, plan: Plan, extraTime = false): Input {
  const date = new Map(plan.topics.map((t) => [t.id, extraTime ? plan.withExtraTime[t.id] ?? null : t.date]))
  const longerDays = { ...input.longerDays }
  if (extraTime) for (const e of plan.extraTime) longerDays[e.date] = (longerDays[e.date] ?? 0) + e.minutes
  return { ...input, longerDays, topics: input.topics.map((t) => (date.has(t.id) ? { ...t, date: date.get(t.id) } : t)) }
}

export function notToday(input: Input, topicId: number): Change {
  const ctx = buildCalendar(input)
  const before = keep(ctx, ctx.days.map(() => 0))
  const t = ctx.topics.find((x) => x.id === topicId)
  if (!t || before.get(topicId) !== 0) return changed(ctx, before, before, false)
  const after = new Map(before)
  after.delete(topicId)
  const ok = chain(ctx, t, after, ctx.days.map(() => 0), 0)
  return changed(ctx, before, after, ok)
}

export function addToday(input: Input, topicId: number): Change {
  const ctx = buildCalendar(input)
  const before = keep(ctx, ctx.days.map(() => 0))
  const t = ctx.topics.find((x) => x.id === topicId)
  if (!t || !t.allowed.includes(0) || Math.max(0, ctx.days[0]!.left) < t.minutes) return changed(ctx, before, before, false)
  const none = ctx.days.map(() => 0)
  const locked = new Set(ctx.input.topics.filter((x) => x.locked).map((x) => x.id))
  const today = ctx.topics.filter((x) => before.get(x.id) === 0 && x !== t)
  const room = Math.max(0, ctx.days[0]!.left) - today.reduce((sum, x) => sum + x.minutes, 0)
  const put = new Map(before).set(topicId, 0)
  if (room >= t.minutes) return changed(ctx, before, put, true)
  // Today is full: the topic that can leave with the fewest moves goes, the calmest one first.
  const tries = today.filter((x) => !locked.has(x.id) && room + x.minutes >= t.minutes).flatMap((x) => {
    const after = new Map(put)
    after.delete(x.id)
    if (!chain(ctx, x, after, none, 0, new Set([topicId]))) return []
    const result = changed(ctx, before, after, true)
    return [{ result, key: [result.moves.length, -Date.parse(x.exam), -x.order] }]
  })
  return tries.sort((a, b) => compare(a.key, b.key))[0]?.result ?? changed(ctx, before, before, false)
}

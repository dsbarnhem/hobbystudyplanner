// SPIKE: our engine against the article's (engine_d.ts), first one plan, then weeks of real life: exams that are announced
// later, sports nobody expected, and students who skip days. Same slots and limits for all. No app, no database, no AI.
//   npx jiti spikes/engine/live.ts            60 random situations
//   npx jiti spikes/engine/live.ts 60 1000    60 others, starting at number 1000
//   npx jiti spikes/engine/live.ts 60 0 plan  one part, to run side by side: plan, weeks0 to weeks3, student0 to student3
import { addDays, daysBetween, weekday } from '../../shared/utils/dates'
import { calculate, type Input } from '../../shared/utils/planner'
import { buildCalendar } from '../../shared/utils/planner/room'
import { compare, slotsIn, typeOf, type Calendar, type Dates } from '../../shared/utils/planner/types'
import { scenarios, situation, testStudent } from '../../test/unit/planner/scenarios'
import { engineD, studyOrder, type OptionsD } from './engine_d'

const cap = (n: number) => Math.max(0, n)
const sumOf = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0)

// ---------- Counting, without trusting any engine ----------

interface Score { unplaced: number; extra: number; schoolExtra: number; crowded: number; mixing: number; wish: number; repeats: number; evening: number; subjectDays: number; closeness: number; orphans: number; orphansLiteral: number }

/** Room in normal time, without the longer days the student agreed to. */
const normalRoom = (cal: Calendar, d: number) => cap(cal.days[d]!.left - (cal.input.longerDays?.[cal.days[d]!.date] ?? 0))

/**
 * Throws when a hard rule is broken. `saved` = a plan from before: the reserved homework may have moved to another day
 * since, so a day can be too full until the engine looks at it again the next morning.
 */
function score(cal: Calendar, dates: Dates, saved = false): Score {
  const out: Score = { unplaced: cal.topics.length - dates.size, extra: 0, schoolExtra: 0, crowded: 0, mixing: 0, wish: 0, repeats: 0, evening: 0, subjectDays: 0, closeness: 0, orphans: 0, orphansLiteral: 0 }
  const on = cal.days.map((_, d) => cal.topics.filter((t) => dates.get(t.id) === d))
  const perSubject = new Map<string, number[]>()
  on.forEach((list, d) => {
    if (!list.length) return
    const day = cal.days[d]!
    const load = sumOf(list, (t) => t.minutes)
    for (const t of list) { if (!t.allowed.includes(d)) throw new Error(`${t.name} is not allowed on ${day.date}`); out.wish += t.wish[d]! }
    const most = Math.max(cap(day.left), cap(day.leftLongest + (out.unplaced ? 0 : cal.numbers.exception)))
    if (!saved && load > most) throw new Error(`${day.date} holds ${load}, at most ${most}`)
    const there = new Set(list.map((t) => t.subject))
    if (there.size > cal.numbers.lastResortSubjects) throw new Error(`${day.date} has ${there.size} subjects`)
    const extra = cap(load - normalRoom(cal, d))
    out.extra += extra
    if (day.type === 'school') out.schoolExtra += extra
    if (day.revision) out.evening += extra
    out.crowded += cap(there.size - cal.numbers.maxSubjects)
    out.mixing += there.size - 1
    out.subjectDays += there.size
    for (const s of there) perSubject.set(s, [...(perSubject.get(s) ?? []), d])
  })
  for (const [subject, list] of perSubject) {
    list.forEach((d, i) => { if (i) { out.closeness += 1 / (d - list[i - 1]!); if (d - list[i - 1]! === 1) out.repeats++ } })
    if (list.length > 1) for (const d of list) if (on[d]!.length === 1 && on[d]![0]!.subject === subject) {
      out.orphansLiteral++
      if (slotsIn(cap(cal.days[d]!.left), cal.numbers) > 1) out.orphans++
    }
  }
  return out
}

// ---------- The engines ----------

const ours = (input: Input, mode: 'rebuild' | 'keep'): Dates => {
  const plan = calculate(input, mode)
  const index = new Map(plan.days.map((d, i) => [d.date, i]))
  return new Map(Object.entries(plan.withExtraTime).flatMap(([id, date]): [number, number][] => (date ? [[Number(id), index.get(date)!]] : [])))
}

/** Our plan, with a subject's days further apart, but only where no other wish gets worse: whole subject blocks move or swap. */
function spreadOut(input: Input): Dates {
  const cal = buildCalendar(input)
  let dates = ours(input, 'rebuild')
  const key = (d: Dates) => { const s = score(cal, d); return [s.extra, s.crowded, s.schoolExtra, s.mixing, s.wish, s.repeats, s.evening, s.subjectDays, s.closeness] }
  let now = key(dates)
  for (let better = true, round = 0; better && round < 50; round++) {
    better = false
    const blocks = [...Map.groupBy(cal.topics.filter((t) => dates.has(t.id)), (t) => `${dates.get(t.id)}|${t.subject}`).values()]
    search: for (const a of blocks) for (let to = 0; to < cal.days.length; to++) {
      const from = dates.get(a[0]!.id)!
      if (to === from) continue
      for (const b of [[], ...blocks.filter((x) => dates.get(x[0]!.id) === to)]) {
        const next = new Map(dates)
        for (const t of a) next.set(t.id, to)
        for (const t of b) next.set(t.id, from)
        if (![...a, ...b].every((t) => t.allowed.includes(next.get(t.id)!))) continue
        const load = (d: number) => sumOf(cal.topics, (t) => (next.get(t.id) === d ? t.minutes : 0))
        const count = (d: number) => new Set(cal.topics.filter((t) => next.get(t.id) === d).map((t) => t.subject)).size
        if ([from, to].some((d) => load(d) > Math.max(cap(cal.days[d]!.left), cal.days[d]!.leftLongest) || count(d) > cal.numbers.lastResortSubjects)) continue
        const k = key(next)
        if (compare(k.map((n) => Math.round(n * 1e6)), now.map((n) => Math.round(n * 1e6))) < 0) { dates = next; now = k; better = true; break search }
      }
    }
  }
  studyOrder(cal, dates)
  return dates
}

/** What the app does with a new exam: everything again, unless moving little needs less extra time or loses fewer topics. */
const newExam = (rebuild: (i: Input) => Dates) => (input: Input): Dates => {
  const cal = buildCalendar(input), all = rebuild(input), least = ours(input, 'keep')
  const [a, b] = [score(cal, all), score(cal, least)]
  return compare([b.unplaced, b.extra], [a.unplaced, a.extra]) < 0 ? least : all
}

interface Moment { cal: Calendar; now: Score; shadow: Score; slipped7: number; hatchMoves: number; extraBefore: number }
type Trigger = (m: Moment) => boolean

/** The four thresholds of the article, in our slots of 40 minutes. */
const articleTrigger: Trigger = ({ cal, now, shadow, slipped7, hatchMoves, extraBefore }) => {
  const unit = cal.numbers.topic
  const slack = Math.min(...[...Map.groupBy(cal.topics, (t) => t.examId).values()].map((list) => {
    const days = list[0]!.allowed.map((d) => slotsIn(cap(cal.days[d]!.left), cal.numbers)).filter((n) => n)
    return days.length - Math.ceil(list.length / Math.max(1, sumOf(days, (n) => n) / Math.max(1, days.length)))
  }))
  return now.subjectDays / Math.max(1, shadow.subjectDays) >= 1.35 || now.orphans >= 3
    || (now.extra >= 1.25 * extraBefore && now.extra - extraBefore >= 3 * unit && now.extra - shadow.extra >= 2 * unit)
    || slipped7 >= 3 || hatchMoves >= 2 || slack <= 1
}
/** Ours: only when the student gains something: 2 mixed subjects or 80 extra minutes less, and nothing gets lost. */
const gainTrigger: Trigger = ({ cal, now, shadow }) =>
  shadow.unplaced <= now.unplaced && shadow.extra <= now.extra && (now.extra - shadow.extra) / cal.numbers.topic + now.mixing - shadow.mixing >= 2

interface Arm { rebuild: (i: Input) => Dates; daily: (i: Input) => { dates: Dates; hatchMoves: number }; exam: (i: Input) => Dates; tidy?: Trigger }
const keepOurs = (i: Input) => ({ dates: ours(i, 'keep'), hatchMoves: 0 })
const rebuildOurs = (i: Input) => ours(i, 'rebuild')
const D: OptionsD = { batchOnEmptyDays: true, lookAheadRegular: true }
const rebuildD = (i: Input) => engineD(i, 'reoptimize', D).dates
const delta = (i: Input) => engineD(i, 'delta', D)
/** The article's rule for a new exam: a full plan only when it loses fewer topics or needs less extra time. */
const newExamD = (input: Input): Dates => {
  const cal = buildCalendar(input), all = rebuildD(input), least = delta(input).dates
  const [a, b] = [score(cal, all), score(cal, least)]
  return compare([a.unplaced, a.extra], [b.unplaced, b.extra]) < 0 ? all : least
}
const ARMS: Record<string, Arm> = {
  'Ours now': { rebuild: rebuildOurs, daily: keepOurs, exam: newExam(rebuildOurs) },
  'Ours + tidy-up': { rebuild: rebuildOurs, daily: keepOurs, exam: newExam(rebuildOurs), tidy: gainTrigger },
  'Ours + article trigger': { rebuild: rebuildOurs, daily: keepOurs, exam: newExam(rebuildOurs), tidy: articleTrigger },
  'Ours + wider spread': { rebuild: spreadOut, daily: keepOurs, exam: newExam(spreadOut) },
  'Article, delta only': { rebuild: rebuildD, daily: delta, exam: newExamD },
  'Article, delta + re-optimize': { rebuild: rebuildD, daily: delta, exam: newExamD, tidy: articleTrigger },
  'Ours, small change for new exams + tidy-up': { rebuild: rebuildOurs, daily: keepOurs, exam: (i) => ours(i, 'keep'), tidy: gainTrigger }
}

// ---------- Real life ----------

/** The same number for the same question, whatever the engine did before. */
const dice = (seed: number, what: number, n: number) => { let x = (seed * 7919 + what * 104729 + 1) % 2147483647; for (let i = 0; i < 4; i++) x = (x * 48271) % 2147483647; return x % n }

interface Life { name: string; seed: number; input: Input; announced: Map<number, string>; surprise: Record<string, number> }

function life(name: string, seed: number, input: Input): Life {
  const announced = new Map<number, string>()
  for (const e of input.exams) {
    const far = daysBetween(input.today, e.date)
    if (far >= 8 && dice(seed, e.id, 2)) announced.set(e.id, addDays(input.today, 1 + dice(seed, 50 + e.id, far - 7)))
  }
  const surprise = Object.fromEntries(Array.from({ length: 21 }, (_, n) => n).filter((n) => !dice(seed, 100 + n, 5)).map((n) => [addDays(input.today, n), 60]))
  return { name, seed, input, announced, surprise }
}

const HABITS: Record<string, (seed: number, n: number, planned: number, date: string) => number> = {
  'does the plan': (_, __, planned) => planned,
  'skips 1 in 3 days': (seed, n, planned) => (dice(seed, 200 + n, 3) ? planned : 0),
  'does half': (_, __, planned) => Math.ceil(planned / 2),
  'only at weekends': (_, __, planned, date) => (weekday(date) % 6 ? 0 : planned)
}

interface Lived { late: number; 'extra min': number; 'very long days': number; mixing: number; 'same subject next day': number; 'subject days': number; 'moved day to day': number; 'moved by new exam': number; 'moved by tidy-up': number; suggestions: number; 'gap sum': number; gaps: number }

function live(l: Life, arm: Arm, habit: string): Lived {
  const out: Lived = { late: 0, 'extra min': 0, 'very long days': 0, mixing: 0, 'same subject next day': 0, 'subject days': 0, 'moved day to day': 0, 'moved by new exam': 0, 'moved by tidy-up': 0, suggestions: 0, 'gap sum': 0, gaps: 0 }
  const last = l.input.exams.map((e) => e.date).sort().at(-1)!
  const known = (date: string) => (id: number) => (l.announced.get(id) ?? '') <= date
  let input: Input = { ...l.input, exams: [], topics: [] }
  const studied = new Map<string, number[]>()
  const slips: string[] = []
  let quietUntil = '', extraBefore = 0, hatchMoves = 0

  const save = (dates: Dates, from: Input): number => {
    const cal = buildCalendar(from)
    score(cal, dates)
    const longerDays = { ...from.longerDays }
    cal.days.forEach((day, d) => { const over = cap(sumOf(cal.topics, (t) => (dates.get(t.id) === d ? t.minutes : 0)) - cap(day.left)); if (over) longerDays[day.date] = (longerDays[day.date] ?? 0) + over })
    const open = new Set(cal.topics.map((t) => t.id))
    let moved = 0
    const topics = from.topics.map((t) => {
      if (!open.has(t.id)) return t
      const date = dates.has(t.id) ? cal.days[dates.get(t.id)!]!.date : null
      if (t.date && date && t.date >= from.today && t.date !== date) moved++
      return { ...t, date }
    })
    input = { ...from, longerDays, topics }
    return moved
  }

  for (let date = l.input.today, n = 0; date < last; date = addDays(date, 1), n++) {
    const isKnown = known(date)
    const fresh = l.input.exams.some((e) => isKnown(e.id) && !input.exams.some((x) => x.id === e.id))
    const have = new Map(input.topics.map((t) => [t.id, t]))
    input = {
      ...input, today: date, exams: l.input.exams.filter((e) => isKnown(e.id)),
      topics: l.input.topics.filter((t) => isKnown(t.examId)).map((t) => have.get(t.id) ?? t),
      busy: l.surprise[date] ? { ...input.busy, [date]: (input.busy?.[date] ?? 0) + l.surprise[date]! } : input.busy
    }
    if (input.exams.some((e) => e.date > date)) {
      if (n === 0) save(arm.rebuild(input), input)
      else if (fresh) out['moved by new exam'] += save(arm.exam(input), input)
      else { const r = arm.daily(input); hatchMoves = r.hatchMoves; out['moved day to day'] += save(r.dates, input) }

      if (arm.tidy && n && date >= quietUntil) {
        // Longer days that are still to come are open for discussion again.
        const open = { ...input, longerDays: Object.fromEntries(Object.entries(input.longerDays ?? {}).filter(([d]) => d < date)) }
        const dates = arm.rebuild(open)
        const cal = buildCalendar(input), index = new Map(cal.days.map((d, i) => [d.date, i]))
        const current: Dates = new Map(input.topics.flatMap((t): [number, number][] => (!t.doneOn && t.date && index.has(t.date) && cal.topics.some((x) => x.id === t.id) ? [[t.id, index.get(t.date)!]] : [])))
        const now = score(cal, current, true)
        const shadow = score(buildCalendar(open), dates)
        const different = [...dates].some(([id, d]) => current.get(id) !== d)
        if (cal.topics.length && different && arm.tidy({ cal, now, shadow, slipped7: slips.filter((d) => d > addDays(date, -7)).length, hatchMoves, extraBefore })) {
          out.suggestions++
          out['moved by tidy-up'] += save(dates, open)
          quietUntil = addDays(date, 3)
        }
        extraBefore = now.extra
      }
    }

    const cal = buildCalendar(input)
    const today = cal.topics.filter((t) => input.topics.find((x) => x.id === t.id)!.date === date).sort((a, b) => a.exam.localeCompare(b.exam) || a.order - b.order)
    const doing = today.slice(0, HABITS[habit]!(l.seed, n, today.length, date))
    for (let i = doing.length; i < today.length; i++) slips.push(date)
    if (doing.length) {
      const load = sumOf(doing, (t) => t.minutes)
      const there = new Set(doing.map((t) => t.subject))
      out['extra min'] += cap(load - normalRoom(cal, 0))
      if (load > Math.max(normalRoom(cal, 0), 240 - (cal.days[0]!.busy + cal.days[0]!.homework + cal.days[0]!.revision + cal.days[0]!.vocab))) out['very long days']++
      out.mixing += there.size - 1
      for (const s of there) studied.set(s, [...(studied.get(s) ?? []), n])
    }
    const homework = cal.days[0]?.homework
    let given = date
    while (typeOf(input, given) !== 'school' && given > addDays(date, -60)) given = addDays(given, -1)
    if (homework) input = { ...input, homework: [...(input.homework ?? []), { given, date, minutes: homework, done: true }] }
    const ids = new Set(doing.map((t) => t.id))
    input = { ...input, topics: input.topics.map((t) => (ids.has(t.id) ? { ...t, doneOn: date } : t)) }
  }
  out.late = l.input.topics.length - input.topics.filter((t) => t.doneOn).length
  for (const list of studied.values()) {
    out['subject days'] += list.length
    list.forEach((d, i) => { if (i) { out.gaps++; out['gap sum'] += d - list[i - 1]!; if (d - list[i - 1]! === 1) out['same subject next day']++ } })
  }
  return out
}

// ---------- Report ----------

function onePlan(inputs: Input[]): void {
  const engines: Record<string, (i: Input) => Dates> = {
    Ours: rebuildOurs, 'Ours + wider spread': spreadOut,
    'Article, literal': (i) => engineD(i, 'reoptimize').dates, 'Article, literal, spread mode': (i) => engineD(i, 'reoptimize', { spread: true }).dates,
    'Article, best tuning': rebuildD
  }
  const fits = inputs.map((i) => calculate(i).fits)
  for (const [group, kinds] of Object.entries({ 'fits in normal time': ['yes'], 'needs longer days': ['extra time', 'exception'], "doesn't fit": ['no', 'not sure'] })) {
    const mine = inputs.filter((_, i) => kinds.includes(fits[i]!))
    console.log(`\nONE PLAN, ${group}: ${mine.length} situations, ${sumOf(mine, (i) => buildCalendar(i).topics.length)} topics (lower is better)`)
    console.table(Object.fromEntries(Object.entries(engines).map(([name, run]) => {
      let slowest = 0
      const s = mine.map((i) => { const t = performance.now(); const d = run(i); slowest = Math.max(slowest, performance.now() - t); return score(buildCalendar(i), d) })
      return [name, { 'no day': sumOf(s, (x) => x.unplaced), 'extra min': sumOf(s, (x) => x.extra), 'on school days': sumOf(s, (x) => x.schoolExtra), mixing: sumOf(s, (x) => x.mixing), 'next day again': sumOf(s, (x) => x.repeats), 'subject days': sumOf(s, (x) => x.subjectDays), closeness: Math.round(sumOf(s, (x) => x.closeness)), 'plans with 3+ "orphan days", literal': s.filter((x) => x.orphansLiteral >= 3).length, 'slowest ms': Math.round(slowest) }]
    })))
  }
}

function weeks(title: string, habit: string, lives: Life[]): void {
  console.log(`\n${title}, student ${habit}: ${lives.length} situations, ${sumOf(lives, (l) => l.input.topics.length)} topics`)
  const rows = Object.entries(ARMS).map(([name, arm]) => ({ name, r: lives.map((l) => { try { return live(l, arm, habit) } catch (e) { throw new Error(`${name}, ${l.name}, ${habit}: ${(e as Error).message}`, { cause: e }) } }) }))
  const base = rows[0]!.r
  console.table(Object.fromEntries(rows.map(({ name, r }) => {
    const total = (k: keyof Lived) => sumOf(r, (x) => x[k])
    const { 'gap sum': _, gaps, ...rest } = Object.fromEntries(Object.keys(r[0]!).map((k) => [k, total(k as keyof Lived)])) as unknown as Lived
    return [name, { ...rest, 'days between': (total('gap sum') / Math.max(1, gaps)).toFixed(2), 'late: better/worse than ours': `${r.filter((x, i) => x.late < base[i]!.late).length}/${r.filter((x, i) => x.late > base[i]!.late).length}` }]
  })))
}

const [random, first, part] = [Number(process.argv[2] ?? 60), Number(process.argv[3] ?? 0), process.argv[4] ?? 'all']
const randoms = Array.from({ length: random }, (_, i) => ({ name: `random ${first + i}`, seed: first + i, input: situation(first + i, false) }))
const doPart = (name: string) => part === 'all' || part === name
if (doPart('plan')) onePlan([...scenarios.map((s) => s.input), ...randoms.map((r) => r.input)].filter((i) => buildCalendar(i).topics.length))
for (const [n, habit] of Object.keys(HABITS).entries()) {
  if (doPart(`weeks${n}`)) weeks('WEEKS, random', habit, randoms.map((r) => life(r.name, r.seed, r.input)))
  if (doPart(`student${n}`)) weeks('WEEKS, test student', habit, [1, 2, 3].map((seed) => life(`test student ${seed}`, seed, testStudent())))
}

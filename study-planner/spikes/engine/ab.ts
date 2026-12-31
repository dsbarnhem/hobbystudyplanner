// SPIKE: A/B test. Engine A = the planner (our rules), B = engine_b.py (the article, exact solver), C = engine_c.ts (the app now).
// All get the same days, room and allowed days, so only the choice of days differs. No database, no AI.
//   npx jiti spikes/engine/ab.ts            all scenarios and 60 random situations
//   npx jiti spikes/engine/ab.ts 200        with 200 random situations
//   npx jiti spikes/engine/ab.ts app        our engine against the one the app uses now
//   npx jiti spikes/engine/ab.ts 60 1000    60 other random situations, starting at number 1000
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { calculate, type Input } from '../../shared/utils/planner'
import { buildCalendar } from '../../shared/utils/planner/room'
import { NUMBERS, type Calendar } from '../../shared/utils/planner/types'
import { engineC, sportsC } from './engine_c'
import { day, scenarios, situation } from '../../test/unit/planner/scenarios'

type Dates = Map<number, number>
interface Answer { dates: Dates; ms: number; status: string }
interface Score { extra: number; mixing: number; repeats: number; busiest: number; unplaced: number }

const cap = (minutes: number) => Math.max(0, minutes)
const groupsOf = (ctx: Calendar) => [...Map.groupBy(ctx.topics, (t) => t.key).values()].map((g) => [...g].sort((a, b) => a.order - b.order))

function engineA(input: Input, mode: 'rebuild' | 'keep' = 'rebuild'): Answer {
  const start = performance.now()
  const plan = calculate(input, mode)
  const ms = performance.now() - start
  const index = new Map(plan.days.map((d, i) => [d.date, i]))
  return { ms, status: plan.fits, dates: new Map(Object.entries(plan.withExtraTime).flatMap(([id, date]) => (date ? [[Number(id), index.get(date)!]] : []))) }
}

function engineB(contexts: Calendar[], seconds = 5): Answer[] {
  const problems = contexts.map((ctx) => ({
    maxSubjects: NUMBERS.maxSubjects,
    lastResortSubjects: NUMBERS.lastResortSubjects,
    days: ctx.days.map((d) => ({ left: cap(d.left), longest: Math.max(cap(d.left), d.leftLongest) })),
    groups: groupsOf(ctx).map((g) => ({ subject: g[0]!.subject, minutes: g[0]!.minutes, count: g.length, allowed: g[0]!.allowed }))
  }))
  const run = spawnSync('python', [fileURLToPath(new URL('./engine_b.py', import.meta.url))], { input: JSON.stringify({ seconds, problems }), encoding: 'utf8', maxBuffer: 1e8 })
  if (run.status !== 0) throw new Error(`Engine B failed: ${run.stderr || run.error}`)
  return (JSON.parse(run.stdout) as { status: string; ms: number; counts: [number, number][][] }[]).map((r, i) => ({
    ms: r.ms,
    status: r.status,
    dates: new Map(groupsOf(contexts[i]!).flatMap((group, g) => (r.counts[g] ?? []).flatMap(([d, n]) => Array<number>(n).fill(d)).map((d, k): [number, number] => [group[k]!.id, d])))
  }))
}

/** Doesn't trust either engine: counts everything again and throws when a rule is broken. */
function score(ctx: Calendar, dates: Dates): Score {
  const subjects = ctx.days.map(() => new Set<string>())
  const load = ctx.days.map(() => 0)
  for (const t of ctx.topics) {
    const d = dates.get(t.id)
    if (d === undefined) continue
    if (!t.allowed.includes(d)) throw new Error(`${t.name} is on a day that is not allowed`)
    subjects[d]!.add(t.subject)
    load[d]! += t.minutes
  }
  let extra = 0, mixing = 0, repeats = 0, busiest = 0
  ctx.days.forEach((day, d) => {
    if (load[d]! > Math.max(cap(day.left), day.leftLongest + NUMBERS.exception)) throw new Error(`${day.date} is over the longest day`)
    if (subjects[d]!.size > NUMBERS.lastResortSubjects) throw new Error(`${day.date} has too many subjects`)
    extra += cap(load[d]! - cap(day.left))
    mixing += cap(subjects[d]!.size - 1)
    repeats += [...subjects[d]!].filter((s) => subjects[d + 1]?.has(s)).length
    busiest = Math.max(busiest, load[d]!)
  })
  return { extra, mixing, repeats, busiest, unplaced: ctx.topics.length - dates.size }
}

/** The same situation after the plan was saved, with 60 minutes of sports extra on Saturday. */
function surprise(input: Input, ctx: Calendar, dates: Dates): Input {
  const saturday = input.today > day(5) ? input.today : day(5)
  const longerDays: Record<string, number> = {}
  ctx.days.forEach((d, i) => {
    const load = ctx.topics.reduce((sum, t) => sum + (dates.get(t.id) === i ? t.minutes : 0), 0)
    if (load > cap(d.left)) longerDays[d.date] = load - cap(d.left)
  })
  return {
    ...input, longerDays,
    busy: { ...input.busy, [saturday]: (input.busy?.[saturday] ?? 0) + 60 },
    topics: input.topics.map((t) => ({ ...t, date: dates.has(t.id) ? ctx.days[dates.get(t.id)!]!.date : null }))
  }
}
const moved = (before: Dates, after: Dates) => [...before].filter(([id, d]) => after.has(id) && after.get(id) !== d).length

function main(random: number, first: number): void {
  const cases = [
    ...scenarios.map((s) => ({ name: s.name, input: s.input })),
    ...Array.from({ length: random }, (_, i) => ({ name: `random ${first + i}`, input: situation(first + i, false) }))
  ].map((c) => ({ ...c, ctx: buildCalendar(c.input) })).filter((c) => c.ctx.topics.length)
  const a = cases.map((c) => engineA(c.input))
  const b = engineB(cases.map((c) => c.ctx))
  const rows = cases.map((c, i) => ({ ...c, a: a[i]!, b: b[i]!, sa: score(c.ctx, a[i]!.dates), sb: score(c.ctx, b[i]!.dates) }))

  console.log('Scenarios (A / B)')
  console.table(Object.fromEntries(rows.slice(0, rows.length - random).filter((r) => r.b.status !== 'infeasible').map((r) => [r.name, {
    'extra min': `${r.sa.extra} / ${r.sb.extra}`, mixing: `${r.sa.mixing} / ${r.sb.mixing}`, 'same subject next day': `${r.sa.repeats} / ${r.sb.repeats}`,
    'busiest day': `${r.sa.busiest} / ${r.sb.busiest}`, ms: `${Math.round(r.a.ms)} / ${Math.round(r.b.ms)}`, B: r.b.status
  }])))
  const impossible = rows.filter((r) => r.b.status === 'infeasible')
  console.log(`B gives no plan at all in ${impossible.length} situations. A still places ${impossible.reduce((n, r) => n + r.a.dates.size, 0)} of their ${impossible.reduce((n, r) => n + r.ctx.topics.length, 0)} topics.`)

  const both = rows.filter((r) => r.b.status !== 'infeasible' && r.sb.unplaced === 0)
  const compare = (key: keyof Score) => ({
    'A better': both.filter((r) => r.sa[key] < r.sb[key]).length, equal: both.filter((r) => r.sa[key] === r.sb[key]).length, 'B better': both.filter((r) => r.sa[key] > r.sb[key]).length,
    'total A': both.reduce((n, r) => n + r.sa[key], 0), 'total B': both.reduce((n, r) => n + r.sb[key], 0)
  })
  console.log(`\nAll ${both.length} situations with a plan from both (lower is better)`)
  console.table({ 'topics without a day': compare('unplaced'), 'extra minutes': compare('extra'), 'subject mixing': compare('mixing'), 'same subject next day': compare('repeats'), 'busiest day (minutes)': compare('busiest') })
  const times = (list: number[]) => { const s = [...list].sort((x, y) => x - y); return { middle: Math.round(s[Math.floor(s.length / 2)]!), slowest: Math.round(s.at(-1)!) } }
  console.log('Time in ms')
  console.table({ A: times(both.map((r) => r.a.ms)), B: times(both.map((r) => r.b.ms)) })
  console.log(`B not proven best: ${both.filter((r) => r.b.status !== 'optimal').length}`)

  // Afterwards something changes. A keeps the saved plan where it can; B solves everything again.
  const after = both.map((r) => {
    const inputA = surprise(r.input, r.ctx, r.a.dates), inputB = surprise(r.input, r.ctx, r.b.dates)
    return { r, a: engineA(inputA, 'keep'), ctxB: buildCalendar(inputB) }
  })
  const bAgain = engineB(after.map((x) => x.ctxB))
  const pairs = after.map((x, i) => ({ topics: x.r.ctx.topics.length, a: moved(x.r.a.dates, x.a.dates), b: moved(x.r.b.dates, bAgain[i]!.dates), ok: bAgain[i]!.status !== 'infeasible' })).filter((p) => p.ok)
  console.log(`\nAfter 60 minutes of sports on Saturday, topics that get another day (${pairs.length} situations)`)
  console.table({ A: { moved: pairs.reduce((n, p) => n + p.a, 0), most: Math.max(...pairs.map((p) => p.a)) }, B: { moved: pairs.reduce((n, p) => n + p.b, 0), most: Math.max(...pairs.map((p) => p.b)) } })
}

interface Loose { unplaced: number; over: number; tooLong: number; extra: number; mixing: number; repeats: number; crowded: number; revision: number; unordered: number }

/** Counts everything, also broken rules, because the app's engine has other rules than A. */
function count(ctx: Calendar, dates: Dates): Loose {
  const out: Loose = { unplaced: ctx.topics.length - dates.size, over: 0, tooLong: 0, extra: 0, mixing: 0, repeats: 0, crowded: 0, revision: 0, unordered: 0 }
  const on = ctx.days.map((_, d) => ctx.topics.filter((t) => dates.get(t.id) === d))
  const subjects = on.map((list) => new Set(list.map((t) => t.subject)))
  ctx.days.forEach((day, d) => {
    const load = on[d]!.reduce((sum, t) => sum + t.minutes, 0)
    const extra = cap(load - cap(day.left))
    out.extra += extra
    if (extra) out.over++
    if (load > Math.max(cap(day.left), day.leftLongest)) out.tooLong++
    out.mixing += cap(subjects[d]!.size - 1)
    if (subjects[d]!.size > NUMBERS.maxSubjects) out.crowded++
    out.repeats += [...subjects[d]!].filter((x) => subjects[d + 1]?.has(x)).length
    if (day.revisionFor.length) out.revision += on[d]!.filter((t) => !day.revisionFor.includes(t.subject)).length
  })
  for (const g of groupsOf(ctx)) g.forEach((t, i) => { const [a, b] = [dates.get(g[i - 1]?.id ?? -1), dates.get(t.id)]; if (a !== undefined && b !== undefined && b < a) out.unordered++ })
  return out
}

/** Our engine against the one the app uses now. */
function current(random: number, first: number): void {
  const cases = [
    ...scenarios.map((s) => ({ name: s.name, input: s.input })),
    ...Array.from({ length: random }, (_, i) => ({ name: `random ${first + i}`, input: situation(first + i, false) }))
  ].map((c) => ({ ...c, ctx: buildCalendar(c.input), plan: calculate(c.input) })).filter((c) => c.ctx.topics.length)
  const kinds = {
    'A: new engine': (c: (typeof cases)[number]) => engineA(c.input),
    'C: app now, homework known': (c: (typeof cases)[number]) => engineC(c.ctx, { homework: true, rebalance: false }),
    'C: app now, homework known, best replan': (c: (typeof cases)[number]) => engineC(c.ctx, { homework: true, rebalance: true }),
    'C: app now, homework comes later': (c: (typeof cases)[number]) => engineC(c.ctx, { homework: false, rebalance: false })
  }
  const answers = Object.entries(kinds).map(([name, run]) => ({ name, rows: cases.map((c) => { const r = run(c); return { ms: r.ms, ...count(c.ctx, r.dates) } }) }))
  const groups = { 'fits in normal time': (i: number) => cases[i]!.plan.fits === 'yes', 'needs longer days': (i: number) => cases[i]!.plan.fits === 'extra time', "doesn't fit in 240 minutes a day": (i: number) => ['no', 'exception'].includes(cases[i]!.plan.fits) }
  for (const [group, inGroup] of Object.entries(groups)) {
    const n = cases.filter((_, i) => inGroup(i))
    console.log(`\n${group}: ${n.length} situations, ${n.reduce((sum, c) => sum + c.ctx.topics.length, 0)} topics (lower is better)`)
    console.table(Object.fromEntries(answers.map(({ name, rows }) => {
      const mine = rows.filter((_, i) => inGroup(i))
      const sum = (key: keyof Loose) => mine.reduce((total, r) => total + r[key], 0)
      return [name, { 'no day': sum('unplaced'), 'days too full': sum('over'), 'of which over 240': sum('tooLong'), 'extra min': sum('extra'), mixing: sum('mixing'), '4+ subjects': sum('crowded'), 'next day again': sum('repeats'), "other's revision day": sum('revision'), 'out of order': sum('unordered'), 'slowest ms': Math.round(Math.max(...mine.map((r) => r.ms))) }]
    })))
  }
  const change = { a: 0, c: 0, mostA: 0, mostC: 0, n: 0, noAnswer: 0, overA: 0, overC: 0 }
  for (const c of cases.filter((x) => x.plan.fits === 'yes')) {
    const a = engineA(c.input), b = engineC(c.ctx, { homework: true, rebalance: false })
    const saturday = c.input.today > day(5) ? c.input.today : day(5)
    const after = c.ctx.days.some((d) => d.date === saturday) ? sportsC(c.ctx, b, saturday, 60) : null
    if (!after) { change.noAnswer++; continue }
    const afterA = engineA(surprise(c.input, c.ctx, a.dates), 'keep').dates
    const [ma, mc] = [moved(a.dates, afterA), moved(b.dates, after)]
    // The same homework days for both, with the sports taken off.
    const busier: Calendar = { ...c.ctx, days: c.ctx.days.map((d) => (d.date === saturday && d.type !== 'rest' ? { ...d, left: d.left - 60, leftLongest: d.leftLongest - 60 } : d)) }
    change.overA += count(busier, afterA).extra; change.overC += count(busier, after).extra
    change.n++; change.a += ma; change.c += mc; change.mostA = Math.max(change.mostA, ma); change.mostC = Math.max(change.mostC, mc)
  }
  console.log(`\nAfter 60 minutes of sports on Saturday (${change.n} situations): A moves ${change.a} topics, most ${change.mostA}, and leaves ${change.overA} minutes too much; C moves ${change.c}, most ${change.mostC}, and leaves ${change.overC}. Left out: ${change.noAnswer}.`)
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('spikes/engine/ab.ts')) {
  if (process.argv[2] === 'app') current(Number(process.argv[3] ?? 60), Number(process.argv[4] ?? 0))
  else main(Number(process.argv[2] ?? 60), Number(process.argv[3] ?? 0))
}

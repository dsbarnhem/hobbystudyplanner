// SPIKE: the engine the app uses now next to the new one, on real plans. Reads only, saves nothing, no AI.
//   npx jiti spikes/engine/compare.ts                 the January 2027 exam season
//   npx jiti spikes/engine/compare.ts eren.json       a saved snapshot (the answer of /api/init, or its `snapshot`)
//   add --json <file> to also write all days
import { readFileSync, writeFileSync } from 'node:fs'
import type { CalendarDayOverride, IsoDate, ScheduleSnapshot } from '../../shared/types/planner'
import { addDays } from '../../shared/utils/dates'
import { calculate, type Input, type Plan } from '../../shared/utils/planner'
import { brokenRules, fromSnapshot } from '../../shared/utils/planner/from-snapshot'
import { NUMBERS } from '../../shared/utils/planner/types'
import { checkPlacement } from '../../shared/utils/rules'
import { planSeason } from '../../test/unit/fixtures/exam-season'

type Dates = Record<number, IsoDate | null>
interface DayRow { date: IsoDate; type: string; normal: number; homework: number; revision: string[]; reserved: number; total: number; topics: { subject: string; name: string; minutes: number }[] }

/** Both plans on the same days, with homework, revision and vocab counted for both. */
function daysOf(plan: Plan, input: Input, dates: Dates): DayRow[] {
  const minutes = new Map(input.topics.map((t) => [t.id, t.minutes ?? NUMBERS.topic]))
  return plan.days.map((d) => {
    const topics = plan.topics.filter((t) => dates[t.id] === d.date).map((t) => ({ subject: t.subject, name: t.name, minutes: minutes.get(t.id)! }))
    const reserved = d.busy + d.homework + d.revision + d.vocab + d.done
    return { date: d.date, type: d.type, normal: d.study, homework: d.homework, revision: d.revisionFor, reserved, total: reserved + topics.reduce((sum, t) => sum + t.minutes, 0), topics }
  })
}

function measure(days: DayRow[], dates: Dates, before: Dates) {
  const subjects = days.map((d) => new Set(d.topics.map((t) => t.subject)))
  const sum = (f: (d: DayRow, i: number) => number) => days.reduce((n, d, i) => n + f(d, i), 0)
  return {
    'topics without a day': Object.values(dates).filter((d) => !d).length,
    'days longer than normal': sum((d) => +(d.topics.length > 0 && d.total > d.normal)),
    'extra minutes': sum((d) => (d.topics.length ? Math.max(0, d.total - Math.max(d.normal, d.reserved)) : 0)),
    'topic days over 240 min': sum((d) => +(d.topics.length > 0 && d.total > 240)),
    'longest topic day (min)': Math.max(...days.filter((d) => d.topics.length).map((d) => d.total)),
    'days with 2+ subjects': sum((_, i) => +(subjects[i]!.size > 1)),
    'days with 4+ subjects': sum((_, i) => +(subjects[i]!.size > 3)),
    'same subject next day': sum((_, i) => [...subjects[i]!].filter((x) => subjects[i + 1]?.has(x)).length),
    "topics on another exam's revision day": sum((d) => (d.revision.length ? d.topics.filter((t) => !d.revision.includes(t.subject)).length : 0)),
    'topics on a rest day': sum((d) => (d.type === 'rest' ? d.topics.length : 0)),
    'days with topics': sum((d) => +(d.topics.length > 0)),
    'topics moved': Object.entries(dates).filter(([id, d]) => before[Number(id)] && d && before[Number(id)] !== d).length
  }
}

/** Checked with the app's own rules, so a mistake in the planner is found here. */
function hardRules(s: ScheduleSnapshot, plan: Plan, days: DayRow[], dates: Dates): string[] {
  const out: string[] = []
  for (const i of s.items) {
    const date = dates[i.id]
    if (!date) continue
    const check = checkPlacement({ kind: i.kind, examId: i.examId, itemId: i.id }, date, s)
    if (!check.ok) out.push(`${i.topicOrSection}: ${check.error}`)
  }
  out.push(...brokenRules(s, dates).map((id) => `task ${id} breaks a rule of the student`))
  for (const d of days.filter((x) => x.topics.length)) {
    if (d.type === 'rest') out.push(`${d.date}: topics on a rest day`)
    if (d.total > (plan.exceptions.includes(d.date) ? NUMBERS.longest + NUMBERS.exception : NUMBERS.longest)) out.push(`${d.date}: ${d.total} minutes`)
    if (new Set(d.topics.map((t) => t.subject)).size > NUMBERS.lastResortSubjects) out.push(`${d.date}: too many subjects`)
    if (d.revision.length && d.topics.some((t) => !d.revision.includes(t.subject))) out.push(`${d.date}: another exam's revision day`)
  }
  for (const [month, list] of Map.groupBy(plan.exceptions, (d) => d.slice(0, 7))) if (list.length > NUMBERS.exceptionsPerMonth) out.push(`${month}: ${list.length} exception days`)
  return out
}

function season(): ScheduleSnapshot {
  const holiday: CalendarDayOverride[] = []
  for (let date = '2026-12-19'; date <= '2027-01-03'; date = addDays(date, 1)) holiday.push({ date, dayType: ['2026-12-25', '2026-12-26', '2027-01-01'].includes(date) ? 'rest' : 'vacation', session: 'normal' })
  return planSeason(holiday).snapshot
}

const args = process.argv.slice(2)
const jsonAt = args.indexOf('--json')
const jsonFile = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : undefined
const raw = args[0] ? JSON.parse(readFileSync(args[0], 'utf8')) : season()
const s: ScheduleSnapshot = raw.data?.snapshot ?? raw.snapshot ?? raw

const input = fromSnapshot(s)
const start = performance.now()
const keep = calculate(input, 'keep')
const ms = Math.round(performance.now() - start)
const rebuild = calculate(input, 'rebuild')
const now: Dates = Object.fromEntries(input.topics.filter((t) => keep.topics.some((x) => x.id === t.id)).map((t) => [t.id, t.date ?? null]))
const plans = { 'app now': { plan: keep, dates: now }, 'new, keeps what it can': { plan: keep, dates: keep.withExtraTime }, 'new, from scratch': { plan: rebuild, dates: rebuild.withExtraTime } }

const rows = Object.fromEntries(Object.entries(plans).map(([name, p]) => [name, { ...p, days: daysOf(p.plan, input, p.dates) }]))
const measured = Object.fromEntries(Object.entries(rows).map(([name, r]) => [name, measure(r.days, r.dates, now)]))
console.log(`${s.today}: ${keep.topics.length} open topics, ${s.exams.filter((e) => e.examDate > s.today).length} exams. New engine: ${ms} ms`)
console.table(Object.fromEntries(Object.keys(measured['app now']!).map((key) => [key, Object.fromEntries(Object.entries(measured).map(([name, m]) => [name, m[key as keyof typeof m]]))])))
for (const [name, r] of Object.entries(rows)) {
  if (name !== 'app now') console.log(`${name}: fits=${r.plan.fits}, minimum today=${r.plan.minimumToday}, exceptions=${r.plan.exceptions.join() || 'none'}, late=${r.plan.late.length}, overfull=${JSON.stringify(r.plan.overfull)}`)
  const broken = hardRules(s, r.plan, r.days, r.dates)
  console.log(`${name}: hard rules broken: ${broken.length ? broken.join('; ') : 'none'}`)
}
const text = (d: DayRow) => `${d.total}/${d.normal} ` + [...Map.groupBy(d.topics, (t) => t.subject)].map(([x, l]) => `${x} ${l.length}`).join(', ')
console.table(Object.fromEntries(rows['app now']!.days.map((d, i) => [d.date, { type: d.type + (d.revision.length ? ` rev ${d.revision.join('+')}` : ''), ...Object.fromEntries(Object.entries(rows).map(([name, r]) => [name, text(r.days[i]!)])) }])))
if (jsonFile) writeFileSync(jsonFile, JSON.stringify({ measured, days: Object.fromEntries(Object.entries(rows).map(([n, r]) => [n, r.days])) }))

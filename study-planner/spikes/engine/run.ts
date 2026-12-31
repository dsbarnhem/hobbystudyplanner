// SPIKE: run the planner and look at its answer. Nothing is saved, no database, no AI.
//   npx jiti spikes/engine/run.ts                      all scenarios, one line each
//   npx jiti spikes/engine/run.ts worked-example       one scenario, day by day
//   npx jiti spikes/engine/run.ts simulate [name]      let students with different habits live through it
import { weekday } from '../../shared/utils/dates'
import { calculate, notToday, save, type Plan } from '../../shared/utils/planner'
import { scenarios } from '../../test/unit/planner/scenarios'
import { HABITS, simulate } from '../../test/unit/planner/simulate'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const LEVELS = ['', 'Relaxed', 'Soon', 'Today', 'Extra time', 'Too much']
const label = (date: string) => `${DAYS[weekday(date)]} ${date.slice(5)}`
const mark = (ok: boolean) => (ok ? 'yes' : '-')

function show(plan: Plan): void {
  const dates = plan.withExtraTime
  const extra = new Map(plan.extraTime.map((e) => [e.date, e.minutes]))
  console.table(plan.days.map((d) => ({
    day: label(d.date), type: d.type, study: d.study, homework: d.homework, revision: d.revision, left: d.left,
    extra: extra.get(d.date) ?? 0, topics: plan.topics.filter((t) => dates[t.id] === d.date).map((t) => t.name).join(', ')
  })))
  const groups = Map.groupBy(plan.topics, (t) => `${t.subject}|${t.examDate}`)
  console.table([...groups.values()].map((g) => ({
    exam: `${g[0]!.subject} ${label(g[0]!.examDate)}`, open: g.length, level: `${g[0]!.level} ${LEVELS[g[0]!.level]}`,
    'last safe day': g[0]!.lastSafeDay ? label(g[0]!.lastSafeDay) : '-', 'spare days': g[0]!.spareDays, 'only today': mark(g.some((t) => t.onlyToday))
  })))
  console.log(`Fits: ${plan.fits}. Minimum today: ${plan.minimumToday}. Too many in normal time: ${plan.missing}, with the longest days: ${plan.missingLongest}.`)
  if (plan.extraTime.length) console.log(`Extra time: ${plan.extraTime.map((e) => `${label(e.date)} +${e.minutes} = ${e.total}`).join(', ')}`)
  if (plan.exceptions.length) console.log(`Exception, more than 240 minutes: ${plan.exceptions.map(label).join(', ')}`)
  if (plan.overfull.length) console.log(`Too full without topics: ${plan.overfull.map((o) => `${label(o.date)} by ${o.minutes} min`).join(', ')}`)
  if (plan.late.length) console.log(`Late: ${plan.late.length} topics`)
}

function main([first, second]: string[]): void {
  if (first === 'simulate') {
    const chosen = scenarios.filter((s) => (second ? s.name === second : ['worked-example', 'five-subjects-in-a-week', 'test-student'].includes(s.name)))
    for (const s of chosen) {
      console.log(`\n${s.name}: ${s.why}`)
      console.table(Object.fromEntries(Object.keys(HABITS).map((habit) => {
        const r = simulate(s.input, habit)
        return [habit, { 'topics late': r.late, 'highest level': LEVELS[Math.max(...r.log.map((l) => l.highest), 0)], 'first day extra time': r.log.find((l) => l.extra)?.day ?? '-', 'extra minutes': r.log.reduce((sum, l) => sum + l.extra, 0), 'topics moved': r.moved }]
      })))
      if (second) for (const habit of Object.keys(HABITS)) { console.log(habit); console.table(simulate(s.input, habit).log) }
    }
    return
  }
  if (first) {
    const s = scenarios.find((x) => x.name === first)
    if (!s) { console.error(`Unknown scenario. Choose from:\n${scenarios.map((x) => `  ${x.name}`).join('\n')}`); process.exitCode = 1; return }
    console.log(`${s.name}: ${s.why}`)
    const plan = calculate(s.input)
    show(plan)
    const today = plan.topics.find((t) => t.date === s.input.today)
    if (today) {
      const change = notToday(save(s.input, plan), today.id)
      const name = new Map(s.input.topics.map((t) => [t.id, t.name]))
      console.log(`"Not today" on ${today.name}: ${change.ok ? change.moves.map((m) => `${name.get(m.id)} to ${label(m.to)}`).join(', ') : 'only fits today'}`)
    }
    return
  }
  console.table(Object.fromEntries(scenarios.map((s) => {
    const start = performance.now()
    const plan = calculate(s.input)
    const ms = Math.round(performance.now() - start)
    const levels = [...new Map(plan.topics.map((t) => [t.subject, t.level]))].map(([subject, level]) => `${subject} ${level}`)
    return [s.name, { fits: plan.fits, minimum: plan.minimumToday, 'extra min': plan.extraTime.reduce((sum, e) => sum + e.minutes, 0), levels: levels.length > 5 ? [...new Set(plan.topics.map((t) => t.level))].join('/') : levels.join(', '), ms }]
  })))
}

main(process.argv.slice(2))

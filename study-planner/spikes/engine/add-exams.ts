// SPIKE: a student adds exams one by one and says yes to every plan. Real engine, no app, no database, no AI.
//   npx jiti spikes/engine/add-exams.ts           in three orders: nearest first, last first, mixed
//   npx jiti spikes/engine/add-exams.ts --days    also show every day
import type { ProposedChange, ScheduleSnapshot } from '../../shared/types/planner'
import { addDays } from '../../shared/utils/dates'
import { planSchedule, propose } from '../../shared/utils/engine'
import { effectiveDayType } from '../../shared/utils/rules'

const TODAY = '2027-01-01'
/** [subject, exam date, topics in study order] */
const EXAMS: [string, string, string[]][] = ([
  ['Spanish', 13, 11], ['History', 13, 6], ['Maths', 14, 5], ['Physics', 15, 4], ['French', 15, 11],
  ['Biology', 19, 3], ['English', 19, 6], ['Dutch', 20, 3], ['Geography', 21, 4], ['Period 2 - Spanish', 13, 5]
] as [string, number, number][]).map(([subject, day, count]) => [subject, `2027-01-${day}`, Array.from({ length: count }, (_, i) => `${subject} ${i + 1}`)])
const first9 = [0, 1, 2, 3, 4, 5, 6, 7, 8]
const ORDERS = { 'nearest first': [...first9, 9], 'last first': [...first9.toReversed(), 9], mixed: [4, 7, 1, 8, 0, 5, 3, 6, 2, 9] }

let nextId = 1
/** The database numbers new rows in the order they are saved. */
function numbered(s: ScheduleSnapshot): ScheduleSnapshot {
  const exams = new Map(s.exams.map((e) => [e.id, e.id < 0 ? nextId++ : e.id]))
  return { ...s, newEngine: true, exams: s.exams.map((e) => ({ ...e, id: exams.get(e.id)! })), items: s.items.map((i) => ({ ...i, id: i.id < 0 ? nextId++ : i.id, examId: i.examId === null ? null : exams.get(i.examId) ?? i.examId })) }
}

function measure(s: ScheduleSnapshot) {
  const topics = s.items.filter((i) => i.kind === 'exam_prep').sort((a, b) => a.id - b.id)
  const days = Map.groupBy(topics.filter((i) => i.status === 'pending'), (i) => i.scheduledDate)
  const subjects = (d: string) => new Set((days.get(d) ?? []).map((i) => i.subject))
  const typed = new Map(EXAMS.map(([subject, , names]) => [subject, names]))
  let outOfOrder = 0
  for (const own of Map.groupBy(topics, (i) => i.subject).values()) {
    const names = typed.get(own[0]!.subject)!
    const planned = [...own].sort((a, b) => names.indexOf(a.topicOrSection) - names.indexOf(b.topicOrSection))
    planned.forEach((i, n) => { if (n && i.scheduledDate < planned[n - 1]!.scheduledDate) outOfOrder++ })
  }
  const extra = s.overrides.filter((o) => o.extraMinutes)
  const school = (d: string) => effectiveDayType(d, s.overrides) === 'school'
  const sum = (list: typeof extra) => list.reduce((n, o) => n + o.extraMinutes!, 0)
  return {
    topics: topics.length,
    'without a day': topics.filter((i) => i.status !== 'pending').length,
    'on or after the exam': topics.filter((i) => i.status === 'pending' && i.scheduledDate >= s.exams.find((e) => e.id === i.examId)!.examDate).length,
    'out of study order': outOfOrder,
    'days with 2+ subjects': [...days.keys()].filter((d) => subjects(d).size > 1).length,
    'same subject next day': [...days.keys()].reduce((n, d) => n + [...subjects(d)].filter((x) => subjects(addDays(d, 1)).has(x)).length, 0),
    'extra minutes': sum(extra),
    'of which on school days': sum(extra.filter((o) => school(o.date))),
    'very long days': extra.filter((o) => o.extraMinutes! > (school(o.date) ? 110 : 70)).map((o) => `${o.date.slice(8)}${school(o.date) ? ' school' : ''}`).join(', ') || 'none'
  }
}

const result: Record<string, ReturnType<typeof measure>> = {}
for (const [name, order] of Object.entries(ORDERS)) {
  let s: ScheduleSnapshot = { today: TODAY, newEngine: true, exams: [], items: [], overrides: [], topics: [], commitments: [], rules: [], vocabLanguages: ['Spanish', 'French', 'English', 'Dutch'] } as unknown as ScheduleSnapshot
  for (const n of order) {
    const [subject, examDate, topics] = EXAMS[n]!
    const changes = [{ op: 'add_exam', summary: 'x', exam: { subject, title: subject, examDate, topics } }] as ProposedChange[]
    const best = propose(changes, s, {}, { locale: 'en' }).options[0]
    if (!best) { console.log(`${name}: no room for ${subject}`); continue }
    const r = planSchedule(best.changes, s, { locale: 'en' })
    if (!r.ok) throw new Error(`${name}, ${subject}: ${r.error}`)
    s = numbered(r.plan.snapshot)
    if (order.indexOf(n) === 8) result[`${name}, 9`] = measure(s)
  }
  result[`${name}, 10`] = measure(s)
  if (process.argv.includes('--days')) {
    console.log(`\n${name}`)
    for (const [d, list] of [...Map.groupBy(s.items.filter((i) => i.kind === 'exam_prep'), (i) => i.scheduledDate)].sort()) console.log(d, [...Map.groupBy(list, (i) => i.subject)].map(([x, l]) => `${x} ${l.length}`).join(', '))
  }
}
for (const key of Object.keys(Object.values(result)[0]!)) console.log(key.padEnd(25), Object.entries(result).map(([n, m]) => `${n}: ${m[key as keyof typeof m]}`).join(' | '))

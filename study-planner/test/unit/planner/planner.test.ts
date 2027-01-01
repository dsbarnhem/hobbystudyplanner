import { describe, expect, it } from 'vitest'
import { addToday, calculate, notToday, save, type Input, type Plan } from '../../../shared/utils/planner'
import { pack } from '../../../shared/utils/planner/fit'
import { buildCalendar } from '../../../shared/utils/planner/room'
import { NUMBERS } from '../../../shared/utils/planner/types'
import { day, MON, make, scenarios, situation } from './scenarios'
import { simulate } from './simulate'

// The planner of docs/design/09-engine-rules.md.

const subjectsPerDay = (plan: Plan, dates: Record<number, string | null>) => {
  const out = new Map<string, Set<string>>()
  for (const t of plan.topics) if (dates[t.id]) out.set(dates[t.id]!, (out.get(dates[t.id]!) ?? new Set()).add(t.subject))
  return out
}
const mixedDays = (plan: Plan) => [...subjectsPerDay(plan, plan.withExtraTime).values()].filter((s) => s.size > 1).length
const normalDates = (plan: Plan): Record<number, string | null> => Object.fromEntries(plan.topics.map((t) => [t.id, t.date]))

/** Rules that hold for every plan, whatever the situation. */
function check(input: Input, plan: Plan): void {
  const minutes = new Map(input.topics.map((t) => [t.id, t.minutes ?? NUMBERS.topic]))
  const extra = new Map(plan.extraTime.map((e) => [e.date, e.minutes]))
  for (const [dates, longer] of [[normalDates(plan), false], [plan.withExtraTime, true]] as const) {
    for (const d of plan.days) {
      const load = plan.topics.filter((t) => dates[t.id] === d.date).reduce((sum, t) => sum + minutes.get(t.id)!, 0)
      expect(load, `load on ${d.date}`).toBeLessThanOrEqual(Math.max(0, d.left) + (longer ? extra.get(d.date) ?? 0 : 0))
      if (load) expect(d.type).not.toBe('rest')
    }
    for (const t of plan.topics) {
      const on = dates[t.id]
      if (!on) continue
      expect(on >= input.today && on < t.examDate).toBe(true)
      const d = plan.days.find((x) => x.date === on)!
      if (d.revisionFor.length) expect(d.revisionFor).toContain(t.subject)
    }
    for (const s of subjectsPerDay(plan, dates).values()) expect(s.size).toBeLessThanOrEqual(NUMBERS.lastResortSubjects)
  }
  for (const e of plan.extraTime) expect(e.total).toBeLessThanOrEqual(NUMBERS.longest + (plan.exceptions.includes(e.date) ? NUMBERS.exception : 0))
  for (const month of new Set(plan.exceptions.map((d) => d.slice(0, 7)))) expect(plan.exceptions.filter((d) => d.startsWith(month)).length).toBeLessThanOrEqual(4)
  if (plan.exceptions.length) {
    expect(plan.missingLongest).toBeGreaterThan(0)
    expect(plan.topics.every((t) => plan.withExtraTime[t.id])).toBe(true)
  }
  // The two answers never contradict each other.
  if (plan.missing === 0) expect(plan.topics.some((t) => t.level === 3)).toBe(plan.minimumToday > 0)
  expect(plan.topics.some((t) => t.level >= 4)).toBe(plan.missing > 0)
  expect(plan.topics.some((t) => t.level === 5)).toBe(plan.missingLongest > 0)
  for (const t of plan.topics) if (t.onlyToday && plan.missing === 0) expect(t.level).toBe(3)
}

describe('scenarios', () => {
  it.each(scenarios.map((s) => [s.name, s] as const))('%s', (_, { input, expected }) => {
    const plan = calculate(input)
    check(input, plan)
    expect(plan.fits).toBe(expected.fits)
    if (expected.minimumToday !== undefined) expect(plan.minimumToday).toBe(expected.minimumToday)
    if (expected.missingLongest !== undefined) expect(plan.missingLongest).toBe(expected.missingLongest)
    if (expected.extraMinutes !== undefined) expect(plan.extraTime.reduce((sum, e) => sum + e.minutes, 0)).toBe(expected.extraMinutes)
    if (expected.slots) expect(plan.days.map((d) => Math.max(0, Math.floor(d.left / 40)))).toEqual(expected.slots)
    if (expected.overfull) expect(plan.overfull.map((o) => o.date)).toEqual(expected.overfull.map(day))
    if (expected.late !== undefined) expect(plan.late).toHaveLength(expected.late)
    if (expected.mixedDays !== undefined) expect(mixedDays(plan)).toBe(expected.mixedDays)
    for (const [subject, level] of Object.entries(expected.levels ?? {})) {
      expect([...new Set(plan.topics.filter((t) => t.subject === subject).map((t) => t.level))], subject).toEqual([level])
    }
    for (const [n, names] of Object.entries(expected.plan ?? {})) expect(plan.topics.filter((t) => t.date === day(Number(n))).map((t) => t.name)).toEqual(names)
  })

  it('the extra Maths topic goes on Monday, not on the day before the exam', () => {
    const plan = calculate(scenarios.find((s) => s.name === 'one-topic-too-many')!.input)
    expect(plan.extraTime).toEqual([{ date: MON, minutes: 40, total: 170 }])
  })

  it('between equal days the longest one gets the extra time', () => {
    // Friday to Sunday full; Friday is a school day, Saturday and Sunday are longer days.
    const plan = calculate({ ...make([['Biology', 8, 10]]), today: day(4) })
    expect(plan.extraTime.map((e) => e.date)).toEqual([day(5)])
  })

  it('weekend days get longer before a school day, also when that mixes subjects', () => {
    const plan = calculate(make([['Dutch', 8, 3], ['English', 9, 8]], { today: day(4) }))
    expect(plan.extraTime.map((e) => [e.date, e.minutes])).toEqual([[day(5), 40], [day(6), 40]])
  })

  it('a school day that was made longer before still comes after the weekend', () => {
    // Friday was made as long as Saturday and Sunday are. The next longer day, and the exception, are in the weekend.
    const longer = { [day(4)]: 40 }
    expect(calculate({ ...make([['Biology', 8, 11]], { today: day(4) }), longerDays: longer }).extraTime.map((e) => e.date)).toEqual([day(5)])
    expect(calculate({ ...make([['Biology', 8, 15]], { today: day(4) }), longerDays: longer }).exceptions).not.toContain(day(4))
  })

  it('gives the last safe day', () => {
    const plan = calculate(scenarios[0]!.input)
    expect(plan.topics[0]).toMatchObject({ lastSafeDay: MON, spareDays: 0 })
    expect(plan.topics.at(-1)).toMatchObject({ lastSafeDay: day(6), spareDays: 5 })
  })
})

describe('exception days', () => {
  it('uses one day, not the one before the exam', () => {
    const plan = calculate(scenarios.find((s) => s.name === 'exception-day')!.input)
    expect(plan.exceptions).toHaveLength(1)
    expect(plan.exceptions[0]).not.toBe(day(2))
  })

  it('is not offered when it would not make everything fit', () => {
    const plan = calculate(scenarios.find((s) => s.name === 'impossible')!.input)
    expect(plan.exceptions).toEqual([])
  })

  it('at most 4 in a calendar month, counting the ones before', () => {
    // Exam on Thursday 18 February, 8 topics in 3 days: needs one exception.
    const input = { ...make([['Maths', 17, 8]]), today: day(14) }
    const before = (n: number) => ({ ...input, longerDays: Object.fromEntries([1, 2, 3, 4].slice(0, n).map((d) => [day(d), 150])) })
    expect(calculate(before(3)).fits).toBe('exception')
    expect(calculate(before(4)).fits).toBe('no')
    // Longer days up to 240 minutes are no exceptions.
    expect(calculate({ ...input, longerDays: Object.fromEntries([1, 2, 3, 4].map((d) => [day(d), 80])) }).fits).toBe('exception')
  })

  it('a new month starts with 4 again', () => {
    const input = { ...make([['Maths', 31, 8]]), today: day(28), longerDays: Object.fromEntries([1, 2, 3, 4].map((d) => [day(d), 150])) }
    expect(input.today).toBe('2027-03-01')
    expect(calculate(input).fits).toBe('exception')
  })

  it('after a yes the plan fits, and the day is not used as an exception twice', () => {
    const input = scenarios.find((s) => s.name === 'exception-day')!.input
    const agreed = save(input, calculate(input), true)
    const plan = calculate(agreed, 'keep')
    expect(plan.fits).toBe('yes')
    expect(plan.exceptions).toEqual([])
  })
})

describe('variety', () => {
  const daysOf = (plan: Plan, subject: string) => [...new Set(plan.topics.filter((t) => t.subject === subject).map((t) => plan.days.findIndex((d) => d.date === t.date)))].sort((a, b) => a - b)
  const inARow = (days: number[]) => days.filter((d, i) => i > 0 && d - days[i - 1]! === 1).length

  it('one subject does not come back the next day when there is another way', () => {
    // 6 Biology topics in one week: more than one day needed, but not two days next to each other.
    const plan = calculate(make([['Biology', 8, 6]]))
    expect(inARow(daysOf(plan, 'Biology'))).toBe(0)
  })

  it('two subjects take turns instead of coming one after the other', () => {
    const plan = calculate(make([['Maths', 15, 8], ['Dutch', 15, 8]]))
    expect(mixedDays(plan)).toBe(0)
    expect(inARow(daysOf(plan, 'Maths')) + inARow(daysOf(plan, 'Dutch'))).toBe(0)
  })

  it('a 4th subject on one day only when a topic would get no place', () => {
    const exams: [string, number, number][] = [['Maths', 8, 1], ['Dutch', 8, 1], ['French', 8, 1], ['History', 8, 1]]
    const homework = [{ given: day(4), date: day(4), minutes: 80, done: true }]
    const most = (plan: Plan) => Math.max(...[...subjectsPerDay(plan, normalDates(plan)).values()].map((s) => s.size))
    const oneDay = calculate({ ...make(exams), today: day(5), homework, dayTypes: { [day(6)]: 'rest' } })
    expect(oneDay.topics.every((t) => t.date === day(5))).toBe(true)
    // On Sunday there is room for one topic: enough to keep Saturday at 3.
    const twoDays = calculate({ ...make(exams), today: day(5), homework, busy: { [day(6)]: 120 } })
    expect(twoDays.topics.every((t) => t.date)).toBe(true)
    expect(most(twoDays)).toBe(3)
  })

  it('but it is only a wish: with no other day the topics still get a place', () => {
    const plan = calculate(make([['Maths', 3, 2]]))
    expect(daysOf(plan, 'Maths')).toEqual([0, 1])
  })
})

describe('changes', () => {
  const start = save(scenarios[0]!.input, calculate(scenarios[0]!.input))

  it('Not today changes places when there is no free day', () => {
    const r = notToday(start, 101)
    expect(r.ok).toBe(true)
    expect(r.moves).toEqual([{ id: 101, from: day(0), to: day(1) }, { id: 102, from: day(1), to: day(0) }])
    expect(calculate(r.input, 'keep').minimumToday).toBe(1)
  })

  it('Not today moves only that topic when there is room', () => {
    const input = make([['Biology', 8, 1]])
    const planned = { ...input, topics: input.topics.map((t) => ({ ...t, date: MON })) }
    expect(notToday(planned, 101).moves).toHaveLength(1)
  })

  it('Not today is refused when nothing else works', () => {
    const input = make([['Maths', 2, 1]])
    const r = notToday(save(input, calculate(input)), 101)
    expect(r).toMatchObject({ ok: false, moves: [] })
  })

  it('adding a topic to a full day moves the calmest one away', () => {
    const r = addToday(start, 201)
    // Maths 1 has to stay possible: Tuesday is taken by Maths 2, so there is no way.
    expect(r.ok).toBe(false)
    const calm = make([['Biology', 8, 1], ['French', 21, 1]])
    const planned = { ...calm, topics: calm.topics.map((t) => ({ ...t, date: t.id === 201 ? MON : day(5) })) }
    const added = addToday(planned, 101)
    expect(added.ok).toBe(true)
    expect(added.moves.find((m) => m.id === 101)?.to).toBe(MON)
    expect(added.moves.find((m) => m.id === 201)?.to).not.toBe(MON)
  })

  it('ticking off moves nothing', () => {
    const ticked = { ...start, topics: start.topics.map((t) => (t.id === 101 ? { ...t, doneOn: MON } : t)) }
    const plan = calculate(ticked, 'keep')
    for (const t of plan.topics) expect(t.date).toBe(start.topics.find((x) => x.id === t.id)!.date)
  })

  it('a new exam leaves the other topics alone when there is room', () => {
    const more = { ...start, exams: [...start.exams, { id: 3, subject: 'French', date: day(15) }], topics: [...start.topics, { id: 301, examId: 3, name: 'French 1' }] }
    const plan = calculate(more, 'keep')
    for (const t of plan.topics) if (t.id !== 301) expect(t.date).toBe(start.topics.find((x) => x.id === t.id)!.date)
    expect(plan.topics.find((t) => t.id === 301)!.date).not.toBeNull()
  })

  it('sports on Saturday only move what no longer fits there', () => {
    const plan = calculate({ ...start, busy: { [day(5)]: 60 } }, 'keep')
    const moved = plan.topics.filter((t) => t.date !== start.topics.find((x) => x.id === t.id)!.date)
    expect(moved).toHaveLength(2)
  })

  it('a topic the student picked stays where they put it', () => {
    const input = { ...start, topics: start.topics.map((t) => (t.id === 204 ? { ...t, date: day(3), locked: true } : t)) }
    expect(calculate(input, 'keep').topics.find((t) => t.id === 204)!.date).toBe(day(3))
  })
})

// ---------- Random situations ----------

/** Slow but certain: try every way to divide the topics, with no shortcuts. */
function bruteForce(plan: Plan, input: Input) {
  const allowed = plan.topics.map((t) => plan.days.flatMap((d, i) => {
    const never = input.topics.find((x) => x.id === t.id)!.wishes?.[d.date] === 'never'
    return d.type === 'rest' || d.date >= t.examDate || never || (d.revisionFor.length && !d.revisionFor.includes(t.subject)) ? [] : [i]
  }))
  const count = plan.days.map(() => 0)
  let most = 0
  let cheapest = Infinity
  let fewestToday = Infinity
  const rooms = plan.days.map((d) => Math.max(0, Math.floor(d.left / 40)))
  const go = (t: number, placed: number) => {
    if (t === allowed.length) {
      if (count.every((c, d) => c <= rooms[d]!)) {
        if (placed > most) { most = placed; fewestToday = Infinity }
        if (placed === most) fewestToday = Math.min(fewestToday, count[0]!)
      }
      if (placed === allowed.length && count.every((c, d) => c * 40 <= Math.max(0, plan.days[d]!.leftLongest))) {
        cheapest = Math.min(cheapest, count.reduce((sum, c, d) => sum + Math.max(0, c * 40 - Math.max(0, plan.days[d]!.left)), 0))
      }
      return
    }
    for (const d of allowed[t]!) { count[d]!++; go(t + 1, placed + 1); count[d]!-- }
    go(t + 1, placed)
  }
  go(0, 0)
  return { missing: allowed.length - most, cheapest, fewestToday }
}

describe('random situations', () => {
  it('no plan ever breaks a rule', () => {
    for (let seed = 0; seed < 150; seed++) { const input = situation(seed, false); check(input, calculate(input)) }
  }, 60_000)

  it('fit, minimum and extra time equal trying everything', () => {
    let tight = 0
    for (let seed = 0; seed < 250; seed++) {
      const input = situation(seed, true)
      const plan = calculate(input)
      const all = bruteForce(plan, input)
      expect(plan.missing, `missing, seed ${seed}`).toBe(all.missing)
      expect(plan.minimumToday, `minimum, seed ${seed}`).toBe(all.fewestToday)
      if (all.missing && all.cheapest < Infinity) { tight++; expect(plan.extraTime.reduce((sum, e) => sum + e.minutes, 0), `extra, seed ${seed}`).toBe(all.cheapest) }
    }
    expect(tight).toBeGreaterThan(20)
  }, 60_000)

  it('a later exam never takes the place of a nearer one', () => {
    let full = 0
    for (let seed = 0; seed < 80; seed++) {
      const input = situation(seed, false)
      const all = calculate(input)
      if (!all.missing) continue
      const ctx = buildCalendar(input)
      const dates = [...new Set(all.topics.map((t) => t.examDate))].sort()
      for (const cut of dates.slice(0, -1)) {
        full++
        // As if the later exams did not exist, with homework on the same days.
        const near = ctx.topics.filter((t) => t.exam <= cut)
        const alone = near.length - pack(near, ctx.days.map((d) => Math.max(0, d.left))).missing
        expect(all.topics.filter((t) => t.examDate <= cut && t.date).length, `seed ${seed}, exams up to ${cut}`).toBe(alone)
      }
    }
    expect(full).toBeGreaterThan(30)
  }, 60_000)

  it('the same situation gives the same answer', () => {
    for (let seed = 0; seed < 20; seed++) expect(calculate(situation(seed, false))).toEqual(calculate(situation(seed, false)))
  })

  it('Not today never costs a topic its place', () => {
    for (let seed = 0; seed < 80; seed++) {
      const input = situation(seed, false)
      const plan = calculate(input)
      const topic = plan.topics.find((t) => t.date === input.today)
      if (!topic) continue
      const saved = save(input, plan)
      const r = notToday(saved, topic.id)
      const after = calculate(r.input, 'keep')
      expect(after.topics.filter((t) => t.date).length).toBe(plan.topics.filter((t) => t.date).length)
      if (r.ok) expect(r.input.topics.find((t) => t.id === topic.id)!.date).not.toBe(input.today)
      if (topic.onlyToday) expect(r.ok).toBe(false)
    }
  }, 60_000)
})

describe('living through it', () => {
  it('a student who does the plan never gets a late topic', () => {
    for (const name of ['worked-example', 'far-away', 'five-subjects-in-a-week', 'vacation']) {
      expect(simulate(scenarios.find((s) => s.name === name)!.input, 'does the plan'), name).toMatchObject({ late: 0 })
    }
  })
  it('also a student who only does the minimum still makes it', () => {
    for (const name of ['worked-example', 'far-away', 'five-subjects-in-a-week', 'vacation']) {
      expect(simulate(scenarios.find((s) => s.name === name)!.input, 'only the minimum'), name).toMatchObject({ late: 0 })
    }
  })
  it('the minimum is enough: in every plan that fits, nothing gets late and no longer day is needed', () => {
    let lived = 0
    for (let seed = 0; seed < 60; seed++) {
      const input = situation(seed, seed % 2 === 0)
      const plan = calculate(input)
      if (plan.missing > 0 || !plan.topics.length) continue
      lived++
      const r = simulate(input, 'only the minimum')
      expect(r.late, `late, seed ${seed}`).toBe(plan.late.length)
      expect(r.log.reduce((sum, l) => sum + l.extra, 0), `extra, seed ${seed}`).toBe(0)
    }
    expect(lived).toBeGreaterThan(15)
  }, 60_000)
})

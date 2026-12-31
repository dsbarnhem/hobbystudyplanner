import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate, ScheduleSnapshot, StudyItem } from '../../shared/types/planner'
import { missedMusts, type HomeChoiceRow } from '../../shared/utils/missed-musts'
import { exam, item, resetIds, snap as snapshot } from './helpers'

// Both engines have to pass the same tests (docs/design/10-engine-replacement.md).
describe.each([['old engine', false], ['new engine', true]])('%s', (_, newEngine) => {
  const snap = (p: Partial<ScheduleSnapshot> = {}) => snapshot({ newEngine, ...p })

  // Maths test on Friday 18 December 2026; Thursday is full with the revision and homework.
  const MON = '2026-12-14', TUE = '2026-12-15', WED = '2026-12-16', THU = '2026-12-17', FRI = '2026-12-18', SAT = '2026-12-19'
  const LONG_AGO = '2026-12-01'

  const maths = (date: IsoDate, p: Partial<StudyItem> = {}) => item({ kind: 'exam_prep', examId: 1, scheduledDate: date, ...p })
  const homework = (date: IsoDate, estMinutes = 80, p: Partial<StudyItem> = {}) => item({ subject: 'English', scheduledDate: date, estMinutes, ...p })
  const revision = (p: Partial<StudyItem> = {}) => maths(THU, { kind: 'revision', estMinutes: 80, ...p })
  const week = (today: IsoDate, items: StudyItem[]) => snap({ today, exams: [exam({ examDate: FRI })], items })
  const chose = (day: IsoDate, action: string, ...topics: StudyItem[]): HomeChoiceRow => ({ day, action, topicIds: topics.map((t) => t.id) })

  /** Everything was added long ago, unless given. */
  function check(s: ScheduleSnapshot, choices: HomeChoiceRow[] = [], added: Record<number, IsoDate> = {}, easyHome = true) {
    return missedMusts(s, choices, new Map(s.items.map((i) => [i.id, added[i.id] ?? LONG_AGO])), easyHome)
  }
  const reasons = (...args: Parameters<typeof check>) => check(...args)[0]?.facts.reasons

  beforeEach(() => resetIds())

  describe('what counts as missed', () => {
    it('a topic that fits nowhere any more', () => {
      const topic = maths(WED)
      expect(check(week(THU, [topic, revision(), homework(THU)]))).toMatchObject([{ itemId: topic.id, dueDate: WED, examDate: FRI, topic: 'Ex 1' }])
    })

    it('not a skipped suggestion that still fits, today included', () => {
      expect(check(week(TUE, [maths(MON), homework(WED, 130), revision(), homework(THU)]))).toEqual([])
    })

    it('a topic shown as "today is the day" counts, also when room came later', () => {
      const topic = maths(MON)
      const s = week(TUE, [topic])
      expect(check(s)).toEqual([])
      expect(check(s, [chose(MON, 'must_shown', topic)])).toHaveLength(1)
    })

    it('a finished or moved one does not count', () => {
      const [done, moved] = [maths(MON, { status: 'done' }), maths(WED)]
      expect(check(week(TUE, [done, moved]), [chose(MON, 'must_shown', done, moved)])).toEqual([])
    })

    it('anything of a test that is over, and the revision', () => {
      const [topic, rev] = [maths(WED), revision()]
      expect(check(week(SAT, [topic, rev])).map((m) => m.itemId)).toEqual([topic.id, rev.id])
    })

    it('a topic the planner had parked', () => {
      expect(check(week(THU, [maths(WED, { status: 'spillover' }), revision(), homework(THU)]))).toHaveLength(1)
    })

    it('not homework, not a topic without a test, and nothing older than a week', () => {
      expect(check(week(THU, [homework(WED), maths(WED, { examId: null }), maths('2026-12-08')]))).toEqual([])
    })
  })

  describe('why', () => {
    const missed = (topic: StudyItem, rest: StudyItem[] = []) => week(THU, [topic, revision(), homework(THU), ...rest])

    it('our planning: it sat on its last day and the student had not touched it', () => {
      const topic = maths(WED)
      expect(reasons(missed(topic), [chose(WED, 'must_shown', topic)])).toEqual(['planning'])
    })

    it('our planning: more work than the day had', () => {
      const topic = maths(WED)
      const [m] = check(missed(topic, [homework(WED, 160, { status: 'done' })]), [chose(TUE, 'not_today', topic), chose(WED, 'must_shown', topic)])
      expect(m!.facts).toMatchObject({ reasons: ['planning', 'put_off'], minutes: 200, putOffOn: [TUE], othersDone: 1, othersTotal: 1 })
      expect(m!.facts.minutes).toBeGreaterThan(m!.facts.budget)
    })

    it('the student put it off, unless they took it back', () => {
      const topic = maths(WED)
      const shown = chose(WED, 'must_shown', topic)
      expect(reasons(missed(topic), [chose(TUE, 'not_today', topic), shown])).toEqual(['put_off'])
      expect(reasons(missed(topic), [chose(TUE, 'not_today', topic), chose(TUE, 'undo', topic), shown])).toEqual(['planning'])
    })

    it('added too late is not our planning', () => {
      const topic = maths(WED)
      expect(reasons(missed(topic), [chose(WED, 'must_shown', topic)], { [topic.id]: TUE })).toEqual(['late'])
    })

    it('app not opened, only for a student who has easy home', () => {
      const topic = maths(WED)
      const before = [chose(MON, 'must_shown', homework(MON))]
      expect(reasons(missed(topic), before)).toContain('not_opened')
      expect(reasons(missed(topic), before, {}, false)).not.toContain('not_opened')
      expect(reasons(missed(topic), [])).not.toContain('not_opened')
    })

    it('a revision that was seen and not done is not clear', () => {
      const rev = revision()
      expect(reasons(week(FRI, [rev]), [chose(THU, 'must_shown', rev)])).toEqual(['unclear'])
    })
  })
})

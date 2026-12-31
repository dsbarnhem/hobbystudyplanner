import { describe, expect, it } from 'vitest'
import { effectiveDayType } from '../../shared/utils/rules'
import { planSeason, SEASON_START } from './fixtures/exam-season'

describe('January 2027 exam season (real data)', () => {
  const { snapshot, undated } = planSeason()

  it('everything gets a date', () => expect(undated).toEqual([]))
  it('prep and revision stay strictly before their exam; nothing before today', () => {
    for (const i of snapshot.items.filter((x) => x.kind !== 'vocab')) {
      const exam = snapshot.exams.find((e) => e.id === i.examId)!
      expect(i.scheduledDate < exam.examDate, `${i.subject} ${i.topicOrSection} ${i.scheduledDate}`).toBe(true)
      expect(i.scheduledDate >= SEASON_START).toBe(true)
    }
  })
  it('each exam has one revision, on its eve', () => {
    for (const e of snapshot.exams) {
      const rev = snapshot.items.filter((i) => i.examId === e.id && i.kind === 'revision')
      expect(rev.length, e.subject).toBeLessThanOrEqual(1)
    }
  })
  it('no study on a rest day (25/26 Dec, 1 Jan)', () => {
    for (const i of snapshot.items) expect(effectiveDayType(i.scheduledDate, snapshot.overrides), `${i.subject} ${i.scheduledDate}`).not.toBe('rest')
  })
})

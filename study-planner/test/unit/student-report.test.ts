import { describe, expect, it } from 'vitest'
import { studentDetail, studentReport } from '../../server/utils/student-report'
import { exam, item, snap } from './helpers'

// Today is Monday 2026-12-14.
describe('student report for the admin', () => {
  it('counts the last four weeks up to today, with vocab apart', () => {
    const { weeks, today } = studentReport(snap({ items: [
      item({ status: 'done' }), item(), item({ kind: 'vocab', status: 'done' }),
      item({ scheduledDate: '2026-12-15' }), // tomorrow: not yet
      item({ scheduledDate: '2026-12-13', status: 'done' }), // Sunday belongs to the week before
      item({ scheduledDate: '2026-12-07', status: 'spillover' }),
      item({ scheduledDate: '2026-11-22' }) // too long ago
    ] }))
    expect(weeks).toEqual([
      { from: '2026-11-23', total: 0, done: 0, vocabTotal: 0, vocabDone: 0 },
      { from: '2026-11-30', total: 0, done: 0, vocabTotal: 0, vocabDone: 0 },
      { from: '2026-12-07', total: 2, done: 1, vocabTotal: 0, vocabDone: 0 },
      { from: '2026-12-14', total: 2, done: 1, vocabTotal: 1, vocabDone: 1 }
    ])
    expect(today).toEqual({ total: 3, done: 2 })
  })

  it('gives the tasks behind an exam and the next seven days, never a note', () => {
    const d = studentDetail(snap({ exams: [exam()], items: [
      item({ id: 1, kind: 'exam_prep', examId: 1, scheduledDate: '2026-12-20', notes: 'private' }),
      item({ id: 2, scheduledDate: '2026-12-21' })
    ] }))
    expect(d.examTasks[1]!.map((t) => t.id)).toEqual([1])
    expect(d.ahead.map((t) => t.id)).toEqual([1])
    expect(JSON.stringify(d)).not.toContain('private')
  })
})

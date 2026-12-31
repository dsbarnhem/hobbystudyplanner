import { beforeEach, describe, expect, it } from 'vitest'
import { buildContextText } from '../../../server/agent/context'
import { claimsDone, claimsLeftOut } from '../../../server/agent/claims'
import { notLeftOutYet, openPicks } from '../../../server/agent/leave-out'
import { runLevi } from '../../../server/agent/levi'
import { executeTool } from '../../../server/agent/tools'
import { planFit } from '../../../shared/utils/plan-fit'
import { exam, item, resetIds, snap } from '../helpers'
import { mockLlm, ON_HOME, textTurn, toolTurn, type Turn } from './mock-llm'

const profile = { name: 'Sam', schoolYear: '3 havo', locale: 'nl' as const, subjects: ['Maths'], notes: '' }
/** Maths on Thursday with n topics, more than fit. */
const full = (n = 7) => snap({ newEngine: true, exams: [exam({ examDate: '2026-12-17' })], items: Array.from({ length: n }, (_, i) => item({ kind: 'exam_prep', examId: 1, topicOrSection: `T${i}`, status: 'spillover' })) })
const card = (leftOut?: number[]) => ({ options: [{ id: 'a' as const, recommended: true, lines: ['x'], warnings: [] }], ...(leftOut ? { leftOut } : {}) })
const del = (...ids: number[]) => ids.map((item_id) => ({ op: 'delete_item', item_id }))
const out = (r: ReturnType<typeof executeTool>) => r.proposal?.proposedChanges?.flatMap((c) => (c.op === 'delete_item' ? [c.itemId] : [])).sort((a, b) => a - b)

beforeEach(resetIds)

describe('earlier picks', () => {
  const s = () => full()
  const propose = (args: object, open?: ReturnType<typeof card>, snapshot = s()) => executeTool('propose', args, { snapshot, profile, studentSaid: 'laat die ook weg', openProposal: open })
  const ids = () => { resetIds(); return s().items.map((i) => i.id) }

  it('stay on the new card, with the number that is left after all of them', () => {
    const [a, b, c] = ids() as [number, number, number]
    resetIds()
    const r = propose({ changes: del(c) }, card([a, b]))
    expect(out(r)).toEqual([a, b, c])
    resetIds()
    expect(r.result).toMatchObject({ kept_from_open_card: 2, still_to_leave_out: planFit(s())!.leaveOut - 3 })
  })

  it('picked twice counts once, and a topic can come back', () => {
    const [a, b, c] = ids() as [number, number, number]
    resetIds()
    expect(out(propose({ changes: del(b, c), put_back: [a] }, card([a, b])))).toEqual([b, c])
  })

  it('do not get mixed into another kind of change', () => {
    const [a] = ids() as [number]
    resetIds()
    expect(out(propose({ changes: [{ op: 'catch_up' }] }, card([a])))).toEqual([])
  })

  it('too many for one card: the first card needs a yes, nothing gets lost', () => {
    const many = full(25)
    const all = many.items.map((i) => i.id)
    const r = propose({ changes: del(all[20]!) }, card(all.slice(0, 20)), many)
    expect(r.ok).toBe(false)
    expect(r.result).toMatchObject({ error: 'card_full' })
  })

  it('ids that are no open exam topic are ignored', () => {
    const snapshot = snap({ exams: [exam()], items: [item({ kind: 'homework' }), item({ kind: 'exam_prep', examId: 1, status: 'done' }), item({ kind: 'exam_prep', examId: 1 })] })
    expect(openPicks(card([...snapshot.items.map((i) => i.id), 999]), snapshot)).toEqual([snapshot.items[2]!.id])
  })
})

describe('while the plan waits for a yes', () => {
  it('Levi gets the number that counts now', () => {
    const s = full()
    const text = buildContextText(s, profile, card(s.items.slice(0, 2).map((i) => i.id)))
    expect(text).toContain('waiting for a yes')
    expect(text).toContain(`After a yes, ${planFit(s)!.leaveOut - 2} more topic(s) still do NOT fit`)
    expect(buildContextText(s, profile, card())).not.toContain('waiting for a yes')
  })

  const early = 'Nee, we zijn er bijna! We hebben T0 al weggelaten, maar er moeten er nog een paar weg.'
  const run = (turns: Turn[], leftOut?: (ids: number[]) => number[]) => {
    const s = full()
    return runLevi({ message: 'Past alles nu dan?', snapshot: s, profile, uiContext: ON_HOME, client: mockLlm(turns).client, ...(leftOut ? { openProposal: card(leftOut(s.items.map((i) => i.id))) } : {}) }).then((r) => ({ r, s }))
  }

  it('rewrites "already left out", and has a true sentence when he insists', async () => {
    const good = 'Nog niet. Als je ja zegt, moeten er nog 3 weg.'
    expect((await run([textTurn(early), textTurn(good)], (ids) => ids.slice(0, 2))).r.reply.replyText).toBe(good)
    resetIds()
    const { r, s } = await run([textTurn(early), textTurn(early)], (ids) => ids.slice(0, 2))
    expect(r.reply.replyText).toBe(`Die 2 onderwerpen gaan er pas uit als je ja zegt op het plan. Daarna passen er nog ${planFit(s)!.leaveOut - 2} niet.`)
  })

  it('also for a plan made in this answer', async () => {
    const s = full()
    const r = await runLevi({ message: 'laat T0 weg', snapshot: s, profile, uiContext: ON_HOME, client: mockLlm([toolTurn({ name: 'propose', args: { changes: del(s.items[0]!.id) } }), textTurn('T0 is weggehaald!'), textTurn('T0 is weggehaald!')]).client })
    expect(r.reply.replyText).toMatch(/^Dat onderwerp gaat er pas uit als je ja zegt/)
    expect(r.proposedChanges).toHaveLength(1)
  })

  it('after the yes it is true, so it stays', async () => {
    expect((await run([textTurn(early)])).r.reply.replyText).toBe(early)
  })

  it('the fixed sentences are no claim themselves', () => {
    const s = full()
    for (const locale of ['nl', 'en'] as const) for (const n of [1, 2, 7]) {
      const text = notLeftOutYet(s.items.slice(0, n).map((i) => i.id), s, locale)
      expect(claimsDone(text) || claimsLeftOut(text)).toBe(false)
    }
  })
})

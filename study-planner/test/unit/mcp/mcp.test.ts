import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentProfile } from '../../../shared/types/planner'
import { noteToText } from '../../../shared/utils/notes'
import { exam, item, resetIds, snap, TODAY } from '../helpers'

const db = vi.hoisted(() => ({ loadSnapshot: vi.fn(), loadProfile: vi.fn() }))
const services = vi.hoisted(() => ({ AgendaService: { updateTask: vi.fn() }, TopicService: { updateTopic: vi.fn() } }))
vi.mock('../../../server/utils/db', () => db)
vi.mock('../../../server/services', () => services)

const { handleRpc } = await import('../../../server/mcp/protocol')
const { MCP_TOOLS, plannerMcpServer } = await import('../../../server/mcp/tools')
const { testCodeMatches } = await import('../../../server/mcp/test-access')

const PROFILE_ID = 18
const server = plannerMcpServer(PROFILE_ID, TODAY)
const rpc = (method: string, params?: unknown) => handleRpc({ jsonrpc: '2.0', id: 1, method, params }, server) as Promise<any>
const call = async (name: string, args: unknown = {}) => {
  const { result } = await rpc('tools/call', { name, arguments: args })
  return { ...JSON.parse(result.content[0].text), isError: result.isError }
}

beforeEach(() => {
  vi.clearAllMocks()
  resetIds()
  db.loadProfile.mockResolvedValue({ name: 'Eren', schoolYear: '', locale: 'en', subjects: ['Maths'], vocabLanguages: [], notes: '' } satisfies StudentProfile)
  db.loadSnapshot.mockResolvedValue(
    snap({
      exams: [exam()],
      topics: [{ id: 5, subject: 'Maths', name: '3.4', studyNote: 'my own words' }],
      items: [
        item({ kind: 'exam_prep', examId: 1, topicOrSection: '3.4', topicId: 5 }),
        item({ kind: 'revision', examId: 1, topicOrSection: 'Revision', notes: 'last things' })
      ]
    })
  )
  services.TopicService.updateTopic.mockResolvedValue({ ok: true, data: {} })
  services.AgendaService.updateTask.mockImplementation(async (_p, _t, id) => ({ ok: true, data: { item: item({ id, status: 'done' }), dayCompleted: false } }))
})

describe('MCP protocol', () => {
  it('starts with a version both sides know', async () => {
    expect((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion).toBe('2025-06-18')
    expect((await rpc('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion).toBe('2025-11-25')
  })

  it('does not answer a notification', async () => {
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, server)).toBeNull()
  })

  it.each([[null], [[]], [{ id: 1, method: 'ping' }]])('refuses %j', async (message) => {
    expect(await handleRpc(message, server)).toMatchObject({ error: { code: -32600 } })
  })

  it('refuses unknown methods and tools, also a Levi tool that is not offered', async () => {
    expect((await rpc('resources/list')).error.code).toBe(-32601)
    expect((await rpc('tools/call', { name: 'propose', arguments: {} })).error.code).toBe(-32602)
  })
})

describe('planner tools for ChatGPT', () => {
  it('offers three tools that read and two that write, none with a student argument', () => {
    expect(MCP_TOOLS.map((t) => [t.name, t.annotations.readOnlyHint])).toEqual([
      ['get_agenda', true], ['get_exams', true], ['get_topic_notes', true], ['add_to_note', false], ['mark_task_done', false]
    ])
    expect(JSON.stringify(MCP_TOOLS.map((t) => t.inputSchema))).not.toMatch(/student_id|profile/i)
  })

  it('reads only the profile of the connection', async () => {
    expect(await call('get_topic_notes', { topic_id: 5, profileId: 1 })).toMatchObject({ ok: true, notes: 'my own words' })
    expect(db.loadSnapshot).toHaveBeenCalledWith(PROFILE_ID, TODAY)
  })

  it('adds to the note of the topic and keeps what was there', async () => {
    const res = await call('add_to_note', { task_id: 1, blocks: [{ type: 'text', html: '<p>new<script>x</script></p>' }, { type: 'formula', latex: '$a^2$' }] })
    expect(res).toMatchObject({ ok: true, saved: true })
    const [profileId, topicId, patch] = services.TopicService.updateTopic.mock.calls[0]!
    expect([profileId, topicId]).toEqual([PROFILE_ID, 5])
    expect(noteToText(patch.studyNote)).toBe('my own words\nnew\n[formula] a^2')
  })

  it('saves on the task itself when it has no topic', async () => {
    await call('add_to_note', { task_id: 2, blocks: [{ type: 'text', html: 'more' }] })
    expect(services.TopicService.updateTopic).not.toHaveBeenCalled()
    const [, , taskId, patch] = services.AgendaService.updateTask.mock.calls[0]!
    expect(taskId).toBe(2)
    expect(noteToText(patch.notes)).toBe('last things\nmore')
  })

  it('writes nothing for an unknown note', async () => {
    expect(await call('add_to_note', { topic_id: 999, blocks: [{ type: 'text', html: 'x' }] })).toMatchObject({ error: 'not_found', isError: true })
    expect(services.TopicService.updateTopic).not.toHaveBeenCalled()
  })

  it('ticks off a task and passes on a refusal', async () => {
    expect(await call('mark_task_done', { task_id: 1 })).toMatchObject({ ok: true, status: 'done' })
    expect(services.AgendaService.updateTask).toHaveBeenCalledWith(PROFILE_ID, TODAY, 1, { status: 'done' })
    services.AgendaService.updateTask.mockResolvedValue({ ok: false, error: 'not_found' })
    expect(await call('mark_task_done', { task_id: 9 })).toMatchObject({ error: 'not_found', isError: true })
    expect(await call('mark_task_done', {})).toMatchObject({ error: 'invalid_arguments' })
  })
})

describe('test address', () => {
  const code = 'c'.repeat(40)
  it('opens only with the configured long code', () => {
    expect(testCodeMatches(code, code)).toBe(true)
    expect(testCodeMatches('d'.repeat(40), code)).toBe(false)
    expect(testCodeMatches('', '')).toBe(false)
    expect(testCodeMatches(undefined, undefined)).toBe(false)
    expect(testCodeMatches('short', 'short')).toBe(false)
  })
})

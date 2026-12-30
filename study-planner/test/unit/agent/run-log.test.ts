import { describe, expect, it } from 'vitest'
import { recorder, storedSteps, type RunStep } from '../../../server/agent/run-log'
import { redactNames } from '../../../server/utils/agent-issues'
import type { LlmRequest } from '../../../server/harness'
import { mockLlm, textTurn } from './mock-llm'

const user = (text: string) => ({ role: 'user', parts: [{ text }] })
const request = (texts: string[], system = 'You are Levi'): LlmRequest => ({ system, contents: texts.map(user), tools: [], allowToolCalls: true })
const same = (text: string) => text

describe('the log of an AI run', () => {
  it('keeps the request, the answer, retries and the reason of a failure, and changes nothing for the agent', async () => {
    const steps: RunStep[] = []
    const client = recorder(mockLlm([textTurn('hi'), Object.assign(new Error('API key not valid'), { status: 400 })]).client, steps)
    expect((await client.generate(request(['one']))).parts?.[0]?.text).toBe('hi')
    await expect(client.generate(request(['two']))).rejects.toThrow('API key not valid')
    expect(steps).toHaveLength(2)
    expect(steps[0]).toMatchObject({ request: { contents: [user('one')] }, retries: 0 })
    expect(steps[1]!.reply).toBeUndefined()
    expect(steps[1]!.error).toContain('bad_request: 400 API key not valid')

    const flaky: RunStep[] = []
    await recorder({ async generate(_, hooks) { hooks?.onRetry?.(); return textTurn('ok') as never } }, flaky).generate(request(['x']))
    expect(flaky[0]!.retries).toBe(1)
  })

  it('stores repeated instructions and messages once, and the whole request can be put together again', () => {
    const talks = [['a'], ['a', 'b', 'c'], ['a', 'changed', 'c']]
    const { prompts, rows } = storedSteps(talks.map((t) => ({ request: request(t), retries: 0, ms: 1 })), same)
    expect(prompts).toHaveLength(1)
    expect(rows.map((r) => r.sameAsBefore)).toEqual([0, 1, 1])
    let whole: unknown[] = []
    for (const [n, r] of rows.entries()) {
      whole = [...whole.slice(0, r.sameAsBefore), ...JSON.parse(r.contents)]
      expect(whole).toEqual(talks[n]!.map(user))
    }
  })

  it('takes names out everywhere and leaves out unreadable parts', () => {
    const step: RunStep = {
      request: { ...request(['Hi, I am Sam\nand "tired"\0'], 'Student: Sam'), contents: [{ role: 'user', parts: [{ text: 'Sam\nsays "hi"\0', thoughtSignature: 'xxxx' }] }] },
      reply: { role: 'model', parts: [{ functionCall: { name: 'propose', args: { note: 'for Sam' } } }], usage: { inputTokens: 1, cachedTokens: 0, outputTokens: 2, thoughtTokens: 3 } },
      retries: 0, ms: 1
    }
    const { prompts, rows } = storedSteps([step], (t) => redactNames(t, ['Sam']))
    expect(JSON.stringify([prompts, rows])).not.toMatch(/Sam|xxxx/)
    expect(prompts[0]!.system).toBe('Student: [name]')
    expect(JSON.parse(rows[0]!.contents)).toEqual([{ role: 'user', parts: [{ text: '[name]\nsays "hi"' }] }])
    expect(JSON.parse(rows[0]!.answer!).parts[0].functionCall.args.note).toBe('for [name]')
    expect(JSON.parse(rows[0]!.usage!).thoughtTokens).toBe(3)
  })
})

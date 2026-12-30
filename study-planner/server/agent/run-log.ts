import { createHash } from 'node:crypto'
import { describeLlmError, type LlmClient, type LlmReply, type LlmRequest } from '../harness'

/**
 * Keeps every request to the model with its answer, for whatever we want to find out later. Pure: saving is
 * server/utils/ai-usage.ts, tables ai_usage, ai_steps and ai_prompts.
 */

/** What only the agent itself knows about its run. */
export interface RunFacts {
  /** Filled in when the run is saved. */
  id?: number
  status: 'ok' | 'failed'
  error?: string
  sessionId?: string
  promptVersion?: string
  intent?: string
  tools?: { name: string; ok: boolean }[]
  skills?: string[]
  /** Guardrails that stepped in, and other remarks from the code. */
  warnings?: string[]
}

export function failed(run: RunFacts, error = 'unknown'): void {
  run.status = 'failed'
  run.error = error
}

export interface RunStep {
  request: LlmRequest
  reply?: LlmReply
  error?: string
  retries: number
  ms: number
}

/** The same client, but every request ends up in `steps`. */
export function recorder(client: LlmClient, steps: RunStep[]): LlmClient {
  return {
    async generate(request, hooks) {
      const step: RunStep = { request, retries: 0, ms: 0 }
      steps.push(step)
      const started = Date.now()
      try {
        step.reply = await client.generate(request, {
          ...hooks,
          onRetry: () => {
            step.retries++
            hooks?.onRetry?.()
          }
        })
        return step.reply
      } catch (err) {
        step.error = describeLlmError(err)
        throw err
      } finally {
        step.ms = Date.now() - started
      }
    }
  }
}

/** Left out: Gemini's encrypted thinking and attached files. Both are long and unreadable. */
const SKIPPED = new Set(['thoughtSignature', 'inlineData'])

/** As JSON, with `clean` over every text in it. Postgres refuses the NUL character. */
const toJson = (value: unknown, clean: (text: string) => string) =>
  JSON.stringify(value, (key, v) => (SKIPPED.has(key) ? undefined : typeof v === 'string' ? clean(v.replaceAll('\0', '')) : v))

export interface StoredPrompt { hash: string; system: string; tools: string }
/** One row of ai_steps; the objects are JSON text. */
export interface StoredStep {
  step: number
  promptHash: string
  sameAsBefore: number
  contents: string
  options: string
  answer: string | null
  error: string | null
  retries: number
  ms: number
  usage: string | null
}

/** The rows to save. What repeats from request to request (instructions, tools, earlier messages) is stored once. */
export function storedSteps(steps: readonly RunStep[], clean: (text: string) => string): { prompts: StoredPrompt[]; rows: StoredStep[] } {
  const prompts = new Map<string, StoredPrompt>()
  let before: string[] = []
  const rows = steps.map(({ request, reply, error, retries, ms }, n): StoredStep => {
    const { system, contents, tools, ...options } = request
    const prompt = { system: clean(system.replaceAll('\0', '')), tools: toJson(tools, clean) }
    const hash = createHash('sha256').update(`${prompt.system}\n${prompt.tools}`).digest('hex')
    prompts.set(hash, { hash, ...prompt })

    const messages = contents.map((c) => toJson(c, clean))
    const changed = messages.findIndex((m, i) => m !== before[i])
    const sameAsBefore = changed < 0 ? messages.length : changed
    before = messages
    return {
      step: n + 1,
      promptHash: hash,
      sameAsBefore,
      contents: `[${messages.slice(sameAsBefore).join(',')}]`,
      options: toJson(options, clean),
      answer: reply ? toJson({ parts: reply.parts ?? [], ...(reply.finishReason ? { finishReason: reply.finishReason } : {}) }, clean) : null,
      error: error ?? null,
      retries,
      ms,
      usage: reply?.usage ? JSON.stringify(reply.usage) : null
    }
  })
  return { prompts: [...prompts.values()], rows }
}

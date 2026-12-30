import { z } from 'zod'
import { INTENTS } from '../../agent/types'
import { PROMPT_VERSION } from '../../agent/prompts/system'
import { logAgentIssue } from '../../utils/agent-issues'
import { saveOutcome } from '../../utils/ai-usage'

const bodySchema = z.object({
  outcome: z.enum(['accepted', 'rejected', 'replaced']),
  intent: z.enum(INTENTS),
  /** The run that made the proposal (ai_usage). */
  runId: z.number().int().positive().optional(),
  /** The option they took, and whether it was the recommended one. */
  option: z.object({ id: z.enum(['a', 'b', 'c']), recommended: z.boolean() }).optional()
})

/** What the student did with a proposal of Levi. A no is also an agent issue (only the intent: no text, no profile id). */
export default defineApiHandler(async (event) => {
  const profileId = requireProfileId(event)
  const b = await parseBody(event, bodySchema)
  if (b.runId) await saveOutcome(profileId, b.runId, b.outcome, b.option ?? null)
  if (b.outcome !== 'rejected') return ok({ logged: true })
  const promptVersion = (await customPromptText()) ? `${PROMPT_VERSION}+custom` : PROMPT_VERSION
  void logAgentIssue(
    { source: 'signal', category: 'proposal_rejected', severity: 1, intent: b.intent, promptVersion, ...(b.runId ? { detail: { runId: b.runId } } : {}) },
    { event: event as never }
  )
  return ok({ logged: true })
})

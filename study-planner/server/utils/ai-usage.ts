import { AGENT_MODEL } from '../agent/config'
import { createLlm } from '../agent/llm'
import { failed, recorder, storedSteps, type RunFacts, type RunStep } from '../agent/run-log'
import { aiBlock, costOf, DEFAULT_LIMITS, meter, noUsage, type AiBlock, type AiLimits, type Usage, type UsageRow } from '../agent/usage'
import { describeLlmError, type LlmClient } from '../harness'
import { loadProfileNames, redactNames } from './agent-issues'
import { useDb } from './db'
import { errorText, logError, scrubMessage } from './error-log'

// One row in ai_usage per run (a question, a button press, a background job) and one in ai_steps per request to the model. The limits are ours; Google's own spending cap is the hard stop,
// so when the table can't be read or written, the AI keeps working.

const KEY = 'ai_limits'
const KEEP_STEPS_DAYS = 90
const PRUNE_PROBABILITY = 0.02

export type AiFeature = 'chat' | 'plan_explanation' | 'checkin' | 'note_buttons' | 'revision_summary' | 'daily_review'

/** What started a run: the student, their first visit of the day, the daily job, or the admin. */
export type AiTrigger = 'student' | 'first_visit' | 'daily' | 'admin'

/**
 * Runs `work` with a Gemini client and saves what it used and did, also when it fails. `work` can add to `run` what only
 * it knows; `run.id` is filled in once it is saved.
 */
export async function withUsage<T>(
  by: { apiKey: string; feature: AiFeature; trigger?: AiTrigger; profileId?: number; maxRetries?: number },
  work: (client: LlmClient, run: RunFacts) => Promise<T>
): Promise<T> {
  const used = noUsage()
  const steps: RunStep[] = []
  const run: RunFacts = { status: 'ok' }
  const started = Date.now()
  try {
    return await work(meter(recorder(createLlm(by.apiKey, by.maxRetries), steps), used), run)
  } catch (err) {
    failed(run, describeLlmError(err))
    throw err
  } finally {
    if (used.requests) await saveRun(by, used, run, steps, Date.now() - started)
  }
}

async function saveRun(by: { feature: AiFeature; trigger?: AiTrigger; profileId?: number }, u: Usage, run: RunFacts, steps: RunStep[], ms: number): Promise<void> {
  const profileId = by.profileId ?? null
  const sql = useDb()
  // First only what the limits need, so they keep working whatever happens to the rest.
  try {
    const rows = await sql`INSERT INTO ai_usage (feature, profile_id, model, requests, failed, input_tokens, cached_tokens, output_tokens, cost)
      VALUES (${by.feature}, ${profileId}, ${AGENT_MODEL}, ${u.requests}, ${u.failed}, ${u.inputTokens}, ${u.cachedTokens}, ${u.outputTokens}, ${costOf(AGENT_MODEL, u)})
      RETURNING id`
    run.id = Number(rows[0]!.id)
  } catch (err) {
    await logError({ source: 'ai_usage', code: 'usage_not_saved', message: errorText(err), detail: { feature: by.feature }, profileId })
    return
  }
  const { id } = run
  try {
    const names = await loadProfileNames()
    const { prompts, rows } = storedSteps(steps, (text) => redactNames(text, names))
    const facts = { tools: run.tools ?? [], skills: run.skills ?? [], warnings: run.warnings ?? [] }
    await sql.transaction((tx) => [
      tx`UPDATE ai_usage SET trigger = ${by.trigger ?? 'student'}, session_id = ${run.sessionId ?? null}, prompt_version = ${run.promptVersion?.slice(0, 40) ?? null},
          status = ${run.status}, error = ${run.error ? scrubMessage(run.error) : null}, ms = ${ms}, thought_tokens = ${u.thoughtTokens}, intent = ${run.intent ?? null},
          facts = ${JSON.stringify(facts)}::jsonb
        WHERE id = ${id}`,
      ...prompts.map((p) => tx`INSERT INTO ai_prompts (hash, system, tools) VALUES (${p.hash}, ${p.system}, ${p.tools}::jsonb) ON CONFLICT (hash) DO NOTHING`),
      ...rows.map((r) => tx`INSERT INTO ai_steps (run_id, step, profile_id, prompt_hash, same_as_before, contents, options, answer, error, retries, ms, usage)
        VALUES (${id}, ${r.step}, ${profileId}, ${r.promptHash}, ${r.sameAsBefore}, ${r.contents}::jsonb, ${r.options}::jsonb, ${r.answer}::jsonb,
          ${r.error ? scrubMessage(r.error) : null}, ${r.retries}, ${r.ms}, ${r.usage}::jsonb)`)
    ])
    if (Math.random() < PRUNE_PROBABILITY) {
      await sql.transaction((tx) => [
        tx`DELETE FROM ai_steps WHERE created_at < NOW() - make_interval(days => ${KEEP_STEPS_DAYS})`,
        tx`DELETE FROM ai_prompts p WHERE p.created_at < NOW() - INTERVAL '1 day' AND NOT EXISTS (SELECT 1 FROM ai_steps s WHERE s.prompt_hash = p.hash)`
      ])
    }
  } catch (err) {
    await logError({ source: 'ai_usage', code: 'run_not_saved', message: errorText(err), detail: { feature: by.feature }, profileId })
  }
}

export type RunOutcome = 'accepted' | 'rejected' | 'replaced'

/** What the student did with the proposal of that run. The first answer counts. */
export async function saveOutcome(profileId: number, runId: number, outcome: RunOutcome, detail: Record<string, unknown> | null): Promise<void> {
  await useDb()`UPDATE ai_usage SET outcome = ${outcome}, outcome_detail = ${detail ? JSON.stringify(detail) : null}::jsonb, outcome_at = NOW()
    WHERE id = ${runId} AND profile_id = ${profileId} AND outcome IS NULL`
}

export async function loadLimits(): Promise<AiLimits> {
  const rows = await useDb()`SELECT value FROM app_config WHERE key = ${KEY}`
  return { ...DEFAULT_LIMITS, ...(rows[0]?.value as Partial<AiLimits> | undefined) }
}

export async function saveLimits(limits: AiLimits): Promise<void> {
  await useDb()`INSERT INTO app_config (key, value) VALUES (${KEY}, ${JSON.stringify(limits)}::jsonb)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`
}

/** May this student use the AI now? `overBudget` also stops the things nobody asked for (check-in, daily review). */
export async function checkAiLimits(profileId: number | null): Promise<{ block: AiBlock | null; overBudget: boolean }> {
  try {
    const [limits, rows] = await Promise.all([
      loadLimits(),
      useDb()`
        SELECT COALESCE(SUM(cost), 0)::float8 AS "monthCost",
          COUNT(*) FILTER (WHERE profile_id = ${profileId}::int AND feature <> 'checkin'
            AND created_at >= date_trunc('day', NOW() AT TIME ZONE 'Europe/Amsterdam') AT TIME ZONE 'Europe/Amsterdam')::int AS today,
          COUNT(*) FILTER (WHERE profile_id = ${profileId}::int AND created_at > NOW() - INTERVAL '1 minute')::int AS "lastMinute"
        FROM ai_usage
        WHERE created_at >= date_trunc('month', NOW() AT TIME ZONE 'Europe/Amsterdam') AT TIME ZONE 'Europe/Amsterdam'`
    ])
    const used = rows[0] as { monthCost: number; today: number; lastMinute: number }
    return { block: aiBlock(limits, used), overBudget: used.monthCost >= limits.monthlyBudget }
  } catch (err) {
    await logError({ source: 'ai_usage', code: 'limits_not_checked', message: errorText(err), profileId })
    return { block: null, overBudget: false }
  }
}

/** Per day, feature and student, for this month and at least 30 days. Null when the table is not there yet. */
export async function loadUsageRows(): Promise<UsageRow[] | null> {
  try {
    return (await useDb()`
      SELECT (u.created_at AT TIME ZONE 'Europe/Amsterdam')::date::text AS day, u.feature,
        CASE WHEN u.profile_id IS NULL THEN NULL ELSE COALESCE(p.name, 'Deleted profile ' || u.profile_id) END AS student,
        COUNT(*)::int AS actions, SUM(u.requests)::int AS requests, SUM(u.failed)::int AS failed,
        SUM(u.input_tokens)::float8 AS "inputTokens", SUM(u.cached_tokens)::float8 AS "cachedTokens",
        SUM(u.output_tokens)::float8 AS "outputTokens", SUM(u.cost)::float8 AS cost
      FROM ai_usage u LEFT JOIN student_profile p ON p.id = u.profile_id
      WHERE u.created_at > NOW() - INTERVAL '32 days'
      GROUP BY 1, 2, 3`) as UsageRow[]
  } catch (err) {
    if ((err as { code?: string }).code === '42P01') return null
    throw err
  }
}

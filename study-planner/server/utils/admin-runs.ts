import { useDb } from './db'

// Reads the AI log (ai_usage, ai_steps, ai_prompts) for the admin.

const DAYS = 30
export const RUNS_PAGE = 25

/** One agent over the last 30 days, in total or for one version of its instructions. */
export interface AgentSum {
  runs: number
  failed: number
  requests: number
  tokens: number
  cost: number
  /** Average; null for runs from before the log. */
  ms: number | null
  /** Runs that offered the student something, and what became of it. */
  proposals: number
  accepted: number
  rejected: number
  lastRun: string
}
export type AgentRow = AgentSum & { feature: string }
export type AgentVersionRow = AgentSum & { version: string | null }

/** Grouped by feature and version (a feature's total has `version` null and `total` true). */
export async function loadAgentSums(): Promise<{ agents: AgentRow[]; versions: (AgentVersionRow & { feature: string })[] }> {
  const rows = (await useDb()`
    SELECT feature, prompt_version AS version, GROUPING(prompt_version) = 1 AS total,
      COUNT(*)::int AS runs,
      COUNT(*) FILTER (WHERE status = 'failed' OR (status IS NULL AND failed >= requests))::int AS failed,
      SUM(requests)::int AS requests, SUM(input_tokens + output_tokens)::float8 AS tokens, SUM(cost)::float8 AS cost,
      AVG(ms)::float8 AS ms,
      COUNT(*) FILTER (WHERE intent <> 'chat_only')::int AS proposals,
      COUNT(*) FILTER (WHERE outcome = 'accepted')::int AS accepted,
      COUNT(*) FILTER (WHERE outcome = 'rejected')::int AS rejected,
      MAX(created_at) AS "lastRun"
    FROM ai_usage WHERE created_at > NOW() - make_interval(days => ${DAYS})
    GROUP BY GROUPING SETS ((feature), (feature, prompt_version))
    ORDER BY MAX(created_at) DESC`) as unknown as (AgentVersionRow & { feature: string; total: boolean })[]
  return {
    agents: rows.filter((r) => r.total).map(({ total: _t, version: _v, ...r }) => r),
    versions: rows.filter((r) => !r.total).map(({ total: _t, ...r }) => r)
  }
}

export interface RunRow {
  id: string
  created_at: string
  feature: string
  student: string | null
  trigger: string | null
  status: string | null
  error: string | null
  intent: string | null
  outcome: string | null
  requests: number
  failed: number
  tokens: number
  cost: number
  ms: number | null
  /** What the student asked, while the chat still exists. */
  question: string | null
}

export const RUN_RESULTS = ['failed', 'accepted', 'rejected', 'unanswered'] as const
export type RunResult = (typeof RUN_RESULTS)[number]
export interface RunFilter { feature?: string; profileId?: number; sessionId?: string; result?: RunResult }

/** One more than a page, so the caller knows whether there is a next one. */
export async function loadRuns({ feature, profileId, sessionId, result }: RunFilter, offset: number): Promise<RunRow[]> {
  return (await useDb()`
    SELECT u.id, u.created_at, u.feature, u.trigger, u.status, u.error, u.intent, u.outcome, u.requests, u.failed,
      (u.input_tokens + u.output_tokens)::float8 AS tokens, u.cost::float8 AS cost, u.ms,
      CASE WHEN u.profile_id IS NULL THEN NULL ELSE COALESCE(p.name, 'Deleted profile ' || u.profile_id) END AS student,
      CASE WHEN u.status = 'ok' AND u.trigger = 'student' THEN
        (SELECT LEFT(t.user_text, 120) FROM agent_turns t WHERE t.session_id = u.session_id AND t.created_at <= u.created_at ORDER BY t.turn_index DESC LIMIT 1)
      END AS question
    FROM ai_usage u LEFT JOIN student_profile p ON p.id = u.profile_id
    WHERE (${feature ?? null}::text IS NULL OR u.feature = ${feature ?? null})
      AND (${profileId ?? null}::int IS NULL OR u.profile_id = ${profileId ?? null})
      AND (${sessionId ?? null}::uuid IS NULL OR u.session_id = ${sessionId ?? null})
      AND CASE ${result ?? null}::text
        WHEN 'failed' THEN u.status = 'failed' OR (u.status IS NULL AND u.failed >= u.requests)
        WHEN 'accepted' THEN u.outcome = 'accepted'
        WHEN 'rejected' THEN u.outcome = 'rejected'
        WHEN 'unanswered' THEN u.outcome IS NULL AND u.intent <> 'chat_only'
        ELSE TRUE END
    ORDER BY u.id DESC LIMIT ${RUNS_PAGE + 1} OFFSET ${offset}`) as unknown as RunRow[]
}

export interface RunStepRow {
  step: number
  same_as_before: number
  contents: unknown[]
  options: Record<string, unknown>
  answer: { parts: unknown[]; finishReason?: string } | null
  error: string | null
  retries: number
  ms: number
  usage: { inputTokens?: number; cachedTokens?: number; outputTokens?: number; thoughtTokens?: number } | null
  prompt_hash: string
}

export interface RunDetail {
  run: Omit<RunRow, 'question' | 'tokens'> & {
    model: string
    prompt_version: string | null
    input_tokens: number
    cached_tokens: number
    output_tokens: number
    thought_tokens: number | null
    facts: { tools?: { name: string; ok: boolean }[]; skills?: string[]; warnings?: string[] } | null
    outcome_detail: { id?: string; recommended?: boolean } | null
    outcome_at: string | null
    /** Null when the chat was deleted. */
    session_id: string | null
  }
  steps: RunStepRow[]
  prompts: { hash: string; system: string; tools: unknown }[]
}

export async function loadRun(id: number): Promise<RunDetail | null> {
  const [runs, steps, prompts] = await useDb().transaction((tx) => [
    tx`SELECT u.id, u.created_at, u.feature, u.trigger, u.status, u.error, u.intent, u.outcome, u.outcome_detail, u.outcome_at, u.requests, u.failed,
         u.cost::float8 AS cost, u.ms, u.model, u.prompt_version, u.facts, s.id AS session_id,
         u.input_tokens::float8 AS input_tokens, u.cached_tokens::float8 AS cached_tokens, u.output_tokens::float8 AS output_tokens, u.thought_tokens,
         CASE WHEN u.profile_id IS NULL THEN NULL ELSE COALESCE(p.name, 'Deleted profile ' || u.profile_id) END AS student
       FROM ai_usage u LEFT JOIN student_profile p ON p.id = u.profile_id LEFT JOIN agent_sessions s ON s.id = u.session_id
       WHERE u.id = ${id}`,
    tx`SELECT step, same_as_before, contents, options, answer, error, retries, ms, usage, prompt_hash FROM ai_steps WHERE run_id = ${id} ORDER BY step`,
    tx`SELECT hash, system, tools FROM ai_prompts WHERE hash IN (SELECT prompt_hash FROM ai_steps WHERE run_id = ${id})`
  ])
  return runs![0] ? ({ run: runs![0], steps, prompts } as unknown as RunDetail) : null
}

export interface SentPrompt {
  hash: string
  /** The newest run that used it. */
  run_id: string
  created_at: string
  prompt_version: string | null
  /** The instructions, or for agents that put them in the message: that message. Names are already out. */
  text: string
}

/** The instructions an agent really sent in the last 90 days, newest first. */
export async function loadSentPrompts(feature: string): Promise<SentPrompt[]> {
  return (await useDb()`
    SELECT * FROM (
      SELECT DISTINCT ON (s.prompt_hash) s.prompt_hash AS hash, u.id AS run_id, u.created_at, u.prompt_version,
        CASE WHEN p.system = '' THEN COALESCE(s.contents->0->'parts'->0->>'text', '') ELSE p.system END AS text
      FROM ai_steps s JOIN ai_usage u ON u.id = s.run_id JOIN ai_prompts p ON p.hash = s.prompt_hash
      WHERE u.feature = ${feature} ORDER BY s.prompt_hash, u.id DESC, s.step
    ) latest ORDER BY run_id DESC LIMIT 10`) as unknown as SentPrompt[]
}

/** What went wrong in the last 24 hours. */
export async function countRecentProblems(): Promise<{ failedRuns: number; errors: number }> {
  const rows = await useDb()`
    SELECT (SELECT COUNT(*)::int FROM ai_usage WHERE created_at > NOW() - INTERVAL '1 day' AND (status = 'failed' OR (status IS NULL AND failed >= requests))) AS "failedRuns",
      (SELECT COUNT(*)::int FROM app_errors WHERE created_at > NOW() - INTERVAL '1 day') AS errors`
  return rows[0] as { failedRuns: number; errors: number }
}

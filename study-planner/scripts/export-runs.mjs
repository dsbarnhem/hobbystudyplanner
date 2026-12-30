// Every AI run with its requests and answers, one JSON object per line, to analyse elsewhere. Only reads the database. Usage:
//   npm run agent:export
//   npm run agent:export -- --since 7d --feature chat --out runs.jsonl
//   npm run agent:export -- --facts          (numbers and outcomes only, no text)
import { closeSync, openSync, writeSync } from 'node:fs'
import { neon } from '@neondatabase/serverless'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}
const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const m = /^(\d+)([hd])$/.exec(opt('since') ?? '30d')
if (!m) {
  console.error('--since must look like 24h or 7d')
  process.exit(1)
}
const hours = Number(m[1]) * { h: 1, d: 24 }[m[2]]
const feature = opt('feature') ?? null
const out = opt('out') ?? 'agent-runs.jsonl'
const withText = !args.includes('--facts')
const BATCH = 50

const sql = neon(url)
const file = openSync(out, 'w')
const prompts = new Set()
let after = 0
let count = 0
for (;;) {
  const runs = await sql`
    SELECT * FROM ai_usage
    WHERE id > ${after} AND created_at > NOW() - (${hours}::float8 * INTERVAL '1 hour') AND (${feature}::text IS NULL OR feature = ${feature})
    ORDER BY id LIMIT ${BATCH}`
  if (!runs.length) break
  after = runs.at(-1).id
  const steps = withText ? await sql`SELECT * FROM ai_steps WHERE run_id = ANY(${runs.map((r) => r.id)}) ORDER BY run_id, step` : []
  // Instructions are long and mostly the same: each version comes once, just before the first run that used it.
  const fresh = [...new Set(steps.map((s) => s.prompt_hash))].filter((h) => !prompts.has(h))
  if (fresh.length) {
    for (const p of await sql`SELECT * FROM ai_prompts WHERE hash = ANY(${fresh})`) {
      prompts.add(p.hash)
      writeSync(file, `${JSON.stringify({ type: 'prompt', ...p })}\n`)
    }
  }
  for (const run of runs) {
    const own = steps.filter((s) => s.run_id === run.id).map(({ run_id: _run, profile_id: _profile, ...s }) => s)
    writeSync(file, `${JSON.stringify({ type: 'run', ...run, ...(withText ? { steps: own } : {}) })}\n`)
    count++
  }
}
closeSync(file)
console.log(`${count} runs written to ${out}`)

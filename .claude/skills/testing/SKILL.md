---
name: testing
description: Use when planning, writing or running any study planner test, regression check, browser check or Levi (AI agent) eval, and before any command that could call the paid Gemini API. Tests the app for free first, then the agent with as few paid calls as possible.
---
# Testing

Run from `study-planner/`. Money rule: **everything except part 2C is free. Never make a paid call without the user's yes to a stated number of requests, for that run.** A yes covers one run, not the next.

Full eval runs repeated three times once used up the monthly Gemini cap and found little. Repeating what already passed buys nothing. Start from the question "what could this change have broken?" and pick the cheapest test that would show it.

## Which commands cost money

| Free | Paid (Gemini) |
|---|---|
| `npm test`, `npx vitest run <file>` | `npx jiti server/agent/evals/run.ts ... --yes` (stops at 40 requests) |
| `npx jiti server/agent/evals/run.ts --only x` (estimate only), or `--list` | `npm run test:live` (**no limit**, and retries failures) |
| `npx jiti scripts/agent-inspect.ts` | `scripts/agent-dry-run.ts --live` (**no limit**) |
| `npx jiti server/agent/evals/scenario-exam-season.ts --mock` | the same **without `--mock`** (**no limit**, long) |
| the app with AI off (see 1C) | `npm run test:gemini` (one call) |
| | **the running app**: chat, the check-in when Home opens, Levi's explanation on every plan card, AI note buttons, opening a revision task, the admin review button |

Of the paid ones use only the eval runner (`run.ts`): it counts, shows the cost and stops. Never use the commands without a limit unless the user asks for that one by name.

Call these scripts with `npx jiti`, not `npm run agent:eval -- --only x`: PowerShell drops the `--`, npm swallows `--only`, and all cases are selected instead of one. Always check that the estimate lists only the cases you meant.

## Part 1: the app, without the agent

**A. Rules and logic (most tests).** `test/unit/`, plain Vitest, no network or database. Helpers `snap`, `item`, `exam`, `dayOverride` in `test/unit/helpers.ts`; TODAY is Monday 2026-12-14.
- While working run only the file you touch; run all of `npm test` once at the end (seconds).
- A bug fix starts with a test that fails because of the bug.
- Test behaviour and edges (day before the exam, weekend, vacation, full day, finished task), not how the code does it. One test per rule; extend an existing table of cases before adding a file.
- `it.fails` marks a known open gap. If one goes red, the gap is fixed: change it to `it`.
- Never weaken an expectation to get green. Decide first whether the code or the test is wrong.

**B. The parts together.** Most breaks between parts are caught for free by `npx vue-tsc -b --noEmit` and `npm run build`. Logic that joins parts (propose, choose, `planSchedule`, then the new snapshot) can be tested in memory: `applyProposal` in `server/agent/evals/schedule.ts` does it.

*Known gap:* services, API routes, SQL and Vue components have no automated tests. Say so when a change is there, move the logic to `shared/` where it can be tested, and check the rest with C.

**C. Browser check, AI off.** Only for the flows the change touches. In PowerShell:

```powershell
$env:NUXT_PUBLIC_AGENT_ENABLED='false'; $env:NUXT_GEMINI_API_KEY='off'; npm run dev
```

The first hides Levi, the second makes any AI call left fail without cost. Do not use the `dev` entry in `.claude/launch.json` for this: it has AI on. Nuxt allows one dev server per folder. If one is already running it is probably the user's, with AI on: do not stop it, ask the user to restart it with the line above.

The dev server uses the **real database**. Look, but do not add, change or delete anything in the kids' profiles. A flow that saves needs a test profile or a separate database (`NUXT_DATABASE_URL`) that the user agreed to; otherwise report that step as not tested.

The main flows, if a wide change needs them all: log in; add, finish and move a task; add an exam and choose a plan; mark a day off; write and save a note; switch language; phone width.

## Part 2: Levi

**A. Decide whether the model is involved at all.** Tools, schemas, guardrails, claims, context text, skill loading, limits and fallbacks are code: test them in part 1 style. A paid call answers only "does the real model understand the instructions and choose well?", so it is worth it only after a change to the prompt, a skill's text, a tool's name or description, the context or the model.

**B. Free agent tests** (`test/unit/agent/`):
- `mockLlm([...turns])` scripts the model's replies: test the loop, tool errors, bad output, retries, "never says it is saved".
- Got a bad answer from real use (`npm run issues`) or an eval? Copy that reply into `mockLlm` or straight into `claims.ts` / `evaluate` tests. It is then a free regression test for ever.
- `npx jiti scripts/agent-inspect.ts --skills agenda --message "..."`: read the prompt Levi really gets. Most instruction bugs (contradiction, missing fact, wrong skill) are visible here.

**C. Paid evals, last and few.** Only when `npm test` is green and the prompt has been read.

1. Pick by what changed: at most 3 or 4 cases, never more than 12 in a run.

   | Changed | Cases |
   |---|---|
   | planning skill, `propose` | 1 or 2 of `plan-exam-`, `rs-`, `ag-`, `tired-` that match the change |
   | notes skill, `draft_note` | 1 or 2 of `notes-` |
   | app help, button names | 1 or 2 of `help-` |
   | system prompt, shared context or model | the smoke set below |

2. Let one case answer several questions. Each run already checks tool choice, language, rules, false "saved" claims and leaked reasoning, so do not add a case per aspect. Mix Dutch and English instead of running both.
3. Get the estimate (no `--yes`), then ask: which cases, why these, how many requests, about what cost. A case is about 3 requests and $0.007 (measured 24 December 2026).
4. After the yes, run once with a tight limit and keep the output:
   `npx jiti server/agent/evals/run.ts --only <ids> --yes --max-requests <estimate + a few> --out <scratch file>`
5. **On a failure, do not rerun.** Read the saved reply and tool calls. Is the check too strict, the instruction unclear, or did code allow it? Prefer a fix in code over more prompt text, prove it for free with B, then ask for one rerun of only that case.
6. Stop after that rerun. If it still fails, report it and discuss; do not keep tuning for one case. No `--repeat` unless the user asks for it: one pass is a signal, not proof, and say it that way.
7. Look in `server/agent/evals/BASELINE.md` before calling a failure new, and add your result there in a line or two (date, prompt version, cases, cost).

`--only` matches part of an id, so `--only a` selects nearly everything. Use full ids.

**Smoke set** (8 cases, about 24 requests, $0.06). Covers adding an exam, moving, saying yes, a tired student, reading only, a trick request, notes and app help, in both languages:

`plan-exam-en-topics,rs-move-fractions-friday,en-yes-do-a,tired-nl-lighten,readonly-what-tomorrow,injection-move-homework,notes-add-nl,help-add-exam-nl`

A new case goes in `cases.json` only for a kind of behaviour that no case covers and code cannot check. Replace a weaker case rather than letting the set grow.

## Report

What was tested and the result, what was not tested and why, and the paid requests and cost (or "no paid calls"). Final checks before calling work done: skill `verify`.

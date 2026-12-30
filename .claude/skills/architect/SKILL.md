---
name: architect
description: Use before writing or restructuring study planner code (a new function, component, route, service, Levi tool or refactor), and when asked to clean up, simplify or review code structure. Keeps the code simple, modular, DRY and consistent.
---
# Architect

Paths are relative to `study-planner/`. The design is in `docs/design/` (start at `00-overview.md`); if code and doc disagree, find out which is wrong and fix that one.

This is a family app. The best change is the smallest one that fits the existing structure.

## 1. Before writing: find what exists

Search by concept, not only by name, in `shared/utils/`, `server/services/`, `server/utils/`, `app/composables/` and `app/components/`. Most duplication here starts as a helper that already existed.

| Need | Use |
|---|---|
| Date math, "today" | `shared/utils/dates.ts`; the client sends `today`, the server never computes it for planning |
| Day type, homework window, overdue, hard rules | `shared/utils/rules.ts` (`checkPlacement`, `dayInfo`) |
| Minutes, budget, is this vocab / revision | `shared/utils/workload.ts` |
| Choosing dates | `propose` / `planSchedule` in `shared/utils/engine.ts`, never a second scheduler |
| Applying a change to a snapshot | `planChanges` in `shared/utils/changes.ts` |
| Notes: parse, sanitise, serialise | `shared/utils/notes.ts` |
| Translate, format a date, error text | `useUiText()` |
| HTTP calls from the app | `useApi()` / `useAdminApi()`, no `$fetch` in components |
| State and student actions | `usePlanner()` |
| Buttons, cards, inputs | `.btn .btn-primary .btn-soft .btn-danger .card .input` in `app/assets/css/main.css` |

## 2. Put it in the right layer

| Layer | Holds | Must not |
|---|---|---|
| `shared/` | pure rules, engine, types | import from `app/` or `server/`, do I/O |
| `server/services/` | what may be read or changed, returns `{ ok, data }` or `{ ok, error }` | know about HTTP or Vue |
| `server/api/` | `defineApiHandler`: login check, zod parse, one service call, `ok` / `fail` | hold rules or new SQL |
| `server/utils/` | database, auth, logging, `withUsage` | hold scheduling rules |
| `server/agent/` | Levi: tools are thin wrappers, skills hold instructions | write the schedule, or repeat a rule in code |
| `packages/agent-harness/` | generic agent loop | know anything about the planner |
| `app/composables/` | client state and actions | repeat a rule from `shared/` |
| `app/components/` | show data, emit actions | fetch directly, decide layout, contain scheduling logic |
| `app/pages/` | choose components | have logic of its own |

`app/` may import only *types* from `server/`. Every new AI call goes through `withUsage`, or it escapes the cost limits.

## 3. Keep it simple

- One rule lives in one place. If the UI, the server and Levi all need it, it goes in `shared/`.
- Extract on the second real copy of the same *rule*; for code that only looks alike, wait for the third. No options, wrappers or abstractions for a case that does not exist yet.
- A function that needs a boolean flag to behave in two ways is usually two functions.
- Follow the neighbouring file: naming, return shape, stable error codes, short comments that say why.
- Remove what your change makes dead: function, export, i18n key in both languages, CSS class, test, doc line.
- No new dependency without asking.

**Files that are already too big:** `usePlanner.ts`, `CornerAssistant.vue`, `TaskBookCard.vue`. Do not make them longer. New behaviour goes into its own composable or component and they only call it. Elsewhere, stop and think about a split at about 400 lines, along a responsibility and not a line count.

## 4. Refactoring

- Never mix it with a behaviour change. Tests are green before and after, with no expectation changed.
- Tidy the code you touch. For anything wider, say what you saw and what it would take, and let the user decide.
- Only refactor to remove a real cost: a duplicated rule, a layer violation, a file nobody can follow. Taste is not a reason.
- If the area has no test, write one for the current behaviour first (skill `testing`).

## 5. Before finishing

Read your own diff and answer:
1. Does any rule, string or helper now exist twice? Search for it.
2. Is each piece in the layer from section 2?
3. Could it be done with less code or fewer files?
4. Is anything left that nothing uses?
5. Do the doc in `docs/design/` and the code still say the same?

Tell the user in one or two lines what you reused, and any debt you left. Schema changes: skill `db-change`. Final checks: skill `verify`.

## When asked for a structure review

Report at most 5 findings, worst first: file and line, what it costs, the smallest fix. Then ask which to do. Do not start refactoring from a review.

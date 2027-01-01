# 10 Replacing the app's engine

Status: steps 1 to 6 are done, step 7 (trying it out) has started. The app uses the new engine for students with the switch. On 1 January 2027 the user decided to switch it on for all students, together with easy home, without waiting for the trial weeks. The rules are in [09-engine-rules.md](09-engine-rules.md), the new engine is in `study-planner/shared/utils/planner/`.

## 1. Goal

One engine decides everything: Levi, easy home, the normal home, Calendar, Exams and the admin alert all ask the same functions. Pages only show the answer. At the end the old engine is gone.

## 2. How we keep it safe

- **A switch per student** (`new_engine` in `app_config`, off by default). It works for both home pages, so it is separate from the easy home switch.
- **Both engines exist only during the change.** A student is always completely on one of them. That avoids the old problem, where the page and Levi gave different answers.
- **Only Eren** was switched on until step 7. Since 1 January 2027 all students are.
- **Going back is one click.** Tasks stay in the same tables, so the old engine can continue with the plan. It also has to respect the extra minutes from step 2.
- Every step is its own commit, with green tests, and the app works after each one.

## 3. What replaces what

| Now | Used by | New |
|---|---|---|
| `dayBudgetMinutes` (`workload.ts`) | Almost everything | Calculation 1: room per day with the reserves |
| `slots.ts`, `day-score.ts` | Exams, catch up, Levi | Calculation 4: choose days |
| `exam-plan.ts` (dates) | New exam, new topics | Calculation 4. The task names and the revision task stay |
| `replan.ts` | `propose`, easy home | Calculations 3, 4 and 7 |
| Longer sessions in `engine.ts` (170 or 240) | `propose` | Calculation 5: only the minutes needed, plus the exception days |
| `engine-today.ts` | Easy home, admin alert | Calculations 3, 6 and 7. The way the buttons call it stays |
| `reshuffle.ts` (spreading) | Catch up | Calculation 7. Parking old homework and vocab stays |
| `insights.ts` | Levi, admin report | Urgency level and last safe day |

**What stays:** `propose` and `planSchedule` keep the same input and output, so the screens and Levi's tools don't have to change much. The hard rules in `rules.ts`, saving (`planChanges`, `applySteps`), the vocab tasks and the student's own rules stay too.

## 4. What the trial engine doesn't know yet

| Missing | Solution |
|---|---|
| The app stores a day as normal, 170 or 240 minutes, not "40 minutes extra" | New column `extra_minutes` on `calendar_days`. Days that are already 170 or 240 keep their length |
| "Skip for today" on the homework card is only remembered on that phone or laptop | New column `no_homework` on `calendar_days`, so the room becomes free on every device |
| On which school day homework was given | Work it out with `homeworkOriginDate`, which exists |
| The trial only knows rules like "no Spanish on Wednesday" | Use the app's own rule check per topic and day |
| Rules about how full a day is, such as "max 30 minutes on Wednesday" | Turn a maximum into less room on that day. Check other rules of this kind after planning, and report it when one is broken |
| Minutes per student in the settings | Read them instead of the fixed numbers |
| Dates that Gemini suggests for topics | Not used any more. Gemini still helps with the topic list and the minutes |

## 5. Steps

### Step 1: put the engine in the app, not used yet (done)
- Move the trial engine to `shared/utils/planner/`, split per calculation: room, fit check, placing, extra time, urgency, changes.
- Write one translation from the app's data to the engine's input, with everything from section 4.
- Move the scenarios and tests along. The A/B scripts keep working and use the moved engine.

**Done:** 178 situations give exactly the same plans before and after the move.

| File in `shared/utils/planner/` | Holds |
|---|---|
| `index.ts` | `calculate`: the whole answer |
| `room.ts` | Calculations 1 and 2: room per day, allowed days |
| `fit.ts` | Calculation 3: the fit check |
| `place.ts`, `push.ts` | Calculation 4: choosing days, making room |
| `extra-time.ts` | Calculation 5: longer days and exception days |
| `urgency.ts` | Calculation 6 |
| `changes.ts` | Calculation 7: Not today and + |
| `from-snapshot.ts` | The translation of the app's data, and `brokenRules` |

Tests and scenarios are in `test/unit/planner/`. "No homework today" came with step 2.

### Step 2: database (done)
- Add `extra_minutes` and `no_homework` to `calendar_days`. Both only add something, so the live app keeps working.
- The old engine counts `extra_minutes` too, so switching back is safe.
- "Skip for today" on the homework card saves `no_homework`, so the card is also gone on the student's other devices. Homework that is added later still counts.
- The extra minutes end when a day becomes a rest day or a normal day again. Nothing writes them until step 5.
- The migrates ran on 31 December 2026, `missed_musts` first. All existing data stayed the same.

**Done when:** the migrate has run and Eren's tasks are the same as before.

### Step 3: compare on real plans, without saving (done)
- A script reads Eren's plan, lets both engines plan it and shows them side by side: too full days, extra minutes, mixed days, moved topics.
- The same with the real January 2027 exam season that is already in the tests.

**Done when:** no hard rule is broken, and you have looked at the new plan for the exam season.

**Result (31 December 2026):** run `npx jiti spikes/engine/compare.ts`. The new engine breaks no hard rule. Homework, revision and vocab are counted for every plan.

| | Eren: now | Eren: keep | Eren: from scratch | Season: now | Season: keep | Season: from scratch |
|---|---|---|---|---|---|---|
| Extra minutes | 1000 | 880 | 880 | 250 | 0 | 0 |
| Topic days over 240 minutes | 4 | 0 | 0 | 0 | 0 | 0 |
| Topics on a rest day | 5 | 0 | 0 | 0 | 0 | 0 |
| Days with 2 or more subjects | 7 | 11 | 4 | 2 | 5 | 0 |
| Same subject on the next day | 6 | 5 | 0 | 2 | 2 | 0 |
| Topics moved | | 12 | 43 | | 8 | 52 |

- "Keep" moves only what doesn't fit, as after a normal change. "From scratch" chooses every day again.
- Two or three exams on one day make the day before too long because of the revisions alone (240 to 330 minutes). Both engines have this, and the new one reports it.
- **Decided: plan again once, then keep.** When a student is switched on, everything is planned from scratch once. After that only what doesn't fit moves. "Keep" on an old, full plan mixes up to four subjects on a day.
- "From scratch" makes holidays busier (160 instead of 80 minutes on most days) and school days lighter. That follows from grouping a subject as much as possible. Watch it in the trial week.
- The season is planned from 18 December with a Christmas holiday until 3 January.

### Step 4: easy home and the admin alert (done)
- "Finish today", the suggestions, the minimum, Not today, + and Catch up come from the new engine.
- The missed topics alert uses the same answer.

**How it is built**
- `engine-today.ts` still makes the page's answer. It asks an engine five questions about days (`day-engine.ts`): new days for these topics, another day for this one, the possible days, the most urgent, is today too full. `day-engine-old.ts` and `planner/day.ts` both answer them; `snapshot.newEngine` chooses.
- The switches are in `server/utils/switches.ts` and on the student's page in admin.
- **The saved plan stands.** A day that is already longer than normal stays that long but never gets longer from a button on Home. Longer days are asked on the plan screen (step 5).
- A topic the student put on a rest day by hand stays there.
- "Not today" prefers another subject in its place.
- The tests of easy home and the alert run on both engines.
- Until step 5, Levi and the plan screen still use the old engine, also for a student who is switched on.

### Step 5: everything that asks for a plan (done)
- New exam, new topics, another exam date, sports, a day off and catch up go through the new engine inside `propose`.
- The plan screen shows at most 2 choices: the plan in normal time and, only when that doesn't fit, the plan with longer days. An exception day is always shown as such.
- A waiting plan also becomes out of date when `no_homework` changes: add it to `fingerprint`. The old engine doesn't use it.
- The first plan after switching on is made here too, with the same plan screen.
- Dragging a task by hand still does exactly what the student asks.

How it works:
- `propose` hands the request to `shared/utils/planner/propose.ts` for a student on the new engine. What both engines share is in `plan-options.ts`.
- **Who picks the day:** the engine. A request without a day (catch up, "I didn't finish", a new topic) carries `anyDay` with the wishes (from, until, not on, most per day). A new exam or a new list of topics comes back with `days`, so what is saved is what was shown.
- **What moves:** only what doesn't fit any more. A new exam plans all open topics again, because adding exams one by one scattered the subjects. Today's list stays, and so does a topic on a day the engine would not choose, such as a rest day. A topic dragged to an ordinary day can move: the app doesn't remember who put it there. Missed topics stay as they are until the student wants to catch up. A day that was already too long may stay that long.
- **Longer days** are saved as extra minutes on that day.
- **The first plan** waits behind the "See the plan" bar. `new_engine` holds `true` for the student until the yes, and `"planned"` after it. Turning the switch off and on asks again.
- A new exam never gets a plan with topics left out. When it doesn't fit, not even with longer days, the student is told there is no room.

**Done when:** a test shows that Levi, easy home and the plan screen give the same answer for every scenario. Then the switch goes on for Eren. The test is in `test/unit/planner/propose.test.ts`: 60 made up plans.

### Step 6: Levi and admin (done)
- Levi gets the urgency level, last safe day and minimum as facts, so he can explain and never calculates himself. His skills `agenda` and `app-help` are updated.
- After a no to a longer day, Levi helps choose which topics to leave out.
- Admin shows levels 2 and 3 as a quiet early warning, the exception days of this month, and the exams that don't fit.
- Free tests first. A few paid tests with Levi only after your yes, with the number of requests.

How it works:
- `shared/utils/plan-fit.ts` holds the facts: per exam the urgency level, last safe day and topics without a place, the longer days that would help, and how many topics to leave out without them. Levi's context, the admin and `examInsights` all use it.
- **Leaving out** means the topic is removed from the plan, after the student picked it and said yes. Only parking it would bring it back in "Catch me up" every day. The student can add it again.
- **The button** "No longer days? Choose with Levi" on the plan screen puts Levi's question in the chat. AI only runs when the student answers. Levi's steps are in `leave-out.md` of the skill `agenda`.
- **Until the student says yes** (`server/agent/leave-out.ts`): the app sends the picked topics along with every chat message. Levi then gets the number that still doesn't fit after those picks, earlier picks stay on the card when the student picks more, and "already left out" is rewritten. One card holds 20 changes. With more, the student first says yes to the open card.
- **On easy home**: when more has to be done today than fits, for example after a lost day, the engine says so (`tooMuch` in `easyDay`). The page shows "This is too much for one day, and that's okay" with a button to choose with Levi.
- **On the dashboard** (`AdminFit.vue`), a red block for exams that don't fit stays as long as they don't fit. It has no **Seen** button, and needs no table.

### Step 7: try it out
1. (Done 31 December 2026, with a simulated three weeks.) Eren: the complete check in the browser, on phone and laptop, in English and Dutch.
2. One week with Eren, including busy days, skipped days and extra sports.
3. (Changed 1 January 2027: on for all students at once, as the user asked.) Then one kid, and after a good week the others.

When a student is switched on, the new engine plans all open topics again once (`rebuild`), and the student sees that as a plan to say yes to. Until the yes, the current plan stays. After it, only topics that don't fit any more are moved (`keep`), except when an exam is added (step 5). Homework, finished topics and vocab don't move.

### Step 8: remove the old engine
- Delete the switch, `replan.ts`, `slots.ts`, `day-score.ts`, the old parts of the other files, their tests and texts.
- Move sections 1 to 11 of the rules to `03-scheduling-engine.md`, update docs 01, 02, 04, 06, 07 and 08 and the kid manual, and delete the trial scripts.

**Done when:** a search finds no second place where days are chosen.

## 6. Tests

- **Old tests:** a test about a rule that stays (hard rules, saving, homework days) must pass on both engines. A test about old behaviour, such as at most 2 topics of a subject a day, stays for the old engine and goes away in step 8.
- **Known gaps:** 5 tests describe things the old engine does wrong. Each one is checked again on the new engine.
- **Speed:** a plan takes less than 0.3 seconds on Eren's plan, because it is also calculated when Home opens.
- **Same input, same plan**, always.

## 7. Risks

| Risk | What we do |
|---|---|
| Kids suddenly see fewer topics on school days and more at the weekend | That is the homework reserve working. Tell them before switching on, and Levi can explain it |
| Homework is often shorter than 80 minutes, so school days look too empty | The trial week shows it. The number is a setting per student |
| More "doesn't fit" messages than now | The old engine made the days too long without saying so. Look at the messages together after the trial week |
| Plans move more than now after a change | In the A/B test the new engine moved 47 topics and the old one 20. Watch it with Eren, and count moves in the comparison |
| Two engines at the same time become confusing | Step 8 is part of this plan, not something for later |

## 8. Not in this plan

- Turning easy home on for the kids. That is a separate choice.
- The remaining easy home work that has nothing to do with the engine.

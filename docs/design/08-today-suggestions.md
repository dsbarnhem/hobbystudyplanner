# 08 Today's suggestions

Status: PROPOSAL, not built. Builds on [02-services.md](02-services.md), [03-scheduling-engine.md](03-scheduling-engine.md) and [07-pages.md](07-pages.md).

## 1. Goal

Today's exam topics become a suggestion the student can swap for something they feel like doing. Levi is a buddy: he says yes when the plan can take it, and argues only when the room is really running out.

**Swapping is nearly free, skipping costs room.** The design makes swapping the easy choice.

**Good for kids?** Yes, if it stays at two buttons and one short list. Main risk: "Not today" becomes a habit. So it comes last in the list and always says where the work goes.

## 2. What changes on Home

Same page. Only the exam topics of **today** move out of the checklist into a card above it.

| Part | Change |
|---|---|
| Today's exam topics (`exam_prep`) | New suggestion card |
| Homework, vocab, revision (day before a test) | Stay in the checklist. They have a fixed day, so they are not suggestions |
| Other days, Coming up, adding tasks, Calendar | No change |
| "Catch me up" banner, "I didn't finish everything" | No change |

## 3. Screens

**A. The card.** The engine keeps one subject per day, so this is usually one subject with 1 or 2 topics.

```text
 Levi: Shall we do Maths today?
 ( ) Fractions        ~40 min
 ( ) Percentages      ~40 min
 [ Let's go ]   [ Something else ]
```

- **Let's go** opens the first open topic. The circles tick off as they do now.
- No exam topics today: no card. All done: the usual confetti, and the buttons go away.

**B. Something else** opens in the same card, not in a modal.

```text
 What do you feel like?
 Biology      Cells
 History      The Dutch Republic
 Just one     Only Fractions today
 Not today
 [ Back ]
```

- One row per other subject that has open topics for a coming test. It offers that subject's next topics in study order, up to the minutes that come free (at least 1 topic, at most 2).
- **Just one** shows only when today has 2 or more topics.
- No mood question, no calendar, no minutes to set.

**C. Levi's answer** depends on the check in section 4.

| Level | Plan | Levi says (example) | Buttons |
|---|---|---|---|
| `free` | Saved at once | "Sure! Biology today. Maths moves to Thursday." | Undo |
| `last_chance` | Saved at once | "OK! But Thursday is the last good day for Maths. Deal?" | Undo |
| `must` | Nothing changed yet | "I'd really do Maths today: the test is Friday and 3 topics are left. Start with just one?" | **Start with one**, **I still don't want to**, **Talk to Levi** |

**I still don't want to** is always respected. Levi says what it means ("Then Percentages may not fit before Friday") and the card closes for today. The plan is **not** changed: the topic stays on today and "Catch me up" picks it up tomorrow. If they had picked another subject, its topic is added to today as well.

## 4. The rule: can this wait?

Code only, no AI. One pure function in `shared/utils/`, using the solver that exists (`findOptions` in `replan.ts`).

```text
canWait(snapshot, pick) -> { level: 'free' | 'last_chance' | 'must', moves, lastDay? }
```

1. Put the picked topics on today and hold them there. For "Just one", hold that topic. For "Not today", hold nothing.
2. Block today for all other exam topics and let the solver find new days.
3. The plan **fits** when, compared with the plan as it is now:
   - every topic has a day before its test;
   - no day goes over its study time that was not over already, and no full day gets fuller;
   - no more topics are out of order or on another subject's revision day.
4. It does not fit: **`must`**.
5. It fits: ask again with the next study day blocked too, for the subject being put off. Does not fit: **`last_chance`**. Fits: **`free`**.

Among plans that fit, take the one that moves the fewest topics. Student rules ("no Maths on Fridays") and rest days already count, because the solver respects them.

It looks at the room left, never at how often something was postponed.

**Examples**

| Situation | Pick | Level |
|---|---|---|
| Maths test in 10 days, 3 topics left, several free evenings | Biology | `free` |
| Maths test on Friday, today is Tuesday, 1 topic left, only Wednesday has room | Biology | `last_chance` |
| Maths test on Friday, today is Wednesday, 2 topics left, Thursday is revision | Not today | `must` |

The solver is heavy, so it runs only after a tap, never while Home loads. Measure it on a phone with 5 exams; target under half a second. If it is slower, run it on the server.

## 5. Saving and Undo

- `free` and `last_chance` go through the existing `POST /api/agenda/schedule`: all moves in one transaction, with the hard rules checked again.
- **This bends a current rule.** An engine change now always shows a plan to approve. Here the student's pick is the approval. The plan screen stays for every other engine change.
- **Undo** puts the moved topics back on their old days. It stays on the card until the student leaves Home or changes something else. If the plan changed in the meantime, it says so and does nothing.

## 6. Levi

- **0 AI calls** for the card, the picker, the check and the answers. They are fixed texts in `en.json` and `nl.json`, 4 variants per level, filled with subject, day and test. They also work with the AI off.
- **Talk to Levi** opens the chat. AI runs only when the student sends a message. Hidden when the AI is off.
- Levi must know the card exists: update `ui-context` and his `app-help` and `agenda` skills. Asking in chat keeps working as now, with a plan card.
- Tone: no blame, no guilt, no counting. Dutch as a teenager says it: "Tuurlijk! Vandaag Biologie, Wiskunde gaat naar donderdag."

## 7. Trial

**Switch:** a list of student ids in `app_config` (key `home_suggestions`), set from the student's page in admin and read by `/api/init`. Off by default. The student never sees it. Not in `student.settings`, because the engine reads those.

**Order:** Eren, then one kid for 1 to 2 weeks, then everyone or nobody. Afterwards the losing version is deleted.

**Log:** a small new table `home_choices` with one row per choice: student, day, choice (`go`, `swap`, `one`, `skip`, `refused`, `undo`), level, topics put off, topics picked. Raw facts only.

**It works if** topics are still done before the test, and swaps are clearly more common than skips. Mostly skips: make `last_chance` come a day earlier.

## 8. Edge cases

| Case | Behaviour |
|---|---|
| Only one subject has open topics | The list shows only "Just one" and "Not today" |
| Some of today's topics are done already | Only the open ones are swapped |
| Today holds two subjects | The card shows both; a swap replaces all open exam topics |
| Revision day | The revision stays in the checklist and cannot be swapped |
| Plan changed in another tab | Existing `agenda_changed` message, then reload |
| Saving fails | Nothing moves, friendly error, the list stays open |

## 9. Not in this version

A mood question, "something short" (nearly every topic is 40 minutes, so there is nothing to choose from), pattern tracking, AI-written lines, swapping homework, swapping on other days.

## 10. Build order

1. `canWait` with unit tests for the examples and edge cases above.
2. Switch, `home_choices` table, admin toggle.
3. Card, picker, answers, Undo, texts in both languages.
4. Levi's skills and `ui-context`; update docs 02, 04, 06, 07 and the kid manual.
5. Browser check as Eren, on phone and desktop. All free; paid Levi checks only after asking.

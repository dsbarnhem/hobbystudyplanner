# 08 Easy home

Status: steps 1 to 4 are built; the table of section 8 still has to be migrated. Updated 31 December 2026. Builds on [02-services.md](02-services.md), [03-scheduling-engine.md](03-scheduling-engine.md) and [07-pages.md](07-pages.md).

## 1. Goal

Home shows clearly what has to happen today, and next to that a few suggestions. The student adds any topic they feel like and skips any suggestion they don't. The engine fixes the rest of the plan behind the scenes. Levi is a buddy who steps in only when something no longer fits.

**Four rules**
1. **A must is visible before it is missed.** Homework and topics that can't wait are shown apart, with the reason.
2. **The student says what they want, never which schedule.** No options to compare.
3. **If it fits, just do it.** One line says what moved, with Undo.
4. **If it doesn't fit, it stays on the list.** Levi explains why. A must never disappears by itself, and the admin gets an alert when it is missed.

**Good for kids?** Yes: any topic is two taps away and skipping is one tap. Main risk: always picking the favourite subject. The tiles show days and topics left, and Levi steps in when room runs out.

## 2. What changes on Home

The current Home stays as it is. Easy home is a variant of it behind a hidden switch per student (section 9), with the same tasks and plan.

| Part of the current Home | On easy home |
|---|---|
| "Catch me up" banner | Same place, only for overdue topics that still fit on another day. Saves without the plan screen |
| Today's list | Same tasks, in four groups: homework, today's musts, suggestions, vocab (section 3) |
| ✕ on an exam topic | On a suggestion it becomes **Not today** and the topic moves. A must has no button: there is no other day, so there is nothing to choose. Nothing is deleted. Deleting a topic is done on Exams |
| ✕ on homework | Same: deletes, after asking |
| ✕ on vocab | **Skip** / "Overslaan": vocab is never postponed, the next session comes by itself |
| Coming up, day tiles | Replaced by **Pick something else**. Other days are in Calendar |
| "Homework today?" card, "+ Add" | Same |
| "I didn't finish everything" | Same place. Saves without the plan screen |

## 3. Screen

Laptop: today's list on the left, "Pick something else" on the right, where Coming up is now. Phone: below the list.

```text
 First, your homework                     Pick something else
 ( ) English: page 42            [✕]      [ Maths    in 3 days   2 topics left ]
 --------------------------------         [ Biology  in 9 days   4 topics left ]
 We should finish these today, so                 Cells            Next up   +
 you're ready for your exam                   Photosynthesis             +
 ( ) Percentages   Maths                      Food chains                +
     Exam: Friday                         [ History  in 14 days  2 topics left ]
 --------------------------------         [ Show all ]
 Let's do these today
 Finish at least 1 exam topic today. You choose!
 ( ) Cells         Biology  [Not today]
 ( ) Romans        History  [Not today]
 --------------------------------
 Let's do 10 minutes of vocab: French
 ( ) French words                [Skip]

 [ I didn't finish everything ]
```

**Today's list, four groups in this order.** An empty group is not shown.

| Group | Title (en / nl) | What is in it |
|---|---|---|
| Homework | "First, your homework" / "Eerst je huiswerk" | All homework of today |
| Musts | "We should finish these today, so you're ready for your exam" / "Laten we deze vandaag echt afmaken, dan ben je klaar voor je toets" | Exam topics that fit on no other day (section 5), the revision on the day before a test, and **musts from earlier days that are not done yet, first in the group** |
| Suggestions | "Let's do these today" / "Zullen we dit vandaag doen?" | All other exam topics of today, the least flexible first. When they can't all be skipped, one line says how many to finish. Missed topics are not counted: they have "Catch me up" |
| Vocab | "Let's do 10 minutes of vocab: French" / "Even 10 minuten woordjes leren: Frans" | The daily vocab. Never counted with the exam topics |

- The titles never change, and every message is one or two short sentences: kids read it at a glance.
- **Every must shows its reason** in a few words. Never only a colour or icon, and never the words "must" or "can wait".
- A must from an earlier day says "Still open from Wednesday". It stays every day until it is done or the test is over. No blame.
- A suggestion that becomes a must tomorrow says so: "Tomorrow is the last day for this". No nasty surprises.
- **Not today** and **Skip** are text buttons, never an icon alone.
- Circles tick off as they do now. Tapping a topic opens it. Topics added with **+** go to the suggestions.
- Nothing for a test today: "Nothing for a test today. Want to get ahead?"

**Pick something else**
- One tile per upcoming test, nearest first. Three visible, **Show all** for the rest.
- Tapping a tile opens its topics in place, never in a modal.
- Every open topic is listed in study order. "Next up" is a hint, not a limit. Topics already on today show a tick.
- The whole topic row is the button, at least 44 px high.

## 4. What each action does

| Action | Engine | Student sees |
|---|---|---|
| **+** on a topic | Moves it to today. When it came from a later day, everything after today is planned again (new engine, see below) | "Nice, Cells is on today! The rest of your plan is updated." + Undo |
| **Not today** (suggestion) | Finds another day and shuffles other topics only if needed (section 5) | One of the four answers below |
| **Skip** (vocab) | Parked for today; the next session comes by itself | "OK! No vocab today." + Undo |
| **I didn't finish everything** | Same check, for all open topics of today. What fits moves, what doesn't stays on the list | Same answers |
| **Catch me up** | Same check, for all overdue topics. What fits moves, what doesn't stays on the list | Same answers |

- **Getting ahead is the mirror of "I didn't finish everything"** (`replanAhead` in `planner/ahead.ts`). Picking a topic of a later day, or ticking one off early anywhere, leaves a gap, so the days after today are planned again without a plan screen. Today and topics put somewhere by hand stay. Extra minutes of later days are chosen again. Nobody is asked, so the new plan is only used when every topic keeps a day and there is no more extra time or exception days in total than before; otherwise only the picked topic moves. Extra time that is not needed any more stays available, so a picked topic that isn't done can go back to a later day. Undo, or unticking, also puts the plan back as long as nothing else changed.
- `+` never removes anything from today. If today goes over its study time, Levi says so once ("That's about 2 hours, OK?") and doesn't block it.
- Homework that can't move keeps its message: mark it done or remove it.

**The four answers**

| Level | What happened | Example | Saved? |
|---|---|---|---|
| `fits` | Only this subject moves | "Maths moves to Thursday." | Yes, Undo |
| `fits_others` | Topics of another test move too | "Maths moves to Thursday, and one History topic to Saturday. Both still fit." | Yes, Undo |
| `last_chance` | It fits, but that was the last spare day | "OK! But Thursday is the last good day for Maths." | Yes, Undo |
| `no_room` | A topic of this test or another no longer fits | Levi explains (section 6) | What doesn't fit stays where it is |

## 5. One engine decides

**The page has no rules of its own.** Levi, easy home and the admin alert all get their answer from the engine in `shared/utils/`, so they can never disagree. `/api/init` sends `todayPlan`; a button calls `POST /api/home/action`, where the engine decides and the moves are saved. The page only puts the answer into words.

| Question | Function | Answer |
|---|---|---|
| What does today need? | `planToday` (`engine-today.ts`) | `musts`, `atLeast`, `flexibility` per topic, `lastTomorrow` |
| Not this one today? | `putOff` (`engine-today.ts`) | level, moves, what stays, full days |
| What does this button do? | `decideHome` (`engine-today.ts`) | the places to save |
| Levi's and Calendar's requests | `propose` (`engine.ts`) | up to 3 options |

**Two engines, for now.** A student with the `new_engine` switch gets these answers from the new planner ([10](10-engine-replacement.md), steps 4 and 5). The rest of this section describes the old engine.

**The search is shared.** `findRoom` (`replan.ts`) puts a topic on another day, pushes at most 3 others along and never makes a day worse. `putOff` uses it, and `propose` offers its plan as one of the options. When `findRoom` finds nothing for one topic, `putOff` asks `propose` the way Levi does, which also tries bigger changes. A plan with a warning (something left out, a longer or too full day) doesn't count.

**A plan fits when**, compared with the plan as it is now, every topic has a day before its test, no day goes over its study time that was not over already, and no more topics are out of order or on another subject's revision day. Student rules and rest days count.

**A must is a topic that, by itself, fits on no other day**, even when all the others are done today. Also: the revision on its day, and a missed topic that fits nowhere before its test. If each topic can move but not all of them together, none is a must; `atLeast` says how many have to be done and the student chooses.

**Flexibility.** Per topic: on how many other days it still fits without moving anything else. 0 is a must; 1 also when others have to make room. The least flexible come first in the list. Every option of `propose` gets `impact.tightTopics`, the number of topics without a spare day: between equally good plans with equally many moves, the most flexible one wins. Students never see a number.

| Situation | Not today on | Level |
|---|---|---|
| Maths test in 10 days, several free evenings | Maths | `fits` |
| Only free evening holds a History topic that can move to Saturday | Maths | `fits_others` |
| Maths test on Friday, today is Tuesday, 1 topic left, only Wednesday has room | Maths | `last_chance` |
| Maths test on Friday, today is Wednesday, Thursday is revision | Maths | it is a must, so there is no button |

**Speed.** On a laptop `planToday` takes about 0.9 seconds on an extreme day (16 topics, 10 tests), and a tap about 15 ms of searching. It runs on the server, so a slow phone doesn't matter.

## 6. When Levi steps in

When something doesn't fit after "Catch me up" or "I didn't finish everything". He speaks in the card on the page, not in a chat that pops open: what is wrong, why, and a small first step.

> "Percentages only fits today. Your exam: Friday. Shall we start with 10 minutes?"
>
> **[OK, I'll try]**  [Talk to Levi]

| Button | What happens |
|---|---|
| **OK, I'll try** | Opens the topic |
| **Talk to Levi** | Opens the chat. Levi already knows the topic, test and full days. Hidden when the AI is off |

- **The topic stays on the list either way.** There is no "leave it out". Removing a topic is only possible on Exams, as now.
- One short line says that the parent can see missed topics, so they can help. No secret reporting.
- **The explanation costs 0 AI calls.** Code fills a fixed text with the facts from `putOff`, so it is always correct. AI runs only when the student sends a message in the chat.
- If several topics don't fit, Levi names the test and the number, and suggests the one that comes first.
- All fixed texts are in `en.json` and `nl.json`, 4 variants per level. No blame, no guilt, no counting. Dutch as a teenager says it: "Tuurlijk! Wiskunde gaat naar donderdag."
- Levi must know which Home the student sees: update `ui-context` and his `app-help` and `agenda` skills. When he wants to show another day, he sends the student to Calendar.

## 7. When we ask the student

| Situation | What we ask |
|---|---|
| Unfinished homework that can't move | Done, or remove it? |
| Deleting a test or task | Are you sure? |
| Levi changes the plan from chat | One "Yes, do this", as now, because the AI may have misunderstood |

Everything else on easy home saves by itself.

**Calendar and Exams keep the plan screen during the trial.** If the kids never miss the options, a later step makes those silent too. A new or earlier test that doesn't fit would then ask "Which topics can you skip?".

**This bends a current rule.** An engine change now always shows a plan to approve. On easy home the student's tap is the approval.

**Saving:** all moves go through `POST /api/home/action` in one transaction, with the rules checked again by `planSchedule`. **Undo** uses `POST /api/agenda/schedule` and puts every topic back on its old day. It stays until the student leaves Home or changes something else. An overdue topic can't go back to a past day, so after "Catch me up" Undo is not offered.

## 8. Alert to the admin

**Every missed must gives the admin an alert.** The goal is to help: does the student need support, or did our planning go wrong?

**What is a missed must** (`missedMusts` in `shared/utils/missed-musts.ts`): an exam topic from the last 7 days, not done, that was shown as a must on its day, or fits on no day any more (today included), or whose test is today or over; or a revision whose day has passed without being done. A suggestion of yesterday that is a must today is not missed yet. Skipped suggestions that still fit are not reported. Homework is not either; it shows under Overdue.

**How it works**
1. The first request of a new day, from a student or the admin, looks for new missed musts of all students. This is how the other daily jobs work (`server/utils/daily.ts`), so no scheduled job is needed. The day starts at 4:00, so someone studying after midnight has not missed anything. If the check fails it gives the day back and is tried again.
2. Each one is saved once in a new table `missed_musts`: student, topic, test, day it was due, the facts below, when the admin saw it. So it is kept even if the student finishes the topic later that day.

**On the admin dashboard:** a red alert at the top of Students, the first page after logging in, and the number on the tab. It names the student, topic, test and day. It stays until the admin presses **Seen**, also when the topic is done later or the test is over. No email or phone messages: the admin logs in every day.

**Why did it happen?** The alert shows the facts and the likely reason. Code decides, no AI. More than one can apply.

| Likely reason | Facts it is based on |
|---|---|
| **Our planning** | The day held more work than its study time, there were 3 or more musts on one day, or the plan put the topic on its last possible day without the student moving it |
| **Too little time** | The topic was added 3 days or less before the test |
| **Student put it off** | "Not today" or "I didn't finish everything" on this topic earlier, with dates |
| **App not opened** | It was a must but was never shown that day. Only for students with easy home |
| **Not clear** | None of these. Best to ask the student |

The alert also shows how much of that day's other work was done. "Our planning" is the one to fix in the engine: each case becomes a unit test.

## 9. Trial

**Switch:** the student ids in `app_config` (key `easy_home`, `{"18": true}`), set from the student's page in admin and read by `/api/init`. Off by default. The student never sees it. Not in `student.settings`, because the engine reads those.

**Order:** Eren, then one kid for 1 to 2 weeks, then everyone or nobody. Afterwards the losing version is deleted.

**Log:** a small new table `home_choices` with one row per action: student, day, action (`must_shown`, `add`, `not_today`, `not_finished`, `catch_up`, `undo`), level, topics with their name and date at that moment. A must is written once a day, so a choice on a must can be recognised. Saved with `POST /api/home/choices`. Raw facts only.

**It works if** topics are still done before the test and the kid keeps using it. Every missed must is looked at. Often "our planning": fix the engine before more kids get easy home.

## 10. Edge cases

| Case | Behaviour |
|---|---|
| No tests yet | No tiles; the existing way to add a test instead |
| A test without topics | Tile says "No topics yet" and opens that test on Exams |
| All topics of a test done | Tile says "All done" |
| Overdue topic that still fits | In the list like any other; **+** puts it on today |
| Missed must, test is over | Gone from the student's list, the alert stays in admin |
| Missed must fits again, because other work was removed | Becomes a normal overdue topic for "Catch me up" |
| Missed revision on the day of the test | Stays on the list that day |
| Revision day | The revision is a must. It never moves to another day |
| Everything today is a must | Only homework, the musts and vocab show, plus "Pick something else" |
| Friday homework | Stays under Homework, with "You have until Sunday" |
| Rest day | No recommendation; the tiles still work if the student wants to |
| Plan changed in another tab | Existing `agenda_changed` message, then reload |
| Saving fails | Nothing moves, friendly error, the list stays as it was |

## 11. Not in this version

A mood question, "something short" (nearly every topic is 40 minutes), pattern tracking, AI-written lines, moving homework, changing other days from Home, email or phone messages to the admin.

## 12. Build order

1. `putOff` and the musts, with unit tests for the examples and edge cases above.
2. Switch, `home_choices` table, admin toggle.
3. (Built: `EasyHome.vue`, `EasyTopicPicker.vue`, `useEasyHome.ts`, `shared/utils/easy-home.ts`. Topics have no edit or delete button here; that is on Exams.) Easy home: the three groups, tiles, **+**, **Not today**, answers, Levi's card, Undo, texts in both languages. Reuse the current Home for the rest.
4. (Built: `server/utils/missed-musts.ts`, `AdminMissed.vue`.) `missed_musts`, the daily check and the alert on the admin dashboard. **Before any kid gets easy home.**
5. Levi's skills and `ui-context`; update docs 02, 04, 05, 06, 07 and the kid manual.
6. Browser check as Eren, on phone and laptop. All free; paid Levi checks only after asking.

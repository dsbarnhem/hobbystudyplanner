# 08 Easy home

Status: DESIGN. Built so far: the rule in section 5 (step 1), and the switch and choice log in section 9 (step 2). No student screen uses them yet. Updated 30 December 2026. Builds on [02-services.md](02-services.md), [03-scheduling-engine.md](03-scheduling-engine.md) and [07-pages.md](07-pages.md).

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
| Today's list | Same tasks, in three groups: homework, today's musts, suggestions (section 3) |
| ✕ on an exam topic | On a suggestion it becomes **Not today** and the topic moves. On a must it becomes **I can't do this today** and the topic stays. Nothing is deleted. Deleting a topic is done on Exams |
| ✕ on homework and vocab | Same: deletes, after asking |
| Coming up, day tiles | Replaced by **Pick something else**. Other days are in Calendar |
| "Homework today?" card, "+ Add" | Same |
| "I didn't finish everything" | Same place. Saves without the plan screen |

## 3. Screen

Laptop: today's list on the left, "Pick something else" on the right, where Coming up is now. Phone: below the list.

```text
 Homework                                 Pick something else
 ( ) English: page 42            [✕]      [ Maths    in 3 days   2 topics left ]
                                          [ Biology  in 9 days   4 topics left ]
 Today's the day for this                     Cells            Next up   +
 ( ) Percentages   Maths                      Photosynthesis             +
     Test on Friday, no other day left        Food chains                +
     I can't do this today                [ History  in 14 days  2 topics left ]
                                          [ Show all ]
 Let's do these today too
 ( ) Cells         Biology  [Not today]
 ( ) French words  Vocab         [✕]

 [ I didn't finish everything ]
```

**Today's list, three groups in this order.** An empty group is not shown.

| Group | Title (en / nl) | What is in it |
|---|---|---|
| Homework | "Homework" / "Huiswerk" | All homework of today |
| Musts | "Today's the day for this" / "Vandaag is de dag" | Exam topics that fit on no other day (section 5), the revision on the day before a test, and **musts from earlier days that are not done yet, first in the group** |
| Suggestions | "Let's do these today too" / "Zullen we dit ook doen?" | All other exam topics of today, and vocab |

- Without homework and musts, the suggestions title is "Shall we do these today?" / "Zullen we dit vandaag doen?".
- **Every must shows its reason** in a few words. Never only a colour or icon, and never the words "must" or "can wait".
- A must from an earlier day says "Still open from Wednesday". It stays every day until it is done or the test is over. No blame.
- A suggestion that becomes a must tomorrow says so: "Tomorrow is the last day for this". No nasty surprises.
- **Not today** and **I can't do this today** are text buttons, never an icon alone. The second is small and quiet.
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
| **+** on a topic | Moves it to today. This only frees room on other days, so nothing else has to move | "Nice, Cells is on today!" + Undo |
| **Not today** (suggestion) | Finds another day and shuffles other topics only if needed (section 5) | One of the four answers below |
| **I can't do this today** (must) | Nothing moves | Levi steps in (section 6) |
| **I didn't finish everything** | Same check, for all open topics of today. What fits moves, what doesn't stays on the list | Same answers |
| **Catch me up** | Same check, for all overdue topics. What fits moves, what doesn't stays on the list | Same answers |

- `+` never removes anything from today. If today goes over its study time, Levi says so once ("That's about 2 hours, OK?") and doesn't block it.
- Homework that can't move keeps its message: mark it done or remove it.

**The four answers**

| Level | What happened | Example | Saved? |
|---|---|---|---|
| `fits` | Only this subject moves | "Maths moves to Thursday." | Yes, Undo |
| `fits_others` | Topics of another test move too | "Maths moves to Thursday, and one History topic to Saturday. Both still fit." | Yes, Undo |
| `last_chance` | It fits, but that was the last spare day | "OK! But Thursday is the last good day for Maths." | Yes, Undo |
| `no_room` | A topic of this test or another no longer fits | Levi explains (section 6) | What doesn't fit stays where it is |

## 5. The rule: does it still fit?

Code only, no AI. `putOff` and `mustsToday` in `shared/utils/put-off.ts`. New days come from `findRoom` in `replan.ts`, next to the solver and with the same days, rules and costs. The solver itself (`findOptions`) always returns its best plan, also a worse one, and called topics a must while there was still room. `findRoom` puts the topic on a day and pushes at most 3 others along, or says there is no way.

```text
putOff(snapshot, topicIds) -> { level, moves, stays, lastDay, fullDays }
mustsToday(snapshot)       -> topic ids, most urgent first
```

1. Hold everything else that is on today. Block today for all other exam topics, so nothing lands on today by surprise.
2. Let the solver find new days for the topics put off.
3. The plan **fits** when, compared with the plan as it is now:
   - every topic has a day before its test;
   - no day goes over its study time that was not over already, and no full day gets fuller;
   - no more topics are out of order or on another subject's revision day. A topic the student added to today themselves does not count: any order is fine.
4. Does not fit: **`no_room`**, with the topics that stay and the days that are too full.
5. Fits: would it be a must on its new day? Then **`last_chance`**, with that day (also when another subject moved). Otherwise **`fits`** or **`fits_others`**.

Among plans that fit, take the one that moves the fewest topics, so the week feels stable. Student rules and rest days already count, because the solver respects them. It looks at the room left, never at how often something was postponed.

| Situation | Not today on | Level |
|---|---|---|
| Maths test in 10 days, several free evenings | Maths | `fits` |
| Only free evening holds a History topic that can move to Saturday | Maths | `fits_others` |
| Maths test on Friday, today is Tuesday, 1 topic left, only Wednesday has room | Maths | `last_chance` |
| Maths test on Friday, today is Wednesday, Thursday is revision | Maths | `no_room` |

**Which topics are musts?** The same rule, asked when Home opens and again after every change:
1. Put off all of today's open exam topics together. It fits: no musts.
2. It doesn't fit: put them off one by one, the last in study order first, keeping the earlier ones that already moved away. Each topic that no longer fits is a must. So if one of two topics has to be done, only the first is marked.
3. The revision is always a must on its day.
4. An overdue topic that fits on no day before its test is still a must. It keeps its old date, so we can see when it was due, but its minutes count as work for today.

Musts must stay rare, or the word loses its meaning. When a student has musts on 3 of the last 5 study days, the plan is too full: Levi says that instead and offers to look at it together.

**Speed.** In the browser on a laptop: a tap takes about 0.2 seconds on a normal day, saving included, and about 1.5 seconds on an extreme one (16 topics today, 10 tests). The page gives the search the plain plan data (`toRaw`): through Vue's tracking it was about ten times slower. Not measured on a real phone yet. If it is too slow there, run it on the server as part of `/api/init`.

**Accuracy.** Compared with trying every possible plan for 800 random, very full weeks: it never said something fits when it didn't. With topics of 40 minutes it never called a must too early; with uneven lengths in 12 of 400 weeks, when two topics had to leave the same day.

## 6. When Levi steps in

After **I can't do this today**, and when something doesn't fit after "Catch me up" or "I didn't finish everything". He speaks in the card on the page, not in a chat that pops open: what is wrong, why, and a small first step.

> "I get it. But Percentages won't fit before Friday's test: Thursday is already full with History. Shall we just start and see how far you get? I'll keep it on your list."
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

**Saving:** all moves go through the existing `POST /api/agenda/schedule` in one transaction, with the hard rules checked again. **Undo** puts every topic back on its old day. It stays until the student leaves Home or changes something else. An overdue topic can't go back to a past day, so after "Catch me up" Undo is not offered.

## 8. Alert to the admin

**Every missed must gives the admin an alert.** The goal is to help: does the student need support, or did our planning go wrong?

**What is a missed must:** an exam topic from an earlier day, not done, that fits on no day before its test; or a revision whose day has passed without being done. Skipped suggestions that still fit are not reported. Homework is not either; it shows under Overdue.

**How it works**
1. The first request of a new day, from a student or the admin, looks for new missed musts of all students. This is how the other daily jobs work (`server/utils/daily.ts`), so no scheduled job is needed.
2. Each one is saved once in a new table `missed_musts`: student, topic, test, day it was due, the facts below, when the admin saw it. So it is kept even if the student finishes the topic later that day.

**On the admin dashboard:** a red alert at the top of Students, the first page after logging in, and the number on the tab. It names the student, topic, test and day. It stays until the admin presses **Seen**, also when the topic is done later or the test is over. No email or phone messages: the admin logs in every day.

**Why did it happen?** The alert shows the facts and the likely reason. Code decides, no AI. More than one can apply.

| Likely reason | Facts it is based on |
|---|---|
| **Our planning** | The day held more work than its study time, there were several musts on one day, or the plan put the topic on its last possible day without the student moving it |
| **Too little time** | The test or topic was added when there was hardly any room left |
| **Student put it off** | "Not today" or "I didn't finish everything" on this topic earlier, with dates |
| **Student couldn't** | Pressed "I can't do this today" |
| **App not opened** | No must was shown that day |
| **Not clear** | None of these. Best to ask the student |

The alert also shows how much of that day's other work was done. "Our planning" is the one to fix in the engine: each case becomes a unit test.

## 9. Trial

**Switch:** the student ids in `app_config` (key `easy_home`, `{"18": true}`), set from the student's page in admin and read by `/api/init`. Off by default. The student never sees it. Not in `student.settings`, because the engine reads those.

**Order:** Eren, then one kid for 1 to 2 weeks, then everyone or nobody. Afterwards the losing version is deleted.

**Log:** a small new table `home_choices` with one row per action: student, day, action (`must_shown`, `add`, `not_today`, `not_finished`, `catch_up`, `cant_today`, `undo`), level, topics with their name and date at that moment. A must is written once a day, so a choice on a must can be recognised. Saved with `POST /api/home/choices`. Raw facts only.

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
| Everything today is a must | Only the first two groups show, plus "Pick something else". Levi mentions once that it is a full day |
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
4. `missed_musts`, the daily check and the alert on the admin dashboard. **Before any kid gets easy home.**
5. Levi's skills and `ui-context`; update docs 02, 04, 05, 06, 07 and the kid manual.
6. Browser check as Eren, on phone and laptop. All free; paid Levi checks only after asking.

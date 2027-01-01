# 09 Engine rules in plain English

Status: in use for students with the `new_engine` switch, for now only Eren. Updated 1 January 2027. This is what the engine decides, in words. The technical side is in [03-scheduling-engine.md](03-scheduling-engine.md).

**One engine.** Levi, every page and the admin alert ask the same engine and get the same answer. A page only shows it.

**In code:** all calculations are in `study-planner/shared/utils/planner/`. The app uses it for students with the switch ([10-engine-replacement.md](10-engine-replacement.md)). Section 14 says how to run it without the app.

**Two different answers.** The engine works out what *has* to be done today, and what is *planned* for today. Planned work is never shown as if it has to be done.

Marks: **[now]** works like this in both engines, **[built]** and **[new]** only in the new engine.

## 1. The four activities

| Activity | Time | When | Who creates the task | Room reserved |
|---|---|---|---|---|
| Homework | 80 min | From the day it is given up to the day before the next school day | **Only the student**, when they receive it [now] | One block per school day, also without a task. Friday's once for Friday to Sunday [new] |
| Exam prep | 40 min per topic | Before the exam, in study order | With the exam [now] | By the topics themselves [now] |
| Revision | 80 min per exam | Always the day before the exam | The app, in advance [now] | Always, also if the task is missing [new] |
| Vocab | 10 min | Every study day, one language per day | The app, in advance [now] | Every study day, also beyond the days that have a task yet [new] |

## 2. Room for exam topics on a day

**Room for topics = study time − sports and other activities − homework − revision − vocab.** Divide by 40 and round down.

Homework, revision and vocab minutes are always left out first. Exam topics only get what remains.

| Day | Study time [now] |
|---|---|
| School day | 130 min |
| Weekend or vacation | 170 min |
| Day before an exam | 170 min |
| Rest day | 0 |

### Exam slots per day type

One slot is one topic of 40 minutes.

| Day type | Study time | Homework | Revision | Vocab | Left | Slots |
|---|---|---|---|---|---|---|
| School day, Monday to Thursday | 130 | 80 | – | 10 | 40 | **1** |
| Friday with the homework | 130 | 80 | – | 10 | 40 | **1** |
| Friday, homework done in the weekend | 130 | – | – | 10 | 120 | **3** |
| School day before an exam | 170 | 80 | 80 | 10 | 0 | **0** |
| Weekend day | 170 | – | – | 10 | 160 | **4** |
| Weekend day with the homework | 170 | 80 | – | 10 | 80 | **2** |
| Weekend day before an exam | 170 | – | 80 | 10 | 80 | **2**, only for that exam |
| Vacation day | 170 | – | – | 10 | 160 | **4** |
| Vacation day with the homework (one per vacation) | 170 | 80 | – | 10 | 80 | **2** |
| Vacation day before an exam | 170 | – | 80 | 10 | 80 | **2**, only for that exam |
| Rest day | 0 | – | – | – | 0 | **0** |

- **One homework per school day, so 5 in a normal week, never 7.** Monday to Thursday each have their own. Friday's is done once, on Friday, Saturday or Sunday:

| Friday's homework is done on | Fri | Sat | Sun | Slots together |
|---|---|---|---|---|
| Friday | 1 | 4 | 4 | **9** |
| Saturday | 3 | 2 | 4 | **9** |
| Sunday | 3 | 4 | 2 | **9** |

  The total is the same without sports or an exam, so the engine picks the day that suits the plan best. A normal week has 4 + 9 = **13 slots**.
- **Sports come off first.** 60 minutes of sports on a school day leaves no slot (40 − 60). On a free weekend day it leaves 100 minutes, so 2 slots.
- **Round down per day.** Minutes left over on two days don't make a slot together.
- **A topic that isn't 40 minutes** uses its real minutes, all on one day.

### Slots until an exam

**Add up the slots of every day from today up to the day before the exam.** Leave out the revision days of other subjects.

Example: today is Monday, the exam is on Wednesday next week, no sports.

| Mon | Tue | Wed | Thu | Fri to Sun | Mon | Tue (revision) | Total |
|---|---|---|---|---|---|---|---|
| 1 | 1 | 1 | 1 | 9 | 1 | 0 | **14** |

Other exams use the same slots. So 14 is what there is for all topics that have to be finished before that Wednesday, not for this exam alone.

This is the most a day can hold, not what the engine aims for.

## 3. Reserved room [new]

The room is kept free also when there is no task yet.

1. **A task takes the place of its reserve.** They are never counted twice.
2. **Homework:** one block of 80 minutes per school day, for all homework of that day together. Several small tasks share that block.
   - The reserve is never shown as a task. Kids only see homework they added.
   - "No homework today" gives the room back.
   - Friday's homework is reserved once, on Friday, Saturday or Sunday. When the student adds it or ticks it off, the reserve on the other two days is gone.
   - A vacation has one reserve of 80 minutes in total.
3. **Revision:** 80 minutes on the day before each exam. Two exams on one day means two times 80.
4. **Vocab:** 10 minutes. When the student skips it, the room is free again. It never moves to another day.
5. **Finished work still counts for today.** The time has been used, so finishing homework doesn't add topics to the same day.

## 4. On which days a topic is allowed

1. Not in the past, and before its exam. [now]
2. Not on a rest day. [now]
3. Not on the revision day of another subject. [now a strong wish; making it strict is new]
4. Not on a day the student's own rules forbid, such as "no Spanish on Wednesday". [now]
5. The day has room for it, as in section 2. [now; with all reserves is new]

## 5. What has to be done today [new]

### Which topics can only be done today?

A topic with **no allowed day after today**. Also the revision, when the exam is tomorrow.

### How many topics must be finished today, at least?

1. Try to give every open topic an allowed day **after** today.
2. It works: the minimum is 0.
3. It doesn't: try again with 1 topic today, then 2, up to what today can hold.
4. The first number that works is the minimum. The "only today" topics are part of it.

The student chooses which topics. The topics with the highest urgency level come first in the list. A topic that doesn't help may still be chosen, but then the needed ones stay on the list too.

| Situation | The student sees |
|---|---|
| Topics that can only be done today | "We should finish these today, so you're ready for your exam" |
| Minimum is 2 | "Finish 2 exam topics today. You choose which!" |
| Minimum is 0 | "Let's do these today", with **Not today** |

## 6. How topics are spread

1. **Who goes first:** the topic with the fewest allowed days, then the nearest exam, then study order. [new]
2. **As few different subjects per day as possible,** so topics of one subject are grouped. The engine looks for a day in this order: [new]
   1. A day that already has only this subject. There is no maximum: all its topics may be on one day, as long as they fit
   2. An empty day
   3. A day that gets 2 subjects
   4. A day that gets 3 subjects
   5. A 4th subject only when a topic would otherwise get no place. This goes before a longer day
3. **Not the same subject two days in a row** when it can be avoided, because that gets boring. Subjects take turns. It is a wish: just before an exam there may be no other way. [new]
   - **Between equal days:** the day that stays the least full.
4. **Longer days come last,** with as little extra time as possible. See section 8. [new]
5. Study order: 1.1 before 1.2. It is the order in which the student typed the topics, and they are saved in that order. A strong wish, and the student may break it by choosing a topic. [now]
6. If the search runs out of steps, the engine keeps the best plan it has. It never says "it doesn't fit" because of that. [new]

## 7. When something changes

**Ticking something off moves nothing.** A new exam plans everything again (see calculation 7), because fitting exams in one by one scattered the subjects. For everything else, the engine moves as few topics as possible, so the plan feels stable. [new]

When the student says **Not today**, it stops at the first step that works:

1. Move the topic to a day with room. [now]
2. Move at most 3 other topics along. [built]
3. Change places: a later topic comes today, preferably another subject. [built]
4. Look for a bigger change, without longer days. [built]

Real homework that takes more time than the reserve can make a day too full. Then a topic moves in the same way. [new]

## 8. When it doesn't fit [new]

1. **Extended time = study time + extra minutes needed.** Never above 240 minutes a day, minus sports. A rest day is never extended.
   - **The total extra time of the whole plan is as small as possible.**
   - Equal? Then the day with the longest study time gets it first, so weekend and vacation before school days. A school day that was made longer before still counts as a school day. The day before an exam comes last.
   - The engine works this out by itself. The longer day is only saved after the student says yes.
2. **The rare exception: up to 320 minutes on a day.** [new]
   - Only when the plan doesn't fit with 240 minutes a day.
   - At most 4 such days per calendar month. Days the student agreed to earlier that month count too.
   - As few of these days as possible, and the day before an exam comes last.
   - Only offered when everything fits then. Otherwise the student gets a very long day and still isn't ready.
   - Only after a yes from the student. "No" is a normal answer: then Levi helps to choose which topics to leave out.
   - The admin sees it.
3. Still no room: Levi explains it honestly, and the admin sees which exams are short and by how many topics.
4. Revision and homework alone can be more than a day holds, for example with 3 exams on one day. That is reported too, never hidden.
5. A topic still open on the day of its exam is late. It is not planned any more; Levi and the admin see it.

## 9. When rules clash

The higher one wins:

1. Nothing in the past, topics before the exam, revision the day before, homework in its own days
2. No day over its study time, unless the student agrees
3. The student's own "never" rules
4. Every topic gets a day before its exam
5. As little extended time as possible, and on weekend and vacation days before school days
6. As few different subjects per day as possible
7. Not the same subject two days in a row
8. Study order
9. Busy and calm days evenly spread
10. Moving as little as possible

## 10. What each person sees

| Who | Sees |
|---|---|
| Student | Homework, only today, suggestions, vocab, with one short reason |
| Levi | Urgency level, last safe day and allowed days per topic, minutes per day and the minimum, so he can explain |
| Admin | The same, plus missed topics and the likely reason |

## 11. How it is calculated [new]

The engine always does the same calculations, in this order. No AI is involved, and the same plan always gives the same answer.

### The example

Today is Monday, no sports. Maths exam on Thursday with 2 open topics (M1, M2). Biology exam on Tuesday next week with 4 open topics (B1 to B4).

### Calculation 1: slots per day

For every day from today to the last exam:

```text
left  = study time − sports − homework block − 80 per exam tomorrow − 10 vocab
slots = left ÷ 40, rounded down, never below 0
```

- **Homework block** = the minutes of the real homework that day, or 80 if there is none yet and it is a school day.
- **Friday's block:** calculate the weekend three times, with the block on Friday, Saturday and Sunday. First choice: no day too full. Then: the fewest topics without a place. Then: the most slots left. Equal? Then the earliest day.
- **Vacation block:** this is the homework of the last school day before the vacation. The same calculation, with every day up to the next school day as a choice.
- **Friday is over and no homework was added or finished?** Then the block moves on to Saturday or Sunday, because the homework may still be open.

| | Mon | Tue | Wed | Thu | Fri | Sat | Sun | Mon |
|---|---|---|---|---|---|---|---|---|
| Study time | 130 | 130 | 170 | 130 | 130 | 170 | 170 | 170 |
| Homework | 80 | 80 | 80 | 80 | 80 | – | – | 80 |
| Revision | – | – | 80 Maths | – | – | – | – | 80 Biology |
| Vocab | 10 | 10 | 10 | 10 | 10 | 10 | 10 | 10 |
| Left | 40 | 40 | 0 | 40 | 40 | 160 | 160 | 0 |
| **Slots** | **1** | **1** | **0** | **1** | **1** | **4** | **4** | **0** |

### Calculation 2: allowed days per topic

For every topic, go through the days and keep the ones that pass all rules of section 4.

| Topics | Allowed today? | Allowed days after today |
|---|---|---|
| M1, M2 | Yes | Tue |
| B1 to B4 | Yes | Tue, Thu, Fri, Sat, Sun |

**Only today = allowed today, and no allowed days after today.** Here there are none.

### Calculation 3: the fit check, and today's minimum

**The fit check** answers one question: can every topic get its own slot on one of its allowed days?

1. Take the topics one by one, and give each a free slot on an allowed day.
2. No free slot? Then see if a topic that already has one can go to another of its allowed days. If so, it moves and the slot is free.
3. If that works for no slot at all, the topics don't fit.

This is a known method (bipartite matching). For topics of 40 minutes it is exact: if there is a way, it finds it. A longer topic needs several slots on one day; then the engine tries the combinations, up to a fixed number of steps. Not a time limit, because a slower phone would then get another answer. Out of steps means "not sure", never "doesn't fit".

**Today's minimum:** run the check with 0 slots today, then 1, then 2. The first number that fits is the minimum.

| Slots used today | Fit? | Why |
|---|---|---|
| 0 | No | M1 and M2 both need Tuesday, which has 1 slot |
| 1 | Yes | One Maths topic today, the other on Tuesday |

So the minimum is **1**: M1 or M2, the student chooses. A Biology topic today doesn't help, so the Maths topics come first in the list.

### Calculation 4: choose a day for each topic

Put the topics in order: fewest allowed days, then nearest exam, then study order. Then for each topic:

1. Take its allowed days with a free slot.
2. Drop a day if the other topics no longer fit after it. This is the fit check again, so the engine doesn't get stuck halfway. The check doesn't count subjects. If only a day with a 4th subject is left, the engine first tries to move another topic. If that doesn't work, the 4th subject is allowed.
3. Compare the remaining days with these questions. **The first question with a difference decides**; there are no points to add up.

| | Question | Better |
|---|---|---|
| 1 | Which kind of day is it? | The order of section 6: only this subject, empty, 2 subjects, 3 subjects, and a 4th only as a last resort |
| 2 | Does the student want to avoid this day, or prefer it? | Prefer, then neutral, then avoid |
| 3 | Is the same subject planned the day before or after? | No |
| 4 | How full does the day get? (planned minutes ÷ study time) | Lowest |
| 5 | Still equal | Earliest day |

**Then a look at the whole plan.** One topic at a time never sees the whole plan, so the engine tries to make it better: it moves or swaps topics, one by one or all topics of a subject together. It keeps the best plan, compared in this order:

1. Least extra time
2. No 4th subject on a day
3. Least extra time on school days, so weekend and vacation days get longer first
4. Fewest mixed days
5. The student's "avoid" and "prefer" wishes
6. The same subject two days in a row as little as possible
7. Least extra time on the day before an exam
8. Topics of one subject on as few days as possible
9. Days evenly full

The number of tries is fixed and so are the "dice", so the same situation always gives the same plan. This only happens when a plan is made. After a change, topics keep their day.

At the end, the topics of one exam are handed out over its chosen days in study order. That way 1.1 always comes before 1.2.

| Topic | Days compared | Chosen |
|---|---|---|
| M1 | Mon 100%, Tue 100% | **Mon**, the earliest |
| M2 | Tue | **Tue** |
| B1 | Empty days: Thu 100%, Fri 100%, Sat 29%, Sun 29% | **Sat**, least full and earliest |
| B2, B3, B4 | Sat already has only Biology, and has room | **Sat**, grouped |

Every day has one subject.

**The plan:** Mon M1 · Tue M2 · Wed Maths revision · Sat B1, B2, B3, B4 · Mon Biology revision. Thursday, Friday and Sunday stay free as spare room.

### Calculation 5: extended time, only when it doesn't fit

1. Calculation 3 says how many topics don't fit.
2. For every day, work out what one more topic costs:

```text
extra minutes = 40 − minutes left over on that day
allowed only if study time + extra minutes stays within 240 (minus sports)
```

3. Take the cheapest day that helps a topic that doesn't fit. Equal? Longest study time first, the day before an exam last, then the earliest day.
4. Repeat until all topics fit. This gives the smallest possible total.

| Full day | Study time | Left over | Extra for 1 topic | Extended time |
|---|---|---|---|---|
| School day | 130 | 0 | 40 | 170 |
| School day with 10 min sports | 120 | 30 | **10** | 130 |
| Weekend or vacation day | 170 | 0 | 40 | 210 |
| Weekend day with 20 min sports | 150 | 20 | **20** | 170 |

**The limit of 240:** a weekend or vacation day has room for 1 extra topic (170 + 40 = 210, a second makes 250). A school day has room for 2 (130 + 80 = 210).

In the example, a third Maths topic would not fit. It could go on Monday, Tuesday or Wednesday, and costs 40 minutes everywhere. Wednesday is the day before the exam, so it comes last. Monday is the earliest: 130 + 40 = **170 minutes**.

### Calculation 6: urgency level per topic

One question decides it: **how many days can be lost before this topic no longer fits?** Nobody has to set a weight or guess. It only uses the slots, the allowed days and the fit check.

**Missing(slots)** = the number of topics that get no slot in the fit check.

**A topic is part of the problem** when missing goes down if we pretend that topic is done. Without this test, a topic would get a high level because of another subject.

```text
urgency(topic):
    if missing(normal slots) > 0 and topic is part of the problem:
        if missing(slots with days up to 240) > 0 and topic is part of that problem:
            return 5
        return 4

    for each day, starting today:
        set the slots of this day to 0, and keep the earlier ones at 0
        if missing > 0 and topic is part of the problem:
            last safe day = this day
            stop

    spare days = days with a slot, from today up to the day before the last safe day
    if last safe day is today: return 3
    if spare days is 2 or less: return 2
    return 1
```

**Last safe day** = the last day the student can start. Losing that day too makes the plan unworkable in normal study time.

| Level | Name | Exact condition | What the engine does |
|---|---|---|---|
| 1 | Relaxed | 3 or more spare days | Suggestion, with **Not today** |
| 2 | Soon | 0 to 2 spare days, last safe day after today | Suggestion, higher in the list. Levi may mention the last safe day. The admin sees a quiet early warning |
| 3 | Today | Last safe day is today | Counts for today's minimum. The student chooses which, unless a topic can only be done today. The admin sees it as a quiet warning too |
| 4 | Extra time | Fits only with longer days | Offer extended time (calculation 5). The admin sees it |
| 5 | Too much | Doesn't fit, even with days up to 240 minutes | Offer the exception days of section 8 if everything fits then. If not, Levi explains it honestly. The admin always gets the alert |

**What the admin sees per level:**

| Level | On the admin dashboard |
|---|---|
| 1 | Nothing |
| 2 and 3 | Quiet warning: one line per student and exam, such as "Maths, exam Thursday: 2 topics open, last safe day Tuesday". No red number, no **Seen** button. It goes away by itself when the level drops |
| 4 | Clear warning, with the extra minutes needed |
| 5 | Red alert that stays until it fits again. No **Seen** button, so it can't be closed by accident |

**Order inside a level:** earliest last safe day, then nearest exam, then study order.

**The levels are calculated again after every change** and at the start of each day. The same plan always gives the same levels.

#### The example, day by day

| Days lost | Slots left | Missing | Part of the problem |
|---|---|---|---|
| None | 1, 1, 0, 1, 1, 4, 4, 0 | 0 | – |
| Mon | 0, 1, 0, 1, 1, 4, 4, 0 | 1 | Maths |
| Mon to Sat | 0, 0, 0, 0, 0, 0, 4, 0 | 2 | Maths. The 4 Biology topics still fit on Sunday |
| Mon to Sun | all 0 | 6 | Maths and Biology |

| Topics | Last safe day | Spare days | Level |
|---|---|---|---|
| Maths 1, 2 | Monday, today | 0 | **3 Today** |
| Biology 1 to 4 | Sunday | 5 (Mon, Tue, Thu, Fri, Sat) | **1 Relaxed** |

What happens next:

| Situation | Maths | Biology |
|---|---|---|
| One Maths topic done on Monday | **2 Soon**, last safe day is Tuesday | 1 Relaxed |
| Nothing done on Monday | **4 Extra time** | 1 Relaxed |
| 8 open Maths topics instead of 2 | **5 Too much**, 1 topic too many for days of 240 minutes. One exception day solves it | 1 Relaxed |

#### Tested on Eren's plan

54 topics take less than 0.1 second. With homework reserved, 22 topics don't fit in normal study time and all of them fit with longer days, so every topic is level 4. Without homework reserved, every topic is level 3. When all topics have the same level, the whole plan is too full, not one subject. The order inside the level then decides what comes first.

### Calculation 7: when something changes

The engine does **not** start calculation 4 again for everything. Every topic keeps its day, and only what has to move is calculated. A new exam is the exception:

| Change | What is calculated |
|---|---|
| Ticked off | The minimum and the urgency levels again, after **every** topic. Two urgent topics don't always both help. Nothing moves |
| Not today | The shortest chain, see below |
| Topic added to today | Today still fits: nothing else moves. Otherwise calculation 4 for one topic that has to leave today |
| New exam | Calculation 4 for **all** open topics, so subjects stay grouped and in study order. Today's list, topics on a day the engine would not choose and missed topics stay. If this needs more extra time than moving as few topics as possible, the smallest change wins |
| New topics in an exam that is there | Calculation 4 for the new topics only. If they don't fit, others may move too, as few as possible |
| Sports, rest day or a lot of homework | Slots of that day again. Topics that no longer fit there go through calculation 4 |

**The shortest chain** does all steps of section 7 in one calculation:

1. Is there another allowed day with room? Then the topic goes there. The questions of calculation 4 choose the day.
2. If not, let it push away one topic on a full day. Can that topic go to a day with room, today included? Done: 2 topics moved.
3. If not, let that topic push another one, and so on. The engine tries all chains of 2 moves before any chain of 3, so it always finds the fewest moves.
4. No chain at all? Then the topic only fits today.

In the example, **Not today** on M1 finds no free Maths day. So M1 and M2 change places: M2 today, M1 on Tuesday. The minimum stays 1.

### What the engine gives back

```text
per day:    study time, homework, revision, vocab, slots, planned topics
per topic:  chosen day, allowed days, only today yes/no,
            urgency level 1 to 5, last safe day, spare days
per plan:   fits yes / with extra time / with exception days / no / not sure, minimum today,
            and if it doesn't fit: which exams, and how many topics too many
```

### Where it goes in the code

All of it in `study-planner/shared/utils/`, so Levi, the pages and the admin alert use the same functions.

| Calculation | Now | Change |
|---|---|---|
| 1. Slots | `dayBudgetMinutes` in `workload.ts` | Add the reserves |
| 2. Allowed days | `checkPlacement` in `rules.ts`, `possibleDays` in `replan.ts` | Use the slots |
| 3. Fit check and minimum | `planToday` in `engine-today.ts` | Replace by the fit check |
| 4. Choosing days | `day-score.ts`, `replan.ts` | New order of questions, with the fit check. Remove the limit of 2 topics (120 minutes) per subject per day |
| 5. Extended time | `dayBudgetMinutes` with a longer day | Add per day only what is needed, smallest total |
| 6. Urgency level | Nothing like it exists | New, uses the fit check |
| 7. Changes | `putOff` in `engine-today.ts`, `propose` in `engine.ts` | Keep, on top of 1 to 6 |

Each table in this section becomes a test, with the same numbers.

## 12. What this means in practice

With homework reserved, a school day has room for **1 topic**. Most exam work moves to the weekend and has to start earlier.

Tested on the plan of test student Eren (54 topics, 10 exams in 3 weeks): without the homework reserve all 54 fit, with at least 3 today. With 80 minutes on each school day, 32 of 54 fit within the normal study time, and all 54 only with days up to 240 minutes.

## 13. Dropped from earlier versions

The maximum of 2 topics of one subject per day. The stress score, the urgency score from 0 to 100, breathing room, and the counting formula. The reserves, the fit check and the urgency levels (calculation 6) replace them.

## 14. The trial version

Run it in `study-planner/`. It saves nothing, and uses no database and no AI.

| What | Command |
|---|---|
| All scenarios, one line each | `npx jiti spikes/engine/run.ts` |
| One scenario, day by day | `npx jiti spikes/engine/run.ts worked-example` |
| Students with different habits, day by day | `npx jiti spikes/engine/run.ts simulate` |
| Ten exams added one by one, in three orders, as the app saves them | `npx jiti spikes/engine/add-exams.ts --days` |
| The test suite | `npx vitest run test/unit/planner` |
| A/B test with engine B, about 1 minute, needs Python with scipy | `npx jiti spikes/engine/ab.ts` |
| New engine against the one the app uses now, 10 seconds | `npx jiti spikes/engine/ab.ts app` |

New situations go in `test/unit/planner/scenarios.ts`, with the answer that is expected.

**What the trial showed**

- **The numbers are exact.** In 250 small random situations, the fit check, today's minimum and the extra minutes equal the result of trying every possible plan.
- **The minimum is enough.** Students who only do the minimum each day never get a late topic and never need a longer day, in every random plan that fits at the start.
- **A 4th subject on one day is allowed as a last resort.** With 4 exams of 1 topic each and only one day left with 4 slots, a maximum of 3 made the plan impossible, although there was room.
- **Open: extra time that isn't enough.** When a plan doesn't fit even with 240 minutes a day, the engine still suggests longer days to save as many topics as possible.

### A/B test with an exact solver

Measured before weekend days got priority for longer days (goal 3 in 16.4, 1 January 2027). Since then the engine mixes subjects a little more often when days get longer.

Engine A is ours. Engine B is the model of the "DAPDS" article: least extra time, then least mixing, then fewest subjects that come back the next day. Both got the same room and allowed days. 71 situations had a complete plan from both.

| Total, lower is better | A before | A now | B |
|---|---|---|---|
| Extra minutes | 5600 | 5600 | 5600 |
| Subject mixing (subjects above 1, per day) | 31 | **6** | 5 |
| Same subject again the next day | 105 | **41** | 38 |
| Topics moved after 60 minutes of extra sports | 160 | **83** | 313 |
| Slowest plan (test student) | 0.2 s | **0.1 s** | 5.4 s |

"Now" is with the look at the whole plan (calculation 4). On 60 fresh random situations it does as well: mixing 7 against 5, same subject the next day 20 against 16.

- **What is left:** only on very full plans B still finds a slightly better one. On the test student's plan the mixing is 3 against 2.
- **Weak spot of B:** no plan at all when not everything fits (16 other situations), and it plans everything again after each change.

## 15. The algorithm of the article (DAPDS)

*Deadline-Aware, Project-Distributed Scheduling.* The article describes a general planner for projects. In our words: a project is a subject, a task is a topic, extended hours are extra time.

### 15.1 Rules

| Rule | Kind |
|---|---|
| Finish every task before its deadline | Hard |
| Plan in units of 1 hour | Hard |
| Each day has its own normal capacity, 1 to 8 hours | Hard |
| Never more than 9 hours a day | Hard |
| No task is silently dropped | Hard |
| As few extended hours as possible | Goal |
| As few projects per day as possible | Goal |
| Spread a project, no long blocks of days in a row | Soft wish |

### 15.2 Input

```text
Day:  normal capacity
Task: id, project, effort in hours, deadline, priority
```

A task of 4 hours is 4 units of 1 hour, and may be split over days.

### 15.3 Model

| Variable | Meaning |
|---|---|
| x[i, d] | Hours of task i on day d |
| y[p, d] | 1 if project p is on day d, otherwise 0 |
| e[d] | Extended hours on day d |
| q[p, d] | 1 if project p is on day d and also on day d + 1 |

```text
A. every task complete:   sum over d of x[i, d] = effort[i]
B. deadlines:             x[i, d] = 0 when d is after deadline[i]
C. longest day:           sum over i of x[i, d] <= 9
D. extended hours:        e[d] >= sum over i of x[i, d] - capacity[d],  e[d] >= 0
E. project on a day:      y[p, d] = 1 when any task of p is on day d
F. days in a row:         q[p, d] = y[p, d] AND y[p, d + 1]
```

### 15.4 Goals, one after the other

A later goal may never make an earlier one worse. There are no weights.

1. Least extended hours: minimise the sum of e[d]
2. Least mixing: minimise the sum over days of max(0, projects on that day - 1)
3. Best spread: minimise the sum of q[p, d]

### 15.5 Pseudocode

```text
FUNCTION create_schedule(tasks, capacity):
    check the input
    IF the tasks don't fit on the longest days before their deadlines:
        RETURN "infeasible", with the reason

    build the model with x, y, e, q and constraints A to F

    E = solve: minimise sum(e)          then add: sum(e) = E
    C = solve: minimise mixing          then add: mixing = C
        solve: minimise sum(q)

    RETURN the hours per task and day, extended hours, projects per day
```

The solving is done by a general solver (integer programming or constraint programming).

### 15.6 Guarantees

Deadlines and the longest day always hold. The three goals are proven best, if the solver finishes. How long that takes is not guaranteed.

## 16. Our algorithm, independent of a programming language

This is sections 1 to 11 as one algorithm, written the same way as section 15.

### 16.1 Rules

| Rule | Kind |
|---|---|
| A topic is before its exam, never in the past, never on a rest day | Hard |
| Revision is on the day before the exam. Only topics of that subject may join it | Hard |
| Room for homework, revision and vocab is taken out first | Hard |
| One homework block per school day. The one of the last school day may be done on any day up to the next school day | Hard |
| The student's "never" rules | Hard |
| A topic is done in one go on one day | Hard |
| Never more than 240 minutes a day, except on exception days | Hard |
| Exception days: at most 320 minutes, at most 4 per calendar month, only when everything fits then | Hard |
| Longer than the normal study time only after a yes from the student | Hard |
| At most 4 subjects on a day | Hard |
| Topics that don't fit are reported, never silently dropped | Hard |
| As little extra time as possible | Goal 1 |
| No 4th subject on a day | Goal 2 |
| As little extra time on school days as possible | Goal 3 |
| As few subjects per day as possible | Goal 4 |
| The student's "avoid" and "prefer" wishes | Goal 5 |
| Not the same subject two days in a row | Goal 6 |
| No extra time on the evening before an exam | Goal 7 |
| Topics of one subject together on few days | Goal 8 |
| Days evenly full | Goal 9 |
| Topics of one exam in study order | Always, by handing out the days in order |
| After a change, move as few topics as possible | Always, except for a new exam |

### 16.2 Input

```text
Day:      date, type (school, weekend, vacation, rest), minutes of sports,
          vocab skipped yes/no, extra minutes the student agreed to
Exam:     id, subject, date
Topic:    id, exam, place in study order, minutes (normally 40), done on, planned day,
          picked by the student yes/no
Homework: school day it was given, day it is done, minutes
Rule:     subject, never / avoid / prefer, weekday or date
```

### 16.3 Model

| Symbol | Meaning |
|---|---|
| T, D | All open topics, all days from today to the day before the last exam |
| m[t] | Minutes of topic t |
| A[t] | The days topic t is allowed on |
| normal[d] | Minutes for topics on day d within the normal study time |
| longest[d] | The same with a day of 240 minutes. 0 on a rest day |
| x[t, d] | 1 if topic t is on day d, otherwise 0 |
| y[s, d] | 1 if subject s is on day d, otherwise 0 |
| e[d] | Extra minutes on day d |
| n[d] | Number of subjects on day d = sum over s of y[s, d] |

```text
study[d]   = 0 on a rest day
             170 on a weekend or vacation day, and on the day before an exam
             130 on another school day
             plus the extra minutes the student agreed to

used[d]    = sports + homework + 80 x (exams on day d + 1) + vocab + topics already done on d
normal[d]  = max(0, study[d] - used[d])
longest[d] = max(normal[d], 240 - used[d])

A. at most one day:       sum over d of x[t, d] <= 1
B. allowed days only:     x[t, d] = 0 when d is not in A[t]
C. longest day:           sum over t of m[t] x x[t, d] <= longest[d]
D. extra minutes:         e[d] = max(0, sum over t of m[t] x x[t, d] - normal[d])
E. subject on a day:      y[s, d] = 1 when any topic of s is on day d
F. subjects per day:      n[d] <= 4
```

**The biggest difference with the article is A.** There every task must be complete, or there is no plan at all. Ours first places as many topics as possible, and reports the rest.

### 16.4 Goals, one after the other

First: as many topics as possible get a day. Then, without weights:

```text
1. minimise  sum of e[d]
2. minimise  sum of max(0, n[d] - 3)
3. minimise  sum of e[d] on school days
4. minimise  sum of max(0, n[d] - 1)
5. minimise  topics on "avoid" days - topics on "prefer" days
6. minimise  number of times subject s is on day d and on day d + 1
7. minimise  sum of e[d] on days before an exam
8. minimise  sum of n[d]
9. minimise  sum of (planned minutes / study time) squared, over days with topics
```

### 16.5 Pseudocode

**The whole calculation**

```text
FUNCTION calculate(input):
    days    = room_per_day(input)
    allowed = allowed days per topic

    missing         = topics without a place in fit_check(normal)
    missing_longest = topics without a place in fit_check(longest)

    plan = make_plan(normal)
    IF some topics have no day:
        IF missing_longest > 0: exception_days()   # may make longest[d] 80 minutes longer on a few days
        extra    = least_extra_time()
        proposal = make_plan(normal + extra)      # only saved after the student says yes

    FOR EACH topic: urgency(topic)
    RETURN days, plan, proposal, today_minimum(), urgency, topics that are late,
           days that are too full without topics
```

**Room per day**

```text
FUNCTION room_per_day(input):
    FOR EACH school day without real homework, and without "no homework today":
        block of 80 minutes, possible on that day up to the day before the next school day
        (never on a rest day)

    put each block on its first possible day
    REPEAT until nothing changes, at most 3 times:
        FOR EACH block with a choice of days:
            choose the day with, in this order:
                fewest minutes over the study time
                fewest topics without a place
                fewest topics of the nearest exam without a place, then the next exam, and so on
                most slots left
                earliest day
    RETURN normal and longest per day
```

**Fit check**

```text
FUNCTION fit_check(topics, room):                 # how many topics get no place?
    IF all topics have the same length:
        slots[d] = room[d] / length, rounded down
        FOR EACH topic:
            take a free slot on an allowed day,
            or let a topic there move to another of its allowed days, and so on
        RETURN number of topics that found no slot        # exact
    ELSE:
        try the combinations, longest topics first, up to a fixed number of steps
        RETURN lowest number found, and whether it is certain
```

**Today's minimum**

```text
FUNCTION today_minimum():
    FOR n = 0, 1, 2, ... up to the slots of today:
        IF fit_check with n slots today misses no more topics than with all slots of today:
            RETURN n
```

**Least extra time**

```text
FUNCTION least_extra_time():
    WHILE some topics have no place, and a longer day can help:
        FOR EACH day: price = minutes needed for one more topic on that day
                      (skip the day if it would pass 240 minutes, or 320 on an exception day)
        take the cheapest day that gives one more topic a place
        equal price: not the day before an exam, then the longest study time, then the earliest day
        make that day longer by its price
    # "longest study time" = without longer days agreed to before, here and for exception days
    RETURN extra minutes per day
```

**Exception days**

```text
FUNCTION exception_days():
    chosen = none
    WHILE some topics don't fit on the longest days:
        FOR EACH day that is not a rest day and not chosen yet,
                 in a month with fewer than 4 exception days (agreed or chosen):
            try 80 minutes more on that day
        take the day that leaves the fewest topics without a place
        equal: not the day before an exam, then the longest study time, then the earliest day
        no day helps: RETURN none          # no exception is offered at all
    drop every chosen day that turns out not to be needed
    RETURN chosen
```

**Make a plan**

```text
FUNCTION make_plan(room):
    # Step 0: not everything fits? Then the nearest exam gets its places first.
    IF fit_check misses topics:
        go through the topics, nearest exam first, and keep each one that still fits with the kept ones
        the others get no day (they need extra time)

    # Step 1: a first complete plan
    FOR EACH topic, in the order: fewest allowed days, nearest exam, study order:
        FOR EACH allowed day with room, best first:
            best = only this subject there, then empty, then 2 subjects, then 3 subjects
                   then: the student's wishes
                   then: this subject not on the day before or after
                   then: least full, then earliest
            IF the other topics still fit after it: use this day, go to the next topic
    FOR EACH topic without a day: shortest_chain(topic), with at most 3 subjects, then with 4

    # Step 2: improve the whole plan
    REPEAT a fixed number of times:
        choose a small change: move one or more topics of a subject to another day,
                               or let topics of two subjects change places
        IF the change breaks a hard rule or adds extra time: undo it
        ELSE keep it, also when it is a little worse; less and less often towards the end
        remember the best plan so far, compared by the goals of 16.4
    # The random choices always start from the same number, so the result is always the same.

    # Step 3
    hand out the days of each exam to its topics in study order
    RETURN the best plan
```

**Urgency**

```text
FUNCTION urgency(topic):
    helps(room) = fit_check(all topics, room) misses more topics
                  than fit_check(all topics except this one, room)

    IF helps(normal):
        RETURN level 5 IF helps(longest), ELSE level 4

    FOR EACH day, from today:
        spare days = earlier days that had a slot
        take away all room of this day
        IF helps(the room that is left):
            last safe day = this day
            RETURN level 3 IF this day is today
            RETURN level 2 IF spare days <= 2, ELSE level 1
```

**When something changes**

```text
FUNCTION new_exam(plan):
    grouped  = make_plan for all open topics; today's list, topics put somewhere by hand and missed topics stay
    smallest = change(plan)
    RETURN grouped, unless smallest leaves fewer topics without a day or needs less extra time

FUNCTION change(plan):                            # everything else
    every topic keeps its day, if that is still allowed and there is room
    FOR EACH topic without a day: shortest_chain(topic)

FUNCTION shortest_chain(topic):
    1 move:   an allowed day with room
    2 moves:  push one topic away from a full day, to a day with room
    3 moves:  that topic pushes another one, and so on
    RETURN the first length that works. Equal length: the best last day, as in make_plan

not today(topic): shortest_chain(topic) without today. No chain: it only fits today
add today(topic): put it on today. If today is full, the topic that can leave with
                  the fewest moves gets a shortest_chain
tick off(topic):  no topic moves. Only the minimum and the urgency are calculated again
```

### 16.6 Guarantees

| What | Guaranteed |
|---|---|
| Hard rules are never broken | Yes |
| As many topics as possible get a day | Yes, for topics of the same length, up to 4 subjects per day |
| A later exam never takes the place of a nearer one | Yes, with homework on the chosen days |
| Today's minimum is exact | Yes, for topics of the same length |
| Least extra time | Yes, for topics of the same length, up to 4 subjects per day |
| The same situation gives the same plan | Yes |
| Always an answer, after a fixed number of steps | Yes |
| Least mixing and best variety | No, but close: 8 against 7 for the exact solver, over 72 situations |

With topics of different lengths, the engine tries a fixed number of combinations. If that isn't enough, it says "not sure" instead of "doesn't fit".

### 16.7 Side by side

| | Article | Ours |
|---|---|---|
| Goals in order, no weights | Yes | Yes |
| Extra time | Least possible | Least possible |
| Subjects per day | Least possible, proven | Almost least possible |
| Same subject two days in a row | Avoided | Avoided |
| Tasks may be split over days | Yes | No, a topic is one sitting |
| Not everything fits | No plan | Best possible plan, and what is missing |
| After a change | Everything planned again | As few topics as possible move |
| Homework that is not known yet | Not covered | Room reserved |
| What has to be done today, and how urgent | Not covered | Minimum and urgency level |
| Needs | A general solver | Nothing extra |
| Test student's plan, 54 topics | About 6 seconds | About 0.1 second |

## 17. Should far-away exams start later?

An appendix to the article gives each project a preferred start date, so that subjects with a late exam don't compete for the early slots. We tested whether that is a problem for our engine.

**Competition in the calculation: no.** The fit check looks at all exams together. A topic of a far-away exam may be on an early day, but it moves when a nearer exam needs that slot. When everything fits, no exam loses anything.

**One small problem was found and solved.** When not everything fits, a topic of a near exam could be left out for a later exam (8 of 204 comparisons). Now the nearest exam gets its places first (step 0 in 16.5).

**A start date was tried and not used.** 91 situations with 1247 topics, lived through by students with different habits (measured before step 0 was added):

| Topics that end up late | Without start date | Start 7 days earlier than needed | Start as late as possible |
|---|---|---|---|
| Does the plan | 134 | 134 | 134 |
| Does half | **265** | 266 | 274 |
| Skips 1 in 3 days | **254** | 256 | 270 |
| Skips every other day | **436** | 446 | 456 |
| Only studies at weekends | **550** | 560 | 581 |

Many of these situations are too full from the start, so "does the plan" isn't 0. The difference between the columns is what counts: early free slots are a buffer, and starting later uses it up.

## 18. The new engine against the one the app uses now

Engine C is the app's own code, called the way the app does it: exams are added one by one, and a change goes through the engine's options. Same 88 situations, same room and same homework days.

**41 situations that fit in normal study time (319 topics)**

| Lower is better | New engine | App now, as it really works | App now, if it knew the homework |
|---|---|---|---|
| Days too full | **0** | 107 | 6 |
| Extra minutes | **0** | 4660 | 150 |
| Subjects mixed on a day | **4** | 5 | 16 |
| Same subject again the next day | 11 | **4** | 61 |

**31 situations that need longer days (490 topics)**

| Lower is better | New engine | App now, as it really works | App now, if it knew the homework |
|---|---|---|---|
| Extra minutes | **5600** | 9380 | 7200 |
| Days over 240 minutes | **0** | 19 | 21 |
| Subjects mixed on a day | **4** | 55 | 61 |
| Same subject again the next day | **29** | 68 | 91 |

"As it really works" means the engine plans without the homework that is still to come, and the homework then arrives.

**16 situations that don't fit in 240 minutes a day (287 topics):** the new engine leaves 47 topics without a day and reports them. It uses 9 exception days, only where everything fits then. The app now leaves out 2 topics, but plans 23 days over 240 minutes, without asking.

**After 60 minutes of extra sports on Saturday (39 situations):** the app now moves fewer topics (20 against 47), but leaves days 500 minutes too full in total, against 260.

**The app's replan option** (homework known) mixes less than its first plan, but makes days fuller: 610 extra minutes in the situations that fit in normal time.

## 19. How often do the exception days help?

Tested on 429 situations, mostly random and often very full. 122 of them don't fit in 240 minutes a day. With exception days (section 8), 58 of those fit after all: 38 with 1 day, 18 with 2 days and 2 with 4 days. The other 64 don't fit, so no exception is offered there.

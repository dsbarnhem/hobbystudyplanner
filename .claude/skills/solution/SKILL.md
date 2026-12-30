---
name: solution
description: Use before designing or changing anything a student sees or does in the study planner - a feature, screen, flow, button, wording or Levi's behaviour - and when judging whether an idea is worth building. Covers how the app works, who it is for and a consistent user experience.
---
# Solution

Decide *what* to build and how it should feel. How to structure the code is skill `architect`.

## Who it is for

The user's own kids, 14 to 16, Dutch secondary school, on a phone or a laptop. Dutch is the default language, English the second. They are often tired, behind or in a hurry, and will not read instructions. There is no wider market: no roles, onboarding tours, settings or compliance extras.

## How the app works

- **Tasks** have a kind: homework, vocab, exam prep, revision. Only the student adds homework. Vocab is generated and is cancelled rather than moved.
- **Exams** have topics; the engine spreads them over the days before the exam.
- **Two ways to change things.** A plain edit (done, rename, drag, delete, note) saves at once. A change that can shift other tasks (exam, topics, day off, activity, catch up) goes to the engine and shows at most 3 options.
- **Levi** (the AI) acts like the student: he proposes, the student says yes. He never saves the schedule himself and never claims something is saved. The app must work fully without him.
- **Code decides, Levi suggests.** Dates, minutes and rules never come from the AI.

Read only what the change touches: `docs/design/02-services.md` (what triggers the engine), `03-scheduling-engine.md` (why a task lands on a day), `04-components.md`, `05-layouts.md`, `07-pages.md`, `06-agent-tools.md` (Levi), `docs/kid-manual.md` (every current flow, with a kid rating), `docs/student-scenarios.md` (real situations).

## 1. Think it through first

Answer briefly before building:
1. Which moment in the student's day is this for, and what do they want to get done?
2. Does a screen, button or Levi already do it? Improve that before adding something.
3. What is the smallest version that helps?
4. Plain edit or engine change?
5. **Is this good for kids?** Say the answer to the user.

Then build what is clear, using sensible defaults and naming them. Ask only when the answer really changes the product. If the idea makes the app harder for a kid, say so and suggest the simpler version.

## 2. Keep the experience consistent

| Situation | Always |
|---|---|
| Choosing a plan | `AgendaOptions` in `PlanScreen`, on the page, never in the chat; "Look at it later" leaves `PlanWaitingBar` |
| Main action | one `.btn-primary` per screen or card; the rest `.btn-soft` |
| Deleting | ask first, name what goes away |
| Small confirmation | `notify()` toast; confetti only for finishing work |
| Something failed | friendly text through `errorText(code)`: what happened and what to do next, never a code |
| Opening a detail | the existing modal or side panel; never a modal on a modal |
| Subject colour | the shared palette, same colour everywhere |
| The same thing | the same word and icon everywhere, in the app, in Levi's answers and in the manual |

- No tuning controls: no minutes, weights or modes. The app guesses.
- Nothing important behind an icon alone, hover or drag only. Touch targets at least 44 px (`min-h-11`).
- Colour never carries the meaning by itself.
- Plain, short, warm words. No jargon ("rotation order", "spillover"), no blame about missed work, no guilt about streaks.
- All text through i18n, in `en.json` and `nl.json`. Write the Dutch as a Dutch teenager would say it (je/jij), not as a translation.

## 3. Cover the whole flow

Walk through each that applies: empty (new student), loading, normal, a lot of tasks, no room left, overdue, error or offline, AI off, day off or vacation, phone width, long Dutch words, going back halfway without losing work.

And Levi: should he know about it, be able to do it or explain it? If so, his skill in `study-planner/server/agent/skills/` (`app-help` for where buttons are), his tools or `ui-context` change too.

## 4. Before finishing

- Do the flow once as a 14 year old who has never seen it: is the next step obvious without reading?
- Compare it with the nearest existing screen. Differences need a reason.
- Update `docs/kid-manual.md` (steps and an honest rating) and the matching `docs/design/` file.
- How to test it: skill `testing`.

# 07 Pages

Status: DRAFT for review. Components in [04-components.md](04-components.md), layouts in [05-layouts.md](05-layouts.md), services in [02-services.md](02-services.md). Today's pages are `app/pages/{index,exams,notes,profile,pin}.vue` and the shell `app/app.vue`.

## 1. The idea

A page is a route plus a **fixed composition** of components, written with the same five layouts. Pages are how the student browses and manages. Levi is how they ask for changes (see [06-agent-tools.md](06-agent-tools.md)), and it can show any component over any page, in a `modal` or by replacing the home screen.

```ts
interface Page { path: string; title: UiText; screen: Screen }   // the same Screen as 05, always source: 'human'
```

Rules:
1. A page contains only components from the list in 04, plus its own chrome (title, filters, the PIN pad). No page has logic of its own beyond choosing which components to show.
2. A page loads its data through the components. It calls services only through them.
3. The corner assistant (Levi's chat) is on every page except PIN. It can show a `modal` over the page, and it does not change the page underneath.
4. The student can always get back to the usual home screen.

## 2. The pages

| Path | Page | Screen | Components |
|---|---|---|---|
| `/` | Home | `default`, or whatever the resolver / Levi chose | app-defined: `DayChecklist`, "Coming up" (next 7 days as tiles + next exams), streak, daily check-in, news from friends (`FriendNews`, only when there is any) |
| `/calendar` | Calendar | `side_by_side` | `Calendar` (month, wide) + `SpecialDayCard` |
| `/exams` | Exams | `single` | `ExamManager`: one pill per exam, the picked exam's `ExamProgressCard` + exam book under it |
| `/notes` | Notes | `single` | subject pills + `TaskBookCard` (subject book: topics left, note right) |
| `/profile` | Profile | `single` | `ProfileCard`, `FriendsCard` |
| `/pin` | Sign in | none | PIN pad and profile list (page chrome, not a component) |
| `/connect` | Connect ChatGPT | none | opened by ChatGPT: what it may do, profile list, PIN pad, Allow |

**Admin** (`/admin`, own PIN, English only; reads, except prompts, AI limits and messages to students). Every page leads to the details behind it:

| Path | Shows | Leads to |
|---|---|---|
| `/admin` **Students** | Send a message via Levi to one student or all, and who read it. A card per student: done today, overdue, streak, all upcoming exams and whether they fit | `/admin/students/<id>`: weeks, exams with their tasks, overdue, next 7 days, what Levi remembers, friends and the newest comments, chats |
| `/admin/agents` **Agents**, Dashboard | Cost against the budget, failed runs, accepted plans, insights (the daily report on Levi), a card per AI job (`app/utils/ai-agents.ts`), cost and limits, logged problems | runs, prompts, the chats behind an insight |
| `/admin/agents/runs` | Every AI run, filtered by `?agent=`, `?student=`, `?result=` | `/admin/agents/runs/<id>`: request by request, with the whole chat; `/admin/agents/chats/<id>` |
| `/admin/agents/prompts` | Per agent (`?agent=`): Levi's instructions to edit, how each version did, and what was really sent | the run that used it |
| `/admin/system` **System** | The version that is live (commit, branch, build time), technical errors | |

A number on a tab means something needs a look: students with overdue work or an exam that will not fit, and failed runs and errors of the last 24 hours.

On a narrow screen `side_by_side` stacks: the list first, then the detail. The detail can also open as a `modal` so the student does not lose their place.

### Home (`/`)
The only page with the resolver. `default` is today's dashboard built in code: today's checklist, the week calendar, and the next-step, streak and check-in parts. The resolver and Levi can replace it with any `Screen`, and there is always a "usual view" button to return.

### Calendar (`/calendar`) NEW
The month view had to share the home page with the checklist. A page of its own gives `Calendar` room and lets `SpecialDayCard` sit beside it: the picked day's tasks, and one tap to make it a vacation day, a day without studying, or normal again. Dragging a task to another day is a granular edit (`updateTask date`) with the hard rules only.

### Exams (`/exams`)
`ExamManager` shows one pill per upcoming exam (past exams behind a small toggle) and adds one. The picked exam's `ExamProgressCard` sits right under the pills: days left, progress, add a topic, change or delete the exam, and the exam book (`TaskBookCard`: topics to tick on the left, the note on the right). Adding or changing an exam calls the engine and opens `AgendaOptions` in a `modal` with the plan options.

### Notes (`/notes`)
Subject pills pick a subject; `TaskBookCard` shows that subject as a book: one entry per topic on the left (one topic, one note), the note on the right as a big lined page. It edits the study note with text, formula (`NoteFormulaBlock`) and diagram (`NoteDiagramBlock`) blocks (including plain-words AI generation via `/api/ai/note-helper`). The note is always open for editing (no separate read view); Save and Cancel (back to the last saved note) work once something changed, and the note scrolls on its own so the buttons stay in view. Text boxes are rich text (`NoteTextBlock`): bold, italic, underline, bullet and numbered lists, and a marker in four colours. A formula or diagram goes where the cursor is (the text there is split around it), and there is always a text box before, between and after them to keep typing. "AI Study Notes" either writes what the student asks for at the cursor (`write`), or tidies up the whole note (`rewrite`: the student's own content, more structured, formulas as formula blocks, a diagram where a process is described; Undo puts it back). The URL keeps `?subject=` so Levi and other pages can link into it.

Above an own note, `NoteSharing` shares it with friends and opens its comments. When a friend shared something there is one more pill, "Shared with me" (`SharedNotesCard`): the note read-only, with `NoteComments` under it.

News from friends and messages from the parent (`shared/utils/social-news.ts`) is told in the app only, no push. Home has the card; on every other page `LeviNewsBubble` tells it once, without AI, and not while the student types, chats, has a window open or chooses a plan. It asks the server when a page opens, when the app comes back in view, and every minute while someone is active. Links: `?shared=<topic>` or `?subject=&topic=`, plus `&comment=<id>` to open the comments at that one.

### Profile (`/profile`)
`ProfileCard` holds, in this order: name and school year, subjects (add, rename, remove), vocab languages and their order, study session settings and "one subject per day", notes for Levi, what Levi remembers, the student's rules as plain sentences, and the PIN change. First run shows only the welcome fields. `ChatGptCard` (Disconnect ChatGPT) is below it, only when ChatGPT is connected.

### Sign in (`/pin`)
Unchanged: profile list, create profile with a 4-digit PIN, PIN pad. A wrong PIN shakes; too many tries lock the profile for a while. No other page is reachable without the session cookie.

## 3. Navigation
Bottom bar on a phone or tablet, header links on a wide screen: **Home, Calendar, Exams, Notes, Profile**. The profile avatar opens Profile. Five items fit a phone bar. Today's bar has Home, Exams, Notes and a profile icon, so Calendar is the one addition.

### Screen sizes
A Windows laptop is the recommended screen; phones and tablets get their own layout, not a smaller laptop.

| | Phone (under 640/768 px) | Tablet (under 1024 px) | Laptop |
|---|---|---|---|
| Menu | bottom bar | bottom bar | header |
| Home | row of days (`DayTiles strip`), tasks, exams; empty groups hidden, remove is behind ✎ | same row, all groups | tasks beside Coming up |
| Calendar | month of coloured bars, tapped day below, 📅 moves a task | month or week with text, drag or 📅 | same, day beside it, drag |
| Notebook | the list or the note, never both; toolbar is one line to swipe | list beside note | list beside note |
| Levi | nearly full width, moves up above the keyboard | window | window |

Small controls grow to 44 px on touch screens only (`pointer-coarse:`).

## 4. What changes from today
| Today | Target |
|---|---|
| `index.vue` renders `DailyCheckinCard` + `SurfaceRenderer` | same, with `SurfaceRenderer` rendering a `Screen` ([05](05-layouts.md)) |
| month calendar only inside the home page's secondary slot | its own `/calendar` page |
| `exams.vue` mixes list, filter, progress and a manage sheet | `ExamManager` + `ExamProgressCard` |
| `notes.vue` has its own list, search, edit and delete code | `TaskBookCard` + `RichNoteView` |
| `profile.vue` (377 lines) holds forms, rules and PIN change inline | `ProfileCard` |
| `TaskBookModal` opened from several pages | `TaskBookCard` in a `modal` layout |
| hand edits via `HandChangeSheet` | `SpecialDayCard` and the drag in `Calendar` |

## 5. Decisions needed
1. **A `/calendar` page.** Add it (my proposal), or keep the month view on the home screen only?
2. **Bottom bar.** Five items on a phone is the limit. Is Home, Calendar, Exams, Notes, Profile right, or should Profile stay only as the header avatar (four items)?
3. **Exam changes.** After adding or editing an exam, the plan options open in a `modal` over the Exams page (my proposal), or the student is taken to the home screen?
4. **Student rules.** Shown and removable in `ProfileCard` as sentences (decided in 04). Adding one happens through Levi only; there is no form for writing an expression.

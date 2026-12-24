# Rack, Stage 8: "One thing now"

A new look for the whole app, and a Today screen that follows what I've done instead of the clock.

**Start here, Claude Code:**

1. Save this file as `docs/REDESIGN_PROMPT.md` and the page that came with it as `docs/redesign.html`, if they aren't there yet.
2. Read this file fully. Open `docs/redesign.html` in a browser and look at every screen. The first one, `#try`, can be tapped through in any order. In this file, `#today-gap` and so on are ids in that page.
3. Read sections 1, 6.1, 6.5, 6.7, 10 and 15 of `docs/SPEC.md`.
4. Tell me in under 15 lines how you'll approach step A, plus any question that really blocks you. If nothing blocks you, start.
5. Build **step A only** (section 9). Then stop and wait for my OK.

I don't read code. Explain results and problems in plain English.

If this file and the spec disagree, this file wins, and you update the spec (section 8). If something here is a bad idea or contradicts itself, say so and propose a fix.

---

## 1. What I want

- **The current look feels blocky.** Square corners, black outlines, boxed numbers and typewriter capitals everywhere. I want it approachable, but still clean.
- **One thing at a time.** Today shows one big card with one loud button. Everything else waits quietly below it.
- **No fixed schedule.** My meals and workouts move around. Nothing may appear, disappear or count as late because of a clock time.

This is about the look, Today and the meal rules. **How the app works out weights, progression, targets, phases and reviews doesn't change**, except where section 3 says so.

---

## 2. How Today decides what "now" is

Put this in one pure, tested function, `src/engine/now.ts`. It takes what's done today, my order, my taps and the minutes since I last ate, and returns the one thing plus the list below it.

**These take over the whole of Today, as now:** the question after 5 or more days without an entry, a pause (vacation or ill), and a workout that's still open. For an open workout, Today shows only "Back to your workout" and "Finish here".

**Otherwise the first rule that applies wins:**

1. **What I tapped.** If I tapped something in the list, it's the one thing until it's done or I move it.
2. **The weekly review**, on the review day, once a meal is logged (this replaces "from midday").
3. **A long gap.** If I last ate 4 or more hours ago and a main meal is still open, the next open meal leads. It says why: "Time to eat something. Breakfast was over 4 hours ago." See `#today-gap`. If I tap Later or pull something else up, this rule rests for an hour, so it doesn't bring the same meal straight back.
4. **The next open thing in my order.** Default: weigh-in, breakfast, lunch, workout, dinner. So the workout sits before the last main meal.
5. **Nothing open:** "That's it for today", with the list of what I did. See `#today-done`.

**The buttons on the card**

- **Later** moves it to the end of today's list. The next one comes up.
- **Skip** (meals) is today's "Skipped". It files the meal as skipped.
- **Not today** (weigh-in, workout) puts it away until tomorrow. For the workout that's the "Not today" that exists now.
- All three show a note with **Undo**, like logging does.
- My taps and "Later" are kept for the day and forgotten at 04:00. They stay on the device (`LOCAL_META` in `lib/stamps.ts`).

**The weigh-in** leaves by itself as soon as I log food, and it's no longer offered on its own after 14:00, because an afternoon weight doesn't compare. That's the only clock time left in these rules. It can always be added with the + button.

**The workout** is offered on any day until the week's 4 are done. After that the row says "Rest day. Lower B is next, if you feel like it", stands last and never leads by itself. See `#today-rest`. If I've trained today, there's no workout row. If I pull the workout up without having eaten for 4 or more hours, its card suggests a small snack first, as now.

**A snack** shows up as a row when there's room for one: when the open meals would each have to be bigger than normal, or when all main meals are done and more than 250 kcal are left.

**"Also today", the list below the card**

- One row per open thing, in my order. **Tapping the row** makes it the one thing. **The round button** does it right away: ✓ for a usual or planned meal, + for a meal without one, ▶ for the workout.
- Everything that is a card on Today now, but isn't part of the day itself, becomes a row at the end of this list: a photo to fill in, yesterday's missing meal, eating too little, a phase that ends, a goal reached, the suggested plan. Tapped, it opens in the big card with the text and buttons it has now. These never lead by themselves.
- At most 5 rows, then "2 more".
- Leftovers from a pot appear in the card of a main meal, as they do now ("Ate the rest").
- The update notice and sync problems stay one thin line above the card, only when there's something to say. My own note stays below the list.

---

## 3. What has to change because the clock goes

I checked the code on 24 December 2026 (commit 91f1f60). These places use meal times or my training time. Search for others yourself (`.time`, `nextMeal`, `mealAt`, `settings.days`, `settings.time`).

| Where | Now | New |
|---|---|---|
| `nextMeal` in `engine/food.ts` | A meal disappears 75 minutes after its time | The next open meal in my order, however late it is |
| `mealAt` (the + button, scanning) | The meal nearest to the clock | The next open meal. All main meals done: Between meals |
| `dayPicture` in `engine/targets.ts` | Meals whose time has passed no longer count as ahead | Every open meal counts as ahead. Shares, the 1.5× limit and the sentences stay |
| `useFoodDay`, widget, reminders | Sort meals by time | My order |
| `PLAN_AHEAD_MIN` in the add sheet | A meal more than 60 minutes away starts as "planned" | Adding to the next open meal means eaten. Adding to a later one starts as planned. One tap still switches it |
| `TODAY_HOURS` | Evening and late texts by hour | "What's left today" once only one main meal is open. "That's it for today" once nothing is open |
| `snackTime`, eating too little | "Add a snack at 11:00", also shown at 19:50 | "A snack of about 260 kcal would help." The button switches the snack on in Your day |
| Preferred days and "around 18:30" | Decide whether today is a training day | Not used any more. Remove them from Programme and the quick start. Ask "How many workouts a week?" instead, for picking 3× full body or upper / lower |
| `planLine`, end screen | "Rest day. Next: Lower A, probably tomorrow" | "Lower B is up next, on whatever day you like." |
| `engine/widget.ts` | Items labelled with times | The same rules as section 2, no times. The gap rule can use the item's `from`, so Android's side needs no new logic |
| `docs/taps.md` | | Count again. Every budget in 10.3 still holds |

**Your day** (`#your-day`) replaces Meal times and Reminders: my order (drag, plus "Move up" and "Move down" for a screen reader), which meals I have, the workout and snack switches, and the gap. Each meal's share of the day and "counts for a full day" stay adjustable: tap a meal to open them.

**Existing data must survive.** Sort the meals by their time once, then use the order they're saved in. Keep writing the `time` field, because old backups and an older version on the laptop still read it. Do the same after restoring an old backup. Note in the synced data that it's been done, so the laptop doesn't sort by time again after I've changed the order on the phone. Before the app changes old data, it writes a backup, like the one before a restore. Keep `days` and `time` in the training settings, unused.

### The goal "Meals at regular times"

It compares each meal with its set time, so flexible days would count as failures. It becomes **"No long gaps between meals"**.

- A day counts as good if no two meals or snacks in a row were more than **6 hours** apart, from the first to the last food of the day.
- Only complete days count. Pauses and days that aren't complete are unknown, not bad.
- If two main meals were logged within 20 minutes of each other, I was catching up. That day is unknown too.
- Name: "No long gaps between meals, 80 % of days". Progress: "90 % of days without a long gap lately. Goal 80 %."
- The weekly review says "No long gaps between meals.", "No long gaps on most days." or "There were long gaps on most days."
- Keep the stored kind (`regular`) and its target of 0.8, so my existing goal carries over.
- 6 and not 4 hours: breakfast at 10:20 and lunch at 14:35 is a normal day.

**This needs correct times.** Entries only store when I tapped, and I can't change that today. Add **"Eaten at"** to the entry sheet, preset to the time of logging. The gap rule, the note and the goal all use it.

### The note after a long gap

One quiet notification replaces the reminders per meal.

- It comes **45 minutes after the gap is reached**, so 4 h 45 min after I last ate by default, and only if a main meal is still open.
- **At most once a day.** None between 21:30 and 8:00: if it would fall in there, it's dropped, not moved.
- Before the first meal, count from the first thing I did in Rack that day. If I haven't touched Rack at all, it stays silent.
- None on a pause or when food tracking is Off.
- Text: "It's been a while since breakfast." Buttons as now: "Ate my usual" (only if the next open meal has one), "Skipped", "Open". Answers are kept by Android first and taken over later, as now.
- **On by default**, with a switch in Your day. Ask for the notification permission the first time it's needed, with one sentence why. If I say no, switch it off and say so in Your day.
- Reuse what `MealReminders.kt` already does right: it survives a restart, an app update and a change of time zone.

### The numbers, all in `src/engine/tuning.ts`

| Number | Value | From |
|---|---|---|
| Gap until food leads | 4 h, adjustable 3–6 h in Your day | the existing snack rule |
| Note after the gap | 45 min | the existing reminder rule |
| Notes a day | 1 | me |
| Gap rule rests after Later | 60 min | suggested |
| Longest gap for the goal | 6 h | suggested, tell me if it judges oddly |
| Two meals logged together | 20 min | suggested |
| Room for a snack | 250 kcal | suggested |
| Weigh-in offered until | 14:00 | suggested, was 12:00 |

---

## 4. The look

`docs/redesign.html` holds the exact values. Where this section and the page differ, the page wins.

**Colours.** Replace the values in `@theme` and `html.dark`. Add what's missing.

| Name | Light | Dark | For |
|---|---|---|---|
| bg | `#EFF3EE` | `#0D1713` | Page |
| card | `#FFFFFF` | `#16241D` | Lists, tiles, tab bar |
| fill | `#E0E8DF` | `#22352C` | Round buttons, tracks |
| line | `#DDE5DC` | `#24372D` | Hairlines inside lists |
| ink | `#14241D` | `#EEF4ED` | Text |
| soft | `#4F5F58` | `#A5B6AC` | Second line of text |
| hero | `#17392E` | `#1E4536` | The big card, workout screens |
| on hero | `#F2F7F1` | `#F2F7F1` | Text on it |
| hero soft | `#BACFC4` | `#C2D6CB` | Second line on it |
| hero fill | `#28503F` | `#2C5A48` | Panels and buttons on it |
| hero line | `#2F5A48` | `#356653` | Hairlines on it |
| accent | `#FFB184` | `#FFB184` | The one loud button |
| on accent | `#2B1206` | `#2B1206` | Text on it |

- **Apricot is only for the one next action on a screen**, plus progress inside a workout and planned food on a bar. Everything else is fill or plain text.
- `danger` stays for deleting and the pain rules, `warn` for the safety bars (`#F5D98E` with `#3A2A00` on it). Never red for food or weight. Meaning is never carried by colour alone.
- **Lettering:** Manrope 500, 600, 700 and 800 from `@fontsource/manrope`, bundled for offline use. Remove both IBM Plex families. Normal case everywhere: no capitals, no typewriter letters, no boxed 01, 02, 03. Numbers that change keep their width (`tabular-nums`).
- **Shapes:** the big card 34 px corners, lists 30, buttons and chips fully round. No outlines around controls, no heavy rules. One soft shadow, under the tab bar and the undo note.
- **Sizes:** main button 60 px high, Done in a workout 84, round buttons 48, in a workout 64. Body text 15–17 px.
- **Tab bar:** floating, with icons and names, and a **+** in the middle: Food, Workout, Weigh-in, Hike or bike.
- **Drawings:** one per kind of card (scale, breakfast bowl, dinner bowl, empty plate, rack, night). They're inline SVG in `docs/redesign.html`. Turn them into small components. Don't use pictures from elsewhere. For a usual meal that isn't oats, use the plate.
- **Motion:** a new card rises 18 px and fades in over 320 ms. Nothing moves with "reduce motion" on.

**Change the shared parts first**, so most screens follow by themselves: `src/index.css`, `components/ui.tsx`, `inputs.tsx`, `Sheet.tsx`, `Toast.tsx`, `Confirm.tsx`, `Week.tsx`, `LineChart.tsx`, `Plates.tsx`, `SideNav.tsx` and the tab bar in `App.tsx`. Colours also live in `index.html`, `res/values/colors.xml`, `res/values-night/colors.xml` and the widget's layout.

**Leave the app icon as it is** for now.

---

## 5. Screen by screen

- **Today** (`#today-morning`, `#today-meal`, `#today-train`, `#today-gap`, `#today-done`, `#today-rest`): the header has the day, the phase and the week's dots. Tapping the dots or the phase opens the phase, as now.
- **Eat** (`#eat`): one sentence, two bars, the next open meal as a card, then what I've eaten with the time I ate it. Keep the band of the calorie target visible on the bar. Carbs and fat open with a tap on the bars. The arrows still go to other days and to planning. Shopping list, my meals and this week stay reachable below the list.
- **Add food** (`#add`): my usual foods for that meal first. Rough guess, Photo, Describe, Numbers, search and scan sit at the bottom, near my thumb. Tapping the title changes the meal. "Skipped", "Between meals", "Same as yesterday" and the planned / eaten switch stay.
- **Train** (`#train`), **Progress** (`#progress`), **Settings** (`#settings`). Progress gets short: weight, the four lifts, then Goals and Phases. The lift charts open when I tap a lift. Measurements, what I burn and "Copy summary for Claude" move behind a "More" row at the end. Nothing is removed.
- **Before a workout** (`#ready`): the check-in is one line, "Feeling ok today", and Change opens the three questions. "Something hurts" stays visible. The offers and the "yesterday already worked your…" hint stay.
- **During a workout** (`#set`, `#superset`): always on dark green, in light mode too.
  - **"Done as planned" is fixed to the bottom of the screen, always in the same place.** At the start of a superset it's currently 134 px below the edge of a 915 px screen. Check every state: warm-up, heavy set, superset, bodyweight, bands, with a set-up note, with the safety question. If it gets tight, the part above scrolls, never the button.
  - "How many more could you have done?" belongs on the rest screen. Once the rest is over, it no longer sits on top of the next set. The preselected answer is stored as now, because the progression uses it. Two exceptions stay on the set screen: when my answer sets the next weight (finding the weight), and when there's no rest after that set.
  - "Why this weight" is one line, or behind the small i when space is tight. My set-up note is always visible.
  - Skip and + Set move under More, together with Undo last set.
- **Rest** (`#rest`) and **after a workout** (`#done`): keep the tone. No praise, no points.

**Screens I didn't draw** (quick start, phases, goals, review, meal builder, history, exercises, gym, AI helper, sync, shopping list and the rest) use the same parts: page background, white lists with hairlines, one apricot button at most. Don't invent new patterns. If a screen really needs one, show me first.

**The laptop version** keeps its side menu, its session list and its sizes, with the new look and a "+ Add" entry in the menu. Today stays one column.

---

## 6. Don't change

- Tap budgets (10.3), the tone (10.5), the 04:00 day, Undo everywhere, haptics.
- Touch targets: at least 56 dp in a workout, 48 dp elsewhere.
- Training, targets, phases, reviews, sync, backups and their file format.
- No streaks, badges or guilt. A day without entries still just looks empty.
- Don't add features I didn't ask for.

---

## 7. Checks

- Tests for `now.ts`: every rule in section 2 and their order, "Later" and Undo, eating before weighing in, training before eating anything, a lunch logged at 16:30, "Later" during a long gap with only one meal open, all meals skipped, the week's 4 done, a pause, after midnight but before 04:00.
- Tests for the goal (catch-up logging, a snack that breaks a gap, one meal only), the note (quiet hours, once a day, pause) and the change of old data, including restoring an old backup.
- Unit tests in both time zones, the Kotlin tests, `npm run synccheck`, `npm run taps`.
- Screenshots with `npm run screens`, light and dark, at 412 × 915, and once with large system font. Compare them with `docs/redesign.html` side by side yourself before you show me, and fix what's off. Update `scripts/screens.mjs` where buttons get new names.
- Text contrast at least 4.5:1, light and dark.
- Search for leftovers: IBM Plex, `#ff5b1f`, `uppercase`, `border-ink`.

---

## 8. Update the spec

- **10.6 Look:** replace "Logbook" with this look, so nobody brings the square corners back. Say that it was chosen on 24 December 2026.
- **10.1** (the table by time of day): replace with section 2 of this file.
- **5.1** (preferred days), **6.1** (meal times, reminders), **3** (the goal), **10.2**, **10.7** and the numbers above: bring in line.
- **13:** add Stage 8. The 4 weeks without new features still start when I'm back in mid January.
- `docs/redesign.html` takes the place of `docs/mockups.html` and its script, also in the README.

---

## 9. Build order

Stop after each step. Each one ends with tests green, a release I can install, screenshots, a checklist for my phone of at most 10 points, and a short honest list of what you're unsure about.

- **Step A: the look.** Shared parts, colours, lettering, tab bar, and all workout screens, including the fixed Done button. Today and Eat only get the new look and still follow the old rules.
- **Step B: Today without a clock.** Sections 2 and 3: Today, Eat, Add food, Your day, the goal, "Eaten at", and the change of old data.
- **Step C: the rest.** The note, the widget, Progress, Settings, the laptop, the quick start, every screen I didn't draw, and the spec.

The files are public on GitHub: made-up data only, no weights, photos or records of mine.

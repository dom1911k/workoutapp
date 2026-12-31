# Build prompt: my home gym, food and weight app

Working title: **Rack**. Android only, for me alone, on a Pixel 9.

**Start here, Claude Code:**

1. Save this whole file as `docs/SPEC.md` in the new repo, so later sessions can read it.
2. Read it fully. Look at `github.com/dom1911k/Travel-quest-log` (my last app, same stack) and reuse what section 12 lists.
3. Tell me in under 15 lines how you'll approach Stage 0, plus any question that really blocks you. If nothing blocks you, start.
4. Build **Stage 0 only** (section 13), including the mock-ups. Then stop, give me a test checklist for my phone, and wait for my OK on the look.
5. In later sessions, read sections 1, 10 and 15 plus the ones the current stage needs.

I don't read code. Explain results and problems in plain English.

---

## 1. What this app is for

I train at home in a squat cage with a barbell, dumbbells and resistance bands. I was stronger than I am now, and I know what it felt like when training and eating were going well. I want to get back there and then past it, without getting hurt.

The app has four jobs:

1. **Train:** tell me exactly what to do today, based on what I can do now, not what I could do once.
2. **Eat:** make sure I eat enough, at regular times, with enough protein. Too little counts as a miss just as much as too much.
3. **Steer:** adapt everything to the phase I'm in. Right now that's getting back into it, then losing a little fat while keeping muscle. Later it will be something else.
4. **Look back:** connect me to my earlier successes and show how close I am to them.

**It is working if**, after 8 weeks: I trained about 4 times in most weeks, I know roughly what I eat without it feeling like a job, my weight trend moves the way the phase says, my main lifts are holding or climbing, and nothing hurts.

### Principles (these win over any feature below)

- **One obvious next thing.** Opening the app shows what to do now, not a dashboard.
- **Fast beats precise.** A set that went as planned and a usual meal each take one tap. Section 10.3 has the limits for everything else.
- **Rules, not magic.** Every suggestion comes from a fixed rule and can show its reason in one sentence ("All sets hit 8 reps with 2 in reserve, so +2.5 kg"). AI may help me **enter food** (6.6). It never sets targets, training or the weekly suggestion.
- **I decide.** The app proposes, I accept, change or skip. It never blocks me.
- **The app makes big changes once a week only.** It proposes new calorie targets, phase settings or programme changes in the weekly review (section 8), never in between. Swapping an exercise, pain, equipment and corrections are possible any time. If I change a target by hand mid-week, it works, starts the next morning, and is noted in the change log. One sentence reminds me the review is on Sunday.
- **Ask late, ask little.** Never ask for something before it's needed, and never ask for something the app can work out.
- **No streaks, points, levels, badges, percent-complete days, or guilt.** A missed day just looks empty. Never red for food or weight.
- **Missing data is "unknown", never zero.** A day I didn't log must not look like a day I didn't eat.

---

## 2. Phases: the thing everything hangs on

Exactly one phase is active at a time. It sets the calorie and protein targets, the expected weight trend, how training progresses, and how much I have to track.

| Phase | For | Calories vs. maintenance | Expected weight trend per week | Training emphasis | Default length |
|---|---|---|---|---|---|
| **Re-entry** | Coming back after a break | Maintenance | Roughly flat, not judged | Find current strength, build up slowly | 1–4 easy weeks, by the time off (5.4) |
| **Cut** | Lose fat, keep muscle | Below, max 20% | −0.25 to −0.75% of bodyweight, aim −0.35%, or −0.5% if I choose faster (6.5) | Keep the weights heavy, hold or gain strength | 6–10 weeks |
| **Maintain** | Hold, consolidate | Maintenance | Within ±0.25% | Normal progression | Open |
| **Build** | Gain muscle | +5 to +10% | +0.1 to +0.25% | More sets, push progression | 8–16 weeks |
| **Peak** | Go for a lift record | Maintenance or slightly above | Flat or slightly up | Fewer reps, heavier, fewer extras | 4–6 weeks |

**Pause** isn't a phase. It puts the current phase on hold for a vacation or illness (6.7).

- A phase has: type, start date, planned length, targets, linked goals, and a one-line "why I'm doing this" that I write myself.
- **Tracking depth per phase:** *Full* (calories, protein, carbs, fat), *Light* (meals eaten and protein only), *Off* (weigh-ins only). Cut, Build and Re-entry default to Full, Maintain to Light. I can change it per phase.
- With Light or Off there are no calorie averages, so the learned maintenance (section 7) stays frozen. If the weight trend then leaves its band for 3 weeks, the review suggests 2 weeks of Full tracking instead of guessing a new target.
- **Changing phase** shows a before/after of what changes (calories, protein, sets, rep ranges) and asks once. Nothing is lost; old phases stay in a timeline.
- **At the planned end** the app asks: extend, move on, or take 2 weeks at maintenance first. It suggests a maintenance break after 10 weeks of cutting. Once I've answered, the question is gone, and the answer says exactly what happens ("Cut starts tomorrow."), with Undo. If the next phase starts tomorrow, the line on Today says so: "Re-entry, last day. Cut from tomorrow." I can still change my mind on the Phase page: "Stay in Re-entry", or another phase (added 30 December 2026).
- **A phase that hasn't had a single day is never lost** (added 30 December 2026): if I choose another one before it has started, it goes back to the front of the plan. Only a phase put in between (the easy weeks after a break, a maintenance break) goes away, because it belongs to the phase it held.
- **How it went** (added 30 December 2026): a phase that ends gets a page with that name, opened from the end card, and later from the phase timeline. It shows the phase with its dates, weeks and my "why", the weight trend at the start and end, the main lifts at the start and end (heavy set and estimated max), workouts per week, average calories and protein on complete days, my sentences from its weekly reviews, and one optional field: "What made it work, or what got in the way?" One tap saves it to My best times as one entry with a copy of the numbers.
  - Facts only: no rating, no score, no comparison with other phases. Paused days don't count. A Re-entry shows its weight without judging it.
  - "Not enough logged" stands where there are fewer than 5 complete days, a main lift was done in fewer than 2 workouts, or the weigh-ins span less than 7 days.
  - Not saving has no consequences, and the page stays in the timeline.
- **Suggested first plan:** Re-entry 3 weeks → Cut 8 weeks → Maintain 2 weeks → I choose. Show this as a proposal I can edit. The weeks of the first Re-entry count from the first workout (added 24 December 2026), so they can't run out between setting Rack up and training. How many they are follows from my answer to "When did you last train regularly?" (5.4, changed 31 December 2026).

## 3. Goals

I want several goals at once, and different ones per phase. **Every phase comes with sensible goals already set**, so I never start from an empty form. Example for a Cut: main goal weight trend (Push), bench (Hold), 4 sessions a week (Push).

- **Types:** reach a lift (weight × reps, or estimated 1-rep max), bodyweight trend in a range, sessions per week, protein average, no long gaps between meals, waist measurement, and a custom number.
- **No long gaps between meals** (changed 24 December 2026, it was "meals at regular times"): a complete day is good if no two meals or snacks in a row were more than 6 hours apart, from the first to the last food of the day. Pauses, days that aren't complete, and days with two main meals logged within 20 minutes of each other (I was catching up) are unknown, not bad. Target: 80 % of days.
- **Role:** each active goal is **Push** (I'm working to improve it) or **Hold** (it just mustn't get worse). Maximum **one main Push goal and two others** at a time. Everything else is **Parked**, visible but quiet.
- **A lift goal above what I can load** says so while I set it: "Your plates go up to 80 kg." (added 30 December 2026). Without reps the goal is an estimated max, so it also says which set would show it: "80 kg × 6 would show this max."
- **Conflict check** when I activate a goal, in plain words, and I can overrule it. Examples: an all-time bench record as a Push goal during a Cut → suggest Hold now, Push in Peak. Faster weight loss than 0.75% a week → explain it costs muscle and strength. Build and Cut goals together → ask which comes first.
- **Progress** shows where I started, where I am, and a range for when I might get there ("between late March and early May"), never a single promised date. No estimate until there are 4 weeks of data.
- **When a goal is reached:** one calm card with three choices: hold it, set the next one, or park it.

---

## 4. First start

**I must be able to do my first workout within 3 minutes of opening the app.** A long questionnaire would kill it on day one.

First screen: *Start fresh* or *Restore from a backup*, and what happens to my data: "Your data stays on this phone. Laptop sync and the AI helper are off until you switch them on." (wording from 30 December 2026).

**Quick start (the only things asked up front, one per screen, back always works):**
1. **Me:** height, birth year (empty, with "YYYY", so it doesn't look filled in), sex (the calorie formula needs it), current weight, how active I am outside training.
2. **My gym:** cage with safety bars yes/no, pull-up bar yes/no, bench none/flat/adjustable, barbell weight, number of **pairs** of each plate, dumbbells (fixed pairs, or adjustable with min, max and step), bands with name and light/medium/heavy. Preset my gym: a 12.5 kg bar, one pair each of 15, 10, 5, 2.5 and 1.25 kg plates, and dumbbells from 2 to 12 kg (corrected 30 December 2026; a gym that's already saved is never changed by itself, Rack asks me once to check it), so I only correct what's different, and let me finish the details later.
3. **Training:** when I last trained regularly (under 10 days, 10–20 days, 3–4 weeks, 4–8 weeks, over 8 weeks ago; changed 31 December 2026), with what follows from it: "3 easy weeks, then the Cut." Then how many workouts a week (3 × full body or 4 × upper / lower), usual session length. No days and no time of day (changed 24 December 2026, see 5.1).
4. **Does anything hurt right now, or is there an old injury to respect?** Body area and what triggers it. "No" is one tap.

**Asked later, when it's needed:**
- **Exercise preferences:** show the exercises of my first week only, with *Like it*, *Fine*, *Don't want to*, *Can't right now*. Everything is "Fine" until I say otherwise. New exercises get the same question the first time they come up: once, after their last set, and no answer means *Fine* (changed 30 December 2026, it was on the screen from the first set on). Only "Like it" and "Fine" are ever suggested.
- **My usual breakfast:** the first time I open Eat, or the first morning.
- **What I could lift before:** on "Get ready", for main lifts I haven't done yet (5.3, changed 30 December 2026). Only if I skip that, a card after the first workout asks for my old records.
- **Permissions:** each at the moment it's needed, with one sentence why. Notifications are asked when I start my first rest timer, or when the first note after a long gap would be due (6.1).

A **second equipment profile** ("Travel: bands only") can be added any time.

---

## 5. Training

### 5.1 Week structure

- Target: **4 sessions a week**. Default programme is Upper A, Lower A, Upper B, Lower B. Also ship 3× full body, for weeks or months when 4 isn't realistic.
- **It's a queue, not a calendar.** The next session is always the next one in line. If I miss Tuesday, I do that session on Wednesday. Nothing is ever "missed" or overdue.
- **No preferred days and no training time** (changed 24 December 2026). My days aren't regular, so any day can be a training day. Rack says "Lower B is up next, on whatever day you like." Today offers the workout before the last main meal, on any day, until the week's sessions are done; how that works is in 10.1.
- If I trained the same muscles yesterday, suggest a rest day or a Short session that avoids them. I can ignore it.
- The week shows 4 dots that fill up, and more if I do more. They reset on Monday without comment.
- **Every session comes in three sizes:** *Full* (35–50 min), *Short* (20–35 min: main lift plus one pair of exercises), *Minimum* (10–15 min: one main lift, or bands only). (Lengths corrected 30 December 2026: they said 50–60 and 25–30, but the plans never came to that.) All three fill a dot. History shows honestly which size it was. I can switch size before or during a session, and the app keeps the most important work. The queue moves on after any size.
- **Free session:** pick exercises myself. Also fills a dot.

### 5.2 Programme slots

A programme is made of **slots by movement**, not fixed exercises. The app fills each slot with the best exercise I can and want to do. Swapping offers only sensible alternatives for that slot, either for today or for good.

| Session | Main lift | Then | Then |
|---|---|---|---|
| **Upper A** | Horizontal push, heavy (bench press) | Horizontal pull | Push-up, vertical pull, rear shoulder + triceps |
| **Lower A** | Squat, heavy | Light hip hinge (Romanian deadlift) | Single-leg, core |
| **Upper B** | Vertical push, heavy (overhead press) | Vertical pull | Lighter bench variation, row, biceps + side shoulder |
| **Lower B** | Hip hinge, heavy (deadlift) | Light squat variation | Leg curl, core or carry |

The bench pattern comes up twice a week because getting my bench back matters to me. Accessories are paired as supersets to save time. **Think like someone in a small home gym:** never pair two exercises that need the cage or the barbell set up differently, and order exercises so I change plates and set-up as little as possible.

**The sets are spread evenly** (changed 31 December 2026, after comparing the plan with the big reviews). Chest and hamstrings got 6 sets a week, upper back and glutes 16.5. Research puts about 10 a week per muscle as a good amount for growth, with less and less gain from more. An exercise that only helps a muscle counts as half a set. Three exercises are swapped, with no extra sets and no extra time:

| Slot | Before | Now |
|---|---|---|
| Upper A, first pair | seated dumbbell shoulder press | push-up (or incline dumbbell press) |
| Upper B, last pair | band pull-apart | lateral raise |
| Lower B, pair | rear-foot-elevated split squat | band leg curl |

| Sets per week, with my gear | Before | Now |
|---|---|---|
| Chest | 6 | 9 |
| Hamstrings | 6 | 9 |
| Thighs | 13.5 | 10.5 |
| Glutes | 16.5 | 13.5 |
| Upper back | 16.5 | 13.5 |
| Lats, triceps, biceps | 9 | 9 |

- **My own swaps always win.** I'm told about the three changes once, on Train, with "Keep the old one" for each.
- **Push-ups** follow the table for bodyweight exercises (5.4). At 25 reps with 2 or more left, Rack offers in this order: feet up, a band across the back, 3 seconds down. Fewer than 10 in every set, near the limit: hands raised on the bench. Once I can do 25 of those, the normal push-up comes back.
- **Calves** get nothing by default. A calf raise is in the library and offered as a swap for the core exercise on Lower B.
- The card about fresh accessories below never undoes this: for these three slots it only offers an exercise of the same kind.

**With light dumbbells** (added 30 December 2026; mine stop at 12 kg each). When the heaviest dumbbell is under 16 kg, some exercises can't be hard enough, so the defaults change:

| Slot | Default with heavier dumbbells | With light ones |
|---|---|---|
| Upper A, horizontal pull | One-arm dumbbell row | Barbell row (a block of its own, so no clash with the bench) |
| Upper B, row | One-arm dumbbell row | Band row (easy on the lower back, no second barbell next to the bench) |
| Lower B, core or carry | Farmer's carry | A core exercise |

- The 3-day programme does the same in its rows and its carry.
- Split squats, curls, triceps and shoulder raises stay with dumbbells and bands, with more reps (5.4).
- **My own swaps always win.** If a default changes, I'm told once, with "Keep the old one".
- When I swap, what my dumbbells are too light for comes last, with "light with 12 kg".

**Fresh accessories at the start of a phase** (added 30 December 2026): in the first 2 weeks of a Cut, Maintain, Build or Peak, Train shows one card: "Same accessories, or some new ones?" Nothing on Today. It opens a list of the accessories, each with one alternative for the same slot: one my gear allows, that I like or find fine, that isn't in the programme already, and that doesn't load an area with a current injury or with pain logged in the last 2 weeks. Everything stays unless I switch it.
- Main lifts and their lighter versions are never in the list. Neither is an accessory that changed in the last 6 weeks (swapped for one workout only doesn't count).
- It's asked once per phase. Not in Re-entry, on a pause, or in a maintenance break inside a Cut.
- The old exercise keeps its history. If it comes back while I kept training, it starts at its old weight (5.4).

**Exercise library:** ship about 65 exercises that need only a barbell, dumbbells, bands, a bench, a pull-up bar or bodyweight. Each has: movement pattern, equipment, main and secondary muscles, default rep range, load type, smallest step, 2–3 short technique cues, swap group, and which joints it loads most. One of the cues says how deep (added 31 December 2026), for example "Bar touches the chest" or "Arms straight at the bottom", with one line below: "As deep as it feels good, without pain." Holds and carries have none. I can add my own. No images or videos needed; a "search for a video" link is enough.

**My set-up note per exercise** ("pins at hole 7, bench on 3, narrow grip"), always visible when that exercise comes up.

### 5.3 Finding my starting weights

- My old records are **never** used as today's weights. They only give a cautious first guess.
- **"What could you lift before? A rough number is enough."** (added 30 December 2026): asked on "Get ready" for each main lift of that workout that has no record and was never done, as weight × reps. It's saved as an earlier record *from memory*. "I don't know" is a full answer, asked once per lift. If I skip it, the first set asks one thing instead: "What would you manage for 8, easily?" The test sets start there.
- First guess for a set of 8: half of my old best estimated 1-rep max. Without a record: start with the empty bar or lightest dumbbell. (Changed 31 December 2026: it was 65%, 60% or 50%, by the time off. But an old best can be years old even if I trained last month, and then the very first test set could be too heavy.)
- **In the easy weeks after a break, the sets to find a weight are the workout, not an extra** (added 31 December 2026). What the easy weeks are is in 5.4.
  - **Step 1:** at most 3 sets for a main lift and 2 for a second one, and no work sets after them. After "10+" up to 10% more; with 5–9 left the weight stays. So I never get close to my limit.
  - **Step 2:** it goes on from there, at most 3 sets in total. After "10+" up to 12.5% more; 5–9 left is enough for this week. (20% was the plan. But after an honest "10+", 20% more can leave only 2, and no set in this step may end with fewer than 3 left.)
  - Below 17.5 kg in step 1 and 20 kg in step 2, one plate step is always fine, otherwise it stays near the empty bar.
  - **Step 3:** now it finds the real weight, about 4 left, with the usual steps below. At most 4 sets in total.
  - **Dumbbells and bands** stay at their first weight in step 1, one size lighter than their usual start. From step 2 on, after "10+": more reps, then the next dumbbell. The next band waits until the easy weeks are over, because nothing says how much heavier it is.
  - **Easy sets are a floor, not my level.** The first heavy set after the easy weeks is never lighter than the last work sets in them.
- Outside the easy weeks, and in their last step, each main lift without a weight gets a **calibration**: build up in small steps, stop at about 8 reps with 3–4 left in reserve. The app works out my current level from that. After a test set with 5 or more left, 60 seconds of rest are enough; the long rest comes before the first real set (changed 30 December 2026). The first time, that screen says once: "Too light? Tap the weight and type your own."
  - **A test set must never be a failed set** (changed 30 December 2026). "5 or more" can mean 5 or 20, so **in test sets only** the answers are 0, 1, 2, 3, 4, **5–9** and **10+**. With 5–9 left the next test set is up to 10% heavier, at least one plate step. With 10+ left it's up to 20% heavier, at least two plate steps. With 4 or fewer the weight is found. For the estimated max, 10+ counts like 5+: 12 reps in total at most. Until then the next set was up to 25% heavier after any "5+", and with an old record that often ended with 0 left or fewer than 8 reps: in 33 to 99% of cases on the bench press. With honest answers it's now 0%, for a real max from 45 to 100 kg (bench press) and 60 to 130 kg (squat) and an old best of 1.15, 1.4 or 1.8 times that. Below 25 kg one plate step is more than 10%, so there a test set can still end with 0 left.
  - At most 7 test sets in one workout, in the easy weeks 3 or 4 (above). That's the price of the smaller steps: from the empty bar, without a record, they often aren't enough, and that's better than a failed set.
  - **If it was still 5 or more after the last test set, the weight isn't found** (changed 30 December 2026): I train with the heaviest weight I did, Rack says "Not found yet, we go on next time", and the next session goes on from there. As soon as a session has found it, the one that didn't is left out of my current level. If I don't answer, the same weight comes once more, then it's enough for today and the next session starts with that weight again. With every plate on the bar it says that's all I can load, and that this is no estimated max.
- Estimated 1-rep max = weight × (1 + (reps + reps in reserve) / 30). Only use sets where reps + reserve is 12 or less. My "current level" for a lift is the average of the best set from the last 3 times I did it.
  - Settled 21 December 2026, and for the first weights since 30 December 2026: when a "5+" answer would take a set past 12, it counts as exactly 12 instead of being dropped (still the careful side). A set without an answer takes the smallest answer of a later set with at least the same weight and reps. Records (§9) use the same rule, so a best and the chart never disagree.

### 5.4 Progression

Progress depends on how many more reps I could have done ("in reserve"). In the app this is a plain question: **"How many more could you have done?"** with chips 0, 1, 2, 3, 4, 5+ (in test sets 5–9 and 10+ instead of 5+, section 5.3). **Ask it only after the last set of an exercise, the main heavy set, and calibration sets.** For all other sets it's optional.

| Phase | Main lifts | Accessories | Target reserve |
|---|---|---|---|
| Easy weeks (Re-entry) | their own table below, by the time off | | |
| Cut / Maintain | 1 top set of 4–6, then 2 sets of 6–8 at −10% | 2–3 × 10–20 | 1–3, light weights 1–2 |
| Build | 1 top set of 5–8, then 3 sets at −10% | 3 × 10–20 | 1–2 |
| Peak | 1 top set of 2–5, then 2–3 sets at −10% | 2 × 10–15 | 1–2 |

*Changed 30 December 2026: heavy on the barbell, many reps with dumbbells and bands. Mine stop at 12 kg each.* Barbell lifts that aren't the main lift of the day (Romanian deadlift, lighter bench, front squat, barbell row) are 3 × 8–12 in Cut, Maintain and Build. Slower progress is fine; where a rule could go either way, the slower one wins. No extra sets.

Rules, checked per exercise after every session. Rules 1 to 5 are for the barbell; dumbbells, bands and bodyweight have their own below:

1. **All sets reach the top of the range, and the last one with the target reserve or more** → next time, add the smallest step my plates allow. Lower-body barbell lifts may take two steps.
2. **Inside the range** → same weight, try for one more rep somewhere. **With 0 left on a barbell lift** (changed 30 December 2026): the same weight and the same reps. "Nothing left last time, so the same again."
3. **Below the range once** → repeat the same weight. **Twice in a row** → take 10% off and build back up.
4. **Last set logged as 5+ in reserve** → the jump may be bigger, up to 10%. On barbell lifts this counts **inside the range too** (changed 30 December 2026): the next weight goes up right away, by up to 10% and at least one step. "5 or more left at 45 kg, so 47.5 kg today." **As long as 5 or more are left, the reps stay where they were** (changed 30 December 2026; they used to start at the bottom of the range again, and that could make the set easier). It doesn't apply in the easy weeks or on the way back after a break: a gradual return matters more than speed. It never applies within 14 days after pain in that movement (then rule 1's normal step is the most), after a session below the range, or after a gap (the table below wins).
5. *(Dropped 30 December 2026: it was for a heavy main lift with dumbbells, which now follows the rules for dumbbells below.)*
6. **In the easy weeks after a break** (changed 31 December 2026): the table "After a break" below decides. In steps 1 and 2 nothing goes up from session to session because it was easy, so rules 1 and 4 rest. It's meant to be easy.
7. **During a Cut:** don't lower the weights because I'm cutting. If performance drops, cut accessory sets first, not the main lift.
8. Bands and bodyweight follow the table for light weights below. Assisted pull-ups progress by lighter assistance.
9. **Main lifts with one heavy set and lighter sets:** only the heavy set decides about progress. The lighter sets follow at −10%. If they fall below their range twice, make them 5% lighter.
10. **The same exercise in two roles is tracked separately.** Heavy bench on Upper A and lighter bench on Upper B each have their own weight and progress.
11. **When the rep range changes** (after the easy weeks, new phase), calculate the new weight from my current level for the middle of the new range at the target reserve, round down to a loadable weight, and go at most 5% above the heaviest set of the last 2 weeks.
    - **Fewer reps must never make a lift easier** (added 30 December 2026). When the reps go down and the last session went well, the weight goes up by at least one plate step, if my current level allows it. Below 50 kg that's more than 5%; above that the 5% stay the limit. Rule 12 must not undo the step.
    - **As long as 5 or more are left, the reps stay where they were**, inside the new range: the first heavy set of a Cut is 45 × 6 and not 45 × 4.
    - After pain in that movement (14 days, as in rule 4) or a session below the range, neither applies: at most 5%, and the reps start at the bottom.
12. **Fewer plate changes** (added 16 December 2026): whenever a weight is worked out rather than earned (warm-ups, lighter sets, taking 10% or 5% off, a new rep range, a lighter week), pick from the loadable weights within 2.5 kg of it the one that needs the fewest plates moved from the set before, counting plates taken off and put on one side. On a tie, the closer weight, then the lighter one. Never for the heavy set's progress in rule 1, and never above the cap in rule 11.

**Dumbbells, bands and bodyweight** (new 30 December 2026), whatever their role that day. That includes a dumbbell exercise in the place of a main lift, say because the bench press hurts: it was left out at first, and in the simulation it stayed at "5 or more left" for 16 weeks (12 kg × 12, nothing harder offered).

*Finding the weight.* Rack asks after every set and goes up one dumbbell at a time. It goes on next session, one higher, until a session ends with fewer than 5 left. With the heaviest dumbbell already in hand it adds 5 reps instead.

*After that, the last answer decides:*

| Left at the end | Next time |
|---|---|
| 5 or more | 3 more reps in every set (5 more with the heaviest dumbbell or band, or while the next one up was just too much) |
| 3–4 | 1 more rep in every set |
| 2 | 1 more rep in one set |
| 1 | the same again |
| 0 | 1 rep fewer in every set |

- **The next dumbbell** comes when I'd still manage about 10 reps with it and have 2–3 left: after about 20 reps for 10 → 12 kg, about 22 for 8 → 10, and at 25 reps below that. From 4 to 6 kg and from 2 to 4 kg the step is half the weight or more, so it takes 25 reps **with 5 or more left**: 10 reps with the next one wouldn't be possible before.
- **Too heavy** (fewer reps than the range): next time straight back to the lighter dumbbell, for the reps that take the same effort: "12 kg was a bit too much, so 10 kg for 15 reps." The heavier one is tried again after 4 sessions at the earliest.
- **A new rep range never changes the dumbbell**, and not the reps either: they go on from last time. In a Peak that can be more than 15.
- **Bands and bodyweight** use the same table. The next band comes at the top of the range with 2 or more left. Timed exercises go in steps of 5 seconds, up to 90.
- After pain, after a break, in a lighter week, and when an exercise comes back after a swap, the usual rules stay.
- Rack never announces a next set when there is none. It says what happens next time.

*When the weight isn't enough any more:* 25 reps in every set, 2 or more left, and nothing heavier to take. The end screen asks once per exercise: "12 kg is getting light for this one", and offers what fits, in this order:
1. a barbell exercise for the same slot, if it doesn't clash with the one it's paired with
2. the one-arm or one-leg version
3. slower: 3 seconds down, 1 second pause. The reps start again at 12, and the set screen says "3 seconds down". Swap has the way back to normal speed.

"Keep it as it is" is a full answer.

**When all my plates are on the bar** (new 30 December 2026; 80 kg with one pair of each):
- The reps go on from where I was, one at a time, up to 12. They never drop because the plates ran out, not in a new phase either. From 12 on, the end screen offers the harder version for that slot, such as the paused squat.
- About 2 steps before it happens, the weekly review says so, once per lift: "Squat: 80 kg is all your plates allow. A second pair of 15s makes it 110 kg." Worked out from my gym.

**Lighter week, only when I need it** (changed 31 December 2026; it used to be offered every 6 weeks): half the sets, about 10% less weight. Offered, never forced, when
- two main lifts drop twice **and** I've been feeling run down, or
- I said "Very" sore before two workouts in a row, outside the easy weeks (putting one workout off twice counts once), or
- after 12 steady weeks without any break.

I can start one myself at any time on the programme page. After a break, an easy week or a lighter week the counting starts again.

**A second heavy set** (added 31 December 2026): one heavy set is enough, so two aren't the default. If a main barbell lift stands still for 6 weeks outside a Cut, Train offers it once for that lift: "A second heavy set?" It takes the place of a lighter one, so the number of sets stays. The first one decides about the next weight. Not in easy or lighter weeks, and not when all plates are on the bar. The exercise's page has the way back.

**After a break: easy weeks** (new 31 December 2026; it replaces the table by gap and "The way back"). After a break, soreness is worst in the first one or two weeks. The old rules were built around strength, which lasts about 3 weeks without training. Protection against soreness fades sooner: in one small study, the protection from a light session was still there after 2 weeks, but not after 3. The good news is that a light first session protects the muscles for the next one. So: a few easy sets, twice a week per muscle, then slowly more, and nobody expects me to match my last workout right away.
(Sources: [McMaster 2013](https://pubmed.ncbi.nlm.nih.gov/23529287/), [protection for 2 but not 3 weeks](https://pubmed.ncbi.nlm.nih.gov/21611825/), [review on light first sessions, 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10356650). The exact weeks and percentages are a judgement, not a proven recipe.)

| Last trained | Easy weeks |
|---|---|
| under 10 days ago | none, but from 7 days on the first session repeats the last one: same weight, same reps, no increase |
| 10–20 days | 1 (step 2) |
| 3–4 weeks | 2 (steps 1 and 2) |
| 4–8 weeks | 3 (steps 1, 2 and 3) |
| over 8 weeks | 4 (steps 1, 2 and 3, then a nearly normal week) |

| | Step 1: easy | Step 2: building up | Step 3: almost normal |
|---|---|---|---|
| Main lift | 2 sets (3 while finding the weight) | 3 sets | 3 sets (4 while finding) |
| Second barbell lift, barbell row | 2 | 2 | 3 |
| Everything else | 1 set | 2 | 2 |
| Weight, if known from before | −30% | −15% | −5 to −10% |
| Reps left at the end | 6 or more | 4–5 | about 3 |
| Sets compared with a normal week | about 55% | about 65% | about 85% |

- **They begin by themselves** with the first workout after the break. Until then the phase I'm in goes on, and Train and "Get ready" say what's coming. During the easy weeks that phase waits, like for any Re-entry, and calories are at maintenance.
- Days off count from the last session with real weights. Two weeks of vacation with band workouts are still a break.
- **If I stop again in the middle**, the table starts over by the days since the last session. Steps I hadn't got to yet still come.
- The weight is worked out from before the break. If the strength lost in the meantime would leave fewer reps than the table says, it's a bit lighter still: in step 2 between −15 and about −20%.
- No session in the easy weeks asks for more than the last one before the break. If a set leaves fewer than it should, the next session is a step lighter.
- **After the easy weeks of a break of up to 8 weeks**, a lift is back in two steps (changed 31 December 2026, version 0.22.1): the first normal session is about 5% under the old weight, rounded down to a plate step, and the one after has the old weight. Each of the two steps only if the last session had 3 or more left, no pain, and wasn't below the range. Otherwise it goes on with one plate step. (The easy weeks already take care of the careful return. With one plate step a session, a lift that comes once a week took 5 to 7 weeks to get back to a weight from two weeks earlier.)
  - The first normal session has fewer reps than the easy ones, so it's always at least one plate step above the last easy session (5.2: fewer reps must never make a lift easier).
  - A second break on the way back: the longer of the two counts.
- **After more than 8 weeks off**, a lift goes up by at most one plate step per session until it's back at its old weight, under the same conditions.
- **Dumbbells** go up one dumbbell at a time, under the same conditions, after any break. With my dumbbells that's no slower than two steps.
- No new exercises are offered in these weeks. New movements cause the most soreness.
- **"One more easy week"** is always one tap away, on "Get ready" and in the weekly review. "Skip the easy weeks" sits behind the phase page. If I skip them, only the first session is lighter: 10% after 10 days, 20% after 4 weeks.
- The session length shown is the real one, so about half the time in week 1.
- In words: "Easy week 1 of 3. Half the sets, on purpose." The end screen says "Enough for today. Next time about the same.", without records or next steps.
- No step up while pain is logged or after a session below the range. The reason says what's happening: "Close to your weight from before the break (60 kg): 55 kg.", or "One step closer to your weight from before the break (60 kg): 52.5 kg."

An exercise that made room for another one while I kept training hasn't had a break (added 30 December 2026): after 28 or more days it comes back at its old weight, unless it hurt last time.

### 5.5 Going for a record

- Any set can be a record, and the app notices by itself: all-time bests, and **bests since my return**.
- A planned record attempt is only suggested when **all** of these are true: at least 6 weeks of regular training, the lift has held or gained over the last 3 sessions, the estimate is at 97% or more of the target, no pain in that movement in the last 2 weeks, and readiness today isn't low.
- I train alone. Attempts are sets of 2–5 reps, not true 1-rep maxes. If my cage has no safety bars, don't suggest barbell bench or squat sets below 2 in reserve at all, and say why.

### 5.6 Not getting hurt

- **Before each session, one row on the start screen:** sleep and energy, preset to "ok", soreness, preset to "No", plus "Something hurts". On a normal day I tap nothing and just start. If sleep and energy are both low, offer the Short version or one set fewer. I can ignore it.
- **"Sore?" No, A bit, Very** (changed 31 December 2026; it was "Soreness: Low, Ok, Good", which can be read both ways, and it only counted if sleep or energy was low too). In the easy weeks the question sits openly on "Get ready", for the muscles of that workout: "Legs still sore?" Not answering means No. Otherwise it's under Change.
  - **A bit:** the plan stays, but nothing goes up today.
  - **Very:** two choices. "Lighter today" means 1 set per exercise and 20% less. "Not today" moves the workout to tomorrow, or takes the other half of the body if that one isn't sore.
  - A lighter day is never a failed session, and it doesn't lower my level.
  - "Very" twice in one easy week: Rack offers the same week once more.
  - Under "Very", one small line: "Dark urine or strong swelling? See a doctor today." Sharp pain or pain in a joint still goes to the Pain button.
- **Warm-up:** 3–5 minutes of bands and movement for today's lifts, then automatic warm-up sets (empty bar, then about 40%, 60% and 80%) rounded to weights I can load.
- **Safety check** on the first warm-up set of bench and squat: a clear line "Safety bars set to the right height?" together with my set-up note. Part of the screen, not a pop-up.
- **Pain button** on every exercise: area, 0–10, sharp or dull.
  - 0–2: note it, carry on.
  - 3–5: stop this exercise, offer an alternative that loads the joint less, and don't progress that movement next time.
  - 6+, or sharp, or with numbness or tingling: end that movement for today and suggest getting it checked before loading it again.
  - Chest pain, fainting or unusual breathlessness: stop training and get medical help now.
  - The same area 3 times in 3 weeks: suggest a doctor or physio, and keep offering substitutes.
- The app never diagnoses and never tells me to push through pain.

### 5.7 The workout screen (the most used screen, so make it the best one)

- One exercise at a time, big numbers, usable with one sweaty thumb. The main button is always at the bottom. The screen stays on.
- Each set is pre-filled. **One big tap = done as planned.** Weight and reps adjust with large − and + buttons that only step to loadable weights; holding them down goes faster, tapping the number lets me type.
- Say clearly what a weight means: "60 kg with bar" or "14 kg in each hand".
- Under each set, small: what I did last time. At the top: one line on why today's weight is what it is.
- **Plate helper** shows the change, not just the total: "Add 2.5 kg on each side".
- **Supersets** switch between the two exercises by themselves and rest after the pair.
- **Rest timer** starts by itself: 2–3 min for main lifts, 60–90 s for accessories, 60 s after an easy test set (5.3). While it runs I see the next set. It must work with the **screen off** and the app in the background: vibration and sound at the end, with +30 s and skip in the notification. The sound must not stop my music, only lower it for a moment.
- Warm-up sets can be ticked off one by one or all at once.
- Add a set, skip, swap, reorder and leave a note. Undo always works.
- A progress line shows how far I am and roughly how many minutes are left, learned from my real pace. **Today, Train, "Get ready" and the workout use the same calculation** (30 December 2026: Train said "50–60 min", and a minute later the workout said "about 25 min left"). While a weight is being found, the usual number of test sets counts too.
- **"Finish here" is always possible.** What I did is saved and counts. No "Are you sure you want to give up?"
- Every set is saved the moment it's tapped. If Android kills the app mid-session, I reopen exactly where I was. If a session was left open for 3 hours, ask next time: *Finish it* or *Discard*.
- End screen: what went up, any records, what's next, and what's harder when a weight has run out (5.4). Calm, one screen, no confetti. A record from an easy set says "at least": its real max is higher. The reasons under "Next time" are about next time (30 December 2026): "5 or more left with 10 kg, so 12 kg next time.", "The same weight again." On the workout screen the same reason says "today" and "last time".
- I can log or correct past sessions.

### 5.8 Other activities (settled 22 December 2026)

A hike, a swim, a bike tour: what, how long, and how hard it felt (easy, medium, hard), for today or an earlier day. It's in Train, in the history and in the summary for Claude.

**It's only noted.** It adds no calories back (6.2), fills no square of the week, and doesn't move the next session. If I'm active a lot, that shows in my weight, and the weekly review learns it from there.

---

## 6. Food

The hard part for me is eating enough, at regular times, and keeping track without a pile of different apps. Build for that.

### 6.1 Meals without long gaps

- I set 2–5 **meals in my order**, without times, plus a snack that can be switched on (changed 24 December 2026: meals had set times before, and my days aren't that regular). The app splits calories and protein across them, and I can change the split. All of it is under **Your day**, in the settings: the order (drag it), which meals I have, their share and whether they count for a full day, the workout and snack switches, and the gap.
- **The next meal is the next open one in my order**, however late it is. The Eat screen shows it with what there's room for, then what's left today.
- **A long gap counts, not the clock:** 4 hours without food and a main meal still open, and the next meal comes first on Today. I can set 3 to 6 hours. For that every entry has **"Eaten at"**, preset to when I logged it.
- **A snack** is offered when there's room for one: when the open meals would each have to be bigger than normal, or when all main meals are done and more than 250 kcal are left.
- If I ate little earlier, spread the rest over the remaining meals, up to 1.5× a normal meal. Beyond that, let it go: "Today will come in a bit low. Normal breakfast tomorrow."
- If I'm about to train and haven't logged food for 4+ hours, suggest a small snack first.
- If I'm over the band, say it once, neutrally, and stop there: "Around 200 over today. Nothing to do." Never lower the next day to make up for it.
- A slot **Between meals** for snacks, drinks and alcohol, because those get forgotten.
- **The note after a long gap** (changed 24 December 2026, before that there were reminders per meal): one quiet notification, "It's been a while since breakfast."
  - It comes 45 minutes after the gap is reached, so 4 hours 45 minutes after I last ate by default, and only if a main meal is still open. The line below says which meal is next.
  - At most once a day. None between 21:30 and 8:00: if it would fall in there, it's dropped, not moved.
  - Before the first meal, it counts from when I first opened Rack that day. If I haven't touched Rack at all, it stays silent.
  - None on a pause, after a gap of days that isn't answered yet, or when food tracking is Off.
  - **It has the answer built in:** "Ate my usual" (only if that meal has one and nothing is planned for it), "Skipped", "Open". The first two work without opening the app. Android keeps the answer, and Rack takes it over with the time I tapped.
  - On by default, with a switch in Your day. Rack asks for the permission the first time it's needed. If I say no, the switch goes off and Your day says why.
  - The phone only knows what's in Rack on the phone. A meal logged on the laptop counts once Rack was open on the phone after it.

### 6.2 The food diary

This replaces MyFitnessPal for me, so the basics I know from there have to be here: a diary by meal, food search, barcode scan, my own foods, saved meals, recipes, favourites and recents, copying a meal or a day, quick add of plain numbers, and daily and weekly totals. Leave out its social feed, ads, and adding calories back for exercise.

**How I actually eat:** breakfast at home and almost always the same. Lunch is often packaged. Dinner is mostly home-cooked. Eating out happens about every two weeks. Optimise in that order.

**Usual meals, already filled in**
- Any meal time can have a **usual meal**, with a different one for weekends if I want. Breakfast is the main case.
- It's on Today in the morning, filled in: "Usual breakfast, 520 kcal, 32 g protein". **One tap on "Ate it" logs it.** A second button opens it for small changes ("no banana today"), without changing the saved version.
- **It only counts once I tap.** Eating enough is the hard part for me, so a skipped breakfast must never look eaten.
- Next to "Ate it" there's a small **"Skipped"**. A skipped meal is real information; an empty one isn't.
- The same mechanism works for **planning ahead**: I can fill in tonight's dinner at noon, see how the day adds up, and confirm it with one tap when I've eaten it.
- **Planning the next 7 days** (settled 24 December 2026): the arrow under Eat goes on to the days ahead. Usual meals come by themselves there, and the day shows how the plan adds up against its target. A plan can be moved to another day. It never counts as eaten or logged until I tap "Ate it"; if I forget, the card about yesterday offers it.

**The + button** picks the next open meal in my order and never asks first; with all main meals done it's Between meals. A meal further down starts as planned, one tap switches it. One tap changes the meal or the day. **For 45 minutes after the last food, + and the scan still belong to that meal** (added 30 December 2026). A button that names a meal, such as "Add lunch" and the scan next to it, always means that one. Every entry can be edited, moved, copied or deleted, always with Undo.

**A meal is often more than one food** (added 30 December 2026)
- After a food from the search the sheet stays: "Breakfast so far: oat flakes, 209 kcal", with the search empty and ready, the scan button, Undo for the last one, and **Done**.
- Everything that is a whole meal (usual, saved, yesterday's, rough guess, photo) closes right away. So does a scanned pack, because my lunch is often just that: its message has **Add more** next to Undo. A pack scanned while I'm already adding several foods doesn't close.
- On Today, the breakfast line under "Done" opens the meal: its foods, their sum, and **Add to it**.
- With two or more foods for breakfast and no usual one yet, the sheet offers **Make this your usual breakfast**: one tap, no builder. "Set it up" on Eat opens the builder filled with today's or yesterday's breakfast (a rough guess isn't taken over). "It varies" ends both for good.

**The diary reads like a diary, not like a database** (added 30 December 2026)
- Titles are short: "Skyr", not "Skyr Icelandic style strained yogurt < 10 % fat in dry matter". On Today, on Eat, in messages, recents, favourites and saved meals. The full name stays in the search, on the food's own page and when I open an entry. If I've renamed an entry, my name counts.
- "Eaten" is grouped by meal: one heading with the time and the sum ("Breakfast, 07:42, 337 kcal, 29 g"), the foods below it. A meal with one entry stays one line, and things between meals keep their own lines, because they aren't one meal.

**Other ways to log, fastest first**
1. **My meals:** saved meals, sorted by what I usually eat at this meal. (The page My meals starts with the saved ones, then the usual meals that exist, with one line "Set a usual meal" for the rest. Changed 30 December 2026.)
2. **Same as yesterday / last Tuesday.**
3. **Scan a pack** (main way for lunch): scan, then choose *whole pack*, *half*, or grams. It remembers my last amount for that product and offers it first. If the pack size is unknown, ask once and remember it.
4. **Search** the food database, German and English, umlauts optional, typing errors tolerated.
5. **Rough guess** (main way for restaurants): small / normal / big plate, plus protein low / medium / high. The app turns it into numbers (start with 400 / 650 / 900 kcal and 15 / 30 / 45 g, adjustable) and marks it as an estimate. This is a proper option, not a fallback.
6. **Just numbers:** calories and protein.
7. **AI helper**, if switched on (6.6).

Long-pressing the app icon offers *Scan*, *Usual breakfast* and *Start workout*. Scanning must open the camera straight away, with no screen in between.

The **home screen widget** is in 10.7.

Every entry is *exact* or *estimate* (shown with a small "~").

**Is a day complete? The app works that out, I don't have to close the day.** Breakfast, lunch and dinner are main meals by default, and I can change that. A day is *complete* when every main meal is logged or marked as skipped. Planned meals I haven't confirmed and photos I haven't estimated count as missing. If one or two are missing, the next day asks: "Yesterday, dinner is missing", and tapped it's a card with *Add*, *Skipped* and *Don't know*. "Don't know" makes the day *partial*. The question is the first row under the big card, so I see it at breakfast, and it goes away for good once two main meals of today are logged or skipped: yesterday is then partial (changed 30 December 2026; before, it stayed all day at the end of the list). Not after the first meal, because my usual breakfast is one tap and the question would be gone before I've read it. I can still add the meal later in Eat with the arrow for the day before. A day without any entries is *not tracked*. **Only complete days count in averages and calculations.**

### 6.3 Building my own meals

I cook for two or three and eat a share, so this has to be good:

- **Scan while cooking:** scan an item, type the grams, and the camera is ready for the next one. Loose ingredients come from search or my recents. It feels like ticking off a shopping list.
- **Raw or cooked must be impossible to miss.** 100 g of dry rice and 100 g of cooked rice differ by almost three times. For rice, pasta, pulses, meat, fish and potatoes, search results show "raw/dry" or "cooked" right in the name, side by side, and the app remembers which one I use. The same goes for the AI helper.
- **Kitchen scale helper:** I can type the running total on the scale, and the app works out what I just added.
- At the end: name it, then **Save as meal**. From then on I just pick it from my meals.
- **Portions:** the servings I ate, **or** weight of the finished pot and grams on my plate, **or** a share ("about 40%"). It remembers my usual share.
  - **Servings means what I ate** (changed 30 December 2026: the field asked for the servings in the pot, and one plate was logged as the whole pot): "Servings I ate: 1 of 2", in steps of ½, never more than the pot holds. How many are in the pot belongs to the meal and is changed there.
  - Right after building a new one, the sheet also asks which meal it was for (30 December 2026: a dinner pot landed under lunch when lunch was still open).
  - A new pot with servings starts on 1, with the button ready: "Log 1 of 2, 1,235 kcal, 63 g". Until I've logged it once, the list says "1 of 2 servings, 1,235 kcal". A pot without servings asks for a share. Shares I saved before stay as they are.
- Anything I already logged can be turned into a saved meal, and several diary entries can be combined into one.
- Duplicate and adjust a meal, scale it up or down, swap one ingredient.
- Start with empty templates for dishes I actually cook, and let me fill in amounts: tofu stir-fry with rice, Korean beef and rice, rice-cooker salmon rice with butter, oven potatoes with salmon, whole tomato rice, kimchi tuna rice, tabbouleh.
- **Leftovers** (settled 22 December 2026): when I log the first portion of a pot, I can say what's kept for later: nothing, all the rest, or a part. We're two or three at the table, so "what I didn't eat" isn't what's left. For the next 3 days, Today offers it at main meals after the first one of the day: **"Ate the rest"** is one tap. Up to 1.5 times my usual portion it's offered as the rest, above that as my usual portion. "It's gone" and "Not 60%?" correct it. After the 3 days it stays under Eat until it's empty (it may be in the freezer).
- **Shopping list** (settled 22 December 2026): the ingredients of my usual meals and of the dishes I pick, for the next 3, 5 or 7 days from tomorrow, added up. Raw and cooked amounts are never added together. It doesn't know what's in the cupboard: I tick that off. Since 24 December 2026: dishes planned for a day are on it by themselves, as the whole pot; the usual meal they replace isn't; I can add my own lines ("Coffee"); and what's left can be copied as text for somebody else.
- **Grams and millilitres only. Never cups, ounces or pounds, anywhere.**

### 6.4 Where the food data comes from

- **Offline base: Bundeslebensmittelschlüssel (BLS) 4.0** from the Max Rubner-Institut (blsdb.de), about 7,100 foods, free since December 2025. Keep only: German and English name, calories, protein, carbs, fat, fibre, sugar, saturated fat, salt. Convert it with a script into a compact file. **Check the terms on blsdb.de before committing it to a public repo.** If redistribution isn't clearly allowed, or the download needs a manual step, tell me, and let me import the file on the phone instead. (Settled 24 December 2026: the licence is CC BY 4.0 and names app development, so the database is part of the app, with the Max Rubner-Institut credited. No import, and no copy of it in Drive.)
- **Barcodes: Open Food Facts API, v3.** Send the required custom User-Agent (a WebView can't set it, so use native HTTP). Their limits are 15 product lookups and 10 searches per minute, and search-as-you-type isn't allowed, so: type-ahead searches local data only, and online search is a separate button. Cache every scanned product. Credit Open Food Facts in the app and keep its data in its own table (open database licence).
- **Good search is make or break.** The official names are stiff ("Reis poliert, gekocht") and there are dozens of variants. Order results: my own foods and meals, then simple everyday foods, then the rest. Write a test list of 40 everyday words in German and English (Reis, Ei, banana, Skyr, Haferflocken, chicken breast …); the obvious food must be in the top 3 for each. Show me that list.
- **English name first, German small below** (added 30 December 2026), in the search, the amount, the meal builder, an entry I open, the shopping list, and the list as text ("Cucumber raw (Gurke roh): 750 g"). The diary's own lists show only the short English name (6.2). On the shopping list the German name is in the normal text colour, because it's what the shelf says. Packs keep the name on the pack, my own foods and meals keep my names. Inside the app the German name stays the main one, because raw or cooked is recognised by it. Foods from the database in my saved and usual meals switch over by themselves; old diary entries stay as they are.
- Scan with Google's code scanner from Play services, so no camera permission is needed. Have its module downloaded when the app is installed, not at my first scan.
- **One scan button, not three.** It starts with the barcode. If that finds nothing, the next step is the label, then typing.
- Open Food Facts entries can be wrong. Flag impossible values (calories not matching the macros by more than 20%, over 900 kcal per 100 g) and let me correct them for myself.
- **If a barcode isn't found, or its values look wrong: scan the label.** I photograph the nutrition table, the phone reads it (on-device text recognition, offline, free), and I see calories, protein, carbs and fat per 100 g to confirm. Watch out for German labels: take the **kcal** number, not kJ, and the **per 100 g** column, not "per portion". Run the same plausibility check. Save it under that barcode, so next time the scan just works. Typing the values by hand is always possible.

### 6.5 Targets

- **How fast a Cut goes** (changed 31 December 2026, it was 0.5% for everyone): 0.35% of bodyweight a week, about 300 kcal under what I burn. At about 500 kcal under, muscle gain stops on average, and muscle matters more to me than speed. The exact 0.35% is a judgement. When the Cut starts, one question with the default already picked: "Gentle, about 0.3 kg a week, better for muscle" or "Faster, about 0.4 kg a week" (0.5%), with the numbers from my real weight. It's asked where I start a Cut, or as a row on Today in its first 7 days if it starts by plan. Until I answer, gentle counts. I can change it on the phase page. The weekly review aims at the pace I chose; the allowed range stays 0.25 to 0.75%, so 0.35% is never called too slow.
- **Starting estimate:** Mifflin-St Jeor × activity level. Say clearly that it's a guess to be corrected by real data.
- **Calories are a band, not a number** (target ±5%). Inside the band is on target.
- **Protein:** 2.0 g per kg in a Cut, 1.8 otherwise, adjustable from 1.6 to 2.2. Use the lower of trend weight and goal weight. Protein is a minimum, so going over is fine.
- **Fat:** at least 0.7 g per kg. Carbs fill the rest. Only calories and protein are shown up front; the rest is one tap away.
- **Hard floor:** never suggest less than my estimated resting need, or more than 20% below maintenance, whatever goal I set. If a goal needs that, make it take longer.
- **Eating too little is a real alert:** 3 complete days in a row that are each more than 15% under my target, or under my resting need → a plain card: "You've been around 500 kcal under for 3 days. A snack of about 260 kcal would help." With a button that switches the snack on. (Don't use the floor itself as the trigger: in a Cut the target can sit right on it, and the alert would fire for someone eating exactly as planned.) **It's said once** (changed 30 December 2026): as a row on Today, which opens the card. Eat doesn't repeat it, on the phone or the laptop, and while the row is there, "That's it for today" leaves out its sentence about a low day. The weekly review keeps its rule 2.
- **Protein top-up** (added 30 December 2026): when only the last main meal is still open, or none, and I'm 20 g or more short on protein, the sentence on Eat names one food I eat anyway: "200 g skyr, your usual amount, would add 21 g protein." If Today shows the snack button, it's that button's suggestion. One tap logs it, with Undo. Never an extra card.
  - Only foods I logged at least twice in the last 30 days, on their own or in a meal, with at least 15 g protein in my usual amount (the one I log most often). Among those that fit into the calories left, the one with the most protein per calorie. If none fits, nothing is said.
  - While the last main meal is open, a normal one of those is counted in first: before dinner some protein is always missing. Nothing raw, frozen or cooked for a meal is named. Once a day is enough, and nothing is said with Light tracking or with something unknown in the day.
- **No false precision:** show calories rounded to 10, protein to 1 g, bodyweight to 0.1 kg.
- Don't add "earned" calories for workouts; training is already in the estimate.

### 6.6 AI helper for food (optional)

Two ways, the same request and the same checks (changed 21 December 2026; before, only the API with my key):
- **Ask in the Claude app** (the main way, no key): uses my Claude subscription by hand. Rack builds the same request it would send to the API (the instructions, the description or hints, my saved meal names, and a last line asking for one JSON block in the fixed format, written out as an example), copies it to the clipboard and opens Android's share with the photo, aimed at the Claude app if it's installed. I send it in Claude, copy the answer and switch back. A big **"Paste Claude's answer"** button on the same screen waits, even if Android closed Rack in between. Rack finds the JSON in what I pasted (a json block, text around it, curly quotes) and checks it like an API answer; the list is the same, everything marked estimate. No usable JSON: "That doesn't look like Claude's answer. Copy the whole reply and paste again", plus the rough guess. No cost tracking for this way, and it doesn't count towards the monthly limit. A photo waiting in the diary can be estimated this way later.
- **The Claude API with my own API key** (optional extra, paid separately: a Claude plan includes no API credit). Rack asks directly, without switching apps.

The whole app must work without either. With no key, "Ask in the Claude app" is the only AI option.

**What it does**
- **Describe it:** I type or dictate "200 g cooked rice, 150 g salmon, 10 g butter, some cucumber" and get a finished list. Cheapest and most accurate, because I give the amounts. Also the quickest way to build a new saved meal.
- **Photo of a meal:** for restaurants and travel. It returns the foods it sees with estimated grams.
- **Foreign or unreadable labels:** when on-device reading fails, for example on a Japanese pack.

**How it must behave**
- The AI only says **what** is there and **how many grams**. Calories and protein then come from my own foods or the BLS. Only if nothing fits, use the AI's own number and mark it.
- **A food fits when its calories and its protein do** (protein added 30 December 2026): calories within 60 kcal or a factor of 1.6 per 100 g, protein within 3 g or 25% of the AI's number, whichever is more. By calories alone, bulgogi got canned beef with 10 g more protein.
- **The name is what I ate** (changed 30 December 2026): the list and the diary show the AI's name ("Beef bulgogi"), with one small line below for where the numbers come from ("Numbers from: Fried egg"). If I pick another food myself, its name counts.
- Always show an editable list before saving, never save by itself. Everything from a photo is marked *estimate*.
- **Portion size is the weak spot of photo estimates, and big portions tend to come out too low.** So show the grams large with − and +, and offer two optional hints before sending: "total weight on the plate" and a short note ("cooked in a lot of oil").
- Send the names of my saved meals along, so it can answer "This looks like your Korean beef" and use that instead.
- Ask for a fixed, structured answer. If it's invalid or takes over 20 seconds, fall back to the rough guess without drama. Show that something is happening while I wait, and let me put the phone away: the result waits for me.
- **Photo first, details later.** In a restaurant I take the photo and put the phone away. It sits in the diary as "Dinner, to fill in" until I estimate it, by AI or by rough guess. Also works without internet and without a key.

**Keeping it cheap and safe**
- Shrink photos to 1120 px on the long side before sending. One request per meal, no chat history, capped answer length.
- Model selectable in settings: `claude-sonnet-5-5` (default) or `claude-haiku-5-5` (about 20 times cheaper). Include a **comparison test**: I photograph 10 meals I've weighed, both models estimate them, and the app shows which was closer. If Haiku is as good, I switch.
- Settings show this month's requests and estimated cost, with my own monthly limit (default $2). When it's reached, the AI buttons pause until next month.
- I type the key in on the phone. Store it encrypted with the Android Keystore. **Never** in the repo, logs, error reports, backups or exports.
- Photos go to the API and are then deleted, unless I choose to keep one in my diary.

### 6.7 Pause: vacation or ill

Abroad I can't weigh or look up most things, and I don't want to spend a holiday logging. The aim is only to not lose the thread.

- **Start:** one button, "Pause", then *Vacation* (with a return date) or *Ill* (open end). The current phase is on hold and continues later with the same number of weeks left.
- **Vacation, three levels,** chosen at the start and changeable any time:
  - **Meals only (default):** one tap per meal, "Ate" or "Ate, with protein". No calories anywhere.
  - **Meals with camera:** the AI helper gives rough calories and protein, shown as a range per day. No target and no judgement.
  - **Off:** nothing at all.
- Vacation offers 10–20 minute sessions with bands or bodyweight. They fill the dots, but nothing is expected.
- **Ill:** nothing is asked or offered until I tap "I'm better". The first session back is a Short one.
- No weigh-ins, no weekly review, and no note after a long gap.
- **Coming back:** on the return date ask "Back home?" rather than switching by itself. Then one calm screen: "Welcome back. Week 4 of your Cut continues." If the break calls for easy weeks first (5.4), say so: "3 easy weeks first, then week 4 of your Cut." Weigh-ins from the first 7 days are shown but not judged, because travel adds water. Paused days never count in averages or in the learned maintenance.

**If I simply disappear.** This will happen, so make it easy to come back:
- After 5 or more days without any entry, the first thing I see is one question: "Were you *away*, *ill*, or *just not logging*?" One tap files the gap correctly, including a vacation I forgot to switch on.
- Then one action, usually a Short session or the next meal. No backlog, no list of what I missed, no old reminders.

---

## 7. Weight and body

- **Weigh-in:** one number, in the morning, pre-filled with the last one so I only nudge it up or down by 0.1. 4 or more a week is plenty. It's the first card on Today until noon, then it disappears without comment.
- No statements about the trend before the 5th weigh-in: "Collecting, 3 of 5."
- **The trend is what counts.** Show the smoothed trend big and today's number small. Smoothing: move towards the new weight by 1 − e^(−days since last weigh-in / 10). Draw the phase's expected band behind the trend line, so I can see whether I'm inside it.
- If a single day jumps by more than 1 kg, explain once that it's mostly water and food.
- **Real maintenance calories, learned from my data**, recalculated once a week: average calories on complete days, minus the weight change per day in kg × 7700.
  - Use the last 28 days. The window never reaches back past day 8 of the current phase, or day 8 after a pause, because water shifts distort the first week. **At least 14 days must be usable** (changed 31 December 2026, version 0.22.1; it was all 28 since 21 December). Then the first correction comes in the third easy week and not in week 6 of the Cut. The price: with 14 days the scale's daily noise alone moves the estimate by about ±300 kcal, and half of that moves the number.
  - Today counts with its weigh-in. Its food isn't finished, so it counts neither as complete nor as missing. Without that, the last day of the third easy week would be one day short.
  - A check that couldn't learn is tried again the next day. After one that could, a week passes.
  - Get the weight change from a **straight line fitted through the raw weigh-ins**, not from the smoothed trend. The smoothed trend still carries the water shift for weeks and would give a wrong answer.
  - At least two thirds of those days must be complete, and half must have a weigh-in. Otherwise keep the old value and say what's missing.
  - Move halfway towards the new value, by at most 150 kcal per week.
  - It's shown in Progress. It reaches my calorie target through the weekly review, and **once when the easy weeks end** (added 31 December 2026): the question what comes next says "By your food and weigh-ins you burn more like 2,350 kcal a day than 2,500. The next phase counts with that." This can't wait for the review: its day is hardly ever the last one of the easy weeks, and rule 9 in section 8 wants two checks in a row. Less than 50 kcal isn't worth a change.
  - What was learned stays when the phase changes.
  - If it can't be learned because weigh-ins or complete days are missing, the review says so in one line, only in the last easy week and in the Cut (added 31 December 2026): "3 more weigh-ins, then Rack can work out what you really burn." If the easy weeks end before that's possible: "3 weigh-ins short to work out what you really burn, so it stays at about 2,500 kcal for now."
- **Optional:** waist every 2 weeks, and front/side photos once a month. Photos stay in the app's private storage and never appear in the gallery.
  - As built (Stage 5): in Progress, which also says when the next one is due; nothing on Today. The waist is also a goal type (§3).

---

## 8. Weekly review: the steering wheel

Once a week (Sunday by default, my choice), about 3 minutes, four short cards:

1. **Training:** sessions done, and main lifts up, holding or down. After an easy week (5 or more left) nobody knows what I could have lifted, so a lower number then isn't called "down", and it doesn't count for rule 7 (changed 30 December 2026: in the first weeks back the review said "down" about lifts that went up). Less than 1% lower counts as holding, for rule 7 too (30 December 2026): one rep is about 2.5% of the estimated max, so 0.7% is only a different weight. A week with more on the bar than the week before isn't "down" either (31 December 2026): heavier with fewer reps is how the plan goes up. **In the easy weeks after a break** (31 December 2026) no lift is called up or down, and nothing is compared with before the break: "4 sessions this week, easy on purpose. Your lifts aren't compared yet." Rule 3 rests there too.
2. **Food:** average calories and protein on complete days, how many days were complete, and how regular the meals were.
3. **Weight:** trend against the expected band.
4. **One suggestion**, or "Keep going, nothing to change". Accept, adjust or decline, with the reason shown.

The suggestion comes from the **first rule that applies**:

| # | Situation | Suggestion |
|---|---|---|
| 1 | Repeated pain in a movement | Swap or lighten that movement for 2 weeks |
| 2 | Eating too little (the alert from 6.5) | Add a specific meal or snack |
| 3 | Under 3 sessions, two weeks in a row | Make it smaller: Short sessions, or the 3-day programme. Never "try harder" |
| 4 | Too little data for this phase's tracking depth: fewer than 3 weigh-ins this week, or with Full tracking fewer than 4 complete days | Name the one thing to log more; change nothing else |
| 5 | First 2 weeks of a phase | Change nothing |
| 6 | Cut: losing faster than 0.75% a week for 2 weeks | +100 to 150 kcal |
| 7 | Cut: two or more main lifts falling for 2 weeks | Fewer accessory sets; if weight is also falling fast, +100 kcal |
| 8 | Tracking is Light or Off, and the weight trend was outside the band for 3 weeks | 2 weeks of Full tracking |
| 9 | Food logged well, and either the weight trend was outside the band for 3 weeks, or the learned maintenance puts my target off by more than 100 kcal at two weekly checks in a row, the same way (changed 21 December 2026) | Move the target by up to 150 kcal in the right direction (for the learned value: by the smaller of the two differences), never below the floor. It doesn't take back a calorie change from the last 3 weeks (added 31 December 2026: 14 days of weigh-ins are noisy) |
| 10 | Regular, on trend, lifts rising | Nothing to change, say so clearly |

- **Only one change per week.** During a pause there is no review. Keep a log of every suggestion, my answer and the numbers behind it.
- **My plates** (added 30 December 2026): when a lift is about 2 steps from everything I can load, the review says so once (5.4). It's a note, not the week's suggestion.
- End with one optional sentence from me: "What helped this week?" Save it to section 9.
- A skipped review has no consequences. Offer it again the next day, then wait a week.

---

## 9. My best times

This is the part that connects me to what I've already achieved. Make it feel like opening an old training log, not a trophy cabinet.

- **Earlier records:** lift, weight × reps, rough date ("summer 2023" is fine), bodyweight then, and *exact* or *from memory*.
- **What worked then:** short notes I write about the times it went well: what my week looked like, when I trained, what and when I ate, what made it easy, what ended it. Optional photo. Phases I saved from "How it went" (section 2) are here too, so this app also records the good times it's part of (added 30 December 2026).
- **The way back:** for each main lift, then, at my return, now. One quiet line chart with my old best as a dashed line. Also as "Bench: 82% of your best, from 71% in January".
- **Two kinds of bests:** all-time and **since my return**, so progress shows from the first weeks.
- **At the right moment:** after a week with under 2 sessions, or when I open the app after a longer gap, show **one** of my own notes from when it went well. Maximum once a week, dismissible, and no comment from the app.
  - Settled 21 December 2026: the week counts only if it was after my return and at most 3 of its days were paused. A longer gap is 7 days without opening the app. The note stays on Today for up to 7 days or until I close it, below the cards, and doesn't count towards the 3. The note shown least recently comes first; among equals, the oldest.
  - It can also be a phase I saved: my sentence, with one line of numbers (added 30 December 2026).

---

## 10. Screens and everyday use

Four tabs at the bottom (**Today, Train, Eat, Progress**), settings behind a gear icon.

### 10.1 Today: one thing now

Changed 24 December 2026: before, the time of day decided what was on top. Now it's what's done, my order and how long ago I ate. The rules are in one tested function, `src/engine/now.ts`. The phase line ("Cut, week 3 of 8") and the week's dots are always at the top.

**These take over the whole of Today:** the question after 5 or more days without an entry (6.7), a pause, and a workout that's still open ("Back to your workout" and "Finish here", nothing else).

**Otherwise Today shows one big card, and the first rule that applies picks it:**

1. **What I tapped** in the list, until it's done or I move it.
2. **The weekly review**, on the review day, once a meal is logged.
3. **A long gap:** I last ate 4 or more hours ago and a main meal is still open. The next open meal leads and says why: "Time to eat something. Breakfast was over 4 hours ago." After Later, or when I pull something else up, this rule rests for an hour.
4. **The next open thing in my order.** Default: weigh-in, breakfast, lunch, workout, dinner. The workout sits before the last main meal. Once my last main meal is logged or skipped, an open workout no longer leads by itself (added 30 December 2026): it goes by what I've logged, not by the clock. With food tracking off nothing changes. If I skip dinner in the morning while lunch is still open, the day isn't over and the workout still leads.
5. **Nothing open:** "That's it for today", with one sentence about food and the list of what I did. It has to be true (changed 30 December 2026): room for a snack is one quiet button in the card itself ("There's room for a snack, about 300 kcal"). An open workout stays as its own row ("Upper B, still open if you feel like it"), and so does a photo to fill in or a snack I planned. Everything else folds into one line, "2 small things for later", and tapping it opens them. If there's only one, the line names it: "For later: your plan".

**On the card:** *Later* moves it to the end of today's list. *Skip* files a meal as skipped. *Not today* puts the weigh-in or the workout away until tomorrow. All three have Undo. Taps are kept until 04:00 and stay on the device.

- **The weigh-in** leaves once food is logged, and after 14:00 it's no longer offered by itself, because an afternoon weight doesn't compare. That's the only clock time in these rules.
- **The workout** is open on any day until the week's sessions are done. After that a row says "Rest day. Lower B is next, if you feel like it", stands last and never leads by itself. After a workout there's no row. Pulled up 4 or more hours after eating, its card suggests a small snack first.

**"Also today", the list below:** one row per open thing, in my order. Tapping the row makes it the one thing. The round button does it right away: ✓ for a usual or planned meal, + for a meal without one, ▶ for the workout. What isn't part of the day itself never leads by itself. Yesterday's missing meal comes first (6.2, changed 30 December 2026); at the end come a photo to fill in, eating too little, a phase that ends, a goal reached, the suggested plan. At most 5 rows, then "2 more" (a sixth row is simply shown, it takes the same space). Below that: what's done, and my own note.

Leftovers from a pot are in a main meal's card. The update notice and sync problems are one thin line above the card, only when there's something to say.

### 10.2 The other tabs

- **Why this way?** (added 31 December 2026): a quiet line at the bottom of the programme page opens a short page: what the research says, what Rack does, and the links. At the top: "What matters most: showing up, and doing a little more over time." No scores, no "optimal".
- **Train:** next session with a start button (the size is chosen on the next screen), in the first 2 weeks of a phase the card about fresh accessories (5.2), the queue, a free session or a hike, and history, exercises, best times, programme.
- **Eat:** what there's still room for in one sentence and two bars, the next meal in a card like on Today, the other open meals, what I ate today (newest first), one big **+** (my usual, my meals, search, scan, rough guess), the meal builder, arrows for other days.
- **Progress** (made short on 28 December 2026): the weight trend in one sentence with its chart, then the way back: one sentence and a bar per main lift, from nothing to my best. Tapping a lift opens its chart. Then Goals and Phases; the phase timeline is on the Phase page. Behind **More**: all weigh-ins, best times, measurements, what I burn, the summary for Claude. Charts show the current phase by default, with 3 months, 1 year and all as options at the top. Tapping a point shows its value.
- **Settings:** a new version on top while there is one, then tiles in four groups: you and your plan (you, phase, goals, weekly review), training (programme, exercises, gyms, earlier records), food (Your day, targets, my meals, food data), app (updates, widget, AI helper, laptop, backup). The phone tests are at the bottom of App updates (moved 30 December 2026).

### 10.3 Tap budgets

Count from the moment the app is open. Test these, tell me the real number at each stage, and fix what's over.

| Action | At most |
|---|---|
| Usual breakfast | 1 tap |
| Set done as planned | 1 tap |
| Weigh-in | 3 taps |
| Saved meal | 3 taps |
| Rough guess | 4 taps |
| Scanned pack I've had before | 3 taps plus the scan |
| A second food by search, for the same meal | 3 taps plus typing |
| Start today's workout | 2 taps |
| Photo of a meal, in the Claude app: from the photo taken to the list on screen | 6 taps plus sending in Claude |

Speed on my phone: ready within 2 seconds, camera within 1 second, every tap reacts immediately.

### 10.4 Things that go wrong in self-built Android apps

- **Number fields accept comma and dot** (82,5 and 82.5) and open the number keyboard. The keyboard never covers the field or the save button.
- **Typing mistakes:** if a value is far off (40 kg heavier than yesterday, 5000 kcal for a snack, 200 reps), ask "Really?" once.
- The Android back gesture does what I expect: closes the sheet, goes one screen back, never loses input. During a workout it doesn't end the session.
- Half-finished input (a meal I'm building, a review) is still there if I switch apps.
- Works with large system font, in one hand, with the main action in the lower half of the screen.
- **Never more than 3 notifications a day in total**, none between 21:30 and 8:00, apart from the rest timer.
- The note after a long gap still works after a restart, an app update and a change of time zone. After days without opening the app it stays silent, on purpose (6.1).
- Every screen has a useful empty state that says what will appear there and offers the first step. No empty charts.
- Every error message says what to do next. No technical text.
- Meaning is never carried by colour alone; use a word or an arrow as well.

### 10.5 Words

Plain words in the app, gym terms only behind a small "?":

| Say | Don't say |
|---|---|
| How many more could you have done? | RIR |
| Heavy set, lighter sets | Top set, back-off sets |
| Estimated max | e1RM |
| What you burn in a day | TDEE, maintenance |
| Lighter week | Deload |

**Tone examples:**
- Yes: "Same weight as last time. Aim for one more rep." / "Not enough logged to say anything about calories this week. That's fine."
- No: "Don't break your streak!" / "You exceeded your limit" / "Crush it!"

### 10.6 Look

**"One thing now"** (chosen on 24 December 2026; it replaces "Logbook", the printed training log with square corners, ruled lines, typewriter letters and orange). The drawings are in `docs/redesign.html`, which also holds the exact sizes. If a drawing and this text disagree, the drawing wins.

- **One big green card shows the one next thing.** Everything else is a white list or tile with hairlines on a calm, light green page. The workout is dark green from start to end, in light mode too.
- **Apricot is only for the one next action on a screen**, plus progress inside a workout and planned food on a bar. Every other button is a filled shape or plain text. Red stays for deleting and for pain rules, yellow for the safety bars. Never red for food or weight, and never a meaning by colour alone.
- **Lettering:** Manrope (500 to 800), built in. Normal case everywhere: no capitals, no typewriter letters, no numbers in boxes. Figures that change keep their width.
- **Shapes:** big card 34 px corners, lists 30 px, buttons and chips fully round. No outlines around controls. One soft shadow, under the tab bar and the undo note. The note is at the bottom; over an open sheet it's at the top, and on a sheet that reaches up there it stays below the title and the X (30 December 2026).
- **Sizes:** main button 60 px, Done in a workout 84 px, round buttons 48 px, in a workout 64 px. Text 15 to 17 px. Touch targets at least 56 dp in a workout, 48 dp elsewhere.
- **Drawings:** one per kind of card (scale, breakfast bowl, dinner bowl, plate, rack, night), drawn for Rack. A usual meal that isn't oats gets the plate. Weight plates are drawn in the colours of my own: 15 kg yellow, 10 kg green, 5 kg red, 2.5 kg blue, 1.25 kg black (changeable in my gym).
- **Motion:** a new card rises a little and fades in (320 ms). Nothing moves with "reduce motion".
- **Tab bar:** Today, Train, **+**, Eat, Progress. **+** adds food, a workout, a weigh-in, or a hike or bike ride. Pages with a back arrow have no tab bar. On the laptop a menu on the left has the same entries, "Add" included.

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

**The workout screen.** "Done as planned" is fixed to the bottom, in the same place in every state. If it gets tight, only the part above it scrolls. "How many more could you have done?" is asked on the rest screen. It stays on the set screen in two cases: when my answer sets the next weight (finding the weight), and when there's no rest after that set. Skip, one more set and "Undo last set" are under More.

The app icon stays as it was: a black barbell drawing on orange. A short vibration confirms a logged set or meal. App text in English. Metric only, 24-hour clock, weeks start Monday.

### 10.7 Home screen widget (settled 22 December 2026)

Today's one thing, with one button, also while Rack is closed. The rules are Today's (10.1), without times (changed 24 December 2026). The clock matters only twice: the weigh-in stops at 14:00, and a meal comes first from the moment a long gap is reached. A meal says "Ate it" if it has a usual or planned one, "Add" otherwise. With nothing open it says "That's it for today" and which workout is next.

- **Every button opens Rack**, like the app icon's shortcuts. "Ate it" logs the meal there, with Undo. Nothing is logged unseen from the home screen, where a pocket can tap.
- On a pause it says so, expects nothing and has no button.
- No weight and no calories on it: anybody can see a home screen.
- The plan covers 5 days without opening Rack. After that it says "Open Rack".

---

## 11. Data

Use Dexie (IndexedDB) with versioned migrations. Suggested tables; improve them if you have a good reason:

`profile`, `equipmentProfiles`, `exercises`, `exercisePrefs`, `programmes`, `sessions`, `sets`, `readiness`, `painLogs`, `injuries`, `pastRecords`, `notesThatWorked`, `foods` (source: bls / off / mine), `meals` (saved meals and recipes), `usualMeals`, `foodLog`, `aiUsage`, `days` (complete / partial / not tracked / paused), `pauses`, `exerciseNotes`, `weighIns`, `measurements`, `photos`, `phases`, `goals`, `reviews`, `changes`, `pots` (cooked pots with something left), `activities`.

- **Log entries store a copy of the numbers at that moment** (nutrients, targets, planned weight). Editing a recipe later must not change history.
- The day starts at **04:00** in the phone's current time zone. Store the local date with every entry, so travelling doesn't shift old days.
- **Backup:** automatic, daily, to `Documents/Rack/Backups`, last 7 kept. Full export and import as JSON, plus CSV for sets, weigh-ins and food days. Photos are only included if I switch that on. Test that import restores everything, also on a freshly installed app (Android then hides the old backup folder from the app, so use the system file picker).
  - Settled 22 December 2026: a restore adds the file's photos and keeps the phone's. Photos nothing points to any more are cleared 30 days later, so going back to the before-restore copy brings them back even when photos aren't in backups.
- A backup that only exists on the phone is lost with the phone. A **"Send backup"** button opens the share menu (Drive, mail). Settings quietly shows "Last copy outside this phone: 34 days ago", and the weekly review mentions it once after 60 days.
- Ask Android to keep the app's storage permanently, so the system never clears it on its own.
- Answers tapped in a notification are stored natively first and taken over when the app opens, so nothing gets lost while it's closed.
- **"Copy summary for Claude" button:** the last 4 weeks as compact text (phase, goals, sessions, lifts, weight trend, food averages, reviews), so I can paste it into a chat and think it through.
  - Settled 21 December 2026: the last 4 full weeks, Monday to Sunday, plus this week from its 3rd day (a Monday alone says nothing). It's in Progress.
- **Privacy:** the repo has to be public for the in-app updater. Never commit anything personal: no weight, records, photos, exports, API key or screenshots with my data. All of that exists only on my phone and in my backups.

### 11.1 The laptop (settled 22 December 2026)

I train at home next to my work laptop and want the bigger screen there, for training and for logging food. This changes two earlier lines on purpose: "no accounts, cloud" (section 12) and "cloud sync, web version" (section 14).

- **The website** (`dom1911k.github.io/workoutapp`, GitHub Pages) is the same app in Chrome. It holds only the program, never data. It may only talk to Google and Open Food Facts. Published after each release, so both devices run the same version. The browser keeps a copy of the program, so it opens without internet too.
- **My data goes through my own Google Drive**, no other server. The phone and the laptop each write **only their own file** into a folder named Rack and read the other's, so neither can overwrite the other. Rack asks only for access to files it made itself (`drive.file`).
- **Saved here first, always.** Drive only carries changes over: at the start, a few seconds after a change, and every 20 seconds while Rack is open. To spare the phone's battery, the phone does that only while the laptop is in use; otherwise it asks less and less often, down to every 5 minutes, and never in the background (settled 24 December 2026). Without internet or sign-in everything goes on and is sent later.
- **Every row notes when and where it was last changed.** The newer change of a row wins. Deleted rows leave a note, so they don't come back. If both devices log the same thing without knowing of each other (one breakfast ticked on both, one weigh-in), one stays.
- **Not sent:** photos, the AI key and backups. On the laptop there's no scanner, label reading, camera, note after a long gap, widget, backups or AI key. "Describe" works there by way of claude.ai.
- **The laptop's sign-in lasts about an hour** (Google's limit without a server of our own), then takes one click. The website shows nothing of mine before the first sign-in, and "Remove my data from this laptop" deletes the copy in Chrome.
- **One quiet line** on the laptop says "Synced 18:04" or what's missing. On the phone sync is silent, except for one line on Today if it can't go on without me.
- The workout on the laptop: the set on the left, big enough to read from a step away, the whole session on the right. The chime comes from the browser, also with another tab in front, but not while the laptop sleeps.
- A phone or laptop that joins later takes over what's in Drive. If it has data of its own, Rack asks first and saves that as a before-restore file.
- What's in Drive counts as a copy outside the phone (section 11), so the reminder after 60 days stays quiet while sync works. It isn't a replacement for backups: something deleted by mistake is deleted there too.
- Google could technically read the files. I know, and that's fine for me.

### 11.2 Clean start (added 30 December 2026)

One button at the very bottom of Settings → Backup, for the day the testing is over. It removes what I entered and keeps what I set up. It first shows what goes ("14 food entries, 3 workouts, 2 weigh-ins") and what stays, then asks once. **A backup is always written first**, read back and checked, and its name is shown. If that fails, nothing is deleted.

| Goes | Stays |
|---|---|
| Workouts, sets, readiness, pain logs, activities | Gyms, exercises, preferences, set-up notes, programme |
| Food diary, day status, cooked pots | My foods, saved meals, usual meals, order of the day, shopping list |
| Weigh-ins, reviews, change log, pauses | Earlier records, injuries |
| What Rack learned about what I burn, and calorie changes from reviews | My own notes on what worked |
| Notes from the weekly review, and phases saved from "How it went" | Goals I made or changed myself |
| Phases: starts again with the easy weeks and the suggested plan, from today | AI key, model, limit, and this month's AI cost |

- **Measurements and progress photos** stay unless I tick them, because photos usually aren't in the backup. Ticked photos are only cleared 30 days later, like after a restore.
- **It asks "When did you last train regularly?"** (added 31 December 2026), with the ranges from 5.4, and shows the result: "3 easy weeks, then the Cut." Until then it took over the answer from the first setup without asking.
- The queue starts at the first session, and "since my return" counts from that day. Questions I've already answered come again only where that makes sense: the suggested plan, what I could lift before, why the weight can jump after a break, and what to do when a weight runs out.
- **Only on the phone**, because a browser can't check that a backup was really saved. The laptop gets it through sync. Nothing old comes back from it, even if it was offline: from a device that didn't know, only what I logged on or after that day counts. `npm run synccheck` plays that through.
- Not while a workout is open. Restoring the backup brings everything back exactly as it was.

---

## 12. Technical setup

Same stack as my other two apps, so you can reuse a lot: React 19, Vite, TypeScript, Tailwind 4, Capacitor 8, Dexie, lucide icons, Vitest. Kotlin only where Android needs it. App ID `io.github.dom1911k.rack` (confirmed on 16 December 2026; it can never change after the first install). Releases are signed with Rack’s own key, which I keep outside the repo.

**Reuse from `dom1911k/Travel-quest-log`** (default branch), adapted:
- `.github/workflows/ci.yml` and `android-release.yml` (signed APK as a GitHub Release, same signing key and secrets)
- `UpdaterPlugin.kt`, `src/lib/update.ts`, `Updates.tsx` (updates from inside the app)
- `Backups.kt`, `src/lib/autoBackup.ts`, `backup.ts`
- `TimerService.kt` as the base for the rest timer
- `reminder.ts` and its native part, as the base for reminders
- `ErrorBoundary`, `Sheet`, `Confirm`, `Toast`, `ui.tsx`, haptics, and the 04:00 day logic

From `dom1911k/Chessapp`: `scripts/screens.mjs`, the screenshot tool, as a base for showing me screens.

Leave out everything about app blocking, quests and the trip.

**Rules for the code:**
- All training, food and steering logic lives in pure functions without UI, in one folder (`src/engine`).
- **Every number from this document lives in one commented file, `src/engine/tuning.ts`.** I want to change a value there without touching logic.
- Works fully offline, apart from new barcode lookups, online food search, the AI helper and updates.
- No accounts, cloud or analytics. The only paid service is the optional AI helper with my own key. (Settled 22 December 2026: one exception, my own Google Drive for the laptop, section 11.1. Off until I connect it.)
- Small SVG charts of our own instead of a big chart library.

**Tests (important, because I can't check the logic by reading code):**
- Unit tests for every rule in sections 5 to 8, including edge cases: missing weigh-ins, partial days, gaps, plates that can't make the target weight, time zone changes.
- A **simulation test** that runs 16 weeks for made-up users: one consistent, one who trains twice a week, one who forgets to log, one who eats too little, one with shoulder pain, one who stops for 5 weeks, one who goes on a 2-week vacation in the middle of a Cut, and one who eats exactly on target during a Cut. It must prove that:
  - the calorie target never goes below the floor, and never changes without enough data
  - there is never more than one change per week
  - no weight goes up after a failed session or while pain is logged
  - nobody is pushed harder for having missed sessions
  - the one who eats on target never gets the "too little" alert, and the one who eats 500 kcal too little gets it within 14 days in at least 9 of 10 runs
  - for the consistent user, a starting estimate that is 300 kcal wrong ends up within 150 kcal of the truth by week 12 in at least 9 of 10 random runs, with realistic daily weight noise (about 0.6 kg) and a 1 kg water shift at each phase change
  - for the consistent user and the one who eats exactly on target, no calorie change is reversed within 3 weeks (added 21 December 2026)
  - after the 2-week vacation, bench and squat are back at their weights from before it in the 3rd or 4th week (changed 31 December 2026, version 0.22.1; with one plate step a session it was the 4th to 8th)
  - **back after a break** (added 31 December 2026): after 12, 16, 24 and 35 days off, half of the runs have bench and squat back at the old weight by week 3, 3, 4 and 5. At most 1% of the workouts on the way have a set with 0 left or below the range. After 60 days off it stays at one plate step a session
  - **what I really burn, before the Cut** (added 31 December 2026), with 1 kg of water when training starts and 1 kg when the Cut starts, and the easy weeks starting on a Monday or a Tuesday: the first correction comes when the third easy week ends, never more than 150 kcal. In the 8 weeks of a gentle Cut that plans 2.4 kg, the average loss is 1.2 to 1.9 kg if the formula is 300 kcal too high, 2.2 to 2.7 kg if it's right, and 3.0 to 3.6 kg if it's 300 kcal too low. With 28 days it was 0.7, 2.4 and 3.9 kg. With too few weigh-ins there's no correction, and the review says what's missing
  - **the easy weeks** (added 31 December 2026), for 5 weeks off, with and without old bests, for a lighter, an average and a stronger person: week 1 has at most 60% of the sets of a normal week, week 2 at most 80%, week 3 at most 95%, and no week has more sets than the next one. With honest answers, no set in step 1 ends with fewer than 5 left and none in step 2 with fewer than 3. Breaks of 9, 12, 16, 24, 35 and 60 days follow the table in 5.4, and no session within the easy weeks asks for more than the last one before the break
  - averaged over the 10 runs, the consistent user's heavy bench is at 60 kg or more in week 16 (added 30 December 2026)
  - nobody starts from a given weight: they have an old best of 1.15, 1.4 or 1.8 times today's strength, and the test sets find the weight. No test set ends below 8 reps, and at most 1% with 0 left, with a little tiredness from set to set (added 30 December 2026)
  - the heavy bench ends with 0 left in at most 10% of workouts, averaged over all users, and in at most 15% for anyone; it falls below the range in at most 2% for anyone. The same goes for the squat, over 60 runs (added 30 December 2026. At first it was 10% for anyone, but then everyone started from a weight that was too light. From the weight they really find, the same rules reach 13% for one person, before and after the change to rules 2, 4 and 11.)
  - **dumbbells, bands and bodyweight too** (added 30 December 2026), with 12 kg as the heaviest dumbbell: dumbbells in every role, bands and bodyweight exercises, for a lighter, an average and a stronger person, 60 runs each. Nobody ends more than 6 sessions in a row with 5 or more left without being offered something harder, or trying it and finding it too much, and at most 12% of anyone's sessions fall below the range.
  - **the sets are spread evenly** (added 31 December 2026): with my gear, chest, hamstrings, lats, upper back, thighs, glutes, biceps and triceps each get 9 to 15 counted sets a week, in Cut and Maintain, and no workout has more sets or takes longer than before.
- Show me the simulation as a readable table per user, week by week, so I can judge whether it feels sensible.
- **Two checks on the real screens** (`npm run fourweeks`, added 30 December 2026), with a made-up person whose reps and answers come from what they can really lift, not from what the app planned:
  - **The first day, all by taps:** an empty install, the quick start, breakfast from two foods by search, the first workout with one lift that has an old record and one that hasn't, a pot for two with one serving logged, and the next morning. Then the diary is compared with what was really eaten and lifted. A set to find the weight that ends below 8 reps or with 0 left is an error. Since 31 December 2026 it starts with "4–8 weeks ago", and more than 10 sets without the warm-up, or a set with fewer than 5 left, is an error too.
  - **Eight weeks after a break:** the easy weeks, with a very sore day in the second one, and the first weeks of the Cut with its heavy sets. In the 4th week of the Cut no heavy set may have more than 6 left, unless every plate is on the bar. At least one meal a day goes through the search. Every evening the day's calories and protein are compared with what was really eaten.

---

## 13. Build order

Stop after each stage. Each one ends with: tests green, a release I can install, a checklist for my phone of at most 10 points, and a short honest list of what you're unsure about.

At every stage, also give me **screenshots of the new screens** with made-up data, light and dark, at Pixel 9 size, and go through the tap budgets. Look at them critically yourself before you show me.

**Stage 0: foundation and look.** Repo, CI, signed release, updater, database with migrations, backup and import, navigation, design basics. Plus a debug screen that proves three risky things on my real phone: the rest timer with the screen off for 3 minutes, the barcode scanner, and reading a German nutrition label with the camera. Plus **mock-ups** in one HTML file: Today (morning, evening, rest day), the workout screen (set, rest, superset), Eat, and the quick start. Stop and wait for my OK.

**Stage 1a: train.** Quick start, equipment, exercise library, programme, Re-entry, calibration, workout screen, rest timer, plate helper, progression, pain handling, gap handling, earlier records. If Re-entry ends before Stage 3 exists, continue with the Maintain settings.

**Stage 1b: first eating and weighing.** Meal anchors, the usual breakfast ready to confirm, "Skipped", saved meals, rough guess, just numbers, automatic day status, weigh-in with trend. No calorie targets yet. After this I start using it for real.

**Stage 2: eat.** BLS database, search, barcode, label reading, meal builder, planning ahead, app icon shortcuts, calorie and protein targets (maintenance, or a simple Cut switch until Stage 3), eating-too-little alert, reminders with buttons (one note after a long gap since Stage 8).

**Stage 3: steer.** All phases, pause (without camera), coming back after a gap, goals with conflict check, learned maintenance, weekly review, simulation table.

**Stage 4: AI helper.** Section 6.6 and the camera level for vacations. Start with "Describe it", then photos, then the comparison test.

**Stage 5: look back.** My best times in full, charts, phase timeline, measurements and photos, summary for Claude. Optional: read weight from Health Connect if my scale supports it. Test that on my phone before building it in. (Settled 21 December 2026: my scale is a manual one that writes nowhere, so this isn't built.)

**Then stop.** 4 weeks of use with bug fixes only. Put new ideas, yours and mine, into `docs/IDEAS.md` instead of building them, and remind me of this if I ask for features in that time. Start that file with: home screen widget, other activities such as hikes, leftovers from a cooked pot, shopping list.

*Settled 22 December 2026:* I'm on vacation until mid January and can't use the app until then, so I overruled the stop and asked for the next round. The 4 weeks start when I'm back.

**Stage 6: the four ideas above.** Leftovers (6.3), shopping list (6.3), other activities (5.8), home screen widget (10.7).

**Stage 7: the laptop.** Rack as a website, with training and food logging, synced with the phone through my Google Drive (11.1). Asked for on 22 December 2026, still before the 4 weeks start.

**Stage 8: one thing now.** The new look and a calmer Today, from `docs/REDESIGN_PROMPT.md`, asked for on 24 December 2026. In three steps, with a stop after each: A, the look and the workout screens (10.6). B, Today without a clock. C, the rest: the note, the widget, Progress, Settings, the laptop, the quick start. (B and C were done without the stop in between, because I asked on 28 December 2026 for a full app to come back to.) The 4 weeks without new features still start when I'm back in mid January.

**Stage 9: fixes, a calmer end of the day, and the last features before the 4 weeks.** Asked for on 30 December 2026, after a review of version 0.12.0. In three parts, each with its own release: A, wrong behaviour (a chosen phase that got lost, AI foods with the wrong protein, "5 or more left" that didn't raise the weight). B, flow and polish. C, features: a clean start (11.2), "How it went" at the end of a phase (section 2), the protein top-up (6.5) and fresh accessories (5.2).

**Stage 10: the first weeks have to be right.** Asked for on 30 December 2026, after a review of version 0.15.0 from an empty start and with my real dumbbells. In four parts: A, training (light dumbbells, bands, finding the first weights, all plates on the bar). B, logging food. C, small things. D, the checks that would have caught all this (section 12).

**The last fixes before 12 January 2027.** Asked for on 30 December 2026, after a review of version 0.19.0: finding a weight without a failed set (5.3), no easier sets when the reps go down and no extra rep with nothing left (5.4), and the checks for them (section 12).

**The easy start.** Asked for on 31 December 2026, after a review of version 0.20.0, to be out before 12 January 2027: easy weeks after every break (5.4), finding a weight without a hard first day (5.3), "Sore?" (5.6), and a clean start that asks when I last trained (11.2).

**The science check.** Asked for on 31 December 2026, right after the easy start, as its own small release. The plan was compared with the big reviews, and only what was clearly out of line changed: sets spread evenly (5.2), a gentler Cut (6.5), a lighter week only when needed (5.4), how deep each exercise goes (5.2), and "Why this way?" (10.2). Left alone on purpose: no training to failure, no advanced techniques, no more than 4 workouts a week, no complicated cycles.

**Then stop** (settled 30 December 2026): bug fixes only for 4 weeks, from 12 January 2027. New ideas go into `docs/IDEAS.md`.

## 14. Not in scope

Cloud sync and a web version for anybody but me (for me: section 11.1), accounts, iOS, smartwatch, step counting, social features, AI coaching in the app, cardio plans, supplement tracking, micronutrient tracking, streaks, achievements, points or badges, and anything that needs a subscription (the optional API key is the one exception).

## 15. How to work with me

- If something here contradicts itself or is a bad idea, say so and propose a fix. Don't quietly build around it.
- If you have to simplify something, tell me what and why.
- Don't add features I didn't ask for.
- Don't claim something works on the phone if you've only tested it on the computer. Say which of the two it was.
- Keep the README short: what it is, how to install, how to release, how to restore a backup.

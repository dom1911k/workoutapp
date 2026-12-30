# Simulation: 16 weeks, 8 made-up people

Made by `npm run simulation` from `src/engine/simulate.ts`. Every person runs through the app’s own rules day by day: targets, phases, pauses, the learned “what you burn”, the weekly review and the training rules. Nothing here is real data.

How their bodies work: 1 kg is 7,700 kcal, each person really burns a different amount than the formula thinks, the scale adds about 0.6 kg of noise a day, and every phase change shifts about 1 kg of water. Each person accepts every suggestion. The plan for everyone is the suggested first plan: Re-entry 3 weeks, Cut 8 weeks, then Maintain.

Columns: **Sess** sessions, **Compl** complete days, **Weigh** weigh-ins, **Ate** average kcal on complete days, **Target** Sunday’s calorie target, **Trend** smoothed weight, **Burn real / learned / used**: what the person really burns, what the app learned (§7), and what the targets use, **Bench, Squat**: the heavy set that week, **Review**: the weekly suggestion with its rule number from §8.

## What it proves (all runs)

- The calorie target never went below the floor, there was never more than one change a week, calories never changed without enough data, no weight went up after a failed session or while pain was logged, and nobody got heavier weights for having missed sessions.
- Missed sessions only ever led to “make it smaller” (twice-a-week person: 10 of 10 runs got it).
- Eats exactly on target in a Cut: the “too little” alert came in 0 of 10 runs (must be 0).
- Eats 500 kcal too little: the alert came within 14 days in 9 of 10 runs (must be at least 9), on day 4, 4, 4, 4, 5, 7, 4, 13, 4, 19.
- Consistent person, formula 300 kcal off: by week 12 the learned value was within 150 kcal of the truth in 10 of 10 runs (must be at least 9). Off by: 60, 86, 98, 23, -40, 111, -42, 87, -80, 44 kcal.
- Consistent: no calorie change was reversed within 3 weeks in 10 of 10 runs (must be all).
- Eats exactly on target in a Cut: no calorie change was reversed within 3 weeks in 10 of 10 runs (must be all).
- 2-week vacation in a Cut: bench and squat were back at their weights from before the vacation by the 2nd week back in 10 of 10 runs (must be all). Week back, bench: 2, 2, 2, 2, 2, 2, 2, 2, 2, 2; squat: 2, 2, 2, 2, 2, 2, 2, 2, 2, 2.
- Stops for 5 weeks: week back in which the weight from before was reached, bench: 3, 4, 4, 4, 4, 5, 4, 4, 4, 4; squat: 5, 5, 5, 4, 4, 6, 5, 5, 5, 5.
- Consistent person: the heavy bench is at 66.8 kg in week 16, averaged over the 10 runs (must be 60 or more).
- Over 60 runs per person, the heavy bench ended with nothing left in 8.0% of the workouts (at most 10% allowed), at most 12.3% for one person (Eats exactly on target in a Cut; at most 15% allowed), and never fell below the range in more than 1.1% (Stops for 5 weeks; at most 2% allowed).
- Over 60 runs per person, the heavy squat ended with nothing left in 7.4% of the workouts (at most 10% allowed), at most 11.9% for one person (Eats exactly on target in a Cut; at most 15% allowed), and never fell below the range in more than 1.0% (Consistent; at most 2% allowed).

## How heavy the main lifts get

The heavy set in kg, averaged over 60 runs, and in how many workouts it was too much: nothing left, or fewer reps than the range.

| Bench press | Week 8 | Week 12 | Week 16 | 0 left | Below the range |
|---|---|---|---|---|---|
| Consistent | 60.9 | 63.8 | 66.9 | 10.1% | 0.6% |
| Trains twice a week | 60.4 | 63.5 | 65.8 | 6.8% | 0.0% |
| Forgets to log | 61.3 | 64 | 67.2 | 11.4% | 1.0% |
| Eats too little | 61 | 64 | 67.2 | 8.6% | 0.2% |
| Shoulder pain | 57.1 | 55.5 | 55.4 | 4.0% | 0.4% |
| Stops for 5 weeks | 56.5 | 46.6 | 58 | 3.6% | 1.1% |
| 2-week vacation in a Cut | 59.5 | 62.9 | 66.3 | 6.8% | 0.5% |
| Eats exactly on target in a Cut | 61.2 | 64 | 67.4 | 12.3% | 0.8% |

| Back squat | Week 8 | Week 12 | Week 16 | 0 left | Below the range |
|---|---|---|---|---|---|
| Consistent | 74 | 77.8 | 79.8 | 9.8% | 1.0% |
| Trains twice a week | 72.3 | 76.3 | 79.6 | 3.2% | 0.0% |
| Forgets to log | 74.2 | 77.5 | 79.9 | 10.0% | 0.4% |
| Eats too little | 74.1 | 77.6 | 79.9 | 8.9% | 0.4% |
| Shoulder pain | 74 | 77.8 | 80 | 9.7% | 0.0% |
| Stops for 5 weeks | 67.7 | 55.9 | 69.4 | 1.1% | 0.2% |
| 2-week vacation in a Cut | 71.6 | 76.1 | 79.5 | 4.4% | 0.0% |
| Eats exactly on target in a Cut | 74.2 | 77.4 | 79.8 | 11.9% | 0.8% |

## Finding the first weight

Nobody starts from a given weight: they type in an old best, 1.15, 1.4 or 1.8 times what they can lift today, and the test sets of 8 find the weight. How many it took on average over 60 runs, and how many of them ended with nothing left or with fewer than 8 reps.

| Lift | Test sets per person | 0 left | Fewer than 8 reps |
|---|---|---|---|
| Bench press | 3.7, at most 6 | 1 of 1753 | 0 of 1753 |
| Back squat | 3.5, at most 6 | 0 of 1665 | 0 of 1665 |

## Dumbbells, bands and bodyweight, with 12 kg as the heaviest dumbbell

16 weeks, once a week, 60 runs each, for a lighter, an average and a stronger person. They do what the app asks as far as they can, and answer “how many more?” about right, sometimes one off.

- Nobody ended more than 6 sessions in a row with 5 or more left without being offered something harder, or trying it and finding it too much (stronger person, bent-over dumbbell reverse fly; at most 6 allowed).
- Fewer reps than the range in at most 11.7% of anyone’s sessions (lighter person, band row; at most 12.0% allowed).
- Where it says “offered”, all sets reached 25 reps with the heaviest dumbbell or band, and the app offered something harder. The person here keeps it as it is.

| Exercise | Role | Person | Hard by session 4 | 0 left | Below the range | Easy in a row, at most | Week 16 (middle run) |
|---|---|---|---|---|---|---|---|
| Dumbbell bench press | heavy slot | Lighter | 100% | 18.1% | 0.1% | 3 | 12 kg × 24 |
| Dumbbell bench press | heavy slot | Average | 20% | 0.2% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Dumbbell bench press | heavy slot | Stronger | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Seated dumbbell shoulder press | heavy slot | Lighter | 100% | 17.0% | 3.3% | 3 | 12 kg × 11 |
| Seated dumbbell shoulder press | heavy slot | Average | 93% | 19.0% | 0.0% | 3 | 12 kg × 24 |
| Seated dumbbell shoulder press | heavy slot | Stronger | 18% | 0.4% | 0.0% | 3 | 12 kg × 25, offered in week 4 |
| Goblet squat | heavy slot | Lighter | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Goblet squat | heavy slot | Average | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Goblet squat | heavy slot | Stronger | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Seated dumbbell shoulder press | second lift | Lighter | 100% | 17.0% | 3.3% | 3 | 12 kg × 11 |
| Seated dumbbell shoulder press | second lift | Average | 93% | 19.0% | 0.0% | 3 | 12 kg × 24 |
| Seated dumbbell shoulder press | second lift | Stronger | 18% | 0.4% | 0.0% | 3 | 12 kg × 25, offered in week 4 |
| Dumbbell bench press | second lift | Lighter | 100% | 18.1% | 0.1% | 3 | 12 kg × 24 |
| Dumbbell bench press | second lift | Average | 20% | 0.2% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Dumbbell bench press | second lift | Stronger | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Dumbbell curl | accessory | Lighter | 100% | 20.7% | 3.1% | 2 | 8 kg × 15 |
| Dumbbell curl | accessory | Average | 100% | 21.3% | 3.5% | 2 | 10 kg × 18 |
| Dumbbell curl | accessory | Stronger | 100% | 20.7% | 0.1% | 3 | 12 kg × 21 |
| Overhead dumbbell extension | accessory | Lighter | 100% | 19.5% | 3.6% | 2 | 8 kg × 19 |
| Overhead dumbbell extension | accessory | Average | 100% | 21.7% | 1.4% | 2 | 12 kg × 15 |
| Overhead dumbbell extension | accessory | Stronger | 87% | 13.0% | 0.0% | 3 | 12 kg × 25, offered in week 10 |
| Bent-over dumbbell reverse fly | accessory | Lighter | 100% | 21.8% | 9.4% | 5 | 4 kg × 12 |
| Bent-over dumbbell reverse fly | accessory | Average | 100% | 18.9% | 6.8% | 5 | 4 kg × 25 |
| Bent-over dumbbell reverse fly | accessory | Stronger | 100% | 20.4% | 3.6% | 6 | 6 kg × 18 |
| Dumbbell lateral raise | accessory | Lighter | 98% | 22.6% | 6.7% | 4 | 4 kg × 24 |
| Dumbbell lateral raise | accessory | Average | 100% | 18.3% | 4.0% | 5 | 6 kg × 19 |
| Dumbbell lateral raise | accessory | Stronger | 100% | 20.3% | 3.4% | 2 | 8 kg × 17 |
| Dumbbell split squat | accessory | Lighter | 98% | 21.9% | 1.0% | 3 | 12 kg × 18 |
| Dumbbell split squat | accessory | Average | 73% | 3.9% | 0.0% | 4 | 12 kg × 25, offered in week 4 |
| Dumbbell split squat | accessory | Stronger | 0% | 0.0% | 0.0% | 3 | 12 kg × 25, offered in week 4 |
| One-arm dumbbell row | accessory | Lighter | 33% | 1.4% | 0.0% | 3 | 12 kg × 25, offered in week 3 |
| One-arm dumbbell row | accessory | Average | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| One-arm dumbbell row | accessory | Stronger | 0% | 0.0% | 0.0% | 2 | 12 kg × 25, offered in week 3 |
| Band pull-apart | accessory | Lighter | 100% | 21.9% | 9.0% | 5 | green × 25 |
| Band pull-apart | accessory | Average | 100% | 17.2% | 4.7% | 4 | red × 19 |
| Band pull-apart | accessory | Stronger | 87% | 16.8% | 1.9% | 5 | black × 15 |
| Band row | accessory | Lighter | 100% | 22.7% | 11.7% | 5 | red × 11 |
| Band row | accessory | Average | 85% | 18.4% | 8.1% | 4 | red × 24 |
| Band row | accessory | Stronger | 92% | 21.0% | 0.9% | 5 | black × 16 |
| Dead bug | accessory | Lighter | 100% | 10.0% | 0.0% | 1 | 9 |
| Dead bug | accessory | Average | 100% | 13.0% | 0.0% | 1 | 12 |
| Dead bug | accessory | Stronger | 100% | 10.0% | 0.0% | 2 | 16 |
| Push-up | heavy slot | Lighter | 100% | 11.8% | 0.1% | 1 | 12 |
| Push-up | heavy slot | Average | 100% | 12.2% | 0.0% | 1 | 16 |
| Push-up | heavy slot | Stronger | 100% | 8.9% | 0.0% | 3 | 22 |

## Consistent

Trains 4 times a week, logs nearly every day, weighs in most mornings, eats the target. The formula is 300 kcal off what this person really burns. First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 7 | 7 | 2,840 | 2,780 | 85.5 | 2,480 / – / 2,780 | 45×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 7 | 6 | 2,810 | 2,780 | 85.5 | 2,480 / – / 2,780 | 45×9 | 55×9 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 7 | 6 | 2,810 | 2,790 | 85.7 | 2,490 / – / 2,790 | 47.5×8 | 57.5×8 | 10: on track, nothing |  |
| 4 | Cut 1/8 | 4 | 7 | 7 | 2,340 | 2,310 | 85.1 | 2,490 / – / 2,780 | 50×6 | 60×6 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 7 | 7 | 2,320 | 2,310 | 85.0 | 2,480 / – / 2,780 | 55×6 | 65×6 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 7 | 2,250 | 2,300 | 84.7 | 2,480 / – / 2,770 | 57.5×4 | 70×6 | 10: on track, nothing |  |
| 7 | Cut 4/8 | 4 | 7 | 7 | 2,320 | 2,300 | 84.6 | 2,480 / – / 2,770 | 57.5×5 | 75×4 | nothing to change |  |
| 8 | Cut 5/8 | 4 | 5 | 7 | 2,290 | 2,300 | 84.4 | 2,480 / 2,670 / 2,770 | 62.5×5 | 75×5 | 10: on track, nothing |  |
| 9 | Cut 6/8 | 4 | 7 | 6 | 2,270 | 2,300 | 84.2 | 2,470 / 2,560 / 2,760 | 62.5×4 | 75×6 | nothing to change |  |
| 10 | Cut 7/8 | 4 | 7 | 7 | 2,330 | 2,300 | 84.1 | 2,470 / 2,550 / 2,670 | 62.5×4 | 75×6 | 9: -90 kcal |  |
| 11 | Cut 8/8 | 4 | 6 | 6 | 2,230 | 2,210 | 83.7 | 2,470 / 2,530 / 2,580 | 62.5×5 | 77.5×4 | 9: -80 kcal |  |
| 12 | Maintain 1 | 4 | 7 | 7 | 2,610 | 2,590 | 83.9 | 2,470 / 2,530 / 2,590 | 62.5×6 | 77.5×5 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 4 | 7 | 7 | 2,550 | 2,590 | 84.1 | 2,470 / 2,530 / 2,590 | 65×4 | 77.5×5 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 6 | 6 | 2,620 | 2,600 | 84.6 | 2,470 / 2,530 / 2,600 | 65×5 | 77.5×6 | nothing to change |  |
| 15 | Maintain 4 | 4 | 7 | 7 | 2,640 | 2,600 | 84.8 | 2,480 / 2,530 / 2,600 | 65×6 | 80×4 | 8: 2 weeks Full tracking |  |
| 16 | Maintain 5 | 4 | 7 | 5 | 2,650 | 2,600 | 85.0 | 2,480 / 2,430 / 2,600 | 65×6 | 80×5 | 9: -150 kcal |  |

## Trains twice a week

Trains only twice a week, otherwise logs well. (Really burns about -50 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 2 | 7 | 7 | 2,740 | 2,770 | 84.6 | 2,780 / – / 2,770 | 50×8 | 60×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 2 | 6 | 5 | 2,820 | 2,770 | 84.8 | 2,780 / – / 2,770 | – | – | 3: smaller (short, three-day) |  |
| 3 | Re-entry 3/3 | 2 | 7 | 4 | 2,790 | 2,770 | 84.7 | 2,780 / – / 2,770 | 52.5×6 | 62.5×6 | nothing to change |  |
| 4 | Cut 1/8 | 2 | 6 | 7 | 2,300 | 2,300 | 84.3 | 2,770 / – / 2,760 | – | 65×4 | 3: smaller (minimum) | Cut starts |
| 5 | Cut 2/8 | 2 | 7 | 6 | 2,210 | 2,290 | 83.7 | 2,760 / – / 2,750 | 55×4 | – | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 2 | 7 | 7 | 2,290 | 2,290 | 83.2 | 2,760 / – / 2,750 | 60×4 | 70×4 | nothing to change |  |
| 7 | Cut 4/8 | 2 | 7 | 6 | 2,330 | 2,280 | 82.6 | 2,750 / – / 2,740 | – | 75×4 | nothing to change |  |
| 8 | Cut 5/8 | 2 | 6 | 7 | 2,300 | 2,280 | 82.3 | 2,740 / 2,720 / 2,730 | 65×4 | – | nothing to change |  |
| 9 | Cut 6/8 | 2 | 7 | 7 | 2,290 | 2,270 | 81.8 | 2,740 / 2,730 / 2,730 | 65×4 | 75×5 | nothing to change |  |
| 10 | Cut 7/8 | 2 | 6 | 7 | 2,290 | 2,270 | 81.5 | 2,730 / 2,720 / 2,720 | – | 75×6 | nothing to change |  |
| 11 | Cut 8/8 | 2 | 6 | 6 | 2,220 | 2,270 | 80.9 | 2,720 / 2,790 / 2,710 | 65×5 | – | nothing to change |  |
| 12 | Maintain 1 | 2 | 7 | 3 | 2,780 | 2,710 | 81.5 | 2,730 / 2,790 / 2,720 | 65×5 | 75×6 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 2 | 7 | 7 | 2,800 | 2,720 | 81.8 | 2,730 / 2,790 / 2,720 | – | 77.5×4 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 2 | 7 | 5 | 2,710 | 2,730 | 81.9 | 2,730 / 2,790 / 2,730 | 65×5 | – | nothing to change |  |
| 15 | Maintain 4 | 2 | 7 | 5 | 2,730 | 2,730 | 81.7 | 2,730 / 2,790 / 2,720 | 65×5 | 80×4 | nothing to change |  |
| 16 | Maintain 5 | 2 | 6 | 5 | 2,710 | 2,730 | 81.9 | 2,730 / 2,790 / 2,730 | – | 80×5 | nothing to change |  |

## Forgets to log

Logs about one day in three, weighs in about twice a week. (Really burns about -100 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 4 | 3 | 2,780 | 2,780 | 85.3 | 2,720 / – / 2,780 | 47.5×8 | 52.5×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 3 | 3 | 2,740 | 2,770 | 85.2 | 2,720 / – / 2,780 | 47.5×9 | 52.5×9 | 4: log meals more |  |
| 3 | Re-entry 3/3 | 4 | 3 | 1 | 2,830 | 2,780 | 85.1 | 2,720 / – / 2,780 | 50×8 | 57.5×8 | 4: weigh in more |  |
| 4 | Cut 1/8 | 4 | 2 | 3 | 2,360 | 2,300 | 84.5 | 2,720 / – / 2,770 | 52.5×4 | 60×6 | 4: log meals more | Cut starts |
| 5 | Cut 2/8 | 4 | 1 | 4 | 2,460 | 2,300 | 83.8 | 2,710 / – / 2,760 | 57.5×4 | 65×6 | 4: log meals more |  |
| 6 | Cut 3/8 | 4 | 2 | 2 | 2,300 | 2,290 | 83.6 | 2,710 / – / 2,750 | 57.5×5 | 70×6 | 4: weigh in more |  |
| 7 | Cut 4/8 | 4 | 0 | 1 | – | 2,290 | 83.8 | 2,700 / – / 2,760 | 57.5×6 | 75×4 | 4: weigh in more |  |
| 8 | Cut 5/8 | 4 | 2 | 4 | 2,390 | 2,290 | 82.8 | 2,690 / – / 2,740 | 60×4 | 75×5 | 4: log meals more |  |
| 9 | Cut 6/8 | 4 | 0 | 2 | – | 2,280 | 82.4 | 2,690 / – / 2,730 | 65×4 | 75×6 | 4: weigh in more |  |
| 10 | Cut 7/8 | 4 | 1 | 3 | 2,380 | 2,280 | 82.0 | 2,680 / – / 2,730 | 65×5 | 75×6 | 4: log meals more |  |
| 11 | Cut 8/8 | 4 | 2 | 3 | 2,160 | 2,280 | 82.1 | 2,680 / – / 2,730 | 65×5 | 75×6 | 4: log meals more |  |
| 12 | Maintain 1 | 4 | 1 | 2 | 2,660 | 2,730 | 81.9 | 2,680 / – / 2,730 | 65×6 | 80×4 | 4: weigh in more | Maintain starts |
| 13 | Maintain 2 | 4 | 4 | 1 | 2,670 | 2,730 | 82.2 | 2,680 / – / 2,730 | 67.5×4 | 80×5 | 4: weigh in more |  |
| 14 | Maintain 3 | 4 | 1 | 1 | 2,600 | 2,730 | 82.3 | 2,680 / – / 2,730 | 67.5×4 | 80×5 | 4: weigh in more |  |
| 15 | Maintain 4 | 4 | 2 | 0 | 2,730 | 2,730 | 82.3 | 2,680 / – / 2,730 | 67.5×4 | 80×6 | 4: weigh in more |  |
| 16 | Maintain 5 | 4 | 2 | 3 | 2,760 | 2,740 | 82.6 | 2,680 / – / 2,740 | 67.5×5 | 80×7 | 10: on track, nothing |  |

## Eats too little

Logs well but eats about 500 kcal under the target every day. (Really burns about -10 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 7 | 7 | 2,230 | 2,780 | 84.9 | 2,860 / – / 2,770 | 47.5×8 | 55×8 | 2: add a snack |  |
| 2 | Re-entry 2/3 | 4 | 6 | 6 | 2,550 | 2,770 | 84.6 | 2,850 / – / 2,770 | 47.5×9 | 55×9 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 6 | 6 | 2,520 | 2,770 | 84.2 | 2,850 / – / 2,760 | 47.5×6 | 60×8 | 10: on track, nothing |  |
| 4 | Cut 1/8 | 4 | 7 | 7 | 2,020 | 2,290 | 83.4 | 2,840 / – / 2,750 | 50×6 | 62.5×6 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 6 | 5 | 2,020 | 2,290 | 82.9 | 2,830 / – / 2,740 | 55×6 | 67.5×6 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 5 | 2,040 | 2,280 | 82.0 | 2,810 / – / 2,730 | 57.5×4 | 70×4 | nothing to change |  |
| 7 | Cut 4/8 | 4 | 7 | 6 | 1,940 | 2,270 | 81.1 | 2,800 / – / 2,710 | 57.5×5 | 70×5 | 2: add a snack |  |
| 8 | Cut 5/8 | 4 | 7 | 7 | 1,990 | 2,260 | 80.3 | 2,790 / 2,850 / 2,700 | 57.5×6 | 70×6 | 6: +100 kcal |  |
| 9 | Cut 6/8 | 4 | 7 | 3 | 2,120 | 2,360 | 79.4 | 2,780 / 2,900 / 2,690 | 60×4 | 75×4 | 6: +150 kcal |  |
| 10 | Cut 7/8 | 4 | 6 | 4 | 2,220 | 2,500 | 79.0 | 2,770 / 2,890 / 2,830 | 60×5 | 80×4 | 9: +150 kcal |  |
| 11 | Cut 8/8 | 4 | 7 | 6 | 2,390 | 2,640 | 78.2 | 2,770 / 2,870 / 2,820 | 65×5 | 80×4 | nothing to change |  |
| 12 | Maintain 1 | 4 | 5 | 7 | 2,570 | 2,820 | 78.4 | 2,770 / 2,870 / 2,820 | 65×6 | 80×4 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 4 | 7 | 6 | 2,590 | 2,820 | 78.4 | 2,760 / 2,870 / 2,820 | 65×6 | 80×4 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 7 | 3 | 2,670 | 2,820 | 78.6 | 2,760 / 2,870 / 2,830 | 67.5×4 | 80×5 | nothing to change |  |
| 15 | Maintain 4 | 4 | 5 | 6 | 2,610 | 2,820 | 78.4 | 2,760 / 2,870 / 2,820 | 67.5×5 | 80×5 | nothing to change |  |
| 16 | Maintain 5 | 4 | 5 | 6 | 2,630 | 2,820 | 78.0 | 2,760 / 2,870 / 2,820 | 67.5×6 | 80×5 | nothing to change |  |

## Shoulder pain

From week 5 the bench press hurts on about half the sessions. (Really burns about -280 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 7 | 7 | 2,710 | 2,770 | 85.0 | 2,510 / – / 2,770 | 45×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 6 | 5 | 2,830 | 2,780 | 85.1 | 2,520 / – / 2,780 | 45×9 | 55×9 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 7 | 3 | 2,750 | 2,780 | 85.2 | 2,520 / – / 2,780 | 47.5×8 | 57.5×8 | 10: on track, nothing |  |
| 4 | Cut 1/8 | 4 | 7 | 6 | 2,300 | 2,310 | 84.9 | 2,520 / – / 2,770 | 50×6 | 60×6 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 7 | 6 | 2,300 | 2,310 | 84.7 | 2,510 / – / 2,770 | 55×6 | 65×6 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 6 | 2,280 | 2,300 | 84.5 | 2,510 / – / 2,770 | 57.5×4 | 70×6 | 10: on track, nothing |  |
| 7 | Cut 4/8 | 4 | 6 | 6 | 2,260 | 2,300 | 84.1 | 2,510 / – / 2,760 | 57.5×5 | 75×4 | nothing to change |  |
| 8 | Cut 5/8 | 4 | 7 | 4 | 2,290 | 2,300 | 84.1 | 2,500 / 2,640 / 2,760 | 57.5×6 | 75×5 | nothing to change |  |
| 9 | Cut 6/8 | 4 | 7 | 7 | 2,270 | 2,300 | 83.8 | 2,500 / 2,540 / 2,670 | 60×4 | 75×6 | 9: -90 kcal |  |
| 10 | Cut 7/8 | 4 | 6 | 5 | 2,200 | 2,200 | 83.4 | 2,490 / 2,540 / 2,660 | 60×5 | 77.5×4 | 1: lighten bench 2 weeks |  |
| 11 | Cut 8/8 | 4 | 6 | 5 | 2,180 | 2,200 | 83.3 | 2,490 / 2,560 / 2,660 | 52.5×4 | 77.5×5 | nothing to change |  |
| 12 | Maintain 1 | 4 | 6 | 6 | 2,610 | 2,670 | 83.7 | 2,490 / 2,560 / 2,660 | 52.5×4 | 77.5×6 | 1: lighten bench 2 weeks | Maintain starts |
| 13 | Maintain 2 | 4 | 6 | 6 | 2,640 | 2,670 | 83.8 | 2,490 / 2,560 / 2,670 | 47.5×4 | 80×4 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 7 | 7 | 2,650 | 2,670 | 84.1 | 2,500 / 2,560 / 2,670 | 47.5×4 | 80×5 | nothing to change |  |
| 15 | Maintain 4 | 4 | 7 | 6 | 2,690 | 2,670 | 84.3 | 2,500 / 2,560 / 2,670 | 47.5×5 | 80×5 | nothing to change |  |
| 16 | Maintain 5 | 4 | 7 | 5 | 2,660 | 2,670 | 84.4 | 2,500 / 2,560 / 2,680 | 47.5×6 | 80×5 | 10: on track, nothing |  |

## Stops for 5 weeks

Stops everything in weeks 6 to 10 (no entries at all), then comes back and answers “Away”. In those weeks the Phase column shows what the app thought then; the answer turns them into a pause, so the Cut carries on from week 3. (Really burns about -20 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 6 | 6 | 2,800 | 2,780 | 85.3 | 2,770 / – / 2,780 | 42.5×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 7 | 4 | 2,770 | 2,780 | 85.3 | 2,770 / – / 2,780 | 42.5×9 | 55×9 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 5 | 5 | 2,770 | 2,780 | 85.2 | 2,770 / – / 2,780 | 45×8 | 60×8 | 10: on track, nothing |  |
| 4 | Cut 1/8 | 4 | 6 | 5 | 2,290 | 2,300 | 84.6 | 2,760 / – / 2,770 | 47.5×6 | 62.5×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 6 | 6 | 2,310 | 2,300 | 84.0 | 2,760 / – / 2,760 | 50×6 | 67.5×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 0 | 0 | 0 | – | 2,300 | 84.0 | 2,760 / – / 2,760 | – | – | – | Stops: nothing logged from here |
| 7 | Cut 4/8 | 0 | 0 | 0 | – | 2,300 | 84.0 | 2,760 / – / 2,760 | – | – | – |  |
| 8 | Cut 5/8 | 0 | 0 | 0 | – | 2,300 | 84.0 | 2,760 / – / 2,760 | – | – | – |  |
| 9 | Cut 6/8 | 0 | 0 | 0 | – | 2,300 | 84.0 | 2,760 / – / 2,760 | – | – | – |  |
| 10 | Cut 7/8 | 0 | 0 | 0 | – | 2,300 | 84.0 | 2,760 / – / 2,760 | – | – | – |  |
| 11 | Re-entry 1/1 | 4 | 6 | 7 | 2,800 | 2,750 | 83.6 | 2,760 / – / 2,750 | 42.5×8 | 52.5×8 | 5: first 2 weeks, nothing | Back after 35 days: “Away”; 1 easier week first; Re-entry starts |
| 12 | Cut 3/8 | 4 | 6 | 6 | 2,290 | 2,290 | 83.6 | 2,750 / – / 2,750 | 45×6 | 55×6 | nothing to change | Cut starts |
| 13 | Cut 4/8 | 4 | 6 | 7 | 2,320 | 2,290 | 83.1 | 2,740 / – / 2,740 | 50×4 | 60×4 | 10: on track, nothing |  |
| 14 | Cut 5/8 | 4 | 7 | 4 | 2,300 | 2,280 | 82.5 | 2,740 / – / 2,740 | 55×4 | 65×4 | nothing to change |  |
| 15 | Cut 6/8 | 4 | 7 | 4 | 2,300 | 2,280 | 82.1 | 2,730 / – / 2,730 | 55×5 | 67.5×4 | 10: on track, nothing |  |
| 16 | Cut 7/8 | 4 | 6 | 7 | 2,290 | 2,270 | 81.7 | 2,730 / 2,740 / 2,720 | 60×5 | 72.5×4 | nothing to change |  |

## 2-week vacation in a Cut

Switches on a 2-week vacation pause in weeks 7 and 8, in the middle of the Cut. (Really burns about -50 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 6 | 7 | 2,650 | 2,770 | 84.9 | 2,770 / – / 2,770 | 47.5×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 5 | 5 | 2,690 | 2,770 | 84.8 | 2,770 / – / 2,770 | 47.5×9 | 55×9 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 7 | 5 | 2,810 | 2,770 | 85.1 | 2,770 / – / 2,780 | 47.5×6 | 57.5×8 | 10: on track, nothing |  |
| 4 | Cut 1/8 | 4 | 7 | 6 | 2,290 | 2,300 | 84.4 | 2,760 / – / 2,760 | 50×6 | 60×6 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 4 | 5 | 2,240 | 2,290 | 83.6 | 2,750 / – / 2,750 | 55×6 | 65×6 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 6 | 2,310 | 2,290 | 83.3 | 2,750 / – / 2,750 | 57.5×4 | 70×6 | 10: on track, nothing |  |
| 7 | Paused | 0 | 0 | 0 | – | 2,290 | 83.3 | 2,750 / – / 2,750 | – | – | – | Vacation starts |
| 8 | Paused | 0 | 0 | 0 | – | 2,290 | 83.3 | 2,750 / – / 2,750 | – | – | – |  |
| 9 | Cut 4/8 | 4 | 7 | 5 | 2,280 | 2,290 | 82.9 | 2,750 / – / 2,740 | 52.5×4 | 62.5×4 | nothing to change | Back home |
| 10 | Cut 5/8 | 4 | 7 | 6 | 2,330 | 2,290 | 82.7 | 2,740 / – / 2,740 | 57.5×4 | 70×4 | nothing to change |  |
| 11 | Cut 6/8 | 4 | 7 | 5 | 2,240 | 2,280 | 82.2 | 2,730 / – / 2,730 | 62.5×4 | 70×5 | 10: on track, nothing |  |
| 12 | Cut 7/8 | 4 | 7 | 6 | 2,270 | 2,280 | 82.1 | 2,730 / – / 2,730 | 62.5×5 | 75×5 | nothing to change |  |
| 13 | Cut 8/8 | 4 | 7 | 6 | 2,290 | 2,270 | 81.7 | 2,720 / 2,700 / 2,720 | 62.5×6 | 75×6 | 10: on track, nothing |  |
| 14 | Maintain 1 | 4 | 7 | 6 | 2,730 | 2,720 | 81.8 | 2,720 / 2,700 / 2,720 | 65×4 | 77.5×4 | 5: first 2 weeks, nothing | Maintain starts |
| 15 | Maintain 2 | 4 | 7 | 6 | 2,590 | 2,730 | 82.0 | 2,720 / 2,700 / 2,730 | 65×5 | 80×4 | 5: first 2 weeks, nothing |  |
| 16 | Maintain 3 | 4 | 7 | 7 | 2,730 | 2,730 | 82.0 | 2,720 / 2,700 / 2,730 | 65×6 | 80×5 | nothing to change |  |

## Eats exactly on target in a Cut

Eats exactly the target every day, also in the Cut. (Really burns about -30 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 6 | 7 | 2,780 | 2,780 | 85.3 | 2,800 / – / 2,780 | 52.5×8 | 60×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 7 | 6 | 2,780 | 2,780 | 85.2 | 2,800 / – / 2,780 | 52.5×9 | 60×9 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 6 | 6 | 2,780 | 2,780 | 85.1 | 2,800 / – / 2,780 | 52.5×6 | 62.5×8 | nothing to change |  |
| 4 | Cut 1/8 | 4 | 7 | 7 | 2,310 | 2,300 | 84.3 | 2,790 / – / 2,760 | 55×4 | 65×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 6 | 7 | 2,300 | 2,300 | 83.8 | 2,780 / – / 2,760 | 60×4 | 70×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 7 | 2,290 | 2,290 | 83.3 | 2,780 / – / 2,750 | 60×5 | 75×4 | 10: on track, nothing |  |
| 7 | Cut 4/8 | 4 | 7 | 6 | 2,290 | 2,290 | 82.9 | 2,770 / – / 2,740 | 60×6 | 75×5 | nothing to change |  |
| 8 | Cut 5/8 | 4 | 7 | 6 | 2,290 | 2,280 | 82.5 | 2,760 / 2,740 / 2,740 | 60×6 | 75×6 | 10: on track, nothing |  |
| 9 | Cut 6/8 | 4 | 7 | 6 | 2,280 | 2,280 | 81.8 | 2,760 / 2,810 / 2,720 | 62.5×4 | 77.5×4 | nothing to change |  |
| 10 | Cut 7/8 | 4 | 7 | 5 | 2,270 | 2,270 | 81.5 | 2,750 / 2,820 / 2,720 | 62.5×5 | 77.5×4 | 10: on track, nothing |  |
| 11 | Cut 8/8 | 4 | 7 | 7 | 2,270 | 2,270 | 81.1 | 2,740 / 2,780 / 2,710 | 62.5×6 | 77.5×5 | nothing to change |  |
| 12 | Maintain 1 | 4 | 6 | 6 | 2,710 | 2,720 | 81.3 | 2,740 / 2,780 / 2,720 | 65×4 | 77.5×6 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 4 | 6 | 5 | 2,720 | 2,720 | 81.5 | 2,740 / 2,780 / 2,720 | 65×5 | 80×4 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 7 | 7 | 2,720 | 2,720 | 81.3 | 2,740 / 2,780 / 2,720 | 65×6 | 80×5 | 10: on track, nothing |  |
| 15 | Maintain 4 | 4 | 7 | 6 | 2,720 | 2,720 | 81.3 | 2,740 / 2,780 / 2,720 | 67.5×4 | 80×6 | nothing to change |  |
| 16 | Maintain 5 | 4 | 6 | 7 | 2,720 | 2,720 | 81.3 | 2,740 / 2,780 / 2,720 | 67.5×5 | 80×6 | nothing to change |  |

# Simulation: 16 weeks, 8 made-up people

Made by `npm run simulation` from `src/engine/simulate.ts`. Every person runs through the app’s own rules day by day: targets, phases, pauses, the learned “what you burn”, the weekly review and the training rules. Nothing here is real data.

How their bodies work: 1 kg is 7,700 kcal, each person really burns a different amount than the formula thinks, the scale adds about 0.6 kg of noise a day, every phase change shifts about 1 kg of water, and training again brings about 1 kg more in the first two weeks. Each person accepts every suggestion. The plan for everyone is the suggested first plan: Re-entry 3 weeks, Cut 8 weeks, then Maintain.

Columns: **Sess** sessions, **Compl** complete days, **Weigh** weigh-ins, **Ate** average kcal on complete days, **Target** Sunday’s calorie target, **Trend** smoothed weight, **Burn real / learned / used**: what the person really burns, what the app learned (§7), and what the targets use, **Bench, Squat**: the heavy set that week, **Review**: the weekly suggestion with its rule number from §8.

## What it proves (all runs)

- The calorie target never went below the floor, there was never more than one change a week, calories never changed without enough data, no weight went up after a failed session or while pain was logged, and nobody got heavier weights for having missed sessions.
- Missed sessions only ever led to “make it smaller” (twice-a-week person: 10 of 10 runs got it).
- Eats exactly on target in a Cut: the “too little” alert came in 0 of 10 runs (must be 0).
- Eats 500 kcal too little: the alert came within 14 days in 9 of 10 runs (must be at least 9), on day 4, 4, 4, 4, 5, 7, 4, 13, 4, 19.
- Consistent person, formula 300 kcal off: by week 12 the learned value was within 150 kcal of the truth in 10 of 10 runs (must be at least 9). Off by: 43, 88, 73, 38, 16, 135, -56, 84, -69, 80 kcal.
- Consistent: no calorie change was reversed within 3 weeks in 10 of 10 runs (must be all).
- Eats exactly on target in a Cut: no calorie change was reversed within 3 weeks in 10 of 10 runs (must be all).
- 2-week vacation in a Cut: bench and squat were back at their weights from before the vacation in the 3rd or 4th week back in 10 of 10 runs (must be all). Week back, bench: 3, 3, 3, 3, 3, 3, 3, 3, 3, 3; squat: 3, 3, 3, 3, 3, 3, 3, 3, 3, 3.
- Stops for 5 weeks: week back in which the weight from before was reached, bench: 5, 5, 5, 5, 5, 5, 5, 5, 5, 5; squat: 5, 5, 5, 5, 5, 5, 5, not yet, 5, 5.
- Consistent person: the heavy bench is at 66.5 kg in week 16, averaged over the 10 runs (must be 60 or more).
- Over 60 runs per person, the heavy bench ended with nothing left in 8.0% of the workouts (at most 10% allowed), at most 13.0% for one person (Eats exactly on target in a Cut; at most 15% allowed), and never fell below the range in more than 1.7% (Forgets to log; at most 2% allowed).
- Over 60 runs per person, the heavy squat ended with nothing left in 7.9% of the workouts (at most 10% allowed), at most 11.1% for one person (Eats exactly on target in a Cut; at most 15% allowed), and never fell below the range in more than 1.0% (Eats exactly on target in a Cut; at most 2% allowed).

## How heavy the main lifts get

The heavy set in kg, averaged over 60 runs, and in how many workouts it was too much: nothing left, or fewer reps than the range.

| Bench press | Week 8 | Week 12 | Week 16 | 0 left | Below the range |
|---|---|---|---|---|---|
| Consistent | 61.3 | 63.7 | 66.8 | 10.6% | 0.4% |
| Trains twice a week | 60.3 | 63.5 | 65.4 | 6.5% | 0.3% |
| Forgets to log | 61.7 | 63.8 | 67.1 | 11.5% | 1.7% |
| Eats too little | 61.5 | 64.2 | 67.3 | 10.0% | 0.0% |
| Shoulder pain | 57.5 | 56 | 56 | 3.9% | 0.5% |
| Stops for 5 weeks | 58.5 | 44.6 | 59.4 | 2.7% | 0.0% |
| 2-week vacation in a Cut | 59.5 | 62.6 | 66.9 | 5.5% | 0.1% |
| Eats exactly on target in a Cut | 61.5 | 64 | 67.5 | 13.0% | 1.5% |

| Back squat | Week 8 | Week 12 | Week 16 | 0 left | Below the range |
|---|---|---|---|---|---|
| Consistent | 74.8 | 77.8 | 79.8 | 10.7% | 0.2% |
| Trains twice a week | 72.3 | 76.4 | 79.6 | 4.1% | 0.0% |
| Forgets to log | 74.6 | 77.3 | 79.8 | 10.8% | 0.4% |
| Eats too little | 75.1 | 77.5 | 79.8 | 10.5% | 0.4% |
| Shoulder pain | 74.7 | 77.9 | 80 | 10.5% | 0.0% |
| Stops for 5 weeks | 70.2 | 54.8 | 71 | 1.4% | 0.2% |
| 2-week vacation in a Cut | 72.3 | 75.5 | 79.8 | 3.8% | 0.2% |
| Eats exactly on target in a Cut | 74.5 | 77.6 | 80 | 11.1% | 1.0% |

## When the formula for what I burn is wrong

The consistent person, 100 runs per row, starting on a Monday or on a Tuesday; the review is on Sunday. The gentle Cut plans about 2.4 kg in its 8 weeks. The first correction comes on the last day of the third easy week, from 14 days of weigh-ins and meals; what the review changes after that needs two checks in a row.

| The formula is | Lost, start on Monday | Lost, start on Tuesday | Corrected when the easy weeks end |
|---|---|---|---|
| 300 kcal too high | 1.4 kg | 1.3 kg | 89% of the runs, −120 kcal on average |
| right | 2.5 kg | 2.4 kg | 81% of the runs, −50 kcal on average |
| 300 kcal too low | 3.4 kg | 3.4 kg | 80% of the runs, +60 kcal on average |

## Finding the first weight

Nobody starts from a given weight: they type in an old best, 1.15, 1.4 or 1.8 times what they can lift today, and the test sets of 8 find the weight. How many it took on average over 60 runs, and how many of them ended with nothing left or with fewer than 8 reps.

| Lift | Test sets per person | 0 left | Fewer than 8 reps |
|---|---|---|---|
| Bench press | 7.4, at most 9 | 2 of 3574 | 0 of 3574 |
| Back squat | 7.1, at most 9 | 3 of 3425 | 2 of 3425 |

## Dumbbells, bands and bodyweight, with 12 kg as the heaviest dumbbell

16 weeks, once a week, 60 runs each, for a lighter, an average and a stronger person. They do what the app asks as far as they can, and answer “how many more?” about right, sometimes one off.

- Nobody ended more than 5 sessions in a row with 5 or more left without being offered something harder, or trying it and finding it too much (average person, seated dumbbell shoulder press; at most 6 allowed).
- Fewer reps than the range in at most 9.6% of anyone’s sessions (lighter person, band row; at most 12.0% allowed).
- Where it says “offered”, all sets reached 25 reps with the heaviest dumbbell or band, and the app offered something harder. The person here keeps it as it is.

| Exercise | Role | Person | Hard by session 4 | 0 left | Below the range | Easy in a row, at most | Week 16 (middle run) |
|---|---|---|---|---|---|---|---|
| Dumbbell bench press | heavy slot | Lighter | 70% | 16.8% | 0.0% | 4 | 12 kg × 24 |
| Dumbbell bench press | heavy slot | Average | 15% | 0.3% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Dumbbell bench press | heavy slot | Stronger | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Seated dumbbell shoulder press | heavy slot | Lighter | 98% | 19.6% | 3.1% | 4 | 12 kg × 11 |
| Seated dumbbell shoulder press | heavy slot | Average | 7% | 16.8% | 0.1% | 5 | 12 kg × 23 |
| Seated dumbbell shoulder press | heavy slot | Stronger | 0% | 0.3% | 0.0% | 5 | 12 kg × 25, offered in week 6 |
| Goblet squat | heavy slot | Lighter | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Goblet squat | heavy slot | Average | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Goblet squat | heavy slot | Stronger | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Seated dumbbell shoulder press | second lift | Lighter | 97% | 18.6% | 3.2% | 4 | 12 kg × 11 |
| Seated dumbbell shoulder press | second lift | Average | 10% | 16.8% | 0.0% | 5 | 12 kg × 24 |
| Seated dumbbell shoulder press | second lift | Stronger | 0% | 0.6% | 0.0% | 5 | 12 kg × 25, offered in week 6 |
| Dumbbell bench press | second lift | Lighter | 83% | 16.0% | 0.0% | 4 | 12 kg × 24 |
| Dumbbell bench press | second lift | Average | 0% | 0.4% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Dumbbell bench press | second lift | Stronger | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Dumbbell curl | accessory | Lighter | 88% | 17.2% | 4.4% | 5 | 8 kg × 15 |
| Dumbbell curl | accessory | Average | 95% | 20.6% | 3.4% | 4 | 10 kg × 18 |
| Dumbbell curl | accessory | Stronger | 12% | 21.5% | 0.1% | 4 | 12 kg × 21 |
| Overhead dumbbell extension | accessory | Lighter | 98% | 16.7% | 2.5% | 3 | 8 kg × 19 |
| Overhead dumbbell extension | accessory | Average | 82% | 19.2% | 0.4% | 3 | 12 kg × 15 |
| Overhead dumbbell extension | accessory | Stronger | 70% | 11.8% | 0.0% | 4 | 12 kg × 25, offered in week 9 |
| Bent-over dumbbell reverse fly | accessory | Lighter | 97% | 18.3% | 7.8% | 4 | 4 kg × 13 |
| Bent-over dumbbell reverse fly | accessory | Average | 38% | 17.0% | 6.9% | 5 | 4 kg × 25 |
| Bent-over dumbbell reverse fly | accessory | Stronger | 97% | 19.4% | 4.2% | 4 | 6 kg × 18 |
| Dumbbell lateral raise | accessory | Lighter | 37% | 16.4% | 6.5% | 4 | 4 kg × 24 |
| Dumbbell lateral raise | accessory | Average | 92% | 20.6% | 4.8% | 4 | 6 kg × 19 |
| Dumbbell lateral raise | accessory | Stronger | 55% | 19.6% | 3.2% | 4 | 8 kg × 17 |
| Dumbbell split squat | accessory | Lighter | 43% | 20.0% | 0.9% | 4 | 12 kg × 18 |
| Dumbbell split squat | accessory | Average | 0% | 3.2% | 0.0% | 5 | 12 kg × 25, offered in week 6 |
| Dumbbell split squat | accessory | Stronger | 0% | 0.0% | 0.0% | 5 | 12 kg × 25, offered in week 6 |
| One-arm dumbbell row | accessory | Lighter | 23% | 2.1% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| One-arm dumbbell row | accessory | Average | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| One-arm dumbbell row | accessory | Stronger | 0% | 0.0% | 0.0% | 4 | 12 kg × 25, offered in week 5 |
| Band pull-apart | accessory | Lighter | 98% | 19.7% | 8.2% | 4 | green × 25 |
| Band pull-apart | accessory | Average | 40% | 17.3% | 5.0% | 4 | red × 19 |
| Band pull-apart | accessory | Stronger | 73% | 18.2% | 1.7% | 4 | black × 15 |
| Band row | accessory | Lighter | 92% | 17.4% | 9.6% | 5 | red × 10 |
| Band row | accessory | Average | 8% | 16.8% | 7.7% | 5 | red × 25 |
| Band row | accessory | Stronger | 88% | 19.2% | 0.5% | 4 | black × 16 |
| Dead bug | accessory | Lighter | 100% | 12.0% | 0.0% | 3 | 9 |
| Dead bug | accessory | Average | 100% | 8.5% | 0.0% | 3 | 12 |
| Dead bug | accessory | Stronger | 100% | 9.4% | 0.0% | 3 | 17 |
| Push-up | heavy slot | Lighter | 100% | 9.4% | 2.1% | 3 | 12 |
| Push-up | heavy slot | Average | 97% | 9.6% | 0.0% | 4 | 16 |
| Push-up | heavy slot | Stronger | 100% | 8.3% | 0.0% | 3 | 22 |

## Back after a break

60 runs each with a lighter, an average and a stronger person: 8 weeks of training, then so many days off, the easy weeks, and the way back to the weight from before. The week back in which the heavy set was at that weight again (in the middle of all runs), and how often it was too much until then.

| Days off | Bench: week | Squat: week | 0 left | Below the range |
|---|---|---|---|---|
| 12 | 3 | 3 | 0.3% | 0.3% |
| 16 | 3 | 3 | 0.3% | 0.3% |
| 24 | 4 | 4 | 0.4% | 0.0% |
| 35 | 5 | 5 | 0.0% | 0.0% |
| 60 | 7 | 6 | 0.0% | 0.0% |

## Consistent

Trains 4 times a week, logs nearly every day, weighs in most mornings, eats the target. The formula is 300 kcal off what this person really burns. First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 7 | 7 | 2,850 | 2,790 | 85.9 | 2,480 / – / 2,790 | 40×8 | 47.5×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 7 | 6 | 2,820 | 2,790 | 86.1 | 2,480 / – / 2,790 | 47.5×8 | 57.5×8 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 7 | 6 | 2,800 | 2,650 | 86.5 | 2,490 / 2,650 / 2,650 | 52.5×8 | 62.5×8 | 10: on track, nothing | Burn −150 kcal for the next phase |
| 4 | Cut 1/8 | 4 | 7 | 7 | 2,340 | 2,310 | 86.1 | 2,490 / 2,650 / 2,640 | 55×4 | 65×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 7 | 7 | 2,320 | 2,310 | 86.0 | 2,480 / 2,650 / 2,640 | 60×4 | 70×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 7 | 2,260 | 2,310 | 85.7 | 2,480 / 2,800 / 2,640 | 60×4 | 75×4 | nothing to change |  |
| 7 | Cut 4/8 | 4 | 7 | 7 | 2,320 | 2,300 | 85.6 | 2,480 / 2,730 / 2,630 | 60×5 | 75×5 | nothing to change |  |
| 8 | Cut 5/8 | 4 | 5 | 7 | 2,290 | 2,300 | 85.4 | 2,480 / 2,680 / 2,630 | 60×6 | 75×5 | nothing to change |  |
| 9 | Cut 6/8 | 4 | 7 | 6 | 2,270 | 2,300 | 85.2 | 2,470 / 2,550 / 2,630 | 62.5×4 | 75×6 | 9: -150 kcal |  |
| 10 | Cut 7/8 | 4 | 7 | 7 | 2,180 | 2,150 | 85.0 | 2,470 / 2,530 / 2,620 | 62.5×4 | 75×6 | 9: -50 kcal |  |
| 11 | Cut 8/8 | 4 | 6 | 6 | 2,120 | 2,100 | 84.6 | 2,460 / 2,510 / 2,620 | 62.5×5 | 77.5×4 | nothing to change |  |
| 12 | Maintain 1 | 4 | 7 | 7 | 2,650 | 2,620 | 84.8 | 2,470 / 2,510 / 2,620 | 62.5×6 | 77.5×5 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 4 | 7 | 7 | 2,580 | 2,620 | 85.0 | 2,470 / 2,510 / 2,620 | 65×4 | 77.5×5 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 6 | 6 | 2,650 | 2,630 | 85.4 | 2,470 / 2,510 / 2,630 | 65×5 | 77.5×6 | nothing to change |  |
| 15 | Maintain 4 | 4 | 7 | 7 | 2,670 | 2,630 | 85.7 | 2,470 / 2,510 / 2,640 | 65×6 | 80×4 | 8: 2 weeks Full tracking |  |
| 16 | Maintain 5 | 4 | 7 | 5 | 2,690 | 2,640 | 85.9 | 2,480 / 2,390 / 2,640 | 65×6 | 80×5 | 9: -150 kcal |  |

## Trains twice a week

Trains only twice a week, otherwise logs well. (Really burns about -30 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 2 | 7 | 7 | 2,740 | 2,770 | 85.0 | 2,780 / – / 2,770 | 47.5×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 2 | 6 | 5 | 2,830 | 2,780 | 85.4 | 2,780 / – / 2,780 | – | – | 3: smaller (short, three-day) |  |
| 3 | Re-entry 3/3 | 2 | 7 | 4 | 2,800 | 2,780 | 85.5 | 2,780 / 2,780 / 2,780 | 52.5×8 | 60×8 | nothing to change |  |
| 4 | Cut 1/8 | 2 | 6 | 7 | 2,450 | 2,450 | 85.2 | 2,770 / 2,780 / 2,780 | – | 62.5×4 | 3: smaller (minimum) | Cut starts |
| 5 | Cut 2/8 | 2 | 7 | 6 | 2,350 | 2,450 | 84.8 | 2,770 / 2,780 / 2,770 | 55×4 | – | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 2 | 7 | 7 | 2,440 | 2,440 | 84.4 | 2,760 / 2,750 / 2,770 | 60×4 | 67.5×4 | nothing to change |  |
| 7 | Cut 4/8 | 2 | 7 | 6 | 2,480 | 2,440 | 84.0 | 2,760 / 2,830 / 2,760 | – | 72.5×4 | nothing to change |  |
| 8 | Cut 5/8 | 2 | 6 | 7 | 2,460 | 2,430 | 83.8 | 2,750 / 2,780 / 2,760 | 65×4 | – | nothing to change |  |
| 9 | Cut 6/8 | 2 | 7 | 7 | 2,450 | 2,430 | 83.5 | 2,750 / 2,800 / 2,750 | 65×4 | 72.5×5 | nothing to change |  |
| 10 | Cut 7/8 | 2 | 6 | 7 | 2,440 | 2,430 | 83.2 | 2,750 / 2,780 / 2,750 | – | 72.5×6 | nothing to change |  |
| 11 | Cut 8/8 | 2 | 6 | 6 | 2,370 | 2,420 | 82.8 | 2,740 / 2,810 / 2,740 | 65×5 | – | nothing to change |  |
| 12 | Maintain 1 | 2 | 7 | 3 | 2,810 | 2,740 | 83.5 | 2,740 / 2,810 / 2,750 | 65×5 | 75×4 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 2 | 7 | 7 | 2,840 | 2,760 | 83.8 | 2,740 / 2,810 / 2,760 | – | 75×5 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 2 | 7 | 5 | 2,750 | 2,760 | 83.9 | 2,740 / 2,810 / 2,760 | 65×5 | – | nothing to change |  |
| 15 | Maintain 4 | 2 | 7 | 5 | 2,760 | 2,760 | 83.8 | 2,740 / 2,810 / 2,760 | 65×5 | 80×5 | nothing to change |  |
| 16 | Maintain 5 | 2 | 6 | 5 | 2,740 | 2,760 | 84.1 | 2,740 / 2,810 / 2,760 | – | 80×6 | nothing to change |  |

## Forgets to log

Logs about one day in three, weighs in about twice a week. (Really burns about -80 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 4 | 3 | 2,790 | 2,790 | 85.9 | 2,720 / – / 2,790 | 35×8 | 40×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 3 | 3 | 2,750 | 2,790 | 85.9 | 2,720 / – / 2,790 | 42.5×8 | 52.5×8 | 4: log meals more |  |
| 3 | Re-entry 3/3 | 4 | 3 | 1 | 2,840 | 2,790 | 86.0 | 2,720 / – / 2,790 | 52.5×8 | 62.5×8 | 4: weigh in more |  |
| 4 | Cut 1/8 | 4 | 2 | 3 | 2,510 | 2,450 | 85.5 | 2,720 / – / 2,780 | 55×4 | 65×4 | 4: log meals more | Cut starts |
| 5 | Cut 2/8 | 4 | 1 | 4 | 2,620 | 2,450 | 84.9 | 2,720 / – / 2,770 | 60×4 | 70×4 | 4: log meals more |  |
| 6 | Cut 3/8 | 4 | 2 | 2 | 2,460 | 2,450 | 84.8 | 2,710 / – / 2,770 | 60×5 | 75×4 | 4: weigh in more |  |
| 7 | Cut 4/8 | 4 | 0 | 1 | – | 2,450 | 85.1 | 2,710 / – / 2,780 | 60×6 | 75×5 | 4: weigh in more |  |
| 8 | Cut 5/8 | 4 | 2 | 4 | 2,550 | 2,440 | 84.3 | 2,710 / – / 2,760 | 60×6 | 75×6 | 4: log meals more |  |
| 9 | Cut 6/8 | 4 | 0 | 2 | – | 2,440 | 84.0 | 2,700 / – / 2,760 | 62.5×4 | 75×6 | 4: weigh in more |  |
| 10 | Cut 7/8 | 4 | 1 | 3 | 2,530 | 2,430 | 83.8 | 2,700 / – / 2,760 | 62.5×5 | 75×6 | 4: log meals more |  |
| 11 | Cut 8/8 | 4 | 2 | 3 | 2,310 | 2,440 | 84.0 | 2,690 / – / 2,760 | 62.5×6 | 75×6 | 4: log meals more |  |
| 12 | Maintain 1 | 4 | 1 | 2 | 2,690 | 2,760 | 84.0 | 2,700 / – / 2,760 | 65×4 | 80×4 | 4: weigh in more | Maintain starts |
| 13 | Maintain 2 | 4 | 4 | 1 | 2,700 | 2,760 | 84.3 | 2,700 / – / 2,760 | 65×5 | 80×5 | 4: weigh in more |  |
| 14 | Maintain 3 | 4 | 1 | 1 | 2,620 | 2,770 | 84.4 | 2,700 / – / 2,770 | 65×5 | 80×5 | 4: weigh in more |  |
| 15 | Maintain 4 | 4 | 2 | 0 | 2,770 | 2,770 | 84.4 | 2,700 / – / 2,770 | 65×5 | 80×6 | 4: weigh in more |  |
| 16 | Maintain 5 | 4 | 2 | 3 | 2,790 | 2,770 | 84.7 | 2,700 / – / 2,770 | 65×6 | 80×7 | 10: on track, nothing |  |

## Eats too little

Logs well but eats about 500 kcal under the target every day. (Really burns about +10 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 7 | 7 | 2,230 | 2,780 | 85.3 | 2,860 / – / 2,780 | 40×8 | 47.5×8 | 2: add a snack |  |
| 2 | Re-entry 2/3 | 4 | 6 | 6 | 2,560 | 2,780 | 85.3 | 2,850 / – / 2,780 | 45×8 | 52.5×8 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 6 | 6 | 2,520 | 2,710 | 85.1 | 2,850 / 2,710 / 2,710 | 47.5×6 | 62.5×8 | 10: on track, nothing | Burn −70 kcal for the next phase |
| 4 | Cut 1/8 | 4 | 7 | 7 | 2,100 | 2,370 | 84.4 | 2,840 / 2,710 / 2,690 | 50×6 | 65×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 6 | 5 | 2,110 | 2,370 | 83.9 | 2,830 / 2,710 / 2,690 | 55×6 | 70×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 5 | 2,130 | 2,360 | 83.1 | 2,820 / 2,860 / 2,670 | 57.5×4 | 70×5 | nothing to change |  |
| 7 | Cut 4/8 | 4 | 7 | 6 | 2,020 | 2,350 | 82.3 | 2,810 / 2,980 / 2,660 | 57.5×5 | 70×6 | 6: +100 kcal |  |
| 8 | Cut 5/8 | 4 | 7 | 7 | 2,180 | 2,440 | 81.6 | 2,800 / 3,010 / 2,650 | 57.5×6 | 75×4 | 6: +100 kcal |  |
| 9 | Cut 6/8 | 4 | 7 | 3 | 2,310 | 2,530 | 80.8 | 2,790 / 2,920 / 2,640 | 60×4 | 75×5 | 6: +100 kcal |  |
| 10 | Cut 7/8 | 4 | 6 | 4 | 2,360 | 2,630 | 80.5 | 2,790 / 2,890 / 2,790 | 60×5 | 75×6 | 9: +150 kcal |  |
| 11 | Cut 8/8 | 4 | 7 | 6 | 2,530 | 2,770 | 79.9 | 2,780 / 2,900 / 2,890 | 65×5 | 77.5×4 | 9: +110 kcal |  |
| 12 | Maintain 1 | 4 | 5 | 7 | 2,650 | 2,890 | 80.2 | 2,780 / 2,900 / 2,890 | 65×6 | 77.5×5 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 4 | 7 | 6 | 2,660 | 2,890 | 80.3 | 2,780 / 2,900 / 2,890 | 65×6 | 77.5×6 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 7 | 3 | 2,750 | 2,890 | 80.6 | 2,780 / 2,900 / 2,900 | 67.5×4 | 80×4 | nothing to change |  |
| 15 | Maintain 4 | 4 | 5 | 6 | 2,700 | 2,890 | 80.4 | 2,780 / 2,900 / 2,890 | 67.5×5 | 80×5 | nothing to change |  |
| 16 | Maintain 5 | 4 | 5 | 6 | 2,700 | 2,890 | 80.1 | 2,780 / 2,900 / 2,890 | 67.5×6 | 80×5 | nothing to change |  |

## Shoulder pain

From week 5 the bench press hurts on about half the sessions. (Really burns about -280 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 7 | 7 | 2,720 | 2,780 | 85.4 | 2,510 / – / 2,780 | 45×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 6 | 5 | 2,830 | 2,790 | 85.8 | 2,520 / – / 2,790 | 50×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 7 | 3 | 2,750 | 2,710 | 86.0 | 2,520 / 2,710 / 2,710 | 52.5×8 | 62.5×6 | 10: on track, nothing | Burn −80 kcal for the next phase |
| 4 | Cut 1/8 | 4 | 7 | 6 | 2,370 | 2,380 | 85.9 | 2,520 / 2,710 / 2,710 | 55×4 | 67.5×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 7 | 6 | 2,370 | 2,380 | 85.8 | 2,510 / 2,710 / 2,710 | 60×4 | 72.5×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 6 | 2,350 | 2,370 | 85.6 | 2,510 / 2,650 / 2,700 | 60×5 | 72.5×5 | 10: on track, nothing |  |
| 7 | Cut 4/8 | 4 | 6 | 6 | 2,330 | 2,370 | 85.3 | 2,510 / 2,640 / 2,700 | 60×6 | 72.5×6 | nothing to change |  |
| 8 | Cut 5/8 | 4 | 7 | 4 | 2,350 | 2,370 | 85.3 | 2,510 / 2,540 / 2,700 | 62.5×4 | 75×4 | nothing to change |  |
| 9 | Cut 6/8 | 4 | 7 | 7 | 2,340 | 2,370 | 85.1 | 2,510 / 2,490 / 2,550 | 62.5×5 | 75×5 | 9: -150 kcal |  |
| 10 | Cut 7/8 | 4 | 6 | 5 | 2,220 | 2,220 | 84.7 | 2,500 / 2,490 / 2,540 | 62.5×6 | 75×6 | 1: lighten bench 2 weeks |  |
| 11 | Cut 8/8 | 4 | 6 | 5 | 2,200 | 2,210 | 84.6 | 2,500 / 2,550 / 2,540 | 55×4 | 77.5×4 | nothing to change |  |
| 12 | Maintain 1 | 4 | 6 | 6 | 2,490 | 2,550 | 85.1 | 2,500 / 2,550 / 2,550 | 55×4 | 77.5×5 | 1: lighten bench 2 weeks | Maintain starts |
| 13 | Maintain 2 | 4 | 6 | 6 | 2,520 | 2,550 | 85.1 | 2,500 / 2,550 / 2,550 | 47.5×4 | 77.5×6 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 7 | 7 | 2,530 | 2,550 | 85.3 | 2,500 / 2,550 / 2,550 | 47.5×4 | 80×4 | 10: on track, nothing |  |
| 15 | Maintain 4 | 4 | 7 | 6 | 2,570 | 2,550 | 85.4 | 2,500 / 2,550 / 2,550 | 47.5×5 | 80×5 | nothing to change |  |
| 16 | Maintain 5 | 4 | 7 | 5 | 2,530 | 2,550 | 85.4 | 2,500 / 2,550 / 2,550 | 47.5×6 | 80×5 | 10: on track, nothing |  |

## Stops for 5 weeks

Stops everything in weeks 6 to 10 (no entries at all), then comes back and answers “Away”. In those weeks the Phase column shows what the app thought then; the answer turns them into a pause, so the Cut carries on from week 3. (Really burns about -20 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 6 | 6 | 2,800 | 2,780 | 85.7 | 2,770 / – / 2,790 | 35×8 | 40×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 7 | 4 | 2,780 | 2,790 | 85.9 | 2,770 / – / 2,790 | 42.5×8 | 52.5×8 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 5 | 5 | 2,750 | 2,640 | 86.0 | 2,770 / 2,640 / 2,640 | 52.5×8 | 62.5×8 | 10: on track, nothing | Burn −150 kcal for the next phase |
| 4 | Cut 1/8 | 4 | 6 | 5 | 2,290 | 2,300 | 85.5 | 2,760 / 2,640 / 2,630 | 55×4 | 65×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 6 | 6 | 2,310 | 2,300 | 85.0 | 2,760 / 2,640 / 2,620 | 60×4 | 70×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 0 | 0 | 0 | – | 2,300 | 85.0 | 2,760 / 2,640 / 2,620 | – | – | – | Stops: nothing logged from here |
| 7 | Cut 4/8 | 0 | 0 | 0 | – | 2,300 | 85.0 | 2,760 / 2,640 / 2,620 | – | – | – |  |
| 8 | Cut 5/8 | 0 | 0 | 0 | – | 2,300 | 85.0 | 2,760 / 2,640 / 2,620 | – | – | – |  |
| 9 | Cut 6/8 | 0 | 0 | 0 | – | 2,300 | 85.0 | 2,760 / 2,640 / 2,620 | – | – | – |  |
| 10 | Cut 7/8 | 0 | 0 | 0 | – | 2,300 | 85.0 | 2,760 / 2,640 / 2,620 | – | – | – |  |
| 11 | Cut 3/8 | 4 | 6 | 7 | 2,600 | 2,610 | 83.9 | 2,750 / 2,640 / 2,610 | 40×8 | 47.5×8 | 5: first 2 weeks, nothing | Back after 35 days: “Away”; 3 easy weeks first |
| 12 | Re-entry 2/3 | 4 | 6 | 6 | 2,610 | 2,610 | 84.1 | 2,750 / 2,640 / 2,610 | 45×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 13 | Re-entry 3/3 | 4 | 6 | 7 | 2,650 | 2,610 | 84.0 | 2,750 / 2,790 / 2,610 | 52.5×6 | 62.5×6 | 10: on track, nothing |  |
| 14 | Cut 3/8 | 4 | 7 | 4 | 2,300 | 2,280 | 83.4 | 2,740 / 2,790 / 2,600 | 55×4 | 65×4 | nothing to change | Cut starts |
| 15 | Cut 4/8 | 4 | 7 | 4 | 2,300 | 2,270 | 82.7 | 2,740 / 2,790 / 2,590 | 60×4 | 70×4 | 10: on track, nothing |  |
| 16 | Cut 5/8 | 4 | 6 | 7 | 2,280 | 2,270 | 82.2 | 2,730 / 2,640 / 2,580 | 60×5 | 75×4 | nothing to change |  |

## 2-week vacation in a Cut

Switches on a 2-week vacation pause in weeks 7 and 8, in the middle of the Cut. (Really burns about -40 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 6 | 7 | 2,660 | 2,780 | 85.3 | 2,770 / – / 2,780 | 40×8 | 47.5×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 5 | 5 | 2,700 | 2,780 | 85.5 | 2,770 / – / 2,780 | 42.5×8 | 57.5×8 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 7 | 5 | 2,800 | 2,660 | 85.9 | 2,770 / 2,660 / 2,670 | 47.5×8 | 62.5×8 | 10: on track, nothing | Burn −120 kcal for the next phase |
| 4 | Cut 1/8 | 4 | 7 | 6 | 2,320 | 2,330 | 85.3 | 2,760 / 2,660 / 2,660 | 50×4 | 65×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 4 | 5 | 2,270 | 2,320 | 84.7 | 2,750 / 2,660 / 2,650 | 55×4 | 70×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 6 | 2,340 | 2,320 | 84.3 | 2,750 / 2,670 / 2,640 | 55×5 | 75×4 | 10: on track, nothing |  |
| 7 | Paused | 0 | 0 | 0 | – | 2,320 | 84.3 | 2,750 / 2,620 / 2,640 | – | – | – | Vacation starts |
| 8 | Paused | 0 | 0 | 0 | – | 2,320 | 84.3 | 2,760 / 2,590 / 2,640 | – | – | – |  |
| 9 | Cut 4/8 | 4 | 7 | 5 | 2,590 | 2,640 | 84.0 | 2,750 / 2,590 / 2,640 | 45×8 | 60×8 | 5: first 2 weeks, nothing | Back home; 1 easy week first |
| 10 | Cut 4/8 | 4 | 7 | 6 | 2,350 | 2,310 | 83.5 | 2,750 / 2,590 / 2,630 | 50×4 | 70×4 | 10: on track, nothing | Cut starts |
| 11 | Cut 5/8 | 4 | 7 | 5 | 2,260 | 2,300 | 82.8 | 2,740 / 2,590 / 2,620 | 55×4 | 75×4 | nothing to change |  |
| 12 | Cut 6/8 | 4 | 7 | 6 | 2,290 | 2,300 | 82.6 | 2,730 / 2,440 / 2,620 | 60×4 | 75×5 | nothing to change |  |
| 13 | Cut 7/8 | 4 | 7 | 6 | 2,310 | 2,300 | 82.2 | 2,730 / 2,460 / 2,460 | 65×4 | 75×6 | 9: -150 kcal |  |
| 14 | Cut 8/8 | 4 | 7 | 6 | 2,150 | 2,140 | 81.7 | 2,720 / 2,540 / 2,450 | 65×5 | 77.5×4 | 10: on track, nothing |  |
| 15 | Maintain 1 | 4 | 7 | 6 | 2,330 | 2,450 | 81.7 | 2,720 / 2,540 / 2,450 | 65×6 | 80×4 | 5: first 2 weeks, nothing | Maintain starts |
| 16 | Maintain 2 | 4 | 7 | 7 | 2,450 | 2,450 | 81.6 | 2,710 / 2,540 / 2,450 | 65×6 | 80×5 | 5: first 2 weeks, nothing |  |

## Eats exactly on target in a Cut

Eats exactly the target every day, also in the Cut. (Really burns about -20 kcal compared with the formula.) First of 10 runs shown.

| Wk | Phase | Sess | Compl | Weigh | Ate | Target | Trend | Burn real / learned / used | Bench | Squat | Review | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Re-entry 1/3 | 4 | 6 | 7 | 2,790 | 2,790 | 85.7 | 2,800 / – / 2,790 | 47.5×8 | 55×8 | 5: first 2 weeks, nothing |  |
| 2 | Re-entry 2/3 | 4 | 7 | 6 | 2,790 | 2,790 | 85.8 | 2,800 / – / 2,790 | 47.5×8 | 60×8 | 5: first 2 weeks, nothing |  |
| 3 | Re-entry 3/3 | 4 | 6 | 6 | 2,770 | 2,660 | 86.0 | 2,800 / 2,660 / 2,660 | 50×6 | 65×8 | 10: on track, nothing | Burn −130 kcal for the next phase |
| 4 | Cut 1/8 | 4 | 7 | 7 | 2,330 | 2,320 | 85.3 | 2,790 / 2,660 / 2,650 | 52.5×4 | 67.5×4 | 5: first 2 weeks, nothing | Cut starts |
| 5 | Cut 2/8 | 4 | 6 | 7 | 2,320 | 2,310 | 84.8 | 2,780 / 2,660 / 2,640 | 57.5×4 | 72.5×4 | 5: first 2 weeks, nothing |  |
| 6 | Cut 3/8 | 4 | 7 | 7 | 2,310 | 2,310 | 84.3 | 2,780 / 2,750 / 2,630 | 57.5×5 | 72.5×5 | 10: on track, nothing |  |
| 7 | Cut 4/8 | 4 | 7 | 6 | 2,310 | 2,310 | 84.0 | 2,770 / 2,770 / 2,750 | 57.5×6 | 72.5×6 | 9: +120 kcal |  |
| 8 | Cut 5/8 | 4 | 7 | 6 | 2,420 | 2,420 | 83.6 | 2,760 / 2,780 / 2,740 | 60×4 | 75×4 | 10: on track, nothing |  |
| 9 | Cut 6/8 | 4 | 7 | 6 | 2,420 | 2,410 | 83.0 | 2,760 / 2,820 / 2,730 | 60×5 | 75×5 | nothing to change |  |
| 10 | Cut 7/8 | 4 | 7 | 5 | 2,410 | 2,410 | 82.8 | 2,760 / 2,830 / 2,730 | 60×6 | 75×5 | nothing to change |  |
| 11 | Cut 8/8 | 4 | 7 | 7 | 2,410 | 2,410 | 82.5 | 2,750 / 2,800 / 2,730 | 62.5×4 | 75×6 | nothing to change |  |
| 12 | Maintain 1 | 4 | 6 | 6 | 2,730 | 2,730 | 82.7 | 2,750 / 2,800 / 2,730 | 62.5×5 | 77.5×4 | 5: first 2 weeks, nothing | Maintain starts |
| 13 | Maintain 2 | 4 | 6 | 5 | 2,730 | 2,730 | 83.0 | 2,750 / 2,800 / 2,730 | 62.5×6 | 77.5×5 | 5: first 2 weeks, nothing |  |
| 14 | Maintain 3 | 4 | 7 | 7 | 2,730 | 2,730 | 82.8 | 2,750 / 2,800 / 2,730 | 65×4 | 77.5×6 | 10: on track, nothing |  |
| 15 | Maintain 4 | 4 | 7 | 6 | 2,730 | 2,730 | 82.9 | 2,750 / 2,800 / 2,730 | 65×5 | 80×4 | nothing to change |  |
| 16 | Maintain 5 | 4 | 6 | 7 | 2,730 | 2,730 | 82.9 | 2,750 / 2,800 / 2,730 | 70×5 | 80×5 | nothing to change |  |

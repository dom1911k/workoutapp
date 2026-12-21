# Tap budgets (§10.3), counted

Made by `npm run taps` (also part of `npm run screens`) with made-up data in the browser at Pixel 9 size. Each action is done the way I’d do it, counting every tap from the moment the app is open, and the database is checked afterwards to make sure it really happened. Typing and the camera itself aren’t taps.

| Action | Budget | Counted | Within? | Taps | Note |
|---|---|---|---|---|---|
| Weigh-in | 3 | 2 | yes | Less weight → Save 85.4 kg | pre-filled with the last one, nudged once |
| Usual breakfast | 1 | 1 | yes | Ate it |  |
| Saved meal | 3 | 2 | yes | Add lunch → Korean beef and rice |  |
| Scanned pack I’ve had before | 3 + scan | 2 | yes | Scan → Last time, 250 g | the scan itself isn’t counted |
| Start today’s workout | 2 | 2 | yes | Start Upper B → Start Upper B |  |
| Set done as planned | 1 | 1 | yes | Done as planned | counted from the workout screen |
| Rough guess | 4 | 3 | yes | Add dinner → Rough guess → ~650 |  |
| Describe it (AI helper) | – | 5 | – | Eat → Add to Dinner → Describe → Make the list → Log it | plus typing the description |

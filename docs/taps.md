# Tap budgets (§10.3), counted

Made by `npm run taps` (also part of `npm run screens`) with made-up data in the browser at Pixel 9 size. Each action is done the way I’d do it, counting every tap from the moment the app is open, and the database is checked afterwards to make sure it really happened. Typing and the camera itself aren’t taps. For the Claude app, sending in Claude and switching back aren’t counted either (the budget says so).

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
| Photo of a meal, in the Claude app | 6 + sending in Claude | 2 | yes | Ask in the Claude app → Paste Claude’s answer | from the photo taken to the list on screen (before it: Eat → Add to → Photo) |
| Describe it, in the Claude app | – | 6 | – | Eat → Add to Between meals → Describe → Ask in the Claude app → Paste Claude’s answer → Log it | plus typing, and sending in Claude |
| Waist | – | 3 | – | Progress → Add waist → Save | plus typing the number |
| Progress photos, front and side | – | 5 | – | Progress → Add photos → Front → Side → Done | the camera itself isn’t counted |
| Copy summary for Claude | – | 2 | – | Progress → Copy summary for Claude | then paste it in Claude |
| A note on what worked | – | 4 | – | Train → My best times → Add a note → Save | plus typing |
| The rest of yesterday’s pot | – | 1 | – | Ate the rest |  |
| Shopping list from the usual meals | – | 2 | – | Eat → Shopping list |  |
| Tomorrow’s dinner planned | – | 4 | – | Eat → › → + Dinner → Korean beef | a dish cooked as a pot: 1 more |
| Another swim like last time | – | 3 | – | Train → Other activity → Save | the last one is filled in |

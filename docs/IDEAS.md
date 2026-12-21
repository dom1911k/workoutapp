# Ideas for later

Not being built now. New ideas go here instead of into the app, especially during the 4 weeks of
plain use after Stage 5 (spec, section 13). Each one gets a line on what it would take.

## From the spec

- **Home screen widget.** Today's next thing (weigh-in, the next meal, the session) on the home
  screen, with one button. Android widgets need native code next to the web app.
- **Other activities, such as hikes.** Logged as an activity with a length and how hard it felt.
  Open question: whether it should change anything (calories, the next session) or just be noted.
- **Leftovers from a cooked pot.** A pot cooked on Sunday and eaten over three days: what's left,
  and "the rest of the pot" as one tap. The pot already knows its servings (Stage 2), so this
  mostly needs a "portions left" count.
- **Shopping list.** From planned meals and usual meals: what to buy for the week.

## Added along the way

- **Sync with a website, for the work laptop** (asked for in December 2026, before Stage 3).
  Use Rack in Chrome on the laptop while training at home, and on the phone the rest of the day,
  with the same data on both.
  - This goes against two lines of the spec as it stands: "No accounts, cloud or analytics" and
    "web version" under Not in scope. Doing it means changing those lines on purpose, not
    quietly.
  - The option I'd suggest: an **encrypted mailbox**. Both devices encrypt every change with a
    key that only they have (set up once by scanning a QR code from the phone), and drop it into
    a small storage place on the internet that can't read anything. The phone stays the one
    that's backed up; the laptop is a second screen. No account, no password, and the storage
    never sees a weight or a meal.
  - What it takes: a web version of the app (most of it already is a web app), a way to merge
    changes made on both at the same time, the key exchange, and a small storage service, with
    its running costs and upkeep.
  - Do it after Stage 5, when the app has stopped changing shape: syncing is much easier to get
    right when the data doesn't keep growing new kinds of entries.
- **Measurements due, on Today** (left out in Stage 5). Progress says when the waist or photos
  are due; a card on Today would compete with the three that matter each day.
- **Summary for a whole phase** (left out in Stage 5). The summary for Claude always covers the
  last 4 weeks; at the end of a phase, the whole phase could be more useful.

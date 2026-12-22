# Ideas for later

Not being built now. New ideas go here instead of into the app, especially during the 4 weeks of
plain use from mid January 2027 (spec, section 13). Each one gets a line on what it would take.

## Built since

The four ideas the spec started this list with were built in Stage 6 (December 2026): leftovers
from a cooked pot, shopping list, other activities, home screen widget.

## Added along the way

- **Sync with a website, for the work laptop** (asked for in December 2026, before Stage 3).
  Use Rack in Chrome on the laptop while training at home, and on the phone the rest of the day,
  with the same data on both.
  - This goes against two lines of the spec as it stands: "No accounts, cloud or analytics" and
    "web version" under Not in scope. Doing it means changing those lines on purpose, not
    quietly.
  - **Storage: my own Google Drive** (my choice, 22 December 2026, instead of a separate storage
    service). Each device writes only its own change file into a Rack folder and reads the
    other's, so they can't overwrite each other. Rack asks only for access to files it made
    itself. Google's "Personal mode" for own apps needs no review, and normal use of the Drive
    connection is free.
  - What it takes: a web version on GitHub Pages (code only, no data), a Google sign-in on both
    devices, a change time on every entry and a note of what was deleted, and rules for when both
    changed the same thing.
  - Limits: not live (a device looks when it's open), the laptop's sign-in lasts only a short
    time and then needs a click, and Google could technically read the files. The AI key and
    photos stay on the phone.
  - Try first: whether the work laptop allows a personal Google sign-in and opens github.io pages.
  - Suggested first step: training on the laptop, everything else to look at only.
  - After the 4 weeks of plain use, when the app has stopped changing shape.
- **Measurements due, on Today** (left out in Stage 5). Progress says when the waist or photos
  are due; a card on Today would compete with the three that matter each day.
- **Summary for a whole phase** (left out in Stage 5). The summary for Claude always covers the
  last 4 weeks; at the end of a phase, the whole phase could be more useful.
- **Own lines on the shopping list, and sending it** (left out in Stage 6). "Coffee" or "kitchen
  roll" next to the ingredients, and a copy for somebody else who's shopping.
- **Planning dinners for other days** (left out in Stage 6). A meal can only be planned for the
  same day. With days ahead, the shopping list could fill itself instead of asking for dishes.

/**
 * Every number from docs/SPEC.md lives here, with the section it comes from, so a value can
 * be changed without touching any logic. Each stage adds the numbers it starts using.
 *
 * Stage 0 uses: the day boundary, backups, the rest timer and the label check.
 * Stage 1a adds training, Stage 1b meals and weigh-ins, Stage 2 food, Stage 3 phases, pauses,
 * goals, the learned "what you burn" and the weekly review.
 */

/** §11: the app's day starts at 04:00 in the phone's current time zone. */
export const DAY_START_HOUR = 4;

// ---- Backups (§11) ----

/** Daily backups kept in Documents/Rack/Backups. Older ones are deleted. */
export const BACKUPS_KEPT = 7;
/** After a restore, photos nothing points to any more wait this long before they're cleared, so
 * going back to the copy made just before it brings them back too (my choice). */
export const RESTORE_KEEPS_PHOTOS_DAYS = 30;
/** The weekly review mentions it once when the last copy outside the phone is older than this. */
export const OUTSIDE_COPY_REMIND_DAYS = 60;

// ---- Rest timer (§5.7) ----

/** Rest after a set of a main lift: 2–3 minutes. */
export const REST_MAIN_S = { min: 120, max: 180 } as const;
/** Rest after an accessory (or a superset pair): 60–90 seconds. */
export const REST_ACCESSORY_S = { min: 60, max: 90 } as const;
/** The "+30 s" button in the app and in the notification. */
export const REST_EXTEND_S = 30;
/** §5.7: a session left open this long is asked about next time (Finish it / Discard). */
export const STALE_SESSION_HOURS = 3;
/** §13: the phone test runs the timer for 3 minutes with the screen off. */
export const PHONE_TEST_TIMER_S = 180;

// ---- Nutrition label check (§6.4) ----

/** Calories may differ from 4·protein + 4·carbs + 9·fat by at most this share before we flag it. */
export const LABEL_KCAL_MISMATCH = 0.2;
/** No food has more than this per 100 g (pure fat is about 900). Above it, the reading is wrong. */
export const LABEL_MAX_KCAL_PER_100G = 900;
/** Energy per gram used for the check above. */
export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;
/**
 * Not in the spec, my addition: for very light foods (drinks, broth) 20 % of almost nothing is
 * too strict, so a difference of up to this many kcal is always fine.
 */
export const LABEL_KCAL_MISMATCH_MIN_KCAL = 15;
/** kJ → kcal, when a label's kcal can't be read. */
export const KJ_PER_KCAL = 4.184;

// =====================================================================================
// Stage 1a: training (§4, §5)
// =====================================================================================

/** §5.1: sessions a week the dots aim for. More dots appear if you do more. */
export const SESSIONS_PER_WEEK = 4;

/**
 * §5.1: what each session size takes, in minutes, where there's no plan to work it out from (quick
 * start, settings, review). It said 50–60, 25–30 and 10–15 until 30 December 2026: that was more
 * than the plans come to at the default pace (session.test.ts keeps the two together).
 */
export const SIZE_MINUTES = { full: [35, 50], short: [20, 35], minimum: [10, 15] } as const;

/**
 * §5.3: first guess for a set of 8, as a share of the old best estimated max. Until 31 December 2026
 * it was 65 or 60 % after a shorter break. But the old best can be from years ago even if I trained
 * last month, and then the very first test set was a failed one.
 */
export const FIRST_GUESS_SHARE = 0.5;
/** §5.3: estimated max = weight × (1 + (reps + reserve) / 30), only when reps + reserve ≤ 12. */
export const E1RM_DIVISOR = 30;
export const E1RM_MAX_REPS_PLUS_RESERVE = 12;
/** §5.3: "current level" = the average of the best set from the last 3 times. */
export const LEVEL_SESSIONS = 3;

/**
 * §5.3 calibration: sets of 8, building up until about 3–4 are left in reserve, at most 7 sets.
 * `CALIBRATION_MANY`: in a test set "5 or more" is two answers, 5–9 (stored as 5) and 10+ (stored
 * as 10), because 5 and 20 left call for very different next weights (30 December 2026).
 */
export const CALIBRATION_REPS = 8;
export const CALIBRATION_STOP_RESERVE = 4; // stop once the reserve is this or less
export const CALIBRATION_MANY = 10;
/** How much heavier the next test set is: up to this much, but at least this many plate steps. */
export const CALIBRATION_JUMP = { some: { upTo: 0.1, steps: 1 }, many: { upTo: 0.2, steps: 2 } } as const;
export const CALIBRATION_MAX_SETS = 7;
/** Not in the spec: with an old record, calibration starts at this share of the first guess. */
export const CALIBRATION_START_SHARE = 0.75;

/**
 * §5.4 easy weeks after a break (31 December 2026): which steps they take, by the days since the
 * last workout with real weights. Under 10 days there are none. Strength lasts about 3 weeks
 * without training, the protection against soreness fades sooner; the exact weeks and percentages
 * are a judgement, not a proven recipe.
 */
export const EASY_WEEKS = [
  { from: 10, steps: [2] },
  { from: 21, steps: [1, 2] },
  { from: 28, steps: [1, 2, 3] },
  { from: 57, steps: [1, 2, 3, 4] },
] as const;
/**
 * §5.4 the steps, "easy", "building up", "almost normal" and, over 8 weeks, a last one close to a
 * normal week. `main`: the main lift. `second`: the other barbell lifts of the day. `other`:
 * dumbbells, bands and bodyweight. `finding`: sets in total while its weight isn't known yet.
 * `off`: how much lighter than before the break. `left`: what must still be possible after the
 * first set, as far as that can be worked out from before; the lighter of the two counts.
 * `lost`: how much of the strength lost in the break isn't back yet. `ease`: a set with fewer left
 * than this makes the next one lighter. `test`: how much heavier the next test set may be after
 * "10+". 20 % in step 2 left fewer than 3 in the simulation, so it's 12.5 %.
 */
export const EASY_STEPS = {
  1: { main: { sets: 2, finding: 3, reps: [8, 10] }, second: { sets: 2, finding: 2 }, other: { sets: 1 }, off: 0.3, reserve: [6, 10], left: 7, lost: 1, ease: 5, test: 0.1 },
  2: { main: { sets: 3, finding: 3, reps: [8, 10] }, second: { sets: 2, finding: 2 }, other: { sets: 2 }, off: 0.15, reserve: [4, 5], left: 6, lost: 0.7, ease: 3, test: 0.125 },
  3: { main: { sets: 3, finding: 4, reps: [6, 8] }, second: { sets: 3, finding: 3 }, other: { sets: 2 }, off: 0.075, reserve: [3, 3], left: 3, lost: 0.5, ease: 2, test: 0.2 },
  4: { main: { sets: 3, finding: 4, reps: [6, 8] }, second: { sets: 3, finding: 3 }, other: { sets: 3 }, off: 0.05, reserve: [2, 3], left: 2, lost: 0.3, ease: 2, test: 0.2 },
} as const;
/** Below this many kg one plate step up is always fine after "10+" in steps 1 and 2, even if it's more than `test`: else it stays near the empty bar. */
export const EASY_TEST_FREE_BELOW_KG = { 1: 17.5, 2: 20 } as const;
/** The reps of `second` and `other` in every easy week. */
export const EASY_REPS = { second: [8, 10], other: [10, 15] } as const;
/** Light weights in the easy weeks: never fewer reps than this, this many fewer after a set that was too hard, and what counts as left when it wasn't said. */
export const EASY_SMALL = { minReps: 3, fewer: 2, leftUnknown: 1, nextFrom: 5 } as const;
/** My estimate of the strength lost in a break: nothing for 2 weeks, then this much a week. */
export const BREAK_LOSS = { afterDays: 14, perWeek: 0.025, most: 0.15 } as const;
/** §5.6 "Very" sore on this many workouts in one easy week → the same week is offered once more. */
export const VERY_SORE_REPEATS = 2;
/** §5.6 "Lighter today": one set per exercise and this much less. */
export const SORE_LIGHTER = { sets: 1, off: 0.2 } as const;

/**
 * §5.4: what each phase prescribes. Re-entry has its easy weeks, above. `accessory` is for dumbbells,
 * bands and what else is light (changed 30 December 2026: heavy barbell, many reps with light
 * dumbbells); barbell accessories have their own range below.
 */
export const PRESCRIPTIONS = {
  /** Cut and Maintain: one heavy set of 4–6, then 2 lighter sets of 6–8 at −10 %. */
  maintain: { heavy: { reps: [4, 6] }, lighter: { sets: 2, reps: [6, 8], off: 0.1 }, accessory: { sets: [2, 3], reps: [10, 20] }, reserve: [1, 3] },
  /**
   * Build: one heavy set of 5–8, then 3 sets at −10 %; accessories 3 × 10–20; 1–2 in reserve.
   * Not in the spec, my choice: the lighter sets aim for 6–10 reps.
   */
  build: { heavy: { reps: [5, 8] }, lighter: { sets: 3, reps: [6, 10], off: 0.1 }, accessory: { sets: [3, 3], reps: [10, 20] }, reserve: [1, 2] },
  /**
   * Peak: one heavy set of 2–5, then 2–3 sets at −10 % (here 2, "fewer extras"); accessories
   * 2 × 10–15; 1–2 in reserve. Not in the spec, my choice: the lighter sets aim for 4–6 reps.
   */
  peak: { heavy: { reps: [2, 5] }, lighter: { sets: 2, reps: [4, 6], off: 0.1 }, accessory: { sets: [2, 2], reps: [10, 15] }, reserve: [1, 2] },
} as const;

/** §5.4 a barbell accessory such as the barbell row outside a Re-entry: the second barbell lift of the day. */
export const BARBELL_ACCESSORY_REPS = [8, 12] as const;

/**
 * §5.3, §5.4 dumbbells, bands and bodyweight, except as a heavy main lift (30 December 2026).
 * `reserve`: what the last set aims for outside Re-entry and Peak. `maxReps`, `maxSeconds`: no
 * set goes past this. `more`: reps added to every set next time, by the answer after the last set; `atHeaviest`
 * instead of `more[5]` when there's nothing heavier to take. `next`: the next dumbbell comes when
 * this many reps with this many left are still in it. `nextBandReserve`: the next band comes at the
 * top of the range with this many left. `slowReps`: where the reps start again with "3 seconds down".
 * `tryAgainAfter`: a next one up that was too much gets another try after this many sessions.
 * `easierBelow`: not even this many in one go → the easier version is offered (push-ups, 31 December 2026).
 */
export const SMALL = {
  reserve: [1, 2],
  maxReps: 25,
  maxSeconds: 90,
  more: { easy: 3, some: 1 },
  atHeaviest: 5,
  next: { reps: 10, reserve: 2.5 },
  nextBandReserve: 2,
  lightReserve: 2,
  slowReps: 12,
  tryAgainAfter: 4,
  easierBelow: 10,
} as const;
/** §5.2 with a heaviest dumbbell under this many kg, rows, presses, squats and carries that need heavy ones aren't defaults. */
export const HEAVY_DUMBBELL_FROM_KG = 16;
/** The heaviest dumbbell of the preset up to 0.15: a saved gym with it is worth a look, once. */
export const OLD_PRESET_MAX_KG = 24;

/** §5.4 rule 1: lower-body barbell lifts may take two steps (here: with 3 or more in reserve). */
export const TWO_STEPS_MIN_RESERVE = 3;
/** §5.4 rule 3: below the range twice in a row → take this much off. */
export const FAIL_TWICE_OFF = 0.1;
/** §5.4 "5 or more left": from here the weight jumps (rule 4) and the reps stay where they were. */
export const EASY_RESERVE = 5;
/** §5.4 rule 4: 5+ in reserve → the jump may be up to this much. */
export const BIG_JUMP = 0.1;
/** §5.4 rule 4 (30 December 2026): not within this many days after pain in that movement. */
export const BIG_JUMP_PAIN_DAYS = 14;
/** §5.4 every plate on the bar (30 December 2026): the reps go on up to here … */
export const FULL_BAR = { maxReps: 12, slowReps: 6, tellSteps: 2 } as const;
/** §5.4 rule 9: lighter sets that fall below their range twice get this much lighter. */
export const LIGHTER_EXTRA_OFF = 0.05;
/** §5.4 rule 11: a new rep range may go at most this far above the heaviest set of the last 2 weeks … */
export const NEW_RANGE_CAP = 0.05;
/** … but at least this many plate steps up when the reps go down, if my level allows it (30 December 2026). */
export const FEWER_REPS_STEPS = 1;
export const NEW_RANGE_CAP_DAYS = 14;
/** §5.4 rule 12: worked-out weights pick the fewest plate changes within this many kg. */
export const PLATE_CHANGE_WITHIN_KG = 2.5;

/**
 * §5.4 after a gap, per lift. 7–9 days: the last session once more. The other two rows are for a
 * lift that comes back outside the easy weeks: I skipped them, or it was away on its own.
 */
export const GAP = { sameFrom: 7, sameUntil: 9, lighterFrom: 10, lighterOff: 0.1, reentryFrom: 28, reentryOff: 0.2 } as const;
/**
 * §5.4 the way back after a break, never above the weight from before, and only when the last set
 * had this many or more in reserve. After at most `quickUpToDays` off the easy weeks were careful
 * enough (0.22.1, 31 December 2026): the first normal session is about `firstOff` under the old
 * weight, the one after has the old weight. After a longer break, and whenever that doesn't apply,
 * it's one plate step a session. With one step each time, a lift that comes once a week took 5 to
 * 7 weeks after 2 weeks off.
 */
export const BACK = { climbSteps: 1, climbMinReserve: 3, quickUpToDays: 56, firstOff: 0.05 } as const;

/**
 * §5.4 "A second heavy set?" (31 December 2026): offered once per main lift when it hasn't moved for
 * this many weeks outside a Cut, with at least this many heavy sessions in them.
 */
export const SECOND_HEAVY = { weeks: 6, sessions: 4 } as const;

/**
 * §5.4 lighter week: offered after this many steady weeks without a break (it was 6 until
 * 31 December 2026), or earlier when I need it. Half the sets, −10 %.
 */
export const LIGHTER_WEEK_AFTER_WEEKS = 12;
/** "Very" sore before this many workouts in a row. */
export const LIGHTER_WEEK_VERY_SORE = 2;
export const LIGHTER_WEEK_OFF = 0.1;

/** §5.6: warm-up sets as shares of the work weight, after the empty bar. */
export const WARMUP_SHARES = [0.4, 0.6, 0.8] as const;
export const WARMUP_REPS = [10, 5, 3, 2] as const; // empty bar, 40 %, 60 %, 80 %

/** §5.7 rest, in seconds. Inside the spec's 2–3 min and 60–90 s. `test`: after a test set that was easy (§5.3). */
/** §5.3 the reps already filled in next to "What could you lift before?". */
export const OLD_RECORD_REPS = 5;

export const REST_S = { heavy: 180, main: 150, accessory: 75, afterPair: 90, test: 60 } as const;

/** §5.7: rough pace before there is any history, in seconds per set including rest. Easy test sets rest a minute. */
export const DEFAULT_SET_PACE_S = { main: 210, accessory: 110, test: 120 } as const;
/** §5.7 (30 December 2026) test sets it usually takes to find a main lift's weight: with an old record or a search to go on from, and from the lightest weight up. */
export const USUAL_TESTS = { known: 3, none: 7 } as const;

/** §5.6 pain levels. */
export const PAIN = { noteUpTo: 2, swapUpTo: 5, repeatTimes: 3, repeatDays: 21 } as const;

/** §5.6: sleep and energy both "low" → offer Short or one set fewer. Soreness counts on its own. */
export const READINESS_LOW_COUNT = 2;

/** §10.4: "Really?" when a typed number is this far off. */
export const REALLY = { weightKg: 40, reps: 50 } as const;

// =====================================================================================
// Stage 1b: first eating and weighing (§6, §7)
// =====================================================================================

/** §6.1: the meals to start with, in order, with their share of the day. Breakfast, lunch and dinner count for a full day. */
export const DEFAULT_ANCHORS = [
  { id: 'breakfast', name: 'Breakfast', time: '09:00', share: 0.25, main: true },
  { id: 'lunch', name: 'Lunch', time: '13:00', share: 0.3, main: true },
  { id: 'snack', name: 'Snack', time: '16:30', share: 0.15, main: false },
  { id: 'dinner', name: 'Dinner', time: '19:30', share: 0.3, main: true },
] as const;
/** Meals in my order, without the snack: that one has its own switch. */
export const ANCHORS_MIN = 2;
export const ANCHORS_MAX = 5;

/** §6.2 rough guess: plate size → kcal, protein level → g. Marked as an estimate. */
export const ROUGH_KCAL = { small: 400, normal: 650, big: 900 } as const;
export const ROUGH_PROTEIN_G = { low: 15, medium: 30, high: 45 } as const;

/** §10.4: "Really?" for food. */
export const REALLY_KCAL = 3000;
export const REALLY_PROTEIN_G = 200;

/** §10.1 weigh-in: offered on Today until 14:00. The only clock time in Today's rules. */
export const WEIGH_IN_UNTIL_HOUR = 14;
/** §7: no trend statements before the 5th weigh-in. */
export const TREND_MIN_WEIGH_INS = 5;
/** §7: trend moves towards a new weight by 1 − e^(−days / this). */
export const TREND_DAYS = 10;
/** §7: a day-to-day jump above this gets the "mostly water" note, once. */
export const WATER_JUMP_KG = 1;
/** §10.4: a weigh-in this far from the last asks "Really?". */
export const REALLY_WEIGHT_JUMP_KG = 5;
/**
 * §10.1, §3 hours and minutes since I last ate, instead of meal times. `h`: food leads on Today
 * after this long, and a workout suggests a snack first (I can set it from `minH` to `maxH`).
 * `noteMin`: the quiet note comes this long after that, `notes` a day at most. `restMin`: how long
 * the rule rests after "Later". `longestH`: the longest gap for the goal "No long gaps between
 * meals". `togetherMin`: two main meals this close were logged together, not eaten together.
 */
export const EAT_GAP = { h: 4, minH: 3, maxH: 6, noteMin: 45, notes: 1, restMin: 60, longestH: 6, togetherMin: 20 } as const;
/** §6.2 this long after the last food, + and the scan button still belong to that meal. */
export const SAME_MEAL_MIN = 45;
/** §10.1 all main meals done and more than this left: a snack is offered. */
export const SNACK_ROOM_KCAL = 250;
/** §6.2 yesterday’s missing meal is asked about until this many of today’s main meals are logged or skipped. */
export const ASK_YESTERDAY_MEALS = 2;
/** §10.1 rows under the one thing, then "2 more". */
export const TODAY_ROWS = 5;
/** §10.1 "It came in a bit low on food" at the end of the day: this much or more under the target. */
export const LOW_END_KCAL = 400;

// =====================================================================================
// My gym (§4 step 2, §10.6)
// =====================================================================================

/**
 * The quick start's preset: a 12.5 kg bar and one pair each of 15, 10, 5, 2.5 and 1.25 kg
 * plates, in the colours of my own plates. Not in the spec, my guesses, corrected in the quick
 * start: adjustable dumbbells 2–12 kg in 2 kg steps (24 until 30 December 2026), and three bands (green light, red medium,
 * black heavy).
 */
export const GYM_PRESET = {
  bar: 12.5,
  plates: [
    { kg: 15, pairs: 1, color: '#f2c200' },
    { kg: 10, pairs: 1, color: '#2b9a52' },
    { kg: 5, pairs: 1, color: '#d9312b' },
    { kg: 2.5, pairs: 1, color: '#2a62d4' },
    { kg: 1.25, pairs: 1, color: '#1d1d1c' },
  ],
  dumbbells: { kind: 'adjustable', min: 2, max: 12, step: 2 },
  bands: [
    { id: 'green', name: 'Green', color: '#2b9a52', level: 'light' },
    { id: 'red', name: 'Red', color: '#d9312b', level: 'medium' },
    { id: 'black', name: 'Black', color: '#1d1d1c', level: 'heavy' },
  ],
} as const;

// ---- Stage 1a choices the spec leaves open (each one is in the stage report) ----

/** The second barbell lift of the day (Romanian deadlift, lighter bench, front squat): straight sets. 8–12 since 30 December 2026. */
export const LIGHT_SLOT_MAINTAIN = { sets: 3, reps: [8, 12] } as const;
/** Stage 3, my choice: light slots in Build keep 3 sets (Build's extra set is on the heavy lift); in Peak 2 sets of 5–8. */
export const LIGHT_SLOT_PEAK = { sets: 2, reps: [5, 8] } as const;
/** Accessories in Maintain: 3 sets (the spec says 2–3). */
export const ACCESSORY_SETS_MAINTAIN = 3;
/** Warm-ups for a light barbell lift: the empty bar, then about 60 %. */
export const WARMUP_LIGHT_SHARES = [0.6] as const;
/** Timed exercises (planks, carries) step by this many seconds. */
export const SECONDS_STEP = 5;
// =====================================================================================
// Stage 2: eat (§6)
// =====================================================================================

/**
 * §6.4 food search. Not numbers from the spec: my weights for "my own foods and meals first,
 * then simple everyday foods, then the rest". Points per typed word, then bonuses.
 */
export const SEARCH = {
  /** Results shown. */
  limit: 30,
  word: {
    exact: 100,
    /** "banan" → "Banane": 70, plus up to 20 the closer it is to the whole word. */
    prefix: 70,
    prefixComplete: 20,
    /** "brot" → "Vollkornbrot" (German compounds end with what they are). */
    compoundEnd: 60,
    /** "korn" → "Vollkornbrot". */
    inside: 40,
    /** One wrong letter ("Brokoli"), two in long words. */
    typo: 50,
    /** A typo while still typing ("Hafrefl…"). */
    typoPrefix: 35,
    /** "Haferflocken" typed, "Hafer Flocken" stored. */
    joined: 95,
    joinedPrefix: 75,
  },
  /** Words this long tolerate 1 typing error, from typo2From on 2. */
  typo1From: 4,
  typo2From: 8,
  /** The typed word is the food's first word ("Reis poliert" for "reis"). */
  firstWord: 25,
  /** Each word of the name that wasn't typed costs a little, so short plain names come first. */
  extraWord: 3,
  extraWordsCap: 24,
  /** My own foods and saved meals come first (§6.4), above the everyday words below. */
  mine: 300,
  /** Packs I scanned before. */
  scanned: 35,
  /** The everyday list (everyday.ts). */
  everyday: 30,
  /** The typed text is one of an everyday food's words … */
  alias: 250,
  /** … the start of one (3+ letters) … */
  aliasPrefix: 140,
  /** … or one with a typing error. */
  aliasTypo: 140,
  /** Ready dishes (codes X and Y) come after plain foods. */
  dish: 25,
  /** Each time I logged a food, up to 10 times. */
  perUse: 5,
  usesCap: 10,
} as const;

/**
 * §6.5 starting estimate: what you burn in a day = resting need (Mifflin-St Jeor) × activity.
 * The factors include 3–4 strength sessions a week, because training is already in the
 * estimate (no "earned" calories). Not numbers from the spec, my choice from the usual tables,
 * set a little low because those tables tend to overestimate. A guess the real data corrects
 * (Stage 3 learns it from your weigh-ins and food).
 */
export const ACTIVITY_FACTOR = { low: 1.45, some: 1.55, active: 1.7, very: 1.85 } as const;
/** Used until "how active" is answered. */
export const ACTIVITY_DEFAULT = 'some';
/** §6.5: calories are a band, target ±5 %. */
export const KCAL_BAND = 0.05;
/** §6.5: protein per kg, 2.0 in a Cut, 1.8 otherwise, adjustable 1.6–2.2. */
export const PROTEIN_PER_KG = { cut: 2.0, other: 1.8, min: 1.6, max: 2.2 } as const;
/** §6.5: fat at least this per kg. Carbs fill the rest. */
export const FAT_MIN_PER_KG = 0.7;
/** §6.5 hard floor: never below resting need, or more than this far below maintenance. */
export const MAX_BELOW_MAINTENANCE = 0.2;
/**
 * §2, §6.5 how much of my weight a Cut takes off in a week. Gentle is the default since
 * 31 December 2026 (it was 0.5 %): muscle matters more than speed. 1 kg of body weight ≈ 7700 kcal.
 */
export const CUT_RATES = { gentle: 0.0035, faster: 0.005 } as const;
/** Days in a new Cut on which Today asks how fast it should go. Without an answer it stays gentle. */
export const CUT_QUESTION_DAYS = 7;
export const KCAL_PER_KG = 7700;
/** §6.5: no false precision. */
export const ROUND_KCAL = 10;
/** §6.1: if I ate little earlier, the rest is spread over the remaining meals, up to 1.5× a normal meal. */
export const SPREAD_MAX = 1.5;
/**
 * §6.5 eating too little: this many complete days in a row, each more than this far under the
 * target (or under the resting need).
 */
export const TOO_LITTLE = { days: 3, under: 0.15 } as const;
/** Not in the spec: after the card was answered, it stays away this many days. */
export const TOO_LITTLE_QUIET_DAYS = 7;
/** Not in the spec: the share of the day a snack added from the too-little card gets (10 %). */
export const SNACK_SHARE = 0.1;

/** §6.1 the note after a long gap: none in these hours. When it comes and how often is in EAT_GAP. */
export const NOTE_QUIET = { from: '21:30', to: '08:00' } as const;
/** §6.4 Open Food Facts limits per minute. */
export const OFF_LIMITS = { product: 15, search: 10 } as const;

// =====================================================================================
// Stage 3: steer (§2, §3, §6.7, §7, §8)
// =====================================================================================

/** §2 default length in weeks. Maintain is open. */
export const PHASE_WEEKS = { reentry: 3, cut: 8, maintain: undefined, build: 12, peak: 5 } as const;
/** §2 the usual range, shown as a hint when I change the length. */
export const PHASE_WEEKS_HINT = { reentry: [1, 3], cut: [6, 10], build: [8, 16], peak: [4, 6] } as const;
/** §2 tracking depth: Cut, Build and Re-entry Full, Maintain Light. Not in the spec, my choice: Peak Light. */
export const PHASE_TRACKING = { reentry: 'full', cut: 'full', build: 'full', maintain: 'light', peak: 'light' } as const;
/** §2 suggested first plan: Re-entry 3 weeks → Cut 8 weeks → Maintain 2 weeks → I choose. */
export const FIRST_PLAN = [
  { type: 'cut', weeks: 8 },
  { type: 'maintain', weeks: 2 },
] as const;
/**
 * §2 expected weight trend per week, in % of bodyweight. Re-entry: roughly flat, not judged.
 * Peak "flat or slightly up": not in the spec, my numbers −0.1 to +0.25 %.
 */
export const WEIGHT_BAND_PCT = { cut: [-0.75, -0.25], maintain: [-0.25, 0.25], build: [0.1, 0.25], peak: [-0.1, 0.25] } as const;
/**
 * §2 Build: +5 to +10 % over what you burn. My choice: +5 %, because that already gives about
 * +0.15 % a week, in the middle of Build's expected trend; the review moves it if needed.
 */
export const BUILD_SURPLUS = 0.05;
/** §2 Peak: "maintenance or slightly above". My choice: what you burn. */
export const PEAK_SURPLUS = 0;
/** §2 suggest a maintenance break after this many weeks of cutting … */
export const CUT_BREAK_AFTER_WEEKS = 10;
/** … of this many weeks ("take 2 weeks at maintenance first"). */
export const BREAK_WEEKS = 2;
/** Not in the spec, my choice: "Extend" adds this many weeks (changeable on the phase screen). */
export const EXTEND_WEEKS = 2;

/** §3 at most one main Push goal and two others active at a time. */
export const GOALS_ACTIVE_MAX = 3;
/** §3 no "when" estimate until there are this many weeks of data. */
export const GOAL_ESTIMATE_AFTER_WEEKS = 4;
/** §3 conflict check: losing faster than this % a week costs muscle and strength. */
export const GOAL_MAX_LOSS_PCT = 0.75;
/**
 * §3 the "when" range: the pace of the last 4–8 weeks, from half as fast to 1.5 × as fast. Not
 * in the spec, my choice, so the range is honest rather than a promise.
 */
export const GOAL_PACE_RANGE = [0.67, 1.5] as const;
/** Not in the spec: a "when" further away than this is shown as "not at this pace". */
export const GOAL_ESTIMATE_MAX_WEEKS = 78;

/** §6.7 after this many days without any entry: "Were you away, ill, or just not logging?" */
export const GAP_QUESTION_DAYS = 5;
/** §6.7 weigh-ins from the first 7 days after a pause are shown but not judged. */
export const AFTER_PAUSE_NOT_JUDGED_DAYS = 7;
/** §6.7 vacation sessions take 10–20 minutes with bands or bodyweight. */
export const VACATION_SESSION_MIN = [10, 20] as const;

/**
 * §7 learned "what you burn", recalculated once a week: average calories on complete days minus
 * the weight change per day × 7700. At most 28 days, never before day 8 of the phase or after a
 * pause. Two thirds of the days complete, half with a weigh-in. Then move halfway towards the new
 * value, by at most 150 kcal a week.
 * minDays is 14 again (31 December 2026, 0.22.1; it was 28 since 21 December): then the first
 * correction comes at the end of the third easy week, and the Cut starts with a better number. The
 * price is noise: 14 days of weigh-ins are good to about ±300 kcal, half of that moves.
 * minMove: at the end of the easy weeks less than this isn't worth a change. sayFrom: with fewer
 * usable days than this the review doesn't say yet what's missing.
 */
export const LEARN = { windowDays: 28, skipDays: 7, minDays: 14, completeShare: 2 / 3, weighInShare: 0.5, step: 0.5, maxMove: 150, minMove: 50, sayFrom: 5 } as const;

/** §8 the weekly review: Sunday by default (0 = Monday … 6 = Sunday), on Today once a meal is logged. */
export const REVIEW_DAY = 6;
/**
 * §8 the suggestion rules, in order:
 * 1 repeated pain: the same movement on this many days within this many days → swap or lighten for 2 weeks.
 * 3 under 3 sessions two weeks in a row.
 * 4 fewer than 3 weigh-ins this week, or with Full tracking fewer than 4 complete days.
 * 5 the first 2 weeks of a phase change nothing.
 * 6 Cut losing faster than 0.75 % a week for 2 weeks: +100 (up to 1 %) or +150 kcal (faster).
 * 7 Cut with 2 or more main lifts falling for 2 weeks: fewer accessory sets; +100 kcal if weight falls fast too.
 * 8 Light or Off tracking, trend outside the band for 3 weeks: 2 weeks of Full tracking.
 * 9 food logged well, trend outside the band for 3 weeks or the learned value 100+ kcal off: move up to 150 kcal.
 */
export const REVIEW = {
  painDays: 2,
  painWithinDays: 14,
  adjustWeeks: 2,
  fewSessions: 3,
  fewSessionsWeeks: 2,
  minWeighIns: 3,
  minCompleteDays: 4,
  firstWeeks: 2,
  cutFastPct: 0.75,
  cutVeryFastPct: 1,
  cutFastWeeks: 2,
  cutAdd: [100, 150],
  liftsFalling: 2,
  liftsFallingWeeks: 2,
  liftsFallingAdd: 100,
  outsideWeeks: 3,
  fullTrackingWeeks: 2,
  offByKcal: 100,
  /** Rule 9 doesn't take back a calorie change within these days (0.22.1): 14 days of weigh-ins are noisy. */
  keepMoveDays: 21,
  maxMoveKcal: 150,
} as const;
/**
 * §8 from one week to the next, as parts of the estimated max: this much more is "up", this much
 * less "down". One rep is about 2.5 %, so 0.7 % less was only a different weight (30 December 2026).
 */
export const LIFT_WORD = { up: 0.005, down: 0.01 } as const;
/** Not in the spec: a skipped review is offered again the next day, then waits a week. */
export const REVIEW_OFFER_DAYS = 2;

// ---- AI helper for food (§6.6, Stage 4) ----

/** §6.6 the two models to choose from in settings. Sonnet is the default, Haiku about 20 times cheaper. */
export const AI_MODELS = ['claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export const AI_DEFAULT_MODEL = 'claude-sonnet-5-5';
/** Price in US dollars per million tokens, from Anthropic's price list (December 2026). Used for the cost in settings. */
export const AI_PRICE_PER_M = {
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
} as const;
/** §6.6 my own monthly limit in US dollars. When it's reached, the AI buttons pause until next month. */
export const AI_MONTH_LIMIT_USD = 2;
/** §6.6 the longest wait for an answer. After it, the rough guess instead, without drama. */
export const AI_TIMEOUT_S = 20;
/** §6.6 photos are shrunk to this many pixels on the long side before sending (1120 = 40 of the model's 28-pixel tiles). */
export const AI_PHOTO_LONG_SIDE = 1120;
/** JPEG quality of the shrunk photo, 0–100. Not in the spec, my choice: small, still sharp enough for a plate. */
export const AI_PHOTO_QUALITY = 80;
/**
 * §6.6 capped answer length, in tokens, including the model's thinking before it answers. A list of
 * 15 foods takes about 900. At Sonnet's price the cap is at most 3 cents per answer. My choice.
 */
export const AI_MAX_TOKENS = 3000;
/** At most this many foods in one answer; anything beyond is dropped. */
export const AI_MAX_ITEMS = 20;
/**
 * How long the model thinks before answering. Not in the spec, my choice: "low" keeps answers well
 * inside the 20 seconds. "medium" may estimate photos a little better but slower; the comparison
 * test is the place to find out.
 */
export const AI_EFFORT = 'low' as const;
/**
 * Sonnet only: if Sonnet declines a request (very unlikely for food), Anthropic's servers retry it
 * on the previous Sonnet by themselves. A beta feature; set to false to leave it out. Haiku has
 * no such fallback.
 */
export const AI_SERVER_FALLBACK = true;
/**
 * §6.6 "only if nothing fits, use the AI's own number": a food from my foods or the database fits
 * when its calories per 100 g are within ×1.6 of the AI's, or within 60 kcal. Beyond that the match
 * is wrong (often raw against cooked) and the AI's own number is used, marked. My choice.
 * Protein has to fit as well (30 December 2026): within 3 g per 100 g or within 25 % of the AI's
 * number, whichever is more. By calories alone, bulgogi became canned beef with 10 g more protein.
 */
export const AI_MATCH_FIT = { ratio: 1.6, kcal: 60, protein: 3, proteinShare: 0.25 } as const;
/** How many search results are tried per food before using the AI's own number. */
export const AI_MATCH_TRIES = 6;
/** §6.6 the − and + next to the grams: 5 g steps below 100 g, 10 g below 300 g, 25 g above. */
export const AI_GRAM_STEPS = [
  { below: 100, step: 5 },
  { below: 300, step: 10 },
  { below: Infinity, step: 25 },
] as const;
/** Sanity limits for an answer: grams per food, values per 100 g. Beyond them, that food is dropped. */
export const AI_LIMITS = { gramsMax: 3000, kcalPer100Max: 900, macroPer100Max: 100 } as const;
/** §6.6 how many saved meal names go along with a request ("This looks like your Korean beef"). */
export const AI_SAVED_MEALS_SENT = 40;
/** §6.7 vacation with camera: a day is shown as a range, photo estimates ± this share. My choice. */
export const AI_RANGE_PCT = 0.25;
/**
 * §6.6 the comparison test: 10 weighed meals, both models. Haiku counts as "as good" when its
 * average miss is at most 5 percentage points bigger than Sonnet's. My choice.
 */
export const AI_COMPARE = { meals: 10, sameWithinPct: 5 } as const;
/** A request still marked "sending" this long after it started was cut off (the app was closed). */
export const AI_STALE_SENDING_MIN = 2;

/**
 * Part B "Ask in the Claude app" (added 21 December 2026): a request sent to the Claude app waits
 * for its answer this long. If Android closed Rack meanwhile, the screen with the paste button
 * opens again on the next start within this time. A photo entry waits in the diary regardless.
 */
export const CLAUDE_APP_WAIT_MIN = 120;

/**
 * §9 "at the right moment": one of my notes from when it went well, after a week with fewer than
 * 2 sessions, or when I open the app after a longer gap (7 days, like the gap rules in §5.4).
 * At most once a week.
 */
export const NOTE_MOMENT = { underSessions: 2, gapDays: 7, everyDays: 7 } as const;

/** §7 optional measurements: waist every 2 weeks, front/side photos once a month. */
export const MEASURE = { waistEveryDays: 14, photosEveryDays: 28 } as const;

/**
 * §11 "Copy summary for Claude": the last 4 full weeks, paste-ready, under about 1,500 words.
 * This week so far is added from its 3rd day (my choice: a Monday alone says nothing). At most the
 * last 30 other activities (§5.8), so daily walks don't fill it.
 */
export const SUMMARY = { weeks: 4, maxWords: 1500, thisWeekFromDays: 3, activities: 30 } as const;

// ---- Stage 6 (added 22 December 2026) ----

/**
 * §6.3 leftovers from a pot. Rack offers them for the next meals for 3 days after cooking: cooked
 * on Sunday, offered up to Wednesday. Cooked food keeps 3 to 4 days in the fridge (USDA). After
 * that a pot is only in the list on Eat, with its age, because it may be in the freezer.
 *
 * Less than 3 % left counts as empty (three portions of 33 % leave 1 %). "The rest" is offered in
 * one tap when it's up to 1.5 of my usual portions, otherwise my usual portion is. My choices.
 */
export const LEFTOVER = { offerDays: 3, emptyBelow: 0.03, restUpTo: 1.5 } as const;

/** §6.3 the shopping list covers this many days from tomorrow; 7 unless I pick another. My choice. */
export const SHOPPING = { days: [3, 5, 7], usual: 7 } as const;
/** §6.2 meals can be planned this many days ahead: as far as the longest shopping list goes. My choice. */
export const PLAN_DAYS = 7;

/** §5.8 names offered for the first activity; after that my own come first. Lengths up to 24 h. */
export const ACTIVITY_NAMES = ['Hike', 'Walk', 'Bike', 'Swim', 'Run'] as const;
export const ACTIVITY_MAX_MIN = 24 * 60;

/**
 * §10.7 the home screen widget: the plan for the next 5 days is on the phone, as long as Rack waits
 * before it asks about a gap (GAP_QUESTION_DAYS); after that the widget only says "Open Rack". My
 * choice.
 */
export const WIDGET = { days: 5 } as const;

// ---- Stage 7 (added 22 December 2026) ----

/**
 * §11.1 sync with the laptop: sent this long after the last change (one set or meal is a few
 * writes), and Drive is asked for news this often while Rack is on screen. To spare the phone's
 * battery, that's only so while the laptop is in use (it sent something in the last 5 minutes,
 * longer than any rest between sets) or was just connected. Otherwise the phone waits twice as long after each look without news, up to 5 minutes, and
 * gathers its own changes for 15 seconds. A sign-in on the laptop is renewed when it has less than
 * a minute left. My choices.
 */
export const SYNC = { afterChangeMs: 3000, everyMs: 20_000, inUseMs: 300_000, quietEveryMs: 300_000, quietAfterChangeMs: 15_000, tokenSpareMs: 60_000 } as const;

// ---- Stage 9, part C (added 30 December 2026) ----

/**
 * §2 "How it went" at the end of a phase: how much has to be logged before a number is shown.
 * Averages need this many complete days without a pause, a lift this many heavy sessions, and the
 * weight a trend that spans this many days. Below that it says "not enough logged". My choice.
 */
export const PHASE_STORY = { completeDays: 5, liftSessions: 2, weighSpanDays: 7 } as const;
/**
 * §6.5 a protein top-up: named with only the last main meal open, or none, when at least `shortG`
 * would still be missing. Only foods logged `times` times in `days` days with `minG` protein in my
 * usual amount.
 */
export const TOP_UP = { shortG: 20, minG: 15, times: 2, days: 30 } as const;
/**
 * §5.2 fresh accessories: offered on the Train tab in the first `cardDays` days of a Cut, Maintain,
 * Build or Peak, not for one that changed in the last `sameDays` days, nor with pain logged in that
 * area in the last `painDays` days (my number, the same as for the bigger jump in §5.4).
 */
export const FRESH = { cardDays: 14, sameDays: 42, painDays: BIG_JUMP_PAIN_DAYS } as const;

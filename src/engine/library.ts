import type { Exercise } from './types';

/**
 * §5.2 the exercise library: everything here needs only a barbell (in the cage), dumbbells,
 * bands, a bench, a pull-up bar or bodyweight. Within a movement the more standard choice comes
 * first, because that's the one a slot picks when you have no preference.
 *
 * `start` is a cautious first try in kg per hand for someone coming back; the first session
 * adjusts it from how many more you could have done.
 */

type E = Omit<Exercise, 'swapGroup'> & { swapGroup?: string };

const L: E[] = [
  // ---- Horizontal push ----
  {
    id: 'bench', name: 'Bench press', pattern: 'hpush', needs: ['barbell', 'rack', 'bench'], load: 'barbell', main: true,
    muscles: ['chest'], secondary: ['triceps', 'front shoulders'], reps: [6, 10], joints: ['shoulder', 'elbow', 'wrist'], harder: ['paused-bench'],
    cues: ['Shoulder blades back and down', 'Feet planted, push the floor away'], depth: 'Bar touches the chest, elbows a little tucked',
  },
  {
    id: 'db-bench', name: 'Dumbbell bench press', pattern: 'hpush', needs: ['dumbbells', 'bench'], load: 'dumbbell', heavyDumbbell: true, start: 8,
    muscles: ['chest'], secondary: ['triceps', 'front shoulders'], reps: [8, 12], joints: ['shoulder', 'elbow'],
    cues: ['Dumbbells over the lower chest', 'Press up and slightly in'], depth: 'Dumbbells down to chest height',
  },
  {
    id: 'close-grip-bench', name: 'Close-grip bench press', pattern: 'hpush', needs: ['barbell', 'rack', 'bench'], load: 'barbell',
    muscles: ['triceps', 'chest'], secondary: ['front shoulders'], reps: [6, 10], joints: ['elbow', 'wrist', 'shoulder'],
    cues: ['Hands shoulder-width apart', 'Elbows close to the body'], depth: 'Bar touches the lower chest',
  },
  {
    id: 'paused-bench', name: 'Paused bench press', pattern: 'hpush', needs: ['barbell', 'rack', 'bench'], load: 'barbell',
    muscles: ['chest'], secondary: ['triceps', 'front shoulders'], reps: [5, 8], joints: ['shoulder', 'elbow', 'wrist'],
    cues: ['Stay tight during the pause', 'Drive up without bouncing'], depth: 'Bar rests on the chest for one second',
  },
  {
    id: 'incline-db-press', name: 'Incline dumbbell press', pattern: 'hpush', needs: ['dumbbells', 'incline'], load: 'dumbbell', start: 6,
    muscles: ['upper chest'], secondary: ['front shoulders', 'triceps'], reps: [8, 12], joints: ['shoulder', 'elbow'],
    cues: ['Bench at a low incline', 'Wrists stacked over elbows'], depth: 'Dumbbells down to the upper chest',
  },
  {
    id: 'db-floor-press', name: 'Dumbbell floor press', pattern: 'hpush', needs: ['dumbbells'], load: 'dumbbell', heavyDumbbell: true, start: 8,
    muscles: ['chest', 'triceps'], secondary: ['front shoulders'], reps: [8, 12], joints: ['elbow'],
    cues: ['Lie on the floor, knees bent', 'Easy on the shoulders'], depth: 'Upper arms touch the floor softly',
  },
  {
    id: 'push-up', name: 'Push-up', pattern: 'hpush', needs: [], load: 'bodyweight', easier: 'raised-push-up', harder: ['feet-up-push-up', 'band-push-up'],
    muscles: ['chest'], secondary: ['triceps', 'core'], reps: [8, 15], joints: ['shoulder', 'wrist', 'elbow'],
    cues: ['Body in one straight line', 'Hands under the shoulders'], depth: 'Chest close to the floor',
  },
  {
    id: 'raised-push-up', name: 'Push-up, hands on the bench', pattern: 'hpush', needs: ['bench'], load: 'bodyweight', harder: ['push-up'],
    muscles: ['chest'], secondary: ['triceps', 'core'], reps: [8, 15], joints: ['shoulder', 'wrist', 'elbow'],
    cues: ['Hands on the edge of the bench, it can’t slide', 'Body in one straight line'], depth: 'Chest close to the bench',
  },
  {
    id: 'feet-up-push-up', name: 'Push-up, feet on the bench', pattern: 'hpush', needs: ['bench'], load: 'bodyweight', harder: ['band-push-up'],
    muscles: ['chest'], secondary: ['triceps', 'core'], reps: [8, 15], joints: ['shoulder', 'wrist', 'elbow'],
    cues: ['Feet on the bench, hands under the shoulders', 'Body in one straight line, hips don’t sag'], depth: 'Chest close to the floor',
  },
  {
    id: 'band-push-up', name: 'Push-up with a band', pattern: 'hpush', needs: ['bands'], load: 'band',
    muscles: ['chest'], secondary: ['triceps', 'core'], reps: [8, 15], joints: ['shoulder', 'wrist', 'elbow'],
    cues: ['Band across the upper back, an end under each hand', 'Body in one straight line'], depth: 'Chest close to the floor',
  },
  {
    id: 'band-chest-press', name: 'Band chest press', pattern: 'hpush', needs: ['bands'], load: 'band',
    muscles: ['chest'], secondary: ['triceps'], reps: [10, 15], joints: ['shoulder', 'elbow'],
    cues: ['Band anchored behind you at chest height', 'Step forward until it pulls'], depth: 'Hands back to the chest, then arms straight',
  },

  // ---- Horizontal pull ----
  {
    id: 'db-row', name: 'One-arm dumbbell row', pattern: 'hpull', needs: ['dumbbells', 'bench'], load: 'dumbbell', heavyDumbbell: true, perSide: true, start: 10,
    muscles: ['upper back', 'lats'], secondary: ['biceps', 'rear shoulders'], reps: [8, 12], joints: ['elbow', 'shoulder'],
    cues: ['Hand and knee on the bench, back flat', 'Pull the elbow to the hip'], depth: 'Arm straight at the bottom',
  },
  {
    id: 'barbell-row', name: 'Barbell row', pattern: 'hpull', needs: ['barbell'], load: 'barbell',
    muscles: ['upper back', 'lats'], secondary: ['biceps', 'lower back'], reps: [8, 10], joints: ['lower-back', 'elbow'],
    cues: ['Hinge until the chest leans well forward', 'Back stays flat'], depth: 'Arms straight at the bottom, bar to the belly button',
  },
  {
    id: 'chest-supported-row', name: 'Chest-supported dumbbell row', pattern: 'hpull', needs: ['dumbbells', 'incline'], load: 'dumbbell', heavyDumbbell: true, start: 8,
    muscles: ['upper back'], secondary: ['rear shoulders', 'biceps'], reps: [8, 12], joints: ['elbow', 'shoulder'],
    cues: ['Chest on the inclined bench', 'Squeeze the shoulder blades together'], depth: 'Arms straight at the bottom',
  },
  {
    id: 'inverted-row', name: 'Inverted row', pattern: 'hpull', needs: ['barbell', 'rack'], load: 'bodyweight',
    muscles: ['upper back'], secondary: ['biceps', 'core'], reps: [6, 12], joints: ['elbow', 'shoulder'],
    cues: ['Bar in the cage at hip height', 'Body straight, heels on the floor'], depth: 'Arms straight at the bottom, chest to the bar',
  },
  {
    id: 'band-row', name: 'Band row', pattern: 'hpull', needs: ['bands'], load: 'band',
    muscles: ['upper back'], secondary: ['biceps', 'rear shoulders'], reps: [12, 20], joints: ['elbow'],
    cues: ['Band anchored at chest height', 'Sit or stand tall'], depth: 'Arms straight in front, then hands to the ribs',
  },

  // ---- Vertical push ----
  {
    id: 'ohp', name: 'Overhead press', pattern: 'vpush', needs: ['barbell', 'rack'], load: 'barbell', main: true,
    muscles: ['shoulders'], secondary: ['triceps', 'upper chest', 'core'], reps: [5, 8], joints: ['shoulder', 'lower-back', 'elbow'],
    cues: ['Squeeze glutes, ribs down', 'Head back, then through once the bar passes'], depth: 'From the collarbones to straight arms',
  },
  {
    id: 'seated-db-press', name: 'Seated dumbbell shoulder press', pattern: 'vpush', needs: ['dumbbells', 'incline'], load: 'dumbbell', start: 6,
    muscles: ['shoulders'], secondary: ['triceps'], reps: [8, 12], joints: ['shoulder', 'elbow'],
    cues: ['Bench upright, back against it', 'Press up, not forward'], depth: 'Down to ear height, up to straight arms',
  },
  {
    id: 'standing-db-press', name: 'Standing dumbbell press', pattern: 'vpush', needs: ['dumbbells'], load: 'dumbbell', start: 6,
    muscles: ['shoulders'], secondary: ['triceps', 'core'], reps: [8, 12], joints: ['shoulder', 'lower-back'],
    cues: ['Brace like for a punch in the belly', 'Palms facing each other is easier on the shoulders'], depth: 'Down to ear height, up to straight arms',
  },
  {
    id: 'band-overhead-press', name: 'Band overhead press', pattern: 'vpush', needs: ['bands'], load: 'band',
    muscles: ['shoulders'], secondary: ['triceps'], reps: [10, 15], joints: ['shoulder'],
    cues: ['Stand on the band', 'Ribs down'], depth: 'From the shoulders to straight arms',
  },
  {
    id: 'pike-push-up', name: 'Pike push-up', pattern: 'vpush', needs: [], load: 'bodyweight',
    muscles: ['shoulders'], secondary: ['triceps'], reps: [6, 12], joints: ['shoulder', 'wrist'],
    cues: ['Hips high, an upside-down V', 'Elbows at about 45°'], depth: 'Head close to the floor, a little in front of the hands',
  },

  // ---- Vertical pull ----
  {
    id: 'assisted-pull-up', name: 'Band-assisted pull-up', pattern: 'vpull', needs: ['pullup', 'bands'], load: 'assisted',
    muscles: ['lats'], secondary: ['biceps', 'upper back'], reps: [5, 10], joints: ['shoulder', 'elbow'],
    cues: ['Band looped over the bar, knee or foot in it', 'Chest towards the bar'], depth: 'Arms straight at the bottom, chin over the bar',
  },
  {
    id: 'pull-up', name: 'Pull-up', pattern: 'vpull', needs: ['pullup'], load: 'bodyweight',
    muscles: ['lats'], secondary: ['biceps', 'upper back'], reps: [3, 8], joints: ['shoulder', 'elbow'],
    cues: ['Palms facing away, a bit wider than the shoulders', 'Pull the elbows down to the ribs'], depth: 'Arms straight at the bottom, chin over the bar',
  },
  {
    id: 'chin-up', name: 'Chin-up', pattern: 'vpull', needs: ['pullup'], load: 'bodyweight',
    muscles: ['lats', 'biceps'], secondary: ['upper back'], reps: [3, 8], joints: ['elbow', 'shoulder'],
    cues: ['Palms facing you, shoulder-width', 'Lower under control'], depth: 'Arms straight at the bottom, chin over the bar',
  },
  {
    id: 'band-pulldown', name: 'Band lat pulldown', pattern: 'vpull', needs: ['bands'], load: 'band',
    muscles: ['lats'], secondary: ['biceps'], reps: [12, 20], joints: ['shoulder'],
    cues: ['Band anchored high (bar or door)', 'Elbows to the ribs'], depth: 'Arms straight at the top, hands to the upper chest',
  },
  {
    id: 'db-pullover', name: 'Dumbbell pullover', pattern: 'vpull', needs: ['dumbbells', 'bench'], load: 'dumbbell', start: 8,
    muscles: ['lats'], secondary: ['chest', 'triceps'], reps: [10, 15], joints: ['shoulder'],
    cues: ['One dumbbell in both hands over the chest', 'Lower behind the head with soft elbows'], depth: 'Arms back until the shoulders feel a stretch',
  },

  // ---- Squat ----
  {
    id: 'squat', name: 'Back squat', pattern: 'squat', needs: ['barbell', 'rack'], load: 'barbell', main: true, lower: true,
    muscles: ['thighs', 'glutes'], secondary: ['lower back', 'core'], reps: [5, 8], joints: ['knee', 'hip', 'lower-back'], harder: ['paused-squat', 'front-squat'],
    cues: ['Big breath, brace, then sit down between the heels', 'Knees follow the toes'], depth: 'Thighs at least level',
  },
  {
    id: 'front-squat', name: 'Front squat', pattern: 'squat', needs: ['barbell', 'rack'], load: 'barbell', lower: true,
    muscles: ['thighs'], secondary: ['glutes', 'upper back', 'core'], reps: [5, 8], joints: ['knee', 'wrist'],
    cues: ['Bar on the front of the shoulders, elbows high', 'Stay upright'], depth: 'Thighs at least level',
  },
  {
    id: 'paused-squat', name: 'Paused squat', pattern: 'squat', needs: ['barbell', 'rack'], load: 'barbell', lower: true,
    muscles: ['thighs', 'glutes'], secondary: ['core'], reps: [5, 8], joints: ['knee', 'hip', 'lower-back'],
    cues: ['Stay braced while you wait', 'Drive up smoothly'], depth: 'Thighs at least level, two seconds still there',
  },
  {
    id: 'goblet-squat', name: 'Goblet squat', pattern: 'squat', needs: ['dumbbells'], load: 'dumbbell', heavyDumbbell: true, start: 12,
    muscles: ['thighs', 'glutes'], secondary: ['core'], reps: [8, 15], joints: ['knee', 'hip'],
    cues: ['One dumbbell held at the chest', 'Upright the whole way'], depth: 'Thighs at least level, elbows inside the knees',
  },
  {
    id: 'band-squat', name: 'Band squat', pattern: 'squat', needs: ['bands'], load: 'band',
    muscles: ['thighs', 'glutes'], secondary: [], reps: [12, 20], joints: ['knee', 'hip'],
    cues: ['Stand on the band, ends at the shoulders', 'Push through the whole foot'], depth: 'Thighs at least level',
  },

  // ---- Hip hinge ----
  {
    id: 'deadlift', name: 'Deadlift', pattern: 'hinge', needs: ['barbell'], load: 'barbell', main: true, lower: true,
    muscles: ['glutes', 'hamstrings', 'back'], secondary: ['grip', 'thighs'], reps: [4, 6], joints: ['lower-back', 'hip'],
    cues: ['Bar over the middle of the foot', 'Pull the slack out, then push the floor away'], depth: 'From the floor to standing tall',
  },
  {
    id: 'rdl', name: 'Romanian deadlift', pattern: 'hinge', needs: ['barbell'], load: 'barbell', lower: true,
    muscles: ['hamstrings', 'glutes'], secondary: ['lower back', 'grip'], reps: [6, 10], joints: ['lower-back', 'hip'],
    cues: ['Soft knees, push the hips back', 'Bar slides down the thighs'], depth: 'Down until the back of the thighs stretches',
  },
  {
    id: 'db-rdl', name: 'Dumbbell Romanian deadlift', pattern: 'hinge', needs: ['dumbbells'], load: 'dumbbell', heavyDumbbell: true, start: 12,
    muscles: ['hamstrings', 'glutes'], secondary: ['grip'], reps: [8, 12], joints: ['lower-back', 'hip'], harder: ['single-leg-rdl'],
    cues: ['Dumbbells in front of the thighs', 'Hips back, back flat'], depth: 'Down until the back of the thighs stretches',
  },
  {
    id: 'single-leg-rdl', name: 'Single-leg dumbbell RDL', pattern: 'hinge', needs: ['dumbbells'], load: 'dumbbell', perSide: true, start: 8,
    muscles: ['hamstrings', 'glutes'], secondary: ['balance'], reps: [8, 12], joints: ['hip', 'ankle'],
    cues: ['Hips stay square to the floor', 'Touch something for balance if needed'], depth: 'Down until the back of the thigh stretches',
  },
  {
    id: 'good-morning', name: 'Good morning', pattern: 'hinge', needs: ['barbell', 'rack'], load: 'barbell', lower: true,
    muscles: ['hamstrings', 'lower back'], secondary: ['glutes'], reps: [8, 12], joints: ['lower-back', 'hip'],
    cues: ['Light bar on the upper back', 'Go lighter than you think'], depth: 'Hips back until the back is nearly level',
  },
  {
    id: 'band-pull-through', name: 'Band pull-through', pattern: 'hinge', needs: ['bands'], load: 'band',
    muscles: ['glutes', 'hamstrings'], secondary: [], reps: [12, 20], joints: ['hip'],
    cues: ['Band anchored low behind you', 'Stand up by squeezing the glutes'], depth: 'Hips back until the thighs stretch, then stand tall',
  },

  // ---- Single leg ----
  {
    id: 'split-squat', name: 'Dumbbell split squat', pattern: 'single-leg', needs: ['dumbbells'], load: 'dumbbell', perSide: true, start: 6,
    muscles: ['thighs', 'glutes'], secondary: ['balance'], reps: [8, 12], joints: ['knee', 'hip'], harder: ['bulgarian-split-squat'],
    cues: ['Long stance, back heel up', 'Front foot flat'], depth: 'Back knee close to the floor',
  },
  {
    id: 'bulgarian-split-squat', name: 'Rear-foot-elevated split squat', pattern: 'single-leg', needs: ['dumbbells', 'bench'], load: 'dumbbell', perSide: true, start: 6,
    muscles: ['thighs', 'glutes'], secondary: ['balance'], reps: [8, 12], joints: ['knee', 'hip'],
    cues: ['Back foot on the bench', 'Most weight on the front leg'], depth: 'Back knee close to the floor',
  },
  {
    id: 'reverse-lunge', name: 'Dumbbell reverse lunge', pattern: 'single-leg', needs: ['dumbbells'], load: 'dumbbell', perSide: true, start: 6,
    muscles: ['thighs', 'glutes'], secondary: ['balance'], reps: [8, 12], joints: ['knee', 'hip'], harder: ['bulgarian-split-squat'],
    cues: ['Step back, not forward', 'Push up through the front heel'], depth: 'Back knee close to the floor',
  },
  {
    id: 'step-up', name: 'Dumbbell step-up', pattern: 'single-leg', needs: ['dumbbells', 'bench'], load: 'dumbbell', perSide: true, start: 6,
    muscles: ['thighs', 'glutes'], secondary: ['balance'], reps: [8, 12], joints: ['knee'], harder: ['bulgarian-split-squat'],
    cues: ['Whole foot on the bench', 'Step down slowly'], depth: 'Leg straight at the top',
  },
  {
    id: 'bw-reverse-lunge', name: 'Reverse lunge (bodyweight)', pattern: 'single-leg', needs: [], load: 'bodyweight', perSide: true,
    muscles: ['thighs', 'glutes'], secondary: ['balance'], reps: [10, 20], joints: ['knee', 'hip'],
    cues: ['Step back, not forward', 'Push up through the front heel'], depth: 'Back knee close to the floor',
  },

  // ---- Leg curl (31 December 2026) ----
  {
    id: 'band-leg-curl', name: 'Band leg curl', pattern: 'leg-curl', needs: ['bands'], load: 'band',
    muscles: ['hamstrings'], secondary: [], reps: [12, 20], joints: ['knee'],
    cues: ['Band around the foot of the rack, the loop at your heels', 'Lying on your belly, or seated facing the rack'], depth: 'Legs straight, then heels as far in as they go',
  },

  // ---- Hip thrust ----
  {
    id: 'hip-thrust', name: 'Barbell hip thrust', pattern: 'hip-thrust', needs: ['barbell', 'bench'], load: 'barbell', lower: true,
    muscles: ['glutes'], secondary: ['hamstrings'], reps: [8, 12], joints: ['hip'],
    cues: ['Upper back on the bench edge, bar on the hips (with a pad)', 'Chin tucked, ribs down'], depth: 'Hips up until knees, hips and shoulders are level',
  },
  {
    id: 'db-hip-thrust', name: 'Dumbbell hip thrust', pattern: 'hip-thrust', needs: ['dumbbells', 'bench'], load: 'dumbbell', heavyDumbbell: true, start: 16,
    muscles: ['glutes'], secondary: ['hamstrings'], reps: [10, 15], joints: ['hip'],
    cues: ['One dumbbell on the hips', 'Shins upright at the top'], depth: 'Hips up until knees, hips and shoulders are level',
  },
  {
    id: 'glute-bridge', name: 'Glute bridge', pattern: 'hip-thrust', needs: [], load: 'bodyweight',
    muscles: ['glutes'], secondary: ['hamstrings'], reps: [12, 20], joints: ['hip'],
    cues: ['On your back, feet close to the hips', 'Push through the heels'], depth: 'Hips all the way up',
  },

  // ---- Core ----
  {
    id: 'dead-bug', name: 'Dead bug', pattern: 'core', needs: [], load: 'bodyweight', perSide: true,
    muscles: ['core'], secondary: [], reps: [6, 12], joints: [],
    cues: ['Lower back pressed into the floor', 'Breathe out as they go'], depth: 'Opposite arm and leg almost to the floor, slowly',
  },
  {
    id: 'pallof-press', name: 'Pallof press', pattern: 'core', needs: ['bands'], load: 'band', perSide: true,
    muscles: ['core'], secondary: [], reps: [10, 15], joints: [],
    cues: ['Band anchored at chest height, to your side', 'Don’t let it turn you'], depth: 'Arms straight out, then back to the chest',
  },
  {
    id: 'plank', name: 'Plank', pattern: 'core', needs: [], load: 'bodyweight', seconds: true,
    muscles: ['core'], secondary: ['shoulders'], reps: [20, 60], joints: ['shoulder'],
    cues: ['Elbows under the shoulders', 'Squeeze glutes, ribs down', 'Stop when the hips sag'],
  },
  {
    id: 'side-plank', name: 'Side plank', pattern: 'core', needs: [], load: 'bodyweight', perSide: true, seconds: true,
    muscles: ['obliques'], secondary: ['shoulders'], reps: [15, 45], joints: ['shoulder'],
    cues: ['Elbow under the shoulder', 'Hips up in a straight line', 'Knees down makes it easier'],
  },
  {
    id: 'hanging-knee-raise', name: 'Hanging knee raise', pattern: 'core', needs: ['pullup'], load: 'bodyweight',
    muscles: ['core'], secondary: ['grip'], reps: [8, 15], joints: ['shoulder'],
    cues: ['Hang still first', 'Lower slowly, no swinging'], depth: 'Knees at least to hip height',
  },

  // ---- Carry ----
  {
    id: 'farmer-carry', name: "Farmer's carry", pattern: 'carry', needs: ['dumbbells'], load: 'dumbbell', heavyDumbbell: true, seconds: true, start: 16,
    muscles: ['grip', 'core'], secondary: ['upper back'], reps: [30, 60], joints: [],
    cues: ['Heavy dumbbell in each hand', 'Tall, shoulders down', 'Short, quick steps'],
  },
  {
    id: 'suitcase-carry', name: 'Suitcase carry', pattern: 'carry', needs: ['dumbbells'], load: 'dumbbell', heavyDumbbell: true, perSide: true, seconds: true, start: 12,
    muscles: ['obliques', 'grip'], secondary: [], reps: [20, 45], joints: [],
    cues: ['One dumbbell, one side', 'Don’t lean towards it', 'Walk slowly and tall'],
  },

  // ---- Biceps ----
  {
    id: 'db-curl', name: 'Dumbbell curl', pattern: 'biceps', needs: ['dumbbells'], load: 'dumbbell', start: 6,
    muscles: ['biceps'], secondary: ['forearms'], reps: [8, 15], joints: ['elbow'],
    cues: ['Elbows stay by the sides', 'Turn the palms up as you lift'], depth: 'Arms straight at the bottom',
  },
  {
    id: 'hammer-curl', name: 'Hammer curl', pattern: 'biceps', needs: ['dumbbells'], load: 'dumbbell', start: 6,
    muscles: ['biceps', 'forearms'], secondary: [], reps: [8, 15], joints: ['elbow'],
    cues: ['Palms facing each other', 'Elbows still'], depth: 'Arms straight at the bottom',
  },
  {
    id: 'barbell-curl', name: 'Barbell curl', pattern: 'biceps', needs: ['barbell'], load: 'barbell',
    muscles: ['biceps'], secondary: ['forearms'], reps: [8, 12], joints: ['elbow', 'wrist'],
    cues: ['Shoulder-width grip', 'Stand still, no hip swing'], depth: 'Arms straight at the bottom',
  },
  {
    id: 'band-curl', name: 'Band curl', pattern: 'biceps', needs: ['bands'], load: 'band',
    muscles: ['biceps'], secondary: [], reps: [12, 20], joints: ['elbow'],
    cues: ['Stand on the band', 'Elbows by the sides'], depth: 'Arms straight at the bottom',
  },

  // ---- Triceps ----
  {
    id: 'overhead-extension', name: 'Overhead dumbbell extension', pattern: 'triceps', needs: ['dumbbells'], load: 'dumbbell', start: 8,
    muscles: ['triceps'], secondary: [], reps: [10, 15], joints: ['elbow', 'shoulder'], harder: ['one-arm-extension'],
    cues: ['One dumbbell in both hands overhead', 'Elbows point forward'], depth: 'Down behind the head, then arms straight',
  },
  {
    id: 'one-arm-extension', name: 'One-arm overhead extension', pattern: 'triceps', needs: ['dumbbells'], load: 'dumbbell', perSide: true, start: 4,
    muscles: ['triceps'], secondary: [], reps: [10, 15], joints: ['elbow', 'shoulder'],
    cues: ['Upper arm next to the ear', 'The other hand can steady the elbow'], depth: 'Down behind the head, then the arm straight',
  },
  {
    id: 'skull-crusher', name: 'Dumbbell skull crusher', pattern: 'triceps', needs: ['dumbbells', 'bench'], load: 'dumbbell', start: 6,
    muscles: ['triceps'], secondary: [], reps: [10, 15], joints: ['elbow'],
    cues: ['Lying, arms straight over the shoulders', 'Bend only at the elbows'], depth: 'Down beside the head, then arms straight',
  },
  {
    id: 'band-pushdown', name: 'Band triceps pushdown', pattern: 'triceps', needs: ['bands'], load: 'band',
    muscles: ['triceps'], secondary: [], reps: [12, 20], joints: ['elbow'],
    cues: ['Band anchored high', 'Elbows pinned to the sides'], depth: 'Hands up to chest height, then arms straight',
  },

  // ---- Rear shoulder ----
  {
    id: 'band-pull-apart', name: 'Band pull-apart', pattern: 'rear-delt', needs: ['bands'], load: 'band',
    muscles: ['rear shoulders', 'upper back'], secondary: [], reps: [15, 25], joints: ['shoulder'],
    cues: ['Arms straight in front at shoulder height', 'Shoulders stay down'], depth: 'Hands apart until the band touches the chest',
  },
  {
    id: 'reverse-fly', name: 'Bent-over dumbbell reverse fly', pattern: 'rear-delt', needs: ['dumbbells'], load: 'dumbbell', start: 2,
    muscles: ['rear shoulders'], secondary: ['upper back'], reps: [12, 20], joints: ['shoulder'],
    cues: ['Hinge forward, back flat', 'Light weight, slow'], depth: 'Arms out to shoulder height, elbows soft',
  },
  {
    id: 'face-pull', name: 'Band face pull', pattern: 'rear-delt', needs: ['bands'], load: 'band',
    muscles: ['rear shoulders'], secondary: ['upper back'], reps: [12, 20], joints: ['shoulder'],
    cues: ['Band anchored at face height', 'Thumbs end up pointing back'], depth: 'Hands back until they are beside the ears',
  },

  // ---- Calves (31 December 2026; a swap for the core exercise on Lower B, no default) ----
  {
    id: 'calf-raise', name: 'One-leg calf raise', pattern: 'calves', needs: ['dumbbells'], load: 'dumbbell', perSide: true, start: 2,
    muscles: ['calves'], secondary: [], reps: [10, 20], joints: ['ankle'],
    cues: ['Ball of the foot on a plate or a step, one hand on the rack', 'Dumbbell in the other hand. Too hard? Both legs at once'], depth: 'Heel below the edge, then as high as it goes',
  },

  // ---- Side shoulder ----
  {
    id: 'lateral-raise', name: 'Dumbbell lateral raise', pattern: 'side-delt', needs: ['dumbbells'], load: 'dumbbell', start: 4,
    muscles: ['side shoulders'], secondary: [], reps: [10, 20], joints: ['shoulder'],
    cues: ['Lead with the elbows', 'Lower slowly'], depth: 'Arms out to shoulder height',
  },
];

export const LIBRARY: Exercise[] = L.map((e) => ({ swapGroup: e.pattern, ...e }));

const byId = new Map(LIBRARY.map((e) => [e.id, e]));
export const libraryExercise = (id: string) => byId.get(id);

/** Words for the patterns, for lists and the swap sheet. */
export const PATTERN_NAMES: Record<Exercise['pattern'], string> = {
  hpush: 'Horizontal push',
  hpull: 'Horizontal pull',
  vpush: 'Vertical push',
  vpull: 'Vertical pull',
  squat: 'Squat',
  hinge: 'Hip hinge',
  'single-leg': 'Single leg',
  'hip-thrust': 'Hip thrust',
  core: 'Core',
  carry: 'Carry',
  biceps: 'Biceps',
  triceps: 'Triceps',
  'rear-delt': 'Rear shoulder',
  'side-delt': 'Side shoulder',
  'leg-curl': 'Leg curl',
  calves: 'Calves',
};

/** "Search for a video" (§5.2): a plain web search, no video stored in the app. */
export const videoSearchUrl = (e: Exercise) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${e.name} technique`)}`;

import type { Nav } from '../App';
import { toast } from '../components/Toast';
import { RowButton, Screen, Section } from '../components/ui';
import { UpdateCard } from '../components/Updates';
import { isNative, Rack } from '../lib/native';

/** §10.7 Android asks where the widget goes; launchers that can't are told in words. */
async function addWidget() {
  const by = 'Long-press an empty spot on your home screen, tap Widgets, then Rack.';
  if (!isNative) return toast(by, 5000);
  const r = await Rack.addWidget().catch(() => ({ supported: false, placed: 0 }));
  if (!r.supported) toast(by, 5000);
}

/** §10.2 Settings: me, gyms, phase, exercises, meal times, reminders, targets, data and backup, updates. Rare things under More. */
export function SettingsScreen({ nav }: { nav: Nav }) {
  return (
    <Screen title="Settings" onBack={nav.back}>
      <UpdateCard />
      <RowButton title="You" detail="Height, born in, sex, how active" onClick={() => nav.open('me')} />
      <RowButton title="Gyms and equipment" detail="Bar, plates, dumbbells, bands, travel profile" onClick={() => nav.open('gyms')} />
      <RowButton title="Phase" detail="Cut, Maintain, Build or Peak, the plan, a pause" onClick={() => nav.open('phase')} />
      <RowButton title="Goals" detail="One main goal and two others" onClick={() => nav.open('goals')} />
      <RowButton title="Weekly review" detail="Which day, and the past reviews" onClick={() => nav.open('reviewSettings')} />
      <RowButton title="Training" detail="Programme, days, what hurts" onClick={() => nav.open('trainingSettings')} />
      <RowButton title="Exercises" detail="Likes, set-up notes, your own" onClick={() => nav.open('exercises')} />
      <RowButton title="Earlier records" detail="Your best times from before" onClick={() => nav.open('records')} />
      <RowButton title="Meal times" detail="When you eat, and which meals count" onClick={() => nav.open('mealTimes')} />
      <RowButton title="Reminders" detail="A quiet nudge if a meal isn’t logged" onClick={() => nav.open('reminders')} />
      <RowButton title="Home screen widget" detail="What’s next today, with one button" onClick={() => void addWidget()} />
      <RowButton title="Targets" detail="Calories from your phase, protein per kg" onClick={() => nav.open('eating')} />
      <RowButton title="My meals" detail="Saved meals, usual meals, cooking a pot" onClick={() => nav.open('meals')} />
      <RowButton title="Food data" detail="Food database, scanned packs, sources" onClick={() => nav.open('foodData')} />
      <RowButton title="AI helper" detail="Optional: your key, the model, this month’s cost" onClick={() => nav.open('aiSettings')} />
      <RowButton title="Data and backup" detail="Daily backup, send a copy, restore" onClick={() => nav.open('data')} />
      <Section label="More">
        <RowButton title="Phone tests" detail="Rest timer, barcode scanner, label reading" onClick={() => nav.open('phoneTests')} />
      </Section>
    </Screen>
  );
}

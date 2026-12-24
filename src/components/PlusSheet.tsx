import { useState } from 'react';
import { Dumbbell, Footprints, Scale, Utensils, type LucideIcon } from 'lucide-react';
import type { Nav } from '../App';
import { mealAt } from '../engine/food';
import { dayKey } from '../lib/day';
import { ActivitySheet } from './ActivitySheet';
import { AddSheet, useFoodDay } from './FoodSheets';
import { Sheet } from './Sheet';
import { WeighInCard } from './WeighIn';

const hhmm = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The + of the tab bar and the laptop's menu: food, a workout, the weigh-in, or a hike or bike tour. */
export function PlusSheet({ nav, onClose }: { nav: Nav; onClose: () => void }) {
  const [open, setOpen] = useState<null | 'food' | 'weigh' | 'activity'>(null);
  const f = useFoodDay(dayKey());
  if (open === 'food' && f) return <AddSheet day={dayKey()} meal={mealAt(f.anchors, hhmm())} onClose={onClose} />;
  if (open === 'activity') return <ActivitySheet onClose={onClose} />;
  if (open === 'weigh')
    return (
      <Sheet title="Weigh-in" onClose={onClose}>
        <WeighInCard primary onDone={onClose} />
      </Sheet>
    );
  const tile = (label: string, Icon: LucideIcon, on: () => void) => (
    <button onClick={on} className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-[30px] bg-card text-[17px] font-bold active:brightness-95">
      <Icon size={28} strokeWidth={1.9} aria-hidden />
      {label}
    </button>
  );
  return (
    <Sheet title="Add something" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        {tile('Food', Utensils, () => setOpen('food'))}
        {/* A workout that's still open carries on instead (the start screen sees to that). */}
        {tile('Workout', Dumbbell, () => (onClose(), nav.open('start')))}
        {tile('Weigh-in', Scale, () => setOpen('weigh'))}
        {tile('Hike or bike', Footprints, () => setOpen('activity'))}
      </div>
    </Sheet>
  );
}

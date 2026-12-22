import { ACTIVITY_NAMES } from './tuning';

/**
 * §5.8 other activities, such as hikes: noted with a length and how hard it felt, and nothing
 * else. No calories are added back (§6.5), no square is filled and the next session doesn't move.
 * What I do regularly shows up in my weight, and so in the learned burn (§7).
 */

export type Felt = 'easy' | 'medium' | 'hard';

export interface Activity {
  id: string;
  day: string;
  at: number;
  name: string;
  mins: number;
  felt: Felt;
}

export const FELT: { value: Felt; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

/** "45 min", "2 h", "3 h 20 min" */
export function lengthText(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return [h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** "Hike, 3 h 20 min, hard" */
export const activityLine = (a: Pick<Activity, 'name' | 'mins' | 'felt'>) => `${a.name}, ${lengthText(a.mins)}, ${a.felt}`;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The names to tap: mine, most recent first, then the usual ones. */
export function activityNames(all: Activity[], n = 5): string[] {
  const out: string[] = [];
  for (const name of [...[...all].sort((a, b) => b.at - a.at).map((a) => a.name), ...ACTIVITY_NAMES]) if (!out.some((x) => same(x, name))) out.push(name);
  return out.slice(0, n);
}

/** Last time's length and how it felt, to start from. */
export const lastLike = (all: Activity[], name: string): Activity | undefined => [...all].sort((a, b) => b.at - a.at).find((a) => same(a.name, name));

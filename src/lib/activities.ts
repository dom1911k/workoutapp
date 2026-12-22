import type { Activity } from '../engine/activities';
import { db, newId } from './db';

/** §5.8 other activities, newest first. */
export const activities = async () => ((await db.activities.toArray()) as unknown as Activity[]).sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1));
export const activitiesBetween = async (from: string, to: string) => ((await db.activities.where('day').between(from, to, true, true).toArray()) as unknown as Activity[]).sort((a, b) => (a.day === b.day ? a.at - b.at : a.day < b.day ? -1 : 1));

export async function saveActivity(a: Omit<Activity, 'id' | 'at'> & { id?: string; at?: number }): Promise<Activity> {
  const row: Activity = { ...a, id: a.id ?? newId(), at: a.at ?? Date.now() };
  await db.activities.put(row as never);
  return row;
}
export const deleteActivity = (id: string) => db.activities.delete(id);

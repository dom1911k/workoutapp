import { App as CapApp } from '@capacitor/app';
import { toast } from '../components/Toast';
import { usualFor } from '../engine/food';
import { shortName } from '../engine/foods';
import { dayKey } from './day';
import { lightTap } from './haptics';
import { isNative, Rack } from './native';
import { openFromAnywhere, requestAdd } from './navBus';

/**
 * §6.2 long-pressing the app icon: Scan, Usual breakfast, Start workout. And "Open" in the
 * note after a long gap, and the button on the home screen widget (§10.7). They arrive as rack:// links.
 *
 * Scan opens the camera straight away from Android (MainActivity), before Rack has even
 * loaded, so there's no screen in between. The barcode waits there until Rack asks for it.
 */
export async function openLink(url: string): Promise<void> {
  const u = url.replace(/^rack:\/\//, '');
  if (u === 'scan') {
    const r = await Rack.takeShortcutScan().catch(() => ({ cancelled: true }) as { value?: string; cancelled?: boolean });
    if (!r.value) return;
    openFromAnywhere({ tab: 'eat' });
    requestAdd({ code: r.value });
  } else if (u === 'usual-breakfast') await usualBreakfast();
  else if (u.startsWith('usual/')) await usualOf(decodeURIComponent(u.slice(6)));
  else if (u.startsWith('planned/')) await plannedOf(decodeURIComponent(u.slice(8)));
  else if (u === 'today') openFromAnywhere({ tab: 'today' });
  else if (u === 'workout') openFromAnywhere({ tab: 'today', then: 'start' });
  else if (u.startsWith('add/')) {
    openFromAnywhere({ tab: 'eat' });
    requestAdd({ meal: decodeURIComponent(u.slice(4)) });
  }
}

async function usualBreakfast() {
  const anchors = await (await import('./food')).anchors();
  const breakfast = anchors.find((a) => a.id === 'breakfast') ?? anchors[0];
  await usualOf(breakfast.id);
}

/** One tap from the home screen. It only counts because I tapped it, and Undo is right there. */
export async function usualOf(meal: string) {
  const food = await import('./food');
  const day = dayKey();
  const name = (await food.anchors()).find((a) => a.id === meal)?.name;
  openFromAnywhere({ tab: 'today' });
  if (!name) return;
  const already = (await food.entriesOn(day)).some((e) => e.meal === meal && !e.planned);
  if (already) return void toast(`${name} is already logged today.`, 2500);
  const u = usualFor(await food.usualMeals(), meal, day);
  if (!u) return openFromAnywhere({ page: 'meal', params: { id: 'new', usual: meal } });
  const e = await food.logUsual(u, day);
  lightTap();
  toast(`${u.name} logged.`, { undo: () => food.deleteEntry(e.id) });
}

/** "Ate it" on the widget for a meal planned earlier today (§6.2, §10.7). */
export async function plannedOf(meal: string) {
  const food = await import('./food');
  openFromAnywhere({ tab: 'today' });
  const planned = (await food.entriesOn(dayKey())).filter((e) => e.meal === meal && e.planned);
  if (!planned.length) return;
  for (const e of planned) await food.confirmPlanned(e);
  lightTap();
  toast(`${planned.map((e) => shortName(e, 'Meal')).join(', ')} logged.`, { undo: () => void Promise.all(planned.map((e) => food.saveEntry(e))) });
}

/** Listens for rack:// links: the one Rack was opened with, and any that come while it runs. */
export function startShortcuts(): () => void {
  if (!isNative) return () => undefined;
  void CapApp.getLaunchUrl().then((r) => {
    if (r?.url) void openLink(r.url);
  });
  const sub = CapApp.addListener('appUrlOpen', ({ url }) => void openLink(url));
  return () => void sub.then((s) => s.remove());
}

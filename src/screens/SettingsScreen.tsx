import type { ReactNode } from 'react';
import { Apple, CookingPot, Database, Download, Dumbbell, Flag, History, House, Laptop, LayoutGrid, ListOrdered, NotebookPen, Smartphone, Sparkles, Sun, Target, User, Zap } from 'lucide-react';
import type { Nav } from '../App';
import { toast } from '../components/Toast';
import { Heading, List, RowButton, Screen, Tile } from '../components/ui';
import { UpdateBar, UpdateCard } from '../components/Updates';
import { laptop } from '../lib/mode';
import { isNative, Rack } from '../lib/native';

/** §10.7 Android asks where the widget goes; launchers that can't are told in words. */
async function addWidget() {
  const by = 'Long-press an empty spot on your home screen, tap Widgets, then Rack.';
  if (!isNative) return toast(by, 5000);
  const r = await Rack.addWidget().catch(() => ({ supported: false, placed: 0 }));
  if (!r.supported) toast(by, 5000);
}

/** §10.2 Settings: tiles in four groups, the update on top. */
export function SettingsScreen({ nav }: { nav: Nav }) {
  const to = (page: Parameters<Nav['open']>[0]) => () => nav.open(page);
  return (
    <Screen title="Settings" onBack={nav.back}>
      {!laptop && <UpdateBar onUpdate={() => nav.open('updates', { go: '1' })} />}
      <Group label="You and your plan">
        <Tile icon={User} onClick={to('me')}>You</Tile>
        <Tile icon={Flag} onClick={to('phase')}>Phase</Tile>
        <Tile icon={Target} onClick={to('goals')}>Goals</Tile>
        <Tile icon={NotebookPen} onClick={to('reviewSettings')}>Weekly review</Tile>
      </Group>
      <Group label="Training">
        <Tile icon={ListOrdered} onClick={to('trainingSettings')}>Programme</Tile>
        <Tile icon={Dumbbell} onClick={to('exercises')}>Exercises</Tile>
        <Tile icon={House} onClick={to('gyms')}>Gyms</Tile>
        <Tile icon={History} onClick={to('records')}>Earlier records</Tile>
      </Group>
      <Group label="Food">
        <Tile icon={Sun} onClick={to('yourDay')}>Your day</Tile>
        <Tile icon={Zap} onClick={to('eating')}>Targets</Tile>
        <Tile icon={CookingPot} onClick={to('meals')}>My meals</Tile>
        <Tile icon={Apple} onClick={to('foodData')}>Food data</Tile>
      </Group>
      <Group label="App">
        {laptop ? (
          <Tile icon={Smartphone} onClick={to('sync')}>Sync</Tile>
        ) : (
          <>
            <Tile icon={Download} onClick={to('updates')}>App updates</Tile>
            <Tile icon={LayoutGrid} onClick={() => void addWidget()}>Widget</Tile>
            <Tile icon={Sparkles} onClick={to('aiSettings')}>AI helper</Tile>
            <Tile icon={Laptop} onClick={to('sync')}>Laptop</Tile>
            <Tile icon={Database} onClick={to('data')}>Backup</Tile>
          </>
        )}
      </Group>
      {laptop && <p className="px-1 text-[15px] leading-snug text-soft">Backups, the note after a long gap, the widget, photos, scanning and the AI helper are in the app on your phone.</p>}
    </Screen>
  );
}

/** §10.2 App updates: the version I have, and looking for a new one. */
export const UpdatesScreen = ({ nav, go }: { nav: Nav; go?: boolean }) => (
  <Screen title="App updates" onBack={nav.back}>
    <UpdateCard go={go} />
    {!laptop && (
      <List>
        <RowButton title="Phone tests" detail="Timer, scanner and labels, to check once" onClick={() => nav.open('phoneTests')} />
      </List>
    )}
  </Screen>
);

const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <section className="space-y-2">
    <Heading>{label}</Heading>
    <div className="grid grid-cols-2 gap-2 [&>button]:min-h-[52px]">{children}</div>
  </section>
);

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChartLine, Dumbbell, House, Plus, Utensils, type LucideIcon } from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { TodayScreen } from './screens/TodayScreen';
import { TrainScreen } from './screens/TrainScreen';
import { EatScreen } from './screens/EatScreen';
import { ProgressMoreScreen, ProgressScreen } from './screens/ProgressScreen';
import { SettingsScreen, UpdatesScreen } from './screens/SettingsScreen';
import { DataScreen } from './screens/DataScreen';
import { PhoneTestsScreen } from './screens/PhoneTestsScreen';
import { Toasts } from './components/Toast';
import { ConfirmHost } from './components/Confirm';
import { ErrorBoundary } from './components/ErrorBoundary';
import { closeTopSheet } from './components/Sheet';
import { Fit } from './components/ui';
import { useLiveQuery } from './lib/live';
import { startAutoBackup } from './lib/autoBackup';
import { clearOldImport, englishNames } from './lib/catalog';
import { getMeta } from './lib/db';
import { tidyPots } from './lib/pots';
import { activeSession } from './lib/session';
import { STALE_MS } from './lib/overview';
import { startWidget } from './lib/widget';
import { startSync } from './lib/sync';
import { laptop } from './lib/mode';
import { PlusSheet } from './components/PlusSheet';
import { SideNav } from './components/SideNav';
import { SyncLine } from './components/SyncLine';
import { SyncScreen } from './screens/SyncScreen';
import { useSystemTheme, useGreenBars } from './lib/theme';
import { ShoppingScreen } from './screens/ShoppingScreen';
import { QuickStart } from './screens/QuickStart';
import { WorkoutScreen } from './screens/WorkoutScreen';
import { StartScreen } from './screens/StartScreen';
import { EndScreen } from './screens/EndScreen';
import { HistoryScreen, SessionScreen, LogPastScreen } from './screens/HistoryScreen';
import { ExerciseScreen, ExercisesScreen } from './screens/ExercisesScreen';
import { RecordsScreen } from './screens/RecordsScreen';
import { GymScreen, GymsScreen } from './screens/GymScreen';
import { MeScreen, TrainingSettingsScreen } from './screens/TrainingSettingsScreen';
import { WhyScreen } from './screens/WhyScreen';
import { MealScreen, MealsScreen } from './screens/MealScreens';
import { YourDayScreen } from './screens/YourDayScreen';
import { WeightScreen } from './screens/WeightScreen';
import { EatingScreen, FoodDataScreen, FoodWeekScreen } from './screens/FoodScreens';
import { onAdd, onOpenRequest, type AddTo } from './lib/navBus';
import { PhaseScreen, WelcomeScreen } from './screens/PhaseScreen';
import { StoryScreen } from './screens/StoryScreen';
import { FreshScreen } from './screens/FreshScreen';
import { ReviewScreen, ReviewSettingsScreen } from './screens/ReviewScreen';
import { GoalScreen, GoalsScreen } from './screens/GoalsScreen';
import { AiSettingsScreen, CompareScreen } from './screens/AiScreens';
import { BestScreen, MeasureScreen } from './screens/LookBackScreens';
import { noteMoment } from './lib/lookback';
import { startNote } from './lib/note';
import { startShortcuts } from './lib/shortcuts';
import { ensurePhases } from './lib/phases';
import { ensureGoals } from './lib/goals';
import { updateLearned } from './lib/review';
import { tidyPhotos } from './lib/photos';
import { forgetAsk, waitingAsk } from './lib/claudeApp';
import { AddSheet } from './components/FoodSheets';
import { FillSheet } from './components/AiSheets';

export type Tab = 'today' | 'train' | 'eat' | 'progress';
export type Page =
  | 'settings'
  | 'data'
  | 'phoneTests'
  | 'start'
  | 'workout'
  | 'end'
  | 'history'
  | 'session'
  | 'logPast'
  | 'exercises'
  | 'exercise'
  | 'records'
  | 'gyms'
  | 'gym'
  | 'trainingSettings'
  | 'why'
  | 'me'
  | 'yourDay'
  | 'meals'
  | 'meal'
  | 'weight'
  | 'foodWeek'
  | 'foodData'
  | 'eating'
  | 'phase'
  | 'story'
  | 'fresh'
  | 'progressMore'
  | 'updates'
  | 'welcome'
  | 'review'
  | 'reviewSettings'
  | 'goals'
  | 'goal'
  | 'aiSettings'
  | 'aiCompare'
  | 'best'
  | 'measurements'
  | 'shopping'
  | 'sync';

type Params = Record<string, string>;
interface Entry {
  page: Page;
  params: Params;
}

export interface Nav {
  open: (p: Page, params?: Params) => void;
  /** Opens a page in place of the current one (start → workout → end), so back skips it. */
  replace: (p: Page, params?: Params) => void;
  back: () => void;
  tab: (t: Tab) => void;
}

export const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'today', label: 'Today', icon: House },
  { id: 'train', label: 'Train', icon: Dumbbell },
  { id: 'eat', label: 'Eat', icon: Utensils },
  { id: 'progress', label: 'Progress', icon: ChartLine },
];

/** Before, during and after a workout the whole screen is dark green, also in light mode (§10.6). */
const GREEN: Page[] = ['start', 'workout', 'end'];

const inTab = (box: HTMLElement) => box.clientWidth - 22;

/** The floating bar at the bottom of the four tabs, with + for everything I can add. */
function TabBar({ tab, nav, onAdd }: { tab: Tab; nav: Nav; onAdd: () => void }) {
  const item = ({ id, label, icon: Icon }: (typeof TABS)[number]) => (
    <button
      key={id}
      onClick={() => nav.tab(id)}
      aria-current={tab === id ? 'page' : undefined}
      className={`flex h-15 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[13px] leading-tight font-bold ${tab === id ? 'bg-hero text-on-hero' : 'active:bg-fill'}`}
    >
      <Icon size={22} strokeWidth={2} aria-hidden />
      <Fit width={inTab}>{label}</Fit>
    </button>
  );
  return (
    <nav
      className="shadow-float fixed inset-x-4 z-30 mx-auto flex h-[72px] max-w-[544px] items-center gap-0.5 rounded-[36px] bg-card p-1.5 wide:hidden"
      style={{ bottom: 'max(18px, calc(env(safe-area-inset-bottom) + 6px))' }}
    >
      {TABS.slice(0, 2).map(item)}
      <button onClick={onAdd} aria-label="Add something" className="flex h-15 w-15 shrink-0 items-center justify-center rounded-full bg-fill active:brightness-95">
        <Plus size={26} strokeWidth={2.4} />
      </button>
      {TABS.slice(2).map(item)}
    </nav>
  );
}

// Where each screen was scrolled to, so coming back from a page lands in the same spot.
const scrolls = new Map<string, number>();

/**
 * Part B: if Android closed Rack while a request was in the Claude app, its screen with the
 * paste button opens again at the next start (within CLAUDE_APP_WAIT_MIN).
 */
function ClaudeResume() {
  const [a, setA] = useState(() => waitingAsk());
  if (!a) return null;
  const done = () => (forgetAsk(), setA(undefined));
  if (a.kind === 'fill') return <FillSheet id={a.id} mealName={a.mealName} onClose={done} />;
  return <AddSheet day={a.day} meal={a.meal} waiting={a} onClose={done} />;
}

/**
 * The laptop's back: Esc closes what's on top, and the browser's Back button or a swipe on the
 * trackpad goes back inside Rack instead of leaving it in the middle of a workout.
 */
function browserBack(back: () => boolean): () => void {
  // One extra step in the tab's history for Back to use up, put there with a click: Chrome skips others.
  const arm = () => void (history.state !== 'rack' && history.pushState('rack', ''));
  const popped = () => void (back() && arm());
  const key = (e: KeyboardEvent) => void (e.key === 'Escape' && closeTopSheet() && e.preventDefault());
  document.addEventListener('click', arm);
  window.addEventListener('popstate', popped);
  window.addEventListener('keydown', key);
  return () => {
    document.removeEventListener('click', arm);
    window.removeEventListener('popstate', popped);
    window.removeEventListener('keydown', key);
  };
}

export function App() {
  const [tab, setTab] = useState<Tab>('today');
  const [stack, setStack] = useState<Entry[]>([]);
  // Bumped by "Back to Today" on a crashed screen, so even a crashed Today starts fresh.
  const [fresh, setFresh] = useState(0);
  useSystemTheme();
  useEffect(() => {
    // §11: ask Android to keep the app's storage, so the system never clears it on its own.
    void navigator.storage?.persist?.().catch(() => undefined);
    // §5.7: if Android closed the app mid-session, reopen exactly where I was.
    void activeSession().then((s) => s && !s.past && Date.now() - s.touchedAt < STALE_MS && setStack([{ page: 'workout', params: { id: s.id } }]));
    // Stage 3: the Re-entry and eating mode from the settings become phases, once; then goals.
    // The learned burn is worked out once a week (§7); opening the app is enough to keep it fresh.
    void ensurePhases().then(() => ensureGoals()).then(() => updateLearned());
    // §9 after a quiet week or a longer gap, one of my notes from when it went well, on Today.
    void noteMoment().catch(() => undefined);
    // §6.6 a photo estimate cut off when the app closed can be sent again; stray photos go.
    // Only where the photos are: the laptop would call a photo the phone is just sending "cut off".
    if (!laptop) void tidyPhotos().catch(() => undefined);
    void tidyPots().catch(() => undefined);
    void clearOldImport().catch(() => undefined);
    void englishNames().catch(() => undefined);
    // Brought back from the background on another day: the note check runs then too.
    const resumed = CapApp.addListener('appStateChange', ({ isActive }) => void (isActive && noteMoment().catch(() => undefined)));
    const stops = [startAutoBackup(), startNote(), startWidget(), startSync(), () => void resumed.then((h) => h.remove())];
    return () => stops.forEach((s) => s());
  }, []);

  // Pages opened from a sheet, a notification or an app icon shortcut (lib/navBus).
  useEffect(
    () =>
      onOpenRequest((r) => {
        if ('tab' in r) {
          setStack(r.then ? [{ page: r.then as Page, params: {} }] : []);
          setTab(r.tab);
        } else {
          scrolls.set(currentView.current, window.scrollY);
          setStack((s) => [...s, { page: r.page as Page, params: r.params ?? {} }]);
        }
      }),
    [],
  );
  useEffect(() => startShortcuts(), []);
  const [add, setAdd] = useState<AddTo | null>(null);
  useEffect(() => onAdd(setAdd), []);

  const top = stack[stack.length - 1];
  const page = top?.page;
  const viewKey = `${tab}/${stack.length}/${page ?? ''}`;
  const currentView = useRef(viewKey);
  currentView.current = viewKey;
  const restoring = useRef(false);
  const goBack = () => {
    restoring.current = true;
    setStack((s) => s.slice(0, -1));
  };

  const nav: Nav = {
    open: (p, params = {}) => {
      scrolls.set(currentView.current, window.scrollY);
      setStack((s) => [...s, { page: p, params }]);
    },
    replace: (p, params = {}) => setStack((s) => [...s.slice(0, -1), { page: p, params }]),
    back: goBack,
    tab: (t) => {
      setStack([]);
      setTab(t);
    },
  };

  // Forward: start at the top. Back: where you were.
  useLayoutEffect(() => {
    if (restoring.current) {
      restoring.current = false;
      window.scrollTo(0, scrolls.get(viewKey) ?? 0);
    } else window.scrollTo(0, 0);
  }, [viewKey]);

  // Android back: close a sheet, then the open page, then go to Today, then leave the app.
  const backState = useRef({ depth: 0, tab });
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  backState.current = { depth: stack.length, tab };
  useEffect(() => {
    /** False if there was nothing to go back from. */
    const back = () => {
      const { depth, tab: t } = backState.current;
      if (closeTopSheet()) return true;
      if (depth > 0) goBackRef.current();
      else if (t !== 'today') setTab('today');
      else return false;
      return true;
    };
    const sub = CapApp.addListener('backButton', () => void (back() || void CapApp.minimizeApp()));
    const browser = laptop ? browserBack(back) : undefined;
    return () => {
      void sub.then((s) => s.remove());
      browser?.();
    };
  }, []);

  useGreenBars(!!page && GREEN.includes(page));
  const [plus, setPlus] = useState(false);

  const setupDone = useLiveQuery(() => getMeta('setupDone', false), []);
  if (setupDone === undefined) return null;
  if (!setupDone)
    return (
      <div className="min-h-full">
        <ErrorBoundary screen="quickStart" onHome={() => setFresh((n) => n + 1)}>
          <QuickStart nav={{ ...nav, tab: (t) => (setStack([]), setTab(t)) }} />
        </ErrorBoundary>
        <Toasts />
        <ConfirmHost />
      </div>
    );

  const p = top?.params ?? {};
  let content;
  if (page === 'settings') content = <SettingsScreen nav={nav} />;
  else if (page === 'data') content = <DataScreen nav={nav} />;
  else if (page === 'phoneTests') content = <PhoneTestsScreen nav={nav} />;
  else if (page === 'start') content = <StartScreen nav={nav} t={p.t} />;
  else if (page === 'workout') content = <WorkoutScreen nav={nav} id={p.id} />;
  else if (page === 'end') content = <EndScreen nav={nav} id={p.id} />;
  else if (page === 'history') content = <HistoryScreen nav={nav} />;
  else if (page === 'session') content = <SessionScreen nav={nav} id={p.id} />;
  else if (page === 'logPast') content = <LogPastScreen nav={nav} />;
  else if (page === 'exercises') content = <ExercisesScreen nav={nav} week={p.week} />;
  else if (page === 'exercise') content = <ExerciseScreen nav={nav} id={p.id} />;
  else if (page === 'records') content = <RecordsScreen nav={nav} />;
  else if (page === 'gyms') content = <GymsScreen nav={nav} />;
  else if (page === 'gym') content = <GymScreen nav={nav} id={p.id} />;
  else if (page === 'trainingSettings') content = <TrainingSettingsScreen nav={nav} />;
  else if (page === 'why') content = <WhyScreen nav={nav} />;
  else if (page === 'me') content = <MeScreen nav={nav} />;
  else if (page === 'yourDay') content = <YourDayScreen nav={nav} />;
  else if (page === 'meals') content = <MealsScreen nav={nav} />;
  else if (page === 'meal') content = <MealScreen nav={nav} id={p.id} usual={p.usual} template={p.template} />;
  else if (page === 'weight') content = <WeightScreen nav={nav} />;
  else if (page === 'foodWeek') content = <FoodWeekScreen nav={nav} />;
  else if (page === 'foodData') content = <FoodDataScreen nav={nav} />;
  else if (page === 'eating') content = <EatingScreen nav={nav} />;
  else if (page === 'phase') content = <PhaseScreen nav={nav} />;
  else if (page === 'story') content = <StoryScreen nav={nav} id={p.id} />;
  else if (page === 'fresh') content = <FreshScreen nav={nav} />;
  else if (page === 'progressMore') content = <ProgressMoreScreen nav={nav} />;
  else if (page === 'updates') content = <UpdatesScreen nav={nav} go={!!p.go} />;
  else if (page === 'welcome') content = <WelcomeScreen nav={nav} />;
  else if (page === 'review') content = <ReviewScreen nav={nav} />;
  else if (page === 'reviewSettings') content = <ReviewSettingsScreen nav={nav} />;
  else if (page === 'goals') content = <GoalsScreen nav={nav} />;
  else if (page === 'goal') content = <GoalScreen nav={nav} id={p.id} kind={p.kind} />;
  else if (page === 'aiSettings') content = <AiSettingsScreen nav={nav} />;
  else if (page === 'aiCompare') content = <CompareScreen nav={nav} />;
  else if (page === 'best') content = <BestScreen nav={nav} />;
  else if (page === 'measurements') content = <MeasureScreen nav={nav} />;
  else if (page === 'shopping') content = <ShoppingScreen nav={nav} />;
  else if (page === 'sync') content = <SyncScreen nav={nav} />;
  else if (tab === 'today') content = <TodayScreen nav={nav} />;
  else if (tab === 'train') content = <TrainScreen nav={nav} />;
  else if (tab === 'eat') content = <EatScreen nav={nav} />;
  else content = <ProgressScreen nav={nav} />;

  return (
    <div className={`min-h-full ${page === 'workout' ? 'in-workout' : page ? 'no-tabs' : ''}`}>
      {laptop && page !== 'workout' && <SideNav tab={page ? undefined : tab} settings={page === 'settings'} nav={nav} onAdd={() => setPlus(true)} />}
      <main key={`${viewKey}/${fresh}`} className={page === 'workout' ? 'h-full' : 'wide:pl-(--side)'}>
        {!page && <SyncLine onlyProblem className="mx-auto max-w-xl px-5 pt-4 wide:hidden" />}
        <ErrorBoundary
          screen={page ?? tab}
          onHome={() => {
            setStack([]);
            setTab('today');
            setFresh((n) => n + 1);
          }}
        >
          {content}
        </ErrorBoundary>
      </main>
      <ClaudeResume />
      <Toasts />
      <ConfirmHost />
      {!page && <TabBar tab={tab} nav={nav} onAdd={() => setPlus(true)} />}
      {add && <AddSheet {...add} onClose={() => setAdd(null)} />}
      {plus && <PlusSheet nav={nav} onClose={() => setPlus(false)} />}
    </div>
  );
}

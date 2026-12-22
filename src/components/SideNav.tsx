import { TABS, type Nav, type Tab } from '../App';
import { SyncLine } from './SyncLine';

/** The laptop's menu, when the window is wide enough: the same four tabs, settings, and whether it's synced. */
export function SideNav({ tab, settings, nav }: { tab?: Tab; settings: boolean; nav: Nav }) {
  const item = (label: string, active: boolean, on: () => void) => (
    <button key={label} onClick={on} aria-current={active ? 'page' : undefined} className={`label relative flex min-h-13 w-full items-center px-6 text-left text-[13.5px] ${active ? 'text-ink' : 'text-ink-soft'}`}>
      {active && <span className="absolute inset-y-2.5 left-0 w-[5px] bg-accent" aria-hidden />}
      {label}
    </button>
  );
  return (
    <nav className="fixed inset-y-0 left-0 z-30 hidden w-(--side) flex-col border-r-2 border-ink bg-bg py-6 wide:flex">
      <p className="px-6 pb-5 text-[26px] leading-none font-semibold tracking-[-0.035em]">Rack</p>
      {TABS.map((t) => item(t.label, tab === t.id, () => nav.tab(t.id)))}
      <div className="mt-3 border-t border-rule pt-3">{item('Settings', settings, () => nav.open('settings'))}</div>
      <SyncLine className="mt-auto px-6" />
    </nav>
  );
}

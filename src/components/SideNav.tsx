import { Plus, Settings, type LucideIcon } from 'lucide-react';
import { TABS, type Nav, type Tab } from '../App';
import { SyncLine } from './SyncLine';

/** The laptop's menu, when the window is wide enough: the same four tabs and +, settings, and whether it's synced. */
export function SideNav({ tab, settings, nav, onAdd }: { tab?: Tab; settings: boolean; nav: Nav; onAdd: () => void }) {
  const item = (label: string, Icon: LucideIcon, active: boolean, on: () => void) => (
    <button
      key={label}
      onClick={on}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-13 w-full items-center gap-3 rounded-full px-[18px] text-left text-[16px] font-bold tracking-[-0.01em] ${active ? 'bg-hero text-on-hero' : ''}`}
    >
      <Icon size={21} strokeWidth={2} aria-hidden />
      {label}
    </button>
  );
  return (
    <nav className="fixed inset-y-0 left-0 z-30 hidden w-(--side) flex-col gap-1 bg-card px-3.5 py-6 wide:flex">
      <p className="px-[18px] pb-5 text-[26px] leading-none font-bold tracking-[-0.035em]">Rack</p>
      {TABS.map((t) => item(t.label, t.icon, tab === t.id, () => nav.tab(t.id)))}
      <button onClick={onAdd} className="mt-3 flex min-h-13 w-full items-center gap-3 rounded-full bg-fill px-[18px] text-left text-[16px] font-bold tracking-[-0.01em]">
        <Plus size={21} strokeWidth={2.4} aria-hidden />
        Add
      </button>
      <div className="mt-3">{item('Settings', Settings, settings, () => nav.open('settings'))}</div>
      <SyncLine className="mt-auto px-[18px]" />
    </nav>
  );
}

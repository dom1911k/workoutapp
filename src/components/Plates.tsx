import type { PlatePair } from '../engine/types';

/**
 * One sleeve of the bar from the collar outwards, drawn in the colours of my own plates (§10.6).
 * Plates that go on for this set have an apricot mark under them, so the change is visible
 * without reading.
 */
const SIZE: Record<string, { h: number; w: number }> = {
  '25': { h: 74, w: 19 },
  '20': { h: 74, w: 18 },
  '15': { h: 74, w: 17 },
  '10': { h: 70, w: 14 },
  '5': { h: 58, w: 14 },
  '2.5': { h: 46, w: 12 },
  '1.25': { h: 34, w: 10 },
};
const sizeOf = (kg: number) => SIZE[String(kg)] ?? (kg >= 10 ? { h: 70, w: 14 } : kg >= 5 ? { h: 58, w: 14 } : kg >= 2 ? { h: 46, w: 12 } : { h: 34, w: 10 });
const MID = 40;

export function Sleeve({ plates, added = [], colors, className = '' }: { plates: number[]; added?: boolean[]; colors: PlatePair[]; className?: string }) {
  const color = (kg: number) => colors.find((p) => p.kg === kg)?.color ?? '#888';
  let x = 54;
  const parts = plates.map((kg, i) => {
    const s = sizeOf(kg);
    const mid = x + s.w / 2;
    const el = (
      <g key={i}>
        <rect x={x} y={MID - s.h / 2} width={s.w} height={s.h} rx={4.5} fill={color(kg)} stroke="#9fb6aa" />
        {added[i] && <path d={`M${mid - 6} 87l6 -7l6 7Z`} fill="var(--color-accent)" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />}
      </g>
    );
    x += s.w + 4;
    return el;
  });
  const width = Math.max(150, x + 6);
  // Without marks the space under the bar isn't needed; an empty bar is lower still.
  const height = !plates.length ? 60 : added.some(Boolean) ? 92 : 80;
  const y = plates.length ? 0 : 10;
  return (
    <svg className={`shrink-0 ${className}`} width={width} height={height} viewBox={`0 ${y} ${width} ${height}`} role="img" aria-label={plates.length ? `Plates on each side: ${plates.join(', ')} kg` : 'Empty bar'}>
      <rect x={0} y={MID - 3.5} width={44} height={7} rx={3.5} fill="#7c998b" />
      <rect x={52} y={MID - 6.5} width={width - 54} height={13} rx={6.5} fill="#7c998b" />
      <rect x={40} y={MID - 14} width={11} height={28} rx={4} fill="#dde8e0" />
      {parts}
    </svg>
  );
}

const sum = (p: number[]) => p.reduce((a, b) => a + b, 0);
/** "2.5, 1.25 and 5" */
const words = (p: number[]) => (p.length > 1 ? `${p.slice(0, -1).join(', ')} and ${p[p.length - 1]}` : String(p[0]));

/** What to change on each side, in words: "Add 2.5 kg, on each side". */
export function PlateChangeText({ off, on, empty }: { off: number[]; on: number[]; empty?: boolean }) {
  const [title, sub] =
    !off.length && !on.length
      ? empty
        ? ['Empty bar', 'no plates needed']
        : ['Same plates', 'nothing to change']
      : off.length && on.length
        ? [`Take off ${words(off)}, add ${words(on)} kg`, 'on each side']
        : off.length
          ? [`Take off ${sum(off)} kg`, off.length > 1 ? `${words(off)} each side` : 'on each side']
          : [`Add ${sum(on)} kg`, on.length > 1 ? `${words(on)} each side` : 'on each side'];
  return (
    <div className="min-w-0 flex-1">
      <div className="text-[19px] leading-[1.3] font-bold tracking-[-0.015em]">{title}</div>
      <div className="text-[15px] leading-snug text-soft">{sub}</div>
    </div>
  );
}

/** A small swatch of a band's colour, with its name next to it in the text. */
export const BandSwatch = ({ color, className = 'h-3.5 w-3.5' }: { color: string; className?: string }) => (
  <i className={`inline-block rounded-full align-[-1px] shadow-[inset_0_0_0_1px_#9fb6aa] ${className}`} style={{ background: color }} aria-hidden />
);

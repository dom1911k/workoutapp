import { layoffDays, easySteps, LAYOFFS, layoffNow, weeksWords, type Layoff } from '../engine/easy';

/** "3 easy weeks, then the Cut." */
export function layoffResult(l: Layoff): string {
  const n = easySteps(layoffDays(l)).length;
  return n ? `${weeksWords(n)}, then the Cut.` : 'No easy weeks, the Cut starts right away.';
}

/** §4 step 3 and §11.2 "When did you last train regularly?" and what follows from it (§5.4). */
export function LayoffChoice({ value, onChange }: { value: Layoff | undefined; onChange: (l: Layoff) => void }) {
  const now = value && layoffNow(value);
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="When did you last train regularly?">
        {LAYOFFS.map((l) => (
          <button
            key={l.value}
            role="radio"
            aria-checked={now === l.value}
            onClick={() => onChange(l.value)}
            className={`min-h-13 rounded-[28px] px-3 py-1 text-[16px] leading-tight font-bold ${now === l.value ? 'bg-pick text-on-pick' : 'bg-fill active:brightness-95'}`}
          >
            {l.label}
          </button>
        ))}
      </div>
      {now && <p className="text-[17px] leading-snug font-bold">{layoffResult(now)}</p>}
    </div>
  );
}

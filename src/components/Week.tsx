/**
 * §5.1, §10.1: the week's sessions as dots that fill up. 4, more if I do more. Monday resets. On
 * Today and Train it's a button that opens the phase: what it is, the plan, a pause (§2, §6.7).
 */
export function WeekDots({ filled, total, onClick }: { filled: number; total: number; onClick?: () => void }) {
  const dots = Array.from({ length: total }, (_, i) => (
    <i key={i} className={`box-border h-[13px] w-[13px] rounded-full border-[2.5px] border-ink ${i < filled ? 'bg-ink' : ''}`} />
  ));
  const cls = 'flex h-12 shrink-0 items-center gap-1.5 rounded-full bg-fill px-[15px]';
  const label = `${filled} of ${total} workouts this week`;
  if (!onClick)
    return (
      <span className={cls} role="img" aria-label={label}>
        {dots}
      </span>
    );
  return (
    <button className={`${cls} active:brightness-95`} onClick={onClick} aria-label={`${label}. Phase and plan`}>
      {dots}
    </button>
  );
}

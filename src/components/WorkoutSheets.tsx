import { useState, type ReactNode } from 'react';
import { ArrowRight, Flag, ListPlus, Plus, SkipForward, Undo2, type LucideIcon } from 'lucide-react';
import { useLiveQuery } from '../lib/live';
import { AREA_JOINTS, AREAS, painAction, painAdvice, RED_FLAG_TEXT, repeatedArea, type Area, type PainReport } from '../engine/pain';
import { swapOptions } from '../engine/programme';
import { PATTERN_NAMES } from '../engine/library';
import { canDo, heaviestDumbbell, tooLight } from '../engine/gym';
import type { Exercise, Joint, Pref, Size, Slot } from '../engine/types';
import { db, getMeta, newId, setMeta } from '../lib/db';
import { addExercise, addSet, doNext, easyOff, minutesOf, paceNow, startTestAt, swapItem, updateItem, visibleItems, isDone, order, type PlanItem, type SessionRow, type SetRow } from '../lib/session';
import { chooseForGood, exerciseById, fillContext, saveSetupNote, setNoRecord, setPref, setSlow, setupNote, type PainStop } from '../lib/training';
import { fmtKg } from '../lib/num';
import { NumberField, Seg, TextField } from './inputs';
import { GreenPill } from './Green';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Box, Button, Choice, List, Tick } from './ui';

/** The slot an item fills, or one made from its movement in a free session. */
const slotOf = (item: PlanItem, e?: Exercise): Slot => item.slot ?? { key: '', label: e ? PATTERN_NAMES[e.pattern] : '', patterns: e ? [e.pattern] : [], role: item.role };

/** §5.6 the pain button: area, 0–10, sharp or dull. */
export function PainSheet({ session, item, onClose, onSwap, onFinish }: { session: SessionRow; item: PlanItem; onClose: () => void; onSwap: (avoid: Joint[]) => void; onFinish: () => void }) {
  const [p, setP] = useState<Partial<PainReport>>({ sharp: false, numb: false });
  const [result, setResult] = useState<null | { text: string; action: ReturnType<typeof painAction>; repeat: boolean }>(null);
  const [red, setRed] = useState(false);
  const ready = p.area !== undefined && p.level !== undefined;

  const save = async () => {
    const report = p as PainReport;
    const action = painAction(report);
    const e = await exerciseById(item.exerciseId);
    const logs = (await db.painLogs.toArray()) as unknown as { day: string; area: Area; level: number }[];
    await db.painLogs.put({ id: newId(), day: session.day, at: Date.now(), sessionId: session.id, exerciseId: item.exerciseId, pattern: e?.pattern, ...report, action } as never);
    const repeat = repeatedArea([...logs, { day: session.day, area: report.area, level: report.level }], report.area, session.day);
    if (action === 'note') {
      toast(repeat ? 'Noted. Third time in three weeks here: worth seeing a doctor or physio.' : 'Noted. Carry on if it stays like this.', 4000);
      if (!repeat) return onClose();
    }
    if (action !== 'note') {
      // Stop this exercise; for "stop", every exercise of the same movement today too.
      let s = session;
      for (const i of session.items) {
        const same = i.key === item.key || (action === 'stop' && (await exerciseById(i.exerciseId))?.pattern === e?.pattern);
        if (same) s = await updateItem(s, i.key, { ended: true, pain: true });
      }
      if (action === 'stop') {
        const stops = await getMeta<PainStop[]>('painStops', []);
        await setMeta('painStops', [...stops.filter((x) => x.exerciseId !== item.exerciseId), { exerciseId: item.exerciseId, area: report.area, day: session.day }]);
      }
    }
    setResult({ text: painAdvice(action), action, repeat });
  };

  if (red)
    return (
      <Sheet title="Stop now" onClose={onClose}>
        <Box warn>
          {RED_FLAG_TEXT}
        </Box>
        <Button big  className="w-full" onClick={onFinish}>
          End the workout
        </Button>
      </Sheet>
    );

  if (result)
    return (
      <Sheet title={result.action === 'stop' ? 'Stop this movement' : result.action === 'swap' ? 'Stop this exercise' : 'Noted'} onClose={onClose}>
        <p className="text-[17px] leading-snug">{result.text}</p>
        {result.repeat && <Box warn>The same area three times in three weeks. Worth seeing a doctor or physio; the app keeps offering exercises that spare it.</Box>}
        <div className="flex gap-2">
          {result.action === 'swap' && (
            <Button className="flex-1" onClick={() => onSwap(AREA_JOINTS[p.area!])}>
              See alternatives
            </Button>
          )}
          <Button kind={result.action === 'swap' ? 'fill' : 'primary'} className="flex-1" onClick={onClose}>
            {result.action === 'swap' ? 'Not now' : 'Got it'}
          </Button>
        </div>
      </Sheet>
    );

  return (
    <Sheet title="Something hurts" onClose={onClose}>
      <div className="space-y-2">
        <div className="label">Where</div>
        <div className="grid grid-cols-2 gap-2">
          {AREAS.map((a) => (
            <Choice key={a.id} on={p.area === a.id} onClick={() => setP({ ...p, area: a.id })}>
              {a.name}
            </Choice>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="label">How much, 0–10</div>
        <div className="grid grid-cols-6 gap-1.5">
          {Array.from({ length: 11 }, (_, n) => (
            <Choice key={n} className="!px-0 !text-[18px] !font-bold" on={p.level === n} onClick={() => setP({ ...p, level: n })}>
              {n}
            </Choice>
          ))}
        </div>
      </div>
      <Seg
        options={[
          { value: 0, label: 'Dull' },
          { value: 1, label: 'Sharp' },
        ]}
        value={p.sharp ? 1 : 0}
        onChange={(v) => setP({ ...p, sharp: !!v })}
      />
      <button aria-pressed={p.numb} onClick={() => setP({ ...p, numb: !p.numb })} className="flex min-h-14 w-full items-center gap-3 px-1 text-left text-[16px] font-semibold">
        <Tick on={!!p.numb} />
        Numbness or tingling
      </button>
      <Button big  className="w-full" disabled={!ready} onClick={() => void save()}>
        Save
      </Button>
      <button onClick={() => setRed(true)} className="min-h-14 w-full rounded-[28px] bg-fill px-[18px] text-left text-[16px] leading-tight font-semibold text-danger active:brightness-90">
        Chest pain, fainting or unusual breathlessness
      </button>
    </Sheet>
  );
}

/** §5.2 swap: only sensible alternatives for the slot, for today or for good. */
export function SwapSheet({ session, item, avoid = [], onClose }: { session: SessionRow; item: PlanItem; avoid?: Joint[]; onClose: () => void }) {
  const options = useLiveQuery(async () => {
    const e = await exerciseById(item.exerciseId);
    const ctx = await fillContext();
    const used = new Set(session.items.filter((i) => !i.skipped && !i.ended).map((i) => i.exerciseId));
    return swapOptions(slotOf(item, e), item.exerciseId, ctx, avoid)
      .filter((x) => !used.has(x.id))
      .slice(0, 8)
      .map((x) => ({ ...x, light: tooLight(ctx.gym, x) ? `light with ${fmtKg(heaviestDumbbell(ctx.gym))} kg` : undefined }));
  }, [item.key]);
  const swap = async (id: string, forGood: boolean) => {
    if (forGood && item.slot) await chooseForGood({ [item.slot.key]: id });
    await swapItem(session, item.key, id, !forGood);
    toast(forGood ? 'Swapped, also for next time.' : 'Swapped for today.');
    onClose();
  };
  return (
    <Sheet title={`Instead of ${item.name.toLowerCase()}`} onClose={onClose}>
      {avoid.length > 0 && <p className="text-[15px] text-soft">Only exercises that spare the painful spot.</p>}
      {item.slow && !avoid.length && (
        <Button
          kind="fill"
          className="w-full"
          onClick={async () => {
            await setSlow(item.exerciseId, false);
            const started = (await db.sets.where('sessionId').equals(session.id).toArray()).some((r) => (r as unknown as SetRow).itemKey === item.key);
            if (!started) await swapItem(session, item.key, item.exerciseId, item.once);
            toast(started ? 'At normal speed again from next time.' : 'At normal speed again.');
            onClose();
          }}
        >
          The same, at normal speed again
        </Button>
      )}
      {options && !options.length && <p className="text-[16px]">Nothing else fits here with this gym. Skip it for today instead, under More.</p>}
      {!!options?.length && (
        <List>
          {options.map((e) => (
            <div key={e.id} className="flex items-center gap-2 py-2.5">
              <span className="min-w-0 flex-1 text-[17px] leading-snug font-bold tracking-[-0.012em]">
                {e.name}
                {e.light && <span className="block text-[15px] font-medium tracking-normal text-soft">{e.light}</span>}
              </span>
              <Button kind="fill" className="!px-4" onClick={() => void swap(e.id, false)}>
                Today
              </Button>
              {item.slot && (
                <Button kind="fill" className="!px-4" onClick={() => void swap(e.id, true)}>
                  For good
                </Button>
              )}
            </div>
          ))}
        </List>
      )}
    </Sheet>
  );
}

/** §5.2 my set-up note (always shown) and a note for today. */
export function NoteSheet({ session, item, onClose }: { session: SessionRow; item: PlanItem; onClose: () => void }) {
  const saved = useLiveQuery(() => setupNote(item.exerciseId), [item.exerciseId]);
  const [setup, setSetup] = useState<string | null>(null);
  const [today, setToday] = useState(item.note ?? '');
  return (
    <Sheet title="Note" onClose={onClose}>
      <TextField label="Set-up, shown every time" placeholder="Pins at hole 7, bench on 3, narrow grip" multiline value={setup ?? saved ?? ''} onChange={setSetup} />
      <TextField label="Today only" placeholder="Left shoulder a bit tight" multiline value={today} onChange={setToday} />
      <Button
        className="w-full"
        onClick={async () => {
          if (setup !== null) await saveSetupNote(item.exerciseId, setup);
          await updateItem(session, item.key, { note: today.trim() || undefined });
          onClose();
        }}
      >
        Save
      </Button>
    </Sheet>
  );
}

/** A row of the More sheet: an icon, what it does and, where it helps, what for. */
const Act = ({ icon: Icon, children, sub, onClick }: { icon: LucideIcon; children: ReactNode; sub?: string; onClick: () => void }) => (
  <button onClick={onClick} className="flex min-h-15 w-full items-center gap-3.5 py-2 text-left active:opacity-60">
    <Icon size={22} strokeWidth={2} className="shrink-0" aria-hidden />
    <span className="min-w-0 flex-1 text-[17px] leading-snug font-bold tracking-[-0.012em]">
      {children}
      {sub && <span className="block text-[15px] font-medium tracking-normal text-soft">{sub}</span>}
    </span>
  </button>
);

/** More: one more set, skip, undo, the size, another exercise first, finish. */
export function MenuSheet({ session, sets, item, onClose, onUndo, onFinish, onAdd }: { session: SessionRow; sets: SetRow[]; item?: PlanItem; onClose: () => void; onUndo: () => void; onFinish: () => void; onAdd: () => void }) {
  const later = visibleItems(session, sets).filter((i) => !i.skipped && !i.ended && i.key !== item?.key && order(session, sets).some((x) => x.item.key === i.key && !isDone(sets, x)));
  const pace = useLiveQuery(paceNow, []);
  const skip = async () => {
    const started = sets.some((r) => r.itemKey === item!.key);
    await updateItem(session, item!.key, started ? { ended: true } : { skipped: true });
    toast(`${item!.name} skipped.`, { undo: async () => void updateItem((await db.sessions.get(session.id)) as unknown as SessionRow, item!.key, { ended: false, skipped: false }) });
    onClose();
  };
  return (
    <Sheet title="More" onClose={onClose}>
      <List>
        {item && (
          <Act
            icon={Plus}
            sub={item.name}
            onClick={async () => {
              await addSet(session, item.key);
              toast('One more set added.');
              onClose();
            }}
          >
            One more set
          </Act>
        )}
        {item && (
          <Act icon={SkipForward} sub={sets.some((r) => r.itemKey === item.key) ? 'The sets you did are kept' : undefined} onClick={() => void skip()}>
            Skip this exercise
          </Act>
        )}
        {sets.length > 0 && (
          <Act icon={Undo2} onClick={() => (onUndo(), onClose())}>
            Undo last set
          </Act>
        )}
        <Act icon={ListPlus} onClick={() => (onClose(), onAdd())}>
          Add an exercise
        </Act>
        <Act icon={Flag} sub="What you did is saved and counts" onClick={() => (onClose(), onFinish())}>
          Finish
        </Act>
      </List>
      <div className="space-y-2">
        <h3 className="px-1 text-[17px]">Size</h3>
        <Seg<Size>
          options={(['full', 'short', 'minimum'] as Size[]).map((v) => ({ value: v, label: v === 'full' ? 'Full' : v === 'short' ? 'Short' : 'Minimum', sub: pace && `${minutesOf(session, sets, pace, v)} min left` }))}
          value={session.size}
          onChange={async (size) => {
            await db.sessions.put({ ...session, size } as never);
            toast(`${size === 'full' ? 'Full' : size === 'short' ? 'Short' : 'Minimum'}${pace ? `, about ${minutesOf(session, sets, pace, size)} min left` : ''}. What you did is kept.`, 3000);
          }}
        />
      </div>
      {later.length > 0 && (
        <div className="space-y-2">
          <h3 className="px-1 text-[17px]">Do next instead</h3>
          <List>
            {later.map((i) => (
              <Act
                key={i.key}
                icon={ArrowRight}
                onClick={async () => {
                  await doNext(session, i.key);
                  onClose();
                }}
              >
                {i.name}
              </Act>
            ))}
          </List>
        </div>
      )}
    </Sheet>
  );
}

/** §4 a new exercise, asked once, after its last set (30 December 2026). No answer means Fine. Only Like it and Fine are suggested again. */
export function PrefRow({ item, session }: { item: PlanItem; session: SessionRow }) {
  const choose = async (p: Pref) => {
    await setPref(item.exerciseId, p);
    await updateItem(session, item.key, { askPref: false });
    if (p === 'dont' || p === 'cant')
      toast('Rack picks something else next time.', {
        undo: async () => {
          await db.exercisePrefs.delete(item.exerciseId);
          await updateItem((await db.sessions.get(session.id)) as unknown as SessionRow, item.key, { askPref: true });
        },
      });
  };
  return (
    <section className="surface space-y-2.5 px-3 py-3.5">
      <h2 className="px-1.5 text-[16px] leading-snug tracking-[-0.012em]">{item.name}: how do you feel about it?</h2>
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            ['like', 'Like it'],
            ['fine', 'Fine'],
            ['dont', 'Don’t want to'],
            ['cant', 'Can’t now'],
          ] as [Pref, string][]
        ).map(([p, label]) => (
          <button key={p} onClick={() => void choose(p)} className="min-h-14 rounded-[28px] bg-fill px-1.5 text-[15px] leading-tight font-semibold active:brightness-90">
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Free session (§5.1) or one more exercise: anything this gym allows, searchable. */
export function AddExerciseSheet({ session, onClose }: { session: SessionRow; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useLiveQuery(async () => {
    const ctx = await fillContext();
    return ctx.exercises.filter((e) => canDo(ctx.gym, e) && ctx.prefs[e.id] !== 'dont' && ctx.prefs[e.id] !== 'cant');
  }, []);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (list ?? []).filter((e) => words.every((w) => `${e.name} ${PATTERN_NAMES[e.pattern]}`.toLowerCase().includes(w)));
  return (
    <Sheet title="Add an exercise" onClose={onClose}>
      <TextField placeholder="Search: bench, row, band …" value={q} onChange={setQ} />
      {shown.length > 0 ? (
        <List>
          {shown.slice(0, 40).map((e) => (
            <button
              key={e.id}
              onClick={async () => {
                await addExercise(session, e.id, e.main ? 'heavy' : 'accessory');
                onClose();
              }}
              className="flex min-h-14 w-full items-center gap-3 py-2 text-left active:opacity-60"
            >
              <span className="min-w-0 flex-1 text-[17px] leading-snug font-bold tracking-[-0.012em]">{e.name}</span>
              <span className="shrink-0 text-[15px] text-soft">{PATTERN_NAMES[e.pattern].toLowerCase()}</span>
            </button>
          ))}
        </List>
      ) : (
        list && <p className="px-1 text-[16px] text-soft">No exercise like that with this gym.</p>
      )}
    </Sheet>
  );
}

/** §5.3 the first set of a lift nothing is known about, when "What could you lift before?" was skipped. */
export function EasyRow({ item, session }: { item: PlanItem; session: SessionRow }) {
  const [w, setW] = useState<number | undefined>();
  return (
    <section className="surface space-y-2.5 px-3 py-3.5">
      <div className="flex items-center gap-2 pl-1.5">
        <h2 className="min-w-0 flex-1 text-[17px] leading-snug tracking-[-0.012em] text-balance">What would you manage for 8, easily?</h2>
        <GreenPill
          onClick={async () => {
            await setNoRecord(item.exerciseId);
            await updateItem(session, item.key, { askFirst: undefined });
          }}
        >
          I don’t know
        </GreenPill>
      </div>
      <div className="flex gap-1.5">
        <NumberField className="flex-1" unit={item.load === 'barbell' ? 'kg with bar' : 'kg each'} value={w} onChange={setW} />
        <Button kind="fill" className="!px-4" disabled={!w} onClick={() => void startTestAt(session, item, w!)}>
          Start there
        </Button>
      </div>
      {easyOff(session) > 0 && <p className="px-1.5 text-[15px] leading-snug text-soft">It’s an easy week, so the first set is about {Math.round(easyOff(session) * 100)} % lighter than that.</p>}
    </section>
  );
}

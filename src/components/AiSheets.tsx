import { useEffect, useState } from 'react';
import { Camera, ClipboardPaste, Minus, Plus, Send, Sparkles, X } from 'lucide-react';
import { AI_MODEL_NAMES, gramStep, isRequestText, listName, type AiModel, type DayRange } from '../engine/ai';
import { mealNumbers, type AiFailure, type Entry, type Fill, type MealItem, type Proposal, type SavedMeal } from '../engine/food';
import { germanOf, regram } from '../engine/foods';
import { AI_TIMEOUT_S } from '../engine/tuning';
import { laptop } from '../lib/mode';
import { estimateMeal, failureText, useAi } from '../lib/ai';
import { forgetAsk, mealMessage, pastedMeal, readClipboard, rememberAsk, sendToClaude, type Sent } from '../lib/claudeApp';
import { db } from '../lib/db';
import { addEntry, deleteEntry, logSaved, saveEntry, savedMeals } from '../lib/food';
import { askFillInClaude, dropFill, finishFill, getPhoto, pasteFill, photoFirst, photoUrl, roughFill, sendFill, takePhoto } from '../lib/photos';
import { lightTap } from '../lib/haptics';
import { fmtNum, parseNum } from '../lib/num';
import { useLiveQuery } from '../lib/live';
import { FoodFlow, PrepTag } from './FoodFlow';
import { ask as confirm } from './Confirm';
import { numbers, RoughGrid } from './FoodSheets';
import { NumberField, Switch, TextField } from './inputs';
import { Sheet } from './Sheet';
import { toast } from './Toast';
import { Box, Button, List } from './ui';

/**
 * §6.6 the AI helper's screens: the list to check (grams large with − and +), the wait, and
 * "Describe it". Nothing is saved until I tap the button under the list.
 */

/** "Asking Sonnet … 6 s", with a bar that fills over the 20 seconds. */
export function Asking({ model, since }: { model?: AiModel; since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, (now - since) / 1000);
  return (
    <div className="space-y-2 py-2" role="status" aria-live="polite">
      <p className="text-[17px]">
        Asking {model ? AI_MODEL_NAMES[model] : 'the AI'} … <span className="text-soft">{Math.floor(s)} s</span>
      </p>
      <div className="h-3.5 overflow-hidden rounded-full bg-fill" aria-hidden>
        <div className="h-full rounded-full bg-bar transition-[width] duration-200" style={{ width: `${Math.min(100, (s / AI_TIMEOUT_S) * 100)}%` }} />
      </div>
      <p className="text-[15px] text-soft">Usually a few seconds. You can put the phone away; the list waits here.</p>
    </div>
  );
}

/** Grams, large, with − and + (5, 10 or 25 g steps). Tapping the number lets you type it. */
function Grams({ g, onChange, label }: { g: number; onChange: (g: number) => void; label: string }) {
  const [typing, setTyping] = useState(false);
  const btn = 'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-fill active:brightness-95';
  return (
    <div className="flex items-center gap-2">
      <button aria-label={`Less ${label}`} className={btn} onClick={() => (lightTap(), onChange(gramStep(g, -1)))}>
        <Minus size={21} strokeWidth={2} />
      </button>
      {typing ? (
        <input
          autoFocus
          inputMode="numeric"
          defaultValue={String(g)}
          aria-label={`Grams of ${label}`}
          onBlur={(e) => {
            const n = parseNum(e.target.value);
            if (n !== undefined && n > 0) onChange(Math.round(n));
            setTyping(false);
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="w-24 rounded-[18px] bg-fill py-1 text-center text-[28px] font-bold outline-none"
        />
      ) : (
        <button onClick={() => setTyping(true)} aria-label={`${label}: ${g} g. Tap to type`} className="min-h-12 w-24 rounded-[18px] text-center text-[28px] leading-none font-bold tracking-[-0.03em] active:bg-fill">
          {fmtNum(g)}
          <span className="ml-1 text-[15px] font-semibold tracking-normal text-soft">g</span>
        </button>
      )}
      <button aria-label={`More ${label}`} className={btn} onClick={() => (lightTap(), onChange(gramStep(g, 1)))}>
        <Plus size={21} strokeWidth={2} />
      </button>
    </div>
  );
}

/** §6.6 the food whose numbers an AI item uses. The item itself is called what I ate. */
export const NumbersFrom = ({ item }: { item: MealItem }) => (item.from ? <span className="block text-[14px] leading-snug text-soft">Numbers from: {item.from}</span> : null);
/** The one small line below a food in a meal: where the AI helper's numbers come from, or its German name (§6.4). */
export const SmallName = ({ item }: { item: MealItem }) => (item.from ? <NumbersFrom item={item} /> : germanOf(item) ? <span className="block text-[15px] leading-snug font-normal text-soft">{item.de}</span> : null);

/**
 * The list to check (§6.6): each food with its grams, where the numbers come from, and a way to
 * take it out or pick another food. Tapping a food's name opens search to swap it.
 */
export function ProposalList({ items, estimate, onChange }: { items: MealItem[]; estimate: boolean; onChange: (items: MealItem[]) => void }) {
  const [flow, setFlow] = useState<null | { swap?: number }>(null);
  const total = mealNumbers(items);
  const guesses = items.some((i) => i.guess);
  return (
    <div className="space-y-2.5">
      <List>
      {items.map((it, k) => (
        <div key={k} className="space-y-1 py-2.5">
          <div className="flex items-start gap-2">
            <button className="min-h-12 min-w-0 flex-1 text-left active:opacity-60" onClick={() => setFlow({ swap: k })} aria-label={`${it.name}. Tap to pick another food`}>
              <span className="block text-[16px] leading-snug font-bold tracking-[-0.012em]">
                {it.name}
                {/* "Cooked rice" says it already. */}
                {!/\b(cooked|raw|dry|boiled|fried|grilled|baked)\b/i.test(it.name) && <PrepTag prep={it.prep} />}
                {it.guess && <span className="ml-1.5 inline-block rounded-full bg-fill px-2 align-[1px] text-[14px] font-semibold">AI numbers</span>}
              </span>
              <span className="block text-[15px] text-soft">{numbers({ ...it, estimate })}</span>
              <NumbersFrom item={it} />
            </button>
            <button aria-label={`Take out ${it.name}`} className="-mr-3 flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-soft active:bg-fill" onClick={() => onChange(items.filter((_, j) => j !== k))}>
              <X size={21} strokeWidth={2} />
            </button>
          </div>
          {it.grams !== undefined && <Grams g={it.grams} label={it.name} onChange={(g) => onChange(items.map((x, j) => (j === k ? regram(x, g) : x)))} />}
        </div>
      ))}
      {!items.length && <p className="py-2 text-[15px] text-soft">Nothing left in the list.</p>}
      <div className="flex items-center gap-3 py-1.5">
        <span className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">Together: {numbers({ ...total, estimate })}</span>
        <Button kind="fill" className="-mr-1.5 shrink-0" onClick={() => setFlow({})}>
          <Plus size={20} strokeWidth={2.2} aria-hidden /> Add
        </Button>
      </div>
      </List>
      {(guesses || estimate) && (
        <p className="px-1 text-[15px] leading-snug text-soft">
          {estimate ? '“~” marks an estimate: check the grams. ' : ''}
          {guesses ? '“AI numbers”: nothing in your foods or the database fitted, so these are the AI’s own. ' : ''}Tap a food to pick another.
        </p>
      )}
      {flow && (
        <FoodFlow
          start="search"
          target={{
            kind: 'item',
            presetG: flow.swap !== undefined ? items[flow.swap].grams : undefined,
            onItem: (x) => onChange(flow.swap !== undefined ? items.map((y, j) => (j === flow.swap ? x : y)) : [...items, x]),
          }}
          onClose={() => setFlow(null)}
        />
      )}
    </div>
  );
}

/** "This looks like your Korean beef" (§6.6), with the saved meal one tap away. */
export function SavedMealHint({ id, onUse }: { id?: string; onUse: (m: SavedMeal) => void }) {
  const m = useLiveQuery(async () => (id ? (await savedMeals()).find((x) => x.id === id) : undefined), [id]);
  if (!m) return null;
  return (
    <Box className="-mr-2.5 flex items-center gap-3">
      <span className="min-w-0 flex-1 text-[16px] leading-snug font-semibold">This looks like your {m.name}.</span>
      <Button kind="fill" onClick={() => onUse(m)}>
        Use it
      </Button>
    </Box>
  );
}

/** What failed, plainly, and the rough guess right there (§6.6 "without drama"). */
export function Failed({ why, onRetry, onRough }: { why: AiFailure; onRetry?: () => void; onRough?: () => void }) {
  const ai = useAi();
  const retry = onRetry && !['key', 'limit', 'credit'].includes(why);
  return (
    <div className="space-y-3">
      <Box warn>{failureText(why, ai?.backOn)}</Box>
      <div className="flex gap-2">
        {onRough && (
          <Button kind="fill" className="flex-1" onClick={onRough}>
            Rough guess instead
          </Button>
        )}
        {retry && (
          <Button kind="fill" className="flex-1" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}

/** "Ask in the Claude app" (Part B): the way without a key, through my Claude subscription. */
export function ClaudeButton({ main, onClick, big, disabled }: { main: boolean; onClick: () => void; big?: boolean; disabled?: boolean }) {
  return (
    <Button kind={main ? 'primary' : 'fill'} big={big} disabled={disabled} className="w-full" onClick={onClick}>
      <Send size={21} strokeWidth={2} aria-hidden /> {laptop ? 'Copy the request for Claude' : 'Ask in the Claude app'}
    </Button>
  );
}

function sentText(sent?: Sent): string {
  const back = 'Send it, copy Claude’s whole answer, and come back here.';
  if (!sent) return `Waiting for Claude’s answer. In Claude, copy the whole answer, then come back here.`;
  if (sent.app === 'claude') return `The request is in Claude, and on the clipboard in case the message box is empty (long-press it, Paste). ${back}`;
  if (sent.app === 'chooser')
    return sent.installed === false
      ? `The Claude app isn’t on this phone, so Android asked where to send it. The request is on the clipboard: paste it into Claude wherever you use it. ${back}`
      : `The request is on the clipboard: in Claude, long-press the message box and Paste. ${back}`;
  return `The request is on the clipboard: paste it into a chat on claude.ai. ${back}`;
}

/**
 * Part B: waiting for Claude's answer. The big button reads the clipboard; if Rack can't, a box
 * to paste into by hand. Something that isn't Claude's answer says so, with the rough guess
 * right there. Waits as long as it takes: the request is remembered if Android closes Rack.
 */
export function ClaudeWait({ sent, onPaste, onAgain, onRough, roughLabel = 'Rough guess instead' }: { sent?: Sent; onPaste: (text: string) => Promise<boolean>; onAgain: () => void; onRough?: () => void; roughLabel?: string }) {
  const [bad, setBad] = useState<null | 'answer' | 'request'>(null);
  const [manual, setManual] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const use = async (text: string) => {
    if (isRequestText(text)) return setBad('request');
    setBusy(true);
    const ok = await onPaste(text);
    setBusy(false);
    if (ok) lightTap();
    else setBad('answer');
  };
  const paste = async () => {
    const text = await readClipboard();
    // Nothing on the clipboard Rack may read: paste by hand into the box.
    if (!text?.trim()) return setManual((m) => m ?? '');
    await use(text);
  };
  return (
    <div className="space-y-3">
      <p className="text-[16px] leading-snug">{sentText(sent)}</p>
      {bad === 'answer' && <Box warn>That doesn’t look like Claude’s answer. Copy the whole reply and paste again.</Box>}
      {bad === 'request' && <Box warn>That’s still the request. In Claude, copy the answer, then paste again.</Box>}
      <Button big className="w-full" disabled={busy} onClick={() => void paste()}>
        <ClipboardPaste size={21} strokeWidth={2} aria-hidden /> Paste Claude’s answer
      </Button>
      {manual !== null && (
        <div className="space-y-2">
          <p className="text-[15px] leading-snug text-soft">Rack couldn’t read the clipboard. {laptop ? 'Click the box and press Ctrl+V.' : 'Long-press the box and Paste.'}</p>
          <TextField multiline label="Claude’s answer" value={manual} onChange={setManual} />
          <Button kind="fill" className="w-full" disabled={!manual.trim() || busy} onClick={() => void use(manual)}>
            Use this
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        {onRough && (
          <Button kind="fill" className="flex-1" onClick={onRough}>
            {roughLabel}
          </Button>
        )}
        <Button kind="quiet" className="flex-1" onClick={onAgain}>
          {laptop ? 'Copy again' : 'Send again'}
        </Button>
      </div>
    </div>
  );
}

const DRAFT = 'rack.describeDraft';
const EXAMPLE = '200 g cooked rice, 150 g salmon, 10 g butter, some cucumber';

type DescribeStep = { s: 'write' } | { s: 'asking'; since: number } | { s: 'failed'; why: AiFailure } | { s: 'claude'; sent?: Sent } | { s: 'check'; p: Proposal };

/**
 * §6.6 "Describe it": what I ate in my own words becomes a list to check. Into the diary
 * (`log`) or into the meal builder (`items`), where it's the quickest way to a saved meal.
 */
export function DescribeSheet(
  props: { onClose: () => void; waiting?: boolean } & (
    | { mode: 'log'; day: string; meal: string; mealName: string; planned?: boolean; onRough: () => void; onMeal: (m: SavedMeal) => void; onDone: () => void }
    | { mode: 'items'; onItems: (items: MealItem[]) => void }
  ),
) {
  const ai = useAi();
  const [text, setText] = useState(() => localStorage.getItem(DRAFT) ?? '');
  // Opened again after Android closed Rack while the request was in the Claude app.
  const [step, setStep] = useState<DescribeStep>(props.waiting ? { s: 'claude' } : { s: 'write' });
  const [items, setItems] = useState<MealItem[]>([]);
  const [name, setName] = useState('');
  const write = (t: string) => {
    setText(t);
    if (t.trim()) localStorage.setItem(DRAFT, t);
    else localStorage.removeItem(DRAFT);
  };
  const go = async () => {
    setStep({ s: 'asking', since: Date.now() });
    const r = await estimateMeal({ text });
    if (!r.ok) return setStep({ s: 'failed', why: r.why });
    show(r.proposal);
  };
  const show = (p: Proposal) => {
    setItems(p.items);
    setName(p.name ?? listName(p.items));
    setStep({ s: 'check', p });
  };
  const askClaude = async () => {
    const sent = await sendToClaude(await mealMessage({ text }));
    if (props.mode === 'log') rememberAsk({ kind: 'describe', at: Date.now(), day: props.day, meal: props.meal, planned: props.planned });
    setStep({ s: 'claude', sent });
  };
  const pasted = async (answer: string) => {
    const p = await pastedMeal(answer, false);
    if (!p) return false;
    forgetAsk();
    show(p);
    return true;
  };
  const close = () => (forgetAsk(), props.onClose());
  const finish = async () => {
    forgetAsk();
    localStorage.removeItem(DRAFT);
    if (step.s !== 'check') return;
    if (props.mode === 'items') {
      props.onItems(items);
      return props.onClose();
    }
    const n = mealNumbers(items);
    const e = await addEntry({ day: props.day, meal: props.meal, kind: 'food', name: name.trim() || listName(items), items, ...n, ...(step.p.estimate ? { estimate: true } : {}), source: 'ai', ...(props.planned ? { planned: true } : {}) });
    lightTap();
    toast(`${props.planned ? 'Planned' : 'Logged'}: ${numbers({ ...n, estimate: step.p.estimate })}.`, { undo: () => void deleteEntry(e.id) });
    props.onDone();
  };
  const rough = props.mode === 'log' ? () => (forgetAsk(), props.onRough()) : undefined;
  const title = props.mode === 'log' ? `Describe ${props.mealName.toLowerCase()}` : 'Describe it';

  return (
    <Sheet title={title} onClose={close}>
      {step.s === 'write' && (
        <div className="space-y-3">
          <TextField multiline label="What did you eat?" placeholder={EXAMPLE} value={text} onChange={write} />
          <p className="text-[15px] leading-snug text-soft">Grams where you know them, words where you don’t. You check the list before anything is saved.</p>
          {ai?.ready && (
            <Button className="w-full" disabled={!text.trim()} onClick={() => void go()}>
              <Sparkles size={21} strokeWidth={2} aria-hidden /> Make the list
            </Button>
          )}
          <ClaudeButton main={!ai?.ready} disabled={!text.trim()} onClick={() => void askClaude()} />
          {ai?.paused && <p className="text-[15px] leading-snug text-soft">{failureText('limit', ai.backOn)} Asking in the Claude app still works.</p>}
        </div>
      )}
      {step.s === 'claude' && <ClaudeWait sent={step.sent} onPaste={pasted} onAgain={() => void askClaude()} onRough={rough} />}
      {step.s === 'asking' && (
        <>
          <Asking model={ai?.model} since={step.since} />
          {rough && (
            <Button kind="quiet" className="w-full" onClick={rough}>
              Rough guess instead
            </Button>
          )}
        </>
      )}
      {step.s === 'failed' && <Failed why={step.why} onRetry={() => void go()} onRough={rough} />}
      {step.s === 'check' && (
        <div className="space-y-3">
          {props.mode === 'log' && <SavedMealHint id={step.p.savedMealId} onUse={(m) => (localStorage.removeItem(DRAFT), props.onMeal(m))} />}
          <ProposalList items={items} estimate={step.p.estimate} onChange={setItems} />
          {props.mode === 'log' && <TextField label="Name in the diary" value={name} onChange={setName} />}
          <div className="flex gap-2">
            <Button kind="fill" onClick={() => setStep({ s: 'write' })}>
              Change text
            </Button>
            <Button className="flex-1" disabled={!items.length} onClick={() => void finish()}>
              {props.mode === 'items' ? 'Add to the meal' : props.planned ? 'Plan it' : 'Log it'}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Where a photo entry is: "photo, to fill in", "estimating …", "list ready to check". */
export function fillWord(f: Fill): string {
  if (f.state === 'waiting' && f.asked) return 'waiting for Claude’s answer';
  return { waiting: 'photo', sending: 'estimating …', ready: 'list ready to check', failed: 'no estimate yet' }[f.state];
}

/** A photo from the photos table, or a line saying it isn't on this phone (after a restore). */
export function PhotoView({ id, small }: { id?: string; small?: boolean }) {
  const p = useLiveQuery(async () => (await getPhoto(id)) ?? null, [id]);
  if (p === undefined) return <div className={`skeleton rounded-[24px] bg-fill ${small ? 'h-28' : 'h-48'}`} aria-hidden />;
  if (!p) return <p className="text-[15px] text-soft">{laptop ? 'The photo is on your phone, not here.' : 'The photo isn’t on this phone (photos aren’t in backups).'}</p>;
  return <img src={photoUrl(p)} alt="The meal photo" className={`w-full rounded-[24px] object-cover ${small ? 'max-h-36' : 'max-h-64'}`} />;
}

/**
 * §6.6 a photographed meal: the two optional hints, the estimate, and the list to check. The
 * request runs on its own (sendFill), so this sheet can be closed while it runs; the answer
 * waits on the entry. Without a key, the Claude app (Part B) or the rough guess fills it in.
 */
export function FillSheet({ id, mealName, onClose }: { id: string; mealName: string; onClose: () => void }) {
  const e = useLiveQuery(async () => ((await db.foodLog.get(id)) as unknown as Entry | undefined) ?? null, [id]);
  const ai = useAi();
  const [plateG, setPlateG] = useState<number>();
  const [note, setNote] = useState('');
  const [items, setItems] = useState<MealItem[] | null>(null);
  const [name, setName] = useState<string>();
  const [keep, setKeep] = useState(false);
  const [rough, setRough] = useState(false);
  const [sent, setSent] = useState<Sent>();
  const close = () => (forgetAsk(), onClose());
  if (e === undefined || !ai) return null;
  if (!e?.fill) {
    // Filled in or deleted (from here or elsewhere).
    return null;
  }
  const fill = e.fill;
  const list = items ?? fill.proposal?.items ?? [];
  // §11.1 photos stay on the phone, so an estimate starts there.
  const elsewhere = laptop && (fill.state === 'waiting' || fill.state === 'failed');
  const send = () => void sendFill(e.id, { plateG: plateG ?? fill.plateG, note: note || fill.note });
  const askClaude = async () => setSent(await askFillInClaude(e.id, mealName, { plateG: plateG ?? fill.plateG, note: note || fill.note }));
  const closeWith = (text: string, undo?: () => void) => {
    lightTap();
    toast(text, undo ? { undo } : undefined);
    close();
  };
  const roughGrid = (
    <div className="space-y-2.5">
      <p className="text-[15px] text-soft">How big was the plate, and how much protein?</p>
      <RoughGrid
        onPick={async (size, protein) => {
          const before = e;
          const done = await roughFill(e, size, protein, keep);
          closeWith(`~${done.kcal} kcal logged.`, keep || !before.fill?.photoId ? () => void saveEntry(before) : undefined);
        }}
      />
    </div>
  );

  return (
    <Sheet title={`${mealName}, to fill in`} onClose={close}>
      <PhotoView id={fill.photoId} small={fill.state === 'ready'} />
      {elsewhere && (
        <>
          <p className="text-[16px] leading-snug">Fill it in on the phone, or make a rough guess here.</p>
          {roughGrid}
        </>
      )}
      {!elsewhere && fill.state === 'waiting' && fill.asked && (
        <>
          <ClaudeWait sent={sent} onPaste={(t) => pasteFill(e.id, t)} onAgain={() => void askClaude()} onRough={() => setRough(true)} />
          {rough && roughGrid}
        </>
      )}
      {!elsewhere && fill.state === 'waiting' && !fill.asked && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <NumberField stack className="w-36" label="Plate weight" unit="g" decimal={false} placeholder="optional" value={plateG ?? fill.plateG} onChange={setPlateG} />
            <div className="min-w-0 flex-1">
              <TextField label="Note" placeholder="optional: fried, half eaten…" value={note} onChange={setNote} />
            </div>
          </div>
          {ai.ready && (
            <Button className="w-full" onClick={send}>
              <Sparkles size={21} strokeWidth={2} aria-hidden /> Estimate
            </Button>
          )}
          <ClaudeButton main={!ai.ready} onClick={() => void askClaude()} />
          {ai.paused && <p className="text-[15px] leading-snug text-soft">{failureText('limit', ai.backOn)} Asking in the Claude app still works.</p>}
          {rough ? roughGrid : (
            <Button kind="quiet" className="w-full" onClick={() => setRough(true)}>
              Rough guess instead
            </Button>
          )}
        </div>
      )}
      {fill.state === 'sending' && (
        <>
          <Asking model={ai.model} since={fill.sentAt ?? Date.now()} />
          {rough ? roughGrid : (
            <Button kind="quiet" className="w-full" onClick={() => setRough(true)}>
              Rough guess instead
            </Button>
          )}
        </>
      )}
      {!elsewhere && fill.state === 'failed' && (
        <>
          <Failed why={fill.failed ?? 'error'} onRetry={ai.ready ? send : undefined} />
          <ClaudeButton main={false} onClick={() => void askClaude()} />
          {roughGrid}
        </>
      )}
      {fill.state === 'ready' && fill.proposal && (
        <div className="space-y-3">
          <SavedMealHint
            id={fill.proposal.savedMealId}
            onUse={async (m) => {
              if (m.pot) return toast('A pot: log your share from the + sheet, then delete this photo entry.', 4000);
              await logSaved(m, e.meal, e.day);
              await dropFill(e);
              closeWith(`${m.name} logged.`);
            }}
          />
          <ProposalList items={list} estimate onChange={setItems} />
          <TextField label="Name in the diary" value={name ?? fill.proposal.name ?? listName(list)} onChange={setName} />
          <button role="switch" aria-checked={keep} onClick={() => setKeep(!keep)} className="flex min-h-12 w-full items-center gap-3 px-1 text-left">
            <span className="flex-1 text-[16px] font-semibold">Keep the photo in my diary</span>
            <Switch on={keep} />
          </button>
          <Button className="w-full" big disabled={!list.length} onClick={async () => {
            const done = await finishFill(e, { items: list, name: name ?? fill.proposal?.name, keepPhoto: keep });
            closeWith(`Logged: ${numbers(done)}.`);
          }}>
            Log it
          </Button>
        </div>
      )}
      <Button
        kind="quiet"
        className="w-full"
        onClick={async () => {
          if (!(await confirm({ title: 'Delete this photo entry?', text: 'The photo is deleted with it.', action: 'Delete', danger: true }))) return;
          await dropFill(e);
          closeWith('Deleted.');
        }}
      >
        Delete photo entry
      </Button>
    </Sheet>
  );
}

/** A photo entry on Today: what state it's in, and the button to fill it in or check the list. */
export function FillCardBody({ e, first, onOpen }: { e: Entry; first: boolean; onOpen: () => void }) {
  const ready = e.fill?.state === 'ready';
  return (
    <div className="space-y-2">
      <p className="text-[16px] leading-snug">
        {ready ? 'The list from your photo is ready to check.' : e.fill?.state === 'sending' ? 'Estimating from your photo …' : e.fill?.asked ? 'Sent to the Claude app, waiting for its answer.' : 'A photo, not filled in yet.'}
      </p>
      <Button kind={first ? 'primary' : 'fill'} className="w-full" onClick={onOpen}>
        {ready ? 'Check the list' : 'Fill in'}
      </Button>
    </div>
  );
}

/**
 * §6.7 vacation with camera: a photo per meal, or just "Ate". Without a key the photo still goes
 * into the diary and can be filled in later.
 */
export function CameraBody({ day, meal, name, first, onFill }: { day: string; meal: string; name: string; first: boolean; onFill: (id: string) => void }) {
  const photo = async () => {
    let p;
    try {
      p = await takePhoto();
    } catch (x) {
      return toast((x as Error).message, 4000);
    }
    if (!p) return;
    const e = await photoFirst(day, meal, name, p);
    lightTap();
    onFill(e.id);
  };
  const ate = async () => {
    lightTap();
    const e = await addEntry({ day, meal, kind: 'food', name: 'Ate' });
    toast(`${name}: noted.`, { undo: () => void deleteEntry(e.id) });
  };
  return (
    <div className="flex gap-2">
      {!laptop && (
        <Button kind={first ? 'primary' : 'fill'} className="flex-[2]" onClick={() => void photo()}>
          <Camera size={21} strokeWidth={2} aria-hidden /> Photo
        </Button>
      )}
      <Button kind="fill" className="flex-1" onClick={() => void ate()}>
        Ate
      </Button>
    </div>
  );
}

/** §6.7 "rough calories and protein, shown as a range per day. No target and no judgement." */
export function RangeBody({ r }: { r: DayRange }) {
  return (
    <div className="space-y-1">
      <p className="text-[23px] leading-tight font-bold tracking-[-0.028em]">
        {fmtNum(r.kcal[0])}–{fmtNum(r.kcal[1])} kcal
      </p>
      <p className="text-[16px]">
        {r.protein[0]}–{r.protein[1]} g protein
      </p>
      <p className="text-[15px] leading-snug text-soft">
        Roughly, from {r.with} {r.with === 1 ? 'meal' : 'meals'}
        {r.without ? `; ${r.without} without numbers` : ''}.
      </p>
    </div>
  );
}

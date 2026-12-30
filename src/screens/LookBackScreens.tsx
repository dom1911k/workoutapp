import { useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import type { Nav } from '../App';
import { NumberField, Seg, TextField } from '../components/inputs';
import { LineChart } from '../components/LineChart';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { Button, Screen, Section, Skeleton } from '../components/ui';
import { wayBack, wayBackLine } from '../engine/lookback';
import { storyLine, storyTitle } from '../engine/phaseStory';
import { bests, type Best } from '../engine/records';
import { MEASURE } from '../engine/tuning';
import { laptop } from '../lib/mode';
import { dayKey } from '../lib/day';
import { useLiveQuery } from '../lib/live';
import {
  allNotes,
  deleteMeasure,
  deleteNote,
  hasWords,
  measureDue,
  measures,
  NOTE_FIELDS,
  saveBodyPhoto,
  saveNote,
  saveWaist,
  type Measure,
  type WorkedNote,
} from '../lib/lookback';
import { fmtKg, fmtWeight } from '../lib/num';
import { getPhoto, photoUrl, takePhoto } from '../lib/photos';
import { allExercises, historyFor, pastRecords } from '../lib/training';
import { StoryNumbers } from './StoryScreen';

/**
 * §9 My best times: what I've already achieved, like opening an old training log. And §7 the
 * optional measurements: waist every 2 weeks, front and side photos once a month.
 */

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const SHORT_Y = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "4 Jan", or "4 Jan 2026" for another year. */
export const dayShort = (d: string, today = dayKey()) => (d.slice(0, 4) === today.slice(0, 4) ? SHORT : SHORT_Y).format(new Date(`${d}T12:00`));

/** "next in 5 days", "next tomorrow", "due now". */
export const dueWords = (days: number) => (days > 1 ? `next in ${days} days` : days === 1 ? 'next tomorrow' : 'due now');

function usePhoto(id?: string) {
  return useLiveQuery(async () => (id ? ((await getPhoto(id)) ?? null) : null), [id]);
}

/** A photo kept in Rack. */
export function PhotoImg({ id, alt, className = '' }: { id?: string; alt: string; className?: string }) {
  const p = usePhoto(id);
  if (!p) return <div className={`overflow-hidden bg-fill ${className}`}>{p === null && laptop && <p className="p-3 text-[15px] text-soft">{alt}: on your phone, not here.</p>}</div>;
  return <img src={photoUrl(p)} alt={alt} className={`object-cover ${className}`} />;
}

// ---- My best times ----

interface LiftBests {
  id: string;
  name: string;
  main: boolean;
  allTime?: Best;
  sinceReturn?: Best;
  /** Earlier records for it: without them, "all-time" means nothing yet. */
  hasOld: boolean;
  line?: string;
}

const bestText = (b: Best) => `${fmtKg(b.weight)} × ${b.reps}`;

export function BestScreen({ nav }: { nav: Nav }) {
  const today = dayKey();
  const data = useLiveQuery(async () => {
    const lifts: LiftBests[] = [];
    const list = (await allExercises()).filter((e) => e.load === 'barbell' || e.load === 'dumbbell');
    for (const e of [...list.filter((x) => x.main), ...list.filter((x) => !x.main)]) {
      const [history, old] = await Promise.all([historyFor(e.id), pastRecords(e.id)]);
      const b = bests(history, old);
      if (!b.allTime && !b.sinceReturn) continue;
      lifts.push({ id: e.id, name: e.name, main: !!e.main, ...b, hasOld: old.length > 0, line: e.main ? wayBackLine(e.name, wayBack(history, old), today) : undefined });
    }
    return { lifts, notes: await allNotes(), records: (await pastRecords()).length };
  }, []);
  const [edit, setEdit] = useState<Partial<WorkedNote> | null>(null);
  if (!data) return <Screen title="My best times" onBack={nav.back}><Skeleton /></Screen>;
  const { lifts, notes, records } = data;
  const lines = lifts.map((l) => l.line).filter(Boolean);
  return (
    <Screen title="My best times" subtitle="What you’ve done before, and how far back you are." onBack={nav.back}>
      {lines.length > 0 && (
        <Section label="The way back">
          <ul className="space-y-1.5">
            {lines.map((t) => (
              <li key={t} className="text-[17px] leading-snug">
                {t}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section label="Bests" right="estimated max">
        {!lifts.length && <p className="text-[16px] leading-snug text-soft">Your bests show here after your first sessions, and from earlier records you add.</p>}
        {lifts.map((l) => (
          <div key={l.id} className="border-t border-line pt-2.5 first:border-t-0 first:pt-0">
            <p className="text-[17px] font-bold">{l.name}</p>
            {/* Without earlier records the best since my return is the only one; with them, a best
                since my return that beat them is the all-time best, shown once. */}
            {l.allTime && l.hasOld && (
              <BestRow
                label="All-time"
                best={l.allTime}
                when={l.allTime.old ? `${l.allTime.old.when}${l.allTime.old.exact ? '' : ', from memory'}` : l.allTime.day ? dayShort(l.allTime.day, today) : ''}
              />
            )}
            {l.sinceReturn && (l.sinceReturn !== l.allTime || !l.hasOld) && <BestRow label="Since your return" best={l.sinceReturn} when={l.sinceReturn.day ? dayShort(l.sinceReturn.day, today) : ''} />}
          </div>
        ))}
        <Button kind="fill" className="w-full" onClick={() => nav.open('records')}>
          Earlier records{records ? ` (${records})` : ''}
        </Button>
      </Section>

      <Section label="What worked then">
        <p className="text-[15px] leading-snug text-soft">Notes about the times it went well. One of them shows up on Today after a quiet week.</p>
        {notes.map((n) => (
          <NoteView key={n.id} n={n} onEdit={() => setEdit(n)} />
        ))}
        <Button kind="fill" className="w-full" onClick={() => setEdit({})}>
          Add a note
        </Button>
      </Section>
      {edit && <NoteSheet note={edit} onClose={() => setEdit(null)} />}
    </Screen>
  );
}

function BestRow({ label, best, when }: { label: string; best: Best; when: string }) {
  return (
    <div className="flex items-baseline gap-3 py-1">
      <span className="w-[6.5rem] shrink-0 text-[15px] leading-snug text-soft">{label}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-bold">{bestText(best)}</span>
        <span className="block text-[15px] leading-snug text-soft">{when}</span>
      </span>
      <span className="shrink-0 text-[15px] text-soft">~{Math.round(best.max)}</span>
    </div>
  );
}

// ---- Notes ----

/** A note as I wrote it. No comment from the app (§9). `line`: a saved phase shows one line of numbers, not all of them. */
export function NoteBody({ n, line }: { n: WorkedNote; line?: boolean }) {
  return (
    <div className="space-y-2">
      {n.text && <p className="text-[17px] leading-snug">{n.text}</p>}
      {n.story && (line ? <p className="text-[15px] leading-snug text-soft">{storyLine(n.story)}</p> : <StoryNumbers s={n.story} />)}
      {NOTE_FIELDS.filter(([k]) => n[k]?.trim()).map(([k, q]) => (
        <div key={k}>
          <div className="text-[15px] font-semibold text-soft">{q}</div>
          <p className="text-[17px] leading-snug whitespace-pre-line">{n[k]}</p>
        </div>
      ))}
      {n.photoId && <PhotoImg id={n.photoId} alt="Your photo from then" className="max-h-72 w-full rounded-[24px]" />}
    </div>
  );
}

/** Its heading: roughly when, or where it came from. */
export const noteTitle = (n: WorkedNote, today = dayKey()) => (n.from === 'review' ? `Weekly review, ${dayShort(n.day, today)}` : n.story ? `${storyTitle(n.story)}, ${n.when}` : n.when?.trim() || `Written ${dayShort(n.day, today)}`);

function NoteView({ n, onEdit }: { n: WorkedNote; onEdit: () => void }) {
  return (
    <article className="space-y-2 border-t border-line pt-3">
      <div className="flex items-baseline gap-2">
        <h3 className="min-w-0 flex-1 text-[17px] font-bold tracking-[-0.015em]">{noteTitle(n)}</h3>
        <Button kind="quiet" className="!min-h-12 !px-2" onClick={onEdit}>
          Edit
        </Button>
      </div>
      <NoteBody n={n} />
    </article>
  );
}

type NewPhoto = { data: string; width?: number; height?: number };

function NoteSheet({ note, onClose }: { note: Partial<WorkedNote>; onClose: () => void }) {
  const [n, setN] = useState(note);
  // undefined: keep the photo as it is; null: take it off; a photo: the new one.
  const [photo, setPhoto] = useState<NewPhoto | null | undefined>(undefined);
  const shownPhoto = photo === undefined ? n.photoId : undefined;
  const ok = hasWords(n) || !!n.story || !!photo || (photo === undefined && !!n.photoId);
  const pick = async (from: 'camera' | 'gallery') => {
    try {
      const p = await takePhoto(from);
      if (p) setPhoto(p);
    } catch (e) {
      toast((e as Error).message || 'The photo couldn’t be read.', 4000);
    }
  };
  return (
    <Sheet title={note.id ? 'Your note' : 'A time it went well'} onClose={onClose}>
      {n.from ? (
        <TextField label={n.from === 'review' ? 'What helped' : 'What made it work, or what got in the way?'} multiline value={n.text ?? ''} onChange={(text) => setN({ ...n, text })} />
      ) : (
        <TextField label="When, roughly" placeholder="Spring 2022" value={n.when ?? ''} onChange={(when) => setN({ ...n, when })} />
      )}
      {/* A saved phase has its numbers and one sentence. */}
      {(n.story ? [] : NOTE_FIELDS).map(([k, q]) => (
        <TextField key={k} label={q} multiline value={n[k] ?? ''} onChange={(v) => setN({ ...n, [k]: v })} />
      ))}
      {!laptop && (
        <div className="space-y-2">
          <div className="label">Photo, optional</div>
          {photo && <img src={`data:image/jpeg;base64,${photo.data}`} alt="The new photo" className="max-h-56 w-full rounded-[24px] object-cover" />}
          {shownPhoto && <PhotoImg id={shownPhoto} alt="Your photo from then" className="max-h-56 w-full rounded-[24px]" />}
          <div className="flex gap-2">
            <Button kind="fill" className="flex-1" onClick={() => void pick('gallery')}>
              <ImagePlus size={18} strokeWidth={2} /> Gallery
            </Button>
            <Button kind="fill" className="flex-1" onClick={() => void pick('camera')}>
              <Camera size={18} strokeWidth={2} /> Camera
            </Button>
          </div>
          {(photo || shownPhoto) && (
            <Button kind="quiet" className="w-full" onClick={() => setPhoto(null)}>
              Remove the photo
            </Button>
          )}
          <p className="text-[15px] leading-snug text-soft">A copy is kept in Rack. The original in your gallery stays where it is.</p>
        </div>
      )}
      <div className="flex gap-2">
        {note.id && (
          <Button
            kind="fill"
            className="flex-1"
            onClick={async () => {
              const undo = await deleteNote(note as WorkedNote);
              toast('Note deleted.', { undo });
              onClose();
            }}
          >
            Delete
          </Button>
        )}
        <Button
          className="flex-1"
          disabled={!ok}
          onClick={async () => {
            const today = dayKey();
            await saveNote({ day: today, at: Date.now(), ...n, id: n.id ?? crypto.randomUUID() } as WorkedNote, photo);
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}

// ---- Measurements (§7) ----

export function MeasureScreen({ nav }: { nav: Nav }) {
  const today = dayKey();
  const data = useLiveQuery(async () => ({ waist: await measures('waist'), photos: [...(await measures('front')), ...(await measures('side'))], due: await measureDue(today) }), [today]);
  const [waist, setWaist] = useState<Partial<Measure> | null>(null);
  const [photos, setPhotos] = useState(false);
  if (!data) return <Screen title="Measurements" onBack={nav.back}><Skeleton /></Screen>;
  const days = [...new Set(data.photos.map((m) => m.day))].sort();
  const last = data.waist.at(-1);
  return (
    <Screen title="Measurements" subtitle="Optional. Waist every 2 weeks, front and side photos once a month." onBack={nav.back}>
      <Section label="Waist" right={data.waist.length ? dueWords(data.due.waist) : undefined}>
        {last ? (
          <div className="flex items-baseline gap-3">
            <span className="text-[34px] leading-none font-bold tracking-[-0.04em]">
              {fmtWeight(last.cm!)}
            </span>
            <span className="text-[15px] text-soft">cm, {dayShort(last.day, today)}</span>
          </div>
        ) : (
          <p className="text-[16px] leading-snug text-soft">Around the belly button, relaxed, in the morning. Same spot each time.</p>
        )}
        {data.waist.length >= 2 && (
          <LineChart unit="cm" step={0.5} height={140} points={data.waist.map((m) => ({ day: m.day, y: m.cm!, label: `${dayShort(m.day, today)}, ${fmtWeight(m.cm!)} cm` }))} />
        )}
        <Button kind="fill" className="w-full" onClick={() => setWaist({ day: today, cm: last?.cm })}>
          Add waist
        </Button>
        {data.waist.length > 0 && (
          <div>
            {[...data.waist].reverse().map((m) => (
              <button key={m.id} onClick={() => setWaist(m)} className="flex min-h-14 w-full items-center gap-3 border-t border-line py-2 text-left active:opacity-60">
                <span className="flex-1 text-[16px]">{dayShort(m.day, today)}</span>
                <span className="text-[16px] font-bold">{fmtWeight(m.cm!)} cm</span>
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section label="Photos" right={days.length ? dueWords(data.due.photos) : undefined}>
        {laptop ? <p className="text-[16px] leading-snug text-soft">They’re only on your phone. Take and compare them there.</p> : days.length >= 1 ? <Compare photos={data.photos} days={days} /> : <p className="text-[16px] leading-snug text-soft">Front and side, same place and light each time. Comparing two months shows more than the mirror.</p>}
        {!laptop && (
          <>
            <Button kind="fill" className="w-full" onClick={() => setPhotos(true)}>
              Add photos
            </Button>
            <p className="text-[15px] leading-snug text-soft">Photos stay in Rack: never in your gallery, and in backups only if you switch that on (Settings → Data).</p>
          </>
        )}
        {!laptop && days.length > 0 && (
          <div>
            {[...days].reverse().map((d) => (
              <PhotoDay key={d} day={d} photos={data.photos.filter((m) => m.day === d)} />
            ))}
          </div>
        )}
      </Section>
      {waist && <WaistSheet m={waist} onClose={() => setWaist(null)} />}
      {photos && <PhotosSheet onClose={() => setPhotos(false)} />}
    </Screen>
  );
}

function PhotoDay({ day, photos }: { day: string; photos: Measure[] }) {
  return (
    <div className="flex min-h-12 items-center gap-3 border-t border-line py-1.5">
      <span className="flex-1 text-[16px]">
        {dayShort(day)} <span className="text-soft">{photos.map((m) => m.kind).sort().join(', ')}</span>
      </span>
      <Button
        kind="quiet"
        className="!min-h-12 !px-2"
        onClick={async () => {
          const undos = await Promise.all(photos.map((m) => deleteMeasure(m)));
          toast('Photos deleted.', { undo: async () => void (await Promise.all(undos.map((u) => u()))) });
        }}
      >
        Delete
      </Button>
    </div>
  );
}

/** Then and now, side by side. */
function Compare({ photos, days }: { photos: Measure[]; days: string[] }) {
  const [kind, setKind] = useState<'front' | 'side'>('front');
  const mine = days.filter((d) => photos.some((m) => m.day === d && m.kind === kind));
  const [a, setA] = useState<string | undefined>(undefined);
  const [b, setB] = useState<string | undefined>(undefined);
  const then = a && mine.includes(a) ? a : mine[0];
  const now = b && mine.includes(b) ? b : mine.at(-1);
  const of = (d?: string) => photos.find((m) => m.day === d && m.kind === kind)?.photoId;
  const pickDay = (value: string | undefined, set: (d: string) => void, label: string) => (
    <select aria-label={label} value={value} onChange={(e) => set(e.target.value)} className="field min-h-13 w-full px-3.5 text-[16px] font-semibold">
      {mine.map((d) => (
        <option key={d} value={d}>
          {dayShort(d)}
        </option>
      ))}
    </select>
  );
  return (
    <div className="space-y-2">
      <Seg
        options={[
          { value: 'front', label: 'Front' },
          { value: 'side', label: 'Side' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {!mine.length ? (
        <p className="text-[15px] text-soft">No {kind} photo yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <div className="text-[15px] font-semibold text-soft">Then</div>
            <PhotoImg id={of(then)} alt={`${kind}, ${then ? dayShort(then) : ''}`} className="aspect-[3/4] w-full rounded-[24px]" />
            {mine.length > 1 && pickDay(then, setA, 'Then')}
          </div>
          <div className="space-y-1.5">
            <div className="text-[15px] font-semibold text-soft">Now</div>
            <PhotoImg id={of(now)} alt={`${kind}, ${now ? dayShort(now) : ''}`} className="aspect-[3/4] w-full rounded-[24px]" />
            {mine.length > 1 && pickDay(now, setB, 'Now')}
          </div>
        </div>
      )}
    </div>
  );
}

export function WaistSheet({ m, onClose }: { m: Partial<Measure>; onClose: () => void }) {
  const [cm, setCm] = useState(m.cm);
  const ok = cm !== undefined && cm >= 40 && cm <= 200;
  return (
    <Sheet title={m.id ? `Waist, ${dayShort(m.day!)}` : 'Waist today'} onClose={onClose}>
      <NumberField label="Waist" unit="cm" autoFocus value={cm} onChange={setCm} />
      <p className="text-[15px] leading-snug text-soft">Around the belly button, relaxed, in the morning. Every {MEASURE.waistEveryDays / 7} weeks is plenty.</p>
      <div className="flex gap-2">
        {m.id && (
          <Button
            kind="fill"
            className="flex-1"
            onClick={async () => {
              const undo = await deleteMeasure(m as Measure);
              toast('Deleted.', { undo });
              onClose();
            }}
          >
            Delete
          </Button>
        )}
        <Button
          className="flex-1"
          disabled={!ok}
          onClick={async () => {
            await saveWaist(m.day ?? dayKey(), Math.round(cm! * 10) / 10);
            onClose();
          }}
        >
          Save
        </Button>
      </div>
    </Sheet>
  );
}

/** Front and side photo, straight from the camera. Kept in Rack only. */
export function PhotosSheet({ onClose }: { onClose: () => void }) {
  const today = dayKey();
  const got = useLiveQuery(async () => (await measures()).filter((m) => m.day === today && m.kind !== 'waist'), [today]);
  const take = async (kind: 'front' | 'side') => {
    try {
      const p = await takePhoto('camera');
      if (p) await saveBodyPhoto(kind, today, p);
    } catch (e) {
      toast((e as Error).message || 'The photo couldn’t be read.', 4000);
    }
  };
  const has = (k: string) => got?.find((m) => m.kind === k);
  return (
    <Sheet title="Photos today" onClose={onClose}>
      <p className="text-[15px] leading-snug text-soft">Same place, same light, relaxed. They stay in Rack and never go to your gallery.</p>
      <div className="grid grid-cols-2 gap-2">
        {(['front', 'side'] as const).map((k) => (
          <div key={k} className="space-y-1.5">
            {has(k) ? <PhotoImg id={has(k)!.photoId} alt={k} className="aspect-[3/4] w-full rounded-[24px]" /> : <div className="flex aspect-[3/4] items-center justify-center rounded-[24px] bg-fill text-soft"><Camera size={28} strokeWidth={1.4} aria-hidden /></div>}
            <Button kind={k === (has('front') ? (has('side') ? '' : 'side') : 'front') ? 'primary' : 'fill'} className="!min-h-15 w-full" onClick={() => void take(k)}>
              {has(k) ? `${k === 'front' ? 'Front' : 'Side'} again` : k === 'front' ? 'Front' : 'Side'}
            </Button>
          </div>
        ))}
      </div>
      <Button kind="fill" className="w-full" onClick={onClose}>
        Done
      </Button>
    </Sheet>
  );
}

/** Kept here so ProgressScreen's measurement part and the screen agree. */
export function lastWaistLine(waist: Measure[], today = dayKey()): string | undefined {
  const last = waist.at(-1);
  if (!last) return undefined;
  const before = waist.length > 1 ? waist[waist.length - 2] : undefined;
  const diff = before ? Math.round((last.cm! - before.cm!) * 10) / 10 : undefined;
  return `${fmtWeight(last.cm!)} cm on ${dayShort(last.day, today)}${diff !== undefined ? ` (${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${fmtWeight(Math.abs(diff))} since ${dayShort(before!.day, today)})` : ''}`;
}

import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import type { Nav } from '../App';
import { Asking } from '../components/AiSheets';
import { NumberField, Seg } from '../components/inputs';
import { toast } from '../components/Toast';
import { Box, Button, KV, RowButton, Screen, Section, Skeleton } from '../components/ui';
import { AI_MODEL_NAMES, compareSummary, fmtUsd, type AiModel } from '../engine/ai';
import type { Entry } from '../engine/food';
import { AI_COMPARE, AI_MODELS } from '../engine/tuning';
import { clearCompare, compareRows, failureText, removeKey, runCompare, saveKey, setAiLimit, setAiModel, useAi } from '../lib/ai';
import { addDays, dayKey } from '../lib/day';
import { entriesOn } from '../lib/food';
import { useLiveQuery } from '../lib/live';
import { fmtNum } from '../lib/num';
import { takePhoto } from '../lib/photos';
import { claudeInstalled } from '../lib/claudeApp';
import { demo } from '../lib/demo';
import { isNative } from '../lib/native';
import { ask as confirm } from '../components/Confirm';

const longDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/**
 * §6.6 Settings → AI helper. The Claude app first (Part B: my Claude plan, no key, nothing to
 * pay here); my own API key as the optional extra, with the model, this month's cost and the limit.
 */
export function AiSettingsScreen({ nav }: { nav: Nav }) {
  const ai = useAi();
  const [installed, setInstalled] = useState<boolean>();
  useEffect(() => void claudeInstalled().then(setInstalled), []);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [replacing, setReplacing] = useState(false);
  if (!ai) return <Screen title="AI helper" meta="Settings" onBack={nav.back}><Skeleton /></Screen>;
  const canKeep = isNative || demo;

  const save = async () => {
    setBusy(true);
    setProblem(undefined);
    try {
      const r = await saveKey(typed);
      if (r.problem) return setProblem(r.problem);
      setTyped('');
      setReplacing(false);
      toast(r.check === 'works' ? 'Key saved. Anthropic accepted it.' : 'Key saved. Couldn’t check it right now; the first request will.', 3500);
    } catch {
      setProblem('The key couldn’t be saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: 'Remove the key?', text: 'Rack goes back to asking in the Claude app only. Your diary stays as it is.', action: 'Remove', danger: true }))) return;
    await removeKey();
    toast('Key removed.');
  };

  const keyForm = (
    <div className="space-y-3">
      <label className="flex flex-col border-b-[1.5px] border-ink focus-within:border-accent">
        <span className="label pt-1 text-ink-soft">API key</span>
        <input
          type="password"
          value={typed}
          placeholder="sk-ant-…"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
          className="w-full min-w-0 bg-transparent py-2 font-mono text-[17px] outline-none placeholder:text-ink-faint"
        />
      </label>
      {problem && <Box warn>{problem}</Box>}
      <div className="flex gap-2">
        <Button kind="solid" className="flex-1" disabled={busy || !typed.trim()} onClick={() => void save()}>
          {busy ? 'Checking…' : 'Save key'}
        </Button>
        {replacing && (
          <Button kind="outline" onClick={() => (setReplacing(false), setTyped(''), setProblem(undefined))}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Screen title="AI helper" meta="Settings" onBack={nav.back} subtitle="Turns a description or a photo of a meal into a list to check, and reads labels the phone can’t.">
      <Section label="Claude app">
        <p className="text-[16px] leading-snug">
          The main way, with your Claude plan: no key, nothing to pay here. Wherever there’s an AI button, “Ask in the Claude app” copies the request and opens Claude with the photo. Send it there, copy Claude’s whole answer, come back and tap “Paste Claude’s answer”.
        </p>
        {isNative ? (
          installed !== undefined && <Box warn={!installed}>{installed ? 'The Claude app is on this phone.' : 'The Claude app isn’t on this phone yet. Install it from Google Play and sign in.'}</Box>
        ) : (
          <p className="text-[15px] leading-snug text-ink-soft">In a browser, Rack copies the request; paste it into Claude at claude.ai.</p>
        )}
      </Section>

      <Section label="Your own API key (optional)" right={ai.key ? ai.hint : undefined}>
        {!canKeep ? (
          <p className="text-[16px] leading-snug">The key can only be kept on the phone, in Android’s keystore. Open Rack on the phone to add it.</p>
        ) : ai.key && !replacing ? (
          <>
            <p className="text-[16px] leading-snug">Saved on this phone, encrypted by Android. It never leaves the phone except to Anthropic, and is never in a backup or export. Rack asks Claude directly with it; “Ask in the Claude app” is still there.</p>
            <div className="flex gap-2">
              <Button kind="outline" className="flex-1" onClick={() => setReplacing(true)}>
                Replace
              </Button>
              <Button kind="outline" className="flex-1" onClick={() => void remove()}>
                Remove
              </Button>
            </div>
          </>
        ) : (
          <>
            {!ai.key && (
              <p className="text-[15.5px] leading-snug">
                Paid separately: a Claude plan includes no API credit. With a key, Rack asks Claude directly without switching apps, for about 1 cent a meal. Make one at platform.claude.com under API keys, copy it, and paste it here.
              </p>
            )}
            {keyForm}
          </>
        )}
      </Section>

      {ai.key && (
        <>
          <Section label="Model">
            <Seg<AiModel> big options={AI_MODELS.map((m) => ({ value: m, label: AI_MODEL_NAMES[m] }))} value={ai.model} onChange={(m) => void setAiModel(m)} />
            <p className="text-[15px] leading-snug text-ink-soft">
              {ai.model === 'claude-sonnet-5-5' ? 'Sonnet: the better guesser, about 1 cent per meal.' : 'Haiku: about 20 times cheaper than Sonnet; less sure with photos.'} The comparison test shows which one is closer for your meals.
            </p>
          </Section>
          <RowButton title="Comparison test" detail="10 weighed meals, both models, which one was closer" onClick={() => nav.open('aiCompare')} />

          <Section label="This month, with the key">
            <KV k="Requests">{ai.month.requests}</KV>
            <KV k="Cost">
              <span className="font-mono">{fmtUsd(ai.month.usd)}</span> <span className="text-ink-soft">estimated, of your {fmtUsd(ai.limit)} limit</span>
            </KV>
            {ai.paused && <Box warn>The limit is reached. Requests with the key are paused until {longDate(ai.backOn)}; asking in the Claude app still works. Raise the limit below to use the key now.</Box>}
            <NumberField label="Monthly limit" unit="US$" value={ai.limit} onChange={(n) => n !== undefined && void setAiLimit(n)} />
            <p className="text-[14px] leading-snug text-ink-soft">The cost is worked out from what Anthropic reports for each answer and its price list. platform.claude.com shows the real bill. Requests in the Claude app aren’t counted here.</p>
          </Section>
        </>
      )}

      <Section label="What is sent">
        <p className="text-[15px] leading-relaxed">
          To Claude, with each request: the description or the photo, the two optional hints, and the names of your saved meals. Nothing else: no weight, no diary, no name. Photos are shrunk first; Rack’s copy is deleted once the meal is logged, unless you keep it in your diary. With the key, each request stands alone with no history. In the Claude app, each request is a chat in your Claude history like any other; delete it there if you like.
        </p>
      </Section>

    </Screen>
  );
}

const pct = (est: number, truth: number) => {
  const d = Math.round(((est - truth) / Math.max(truth, 1)) * 100);
  return `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)} %`;
};

/**
 * §6.6 the comparison test: 10 weighed meals, a photo of each, both models estimate it. Shows
 * which one came closer to what I weighed, and offers the switch if Haiku is as good.
 */
export function CompareScreen({ nav }: { nav: Nav }) {
  const ai = useAi();
  const today = dayKey();
  const data = useLiveQuery(async () => {
    const rows = await compareRows();
    const used = new Set(rows.map((r) => r.id));
    const days = [today, addDays(today, -1), addDays(today, -2)];
    const entries = (await Promise.all(days.map(entriesOn))).flat();
    // Weighed: exact numbers, not a guess, a real meal.
    const weighed = entries.filter((e) => e.kind === 'food' && !e.planned && !e.fill && !e.estimate && (e.kcal ?? 0) >= 100 && (e.grams !== undefined || e.items?.some((i) => i.grams !== undefined)) && !used.has(e.id)).reverse();
    return { rows, weighed };
  }, [today]);
  const [running, setRunning] = useState<{ id: string; since: number } | null>(null);
  const [failed, setFailed] = useState<string>();
  if (!ai || !data) return <Screen title="Comparison" meta="AI helper" onBack={nav.back}><Skeleton /></Screen>;
  const sum = compareSummary(data.rows);
  const S: AiModel = 'claude-sonnet-5-5';
  const H: AiModel = 'claude-haiku-5-5';

  const go = async (e: Entry) => {
    setFailed(undefined);
    let p;
    try {
      p = await takePhoto();
    } catch (x) {
      return toast((x as Error).message, 4000);
    }
    if (!p) return;
    setRunning({ id: e.id, since: Date.now() });
    const r = await runCompare(e, p.data);
    setRunning(null);
    const why = Object.entries(r.failed).map(([m, w]) => `${AI_MODEL_NAMES[m as AiModel]}: ${failureText(w)}`);
    if (why.length) setFailed(why.join(' '));
    else toast('Both estimates saved.');
  };

  return (
    <Screen title="Comparison" meta="AI helper" onBack={nav.back} subtitle={`Which model guesses your meals better? ${AI_COMPARE.meals} weighed meals decide.`}>
      <Section label="So far" right={`${Math.min(sum.done, AI_COMPARE.meals)} of ${AI_COMPARE.meals} meals`}>
        {sum.done === 0 ? (
          <p className="text-[16px] leading-snug text-ink-soft">No meals compared yet.</p>
        ) : (
          <>
            {[S, H].map((m) => (
              <KV key={m} k={AI_MODEL_NAMES[m]}>
                <span className="font-mono">{sum.avg[m]} %</span> off on average · closer {sum.closer[m]} {sum.closer[m] === 1 ? 'time' : 'times'}
              </KV>
            ))}
          </>
        )}
        {sum.verdict === 'haiku-as-good' && (
          <Box className="space-y-2.5">
            <p>Haiku was about as close as Sonnet for your meals, at about a twentieth of the price.</p>
            {ai.model === S ? (
              <Button kind="solid" className="w-full" onClick={() => void setAiModel(H).then(() => toast('Switched to Haiku.'))}>
                Switch to Haiku
              </Button>
            ) : (
              <p className="text-ink-soft">You’re already using Haiku.</p>
            )}
          </Box>
        )}
        {sum.verdict === 'sonnet-better' && (
          <Box className="space-y-2.5">
            <p>Sonnet was clearly closer for your meals. It’s worth the extra cent.</p>
            {ai.model === H && (
              <Button kind="solid" className="w-full" onClick={() => void setAiModel(S).then(() => toast('Switched to Sonnet.'))}>
                Switch to Sonnet
              </Button>
            )}
          </Box>
        )}
      </Section>

      {sum.done < AI_COMPARE.meals && (
        <Section label="Next meal">
          <ol className="list-decimal space-y-1 pl-5 text-[15px] leading-snug">
            <li>Log a meal exactly: each part scanned or searched, grams from the kitchen scale.</li>
            <li>Before eating, pick it below and photograph the plate.</li>
            <li>Both models estimate the photo; the app compares with what you weighed.</li>
          </ol>
          <p className="text-[14px] text-ink-soft">About 1 cent per meal for the two requests. The photo is deleted straight away.</p>
          {!ai.ready && <Box warn>{ai.key ? failureText('limit', ai.backOn) : 'Add your AI key first (Settings → AI helper).'}</Box>}
          {running ? (
            <Asking since={running.since} />
          ) : data.weighed.length ? (
            <div>
              {data.weighed.slice(0, 6).map((e) => (
                <button key={e.id} disabled={!ai.ready} onClick={() => void go(e)} className="flex min-h-14 w-full items-center gap-3 border-t border-rule py-2 text-left first:border-t-0 active:bg-fill disabled:opacity-40">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px]">{e.name ?? 'Meal'}</span>
                    <span className="font-mono text-[13px] text-ink-soft">
                      {e.day === today ? 'today' : e.day === addDays(today, -1) ? 'yesterday' : '2 days ago'} · {fmtNum(e.kcal ?? 0)} kcal
                    </span>
                  </span>
                  <span className="label flex items-center gap-1.5 text-[11px]">
                    <Camera size={16} strokeWidth={1.8} aria-hidden /> Photo
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[15px] leading-snug text-ink-soft">No weighed meal from the last three days yet. Log one with grams, then come back.</p>
          )}
          {failed && <Box warn>{failed}</Box>}
        </Section>
      )}

      {data.rows.length > 0 && (
        <Section label="Meals">
          <div>
            {[...data.rows].reverse().map((r) => (
              <div key={r.id} className="border-t border-rule py-2 first:border-t-0">
                <p className="text-[16px] leading-snug">{r.name}</p>
                <p className="font-mono text-[13px] text-ink-soft">
                  weighed {fmtNum(r.kcal)} kcal
                  {[S, H].map((m) => (r.est[m] ? ` · ${AI_MODEL_NAMES[m]} ${fmtNum(r.est[m]!.kcal)} (${pct(r.est[m]!.kcal, r.kcal)})` : ` · ${AI_MODEL_NAMES[m]} –`))}
                </p>
              </div>
            ))}
          </div>
          <Button
            kind="quiet"
            className="w-full"
            onClick={async () => {
              if (!(await confirm({ title: 'Start over?', text: 'The compared meals are cleared. Your diary stays as it is.', action: 'Start over', danger: true }))) return;
              await clearCompare();
            }}
          >
            Start over
          </Button>
        </Section>
      )}
    </Screen>
  );
}

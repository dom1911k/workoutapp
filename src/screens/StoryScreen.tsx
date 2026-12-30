import { useState } from 'react';
import type { Nav } from '../App';
import { TextField } from '../components/inputs';
import { toast } from '../components/Toast';
import { Button, KV, Screen, Section, Skeleton } from '../components/ui';
import { kgWords, spanWords, storyTitle, workoutWords, type LiftSet, type PhaseStory } from '../engine/phaseStory';
import { addDays } from '../lib/day';
import { useLiveQuery } from '../lib/live';
import { saveStory, storyPage } from '../lib/lookback';
import { fmtKg, fmtNum } from '../lib/num';
import { dayShort } from './LookBackScreens';

const NOT_ENOUGH = <span className="text-soft">not enough logged</span>;
const setWords = (s: LiftSet) => `${fmtKg(s.weight)} × ${s.reps}`;

/** The numbers of a phase, on its page and in My best times. Facts only (§9). */
export function StoryNumbers({ s }: { s: PhaseStory }) {
  return (
    <>
      <div>
        <KV k="Weight trend">{kgWords(s) ?? NOT_ENOUGH}</KV>
        <KV k="Training">{workoutWords(s) ?? NOT_ENOUGH}</KV>
        <KV k="Food">{s.kcal !== undefined ? `${fmtNum(s.kcal)} kcal and ${s.protein} g protein a day, on ${s.days} complete days` : NOT_ENOUGH}</KV>
      </div>
      {s.lifts.length > 0 && (
        <table className="w-full table-fixed text-[16px] leading-snug">
          <thead>
            <tr className="text-left text-[15px] text-soft">
              <th className="w-[40%] pb-1.5 font-semibold">Heavy set</th>
              <th className="pb-1.5 font-semibold">Start</th>
              <th className="pb-1.5 font-semibold">End</th>
            </tr>
          </thead>
          <tbody>
            {s.lifts.map((l) => (
              <tr key={l.name} className="border-t border-line align-top">
                <td className="py-2 pr-2">{l.name}</td>
                {l.from && l.to ? (
                  [l.from, l.to].map((x, i) => (
                    <td key={i} className="py-2 pr-1">
                      <span className="font-bold whitespace-nowrap">{setWords(x)}</span>
                      <span className="block text-[15px] text-soft">~{Math.round(x.max)} kg max</span>
                    </td>
                  ))
                ) : (
                  <td colSpan={2} className="py-2">
                    {NOT_ENOUGH}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/** §2 at the end of a phase, and later from the timeline: how it went. Saving it is up to me. */
export function StoryScreen({ nav, id }: { nav: Nav; id: string }) {
  const p = useLiveQuery(async () => (await storyPage(id)) ?? null, [id]);
  const [text, setText] = useState<string | undefined>(undefined);
  if (!p) return <Screen title="How it went" onBack={nav.back}>{p === null ? <p className="text-[16px] text-soft">This phase isn’t there any more.</p> : <Skeleton />}</Screen>;
  const { story, sentences, saved } = p;
  const mine = text ?? saved?.text ?? '';
  const same = !!saved && mine.trim() === (saved.text ?? '') && JSON.stringify(saved.story) === JSON.stringify(story);
  return (
    <Screen title="How it went" meta={`${storyTitle(story)}${p.running ? ' so far' : ''}, ${spanWords(story.start, story.last)}`} onBack={nav.back}>
      {story.why && (
        <Section label="Why you started it">
          <p className="text-[17px] leading-snug">{story.why}</p>
        </Section>
      )}
      <Section label="In numbers">
        <StoryNumbers s={story} />
      </Section>
      {sentences.length > 0 && (
        <Section label="From your weekly reviews">
          {sentences.map((s) => (
            <p key={s.week} className="text-[17px] leading-snug">
              {s.text} <span className="text-[15px] whitespace-nowrap text-soft">{dayShort(s.week)} to {dayShort(addDays(s.week, 6))}</span>
            </p>
          ))}
        </Section>
      )}
      <Section bare>
        <TextField label="What made it work, or what got in the way?" placeholder="Optional" multiline value={mine} onChange={setText} />
        {same ? (
          <Button kind="fill" className="w-full" onClick={() => nav.open('best')}>
            Saved. Open My best times
          </Button>
        ) : (
          <Button
            className="w-full"
            onClick={async () => {
              const undo = await saveStory(id, story, mine);
              toast('Saved to My best times.', { undo });
            }}
          >
            {saved ? 'Save again' : 'Save to My best times'}
          </Button>
        )}
      </Section>
    </Screen>
  );
}

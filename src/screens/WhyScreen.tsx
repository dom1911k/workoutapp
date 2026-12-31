import type { Nav } from '../App';
import { Screen, Section } from '../components/ui';
import { CUT_RATES, PROTEIN_PER_KG } from '../engine/tuning';

const ACSM = ['ACSM 2026, 137 reviews, over 30,000 people', 'https://acsm.org/resistance-training-guidelines-update-2026/'] as const;
const pubmed = (name: string, id: number) => [name, `https://pubmed.ncbi.nlm.nih.gov/${id}/`] as const;
const pct = (x: number) => `${Math.round(x * 10000) / 100} %`;

interface Topic {
  name: string;
  research: string;
  rack: string;
  links: (readonly [name: string, url: string])[];
}

/** §5.1 the plan next to the big reviews (compared 31 December 2026), in plain words. */
const TOPICS: Topic[] = [
  { name: 'How often', research: 'Each muscle at least twice a week.', rack: 'Twice.', links: [ACSM] },
  {
    name: 'Sets per muscle',
    research: 'About 10 a week. More helps a little, but less and less.',
    rack: '9 to 14 a week. An exercise that only helps a muscle counts as half a set.',
    links: [['Pelland, 67 studies', 'https://sportrxiv.org/index.php/server/preprint/view/460']],
  },
  {
    name: 'Heavy sets, for strength',
    research: 'Best are 2 or 3 sets with 80 % or more of what you can lift once. One hard set at 70–85 %, 2 or 3 times a week, already works.',
    rack: 'One heavy set at about 80 %, two lighter ones, and a second, lighter day. A second heavy set only if a lift stands still.',
    links: [pubmed('Review 2020', 31797219)],
  },
  {
    name: 'How hard',
    research: 'Closer to the limit builds a bit more muscle. For strength it hardly matters.',
    rack: 'You stop with 1–3 reps left, with light weights 1–2.',
    links: [['Robinson 2024, 55 studies', 'https://www.eurekalert.org/news-releases/1053119']],
  },
  { name: 'Light weights and bands', research: 'They build muscle too.', rack: 'Dumbbells, bands and bodyweight, with more reps.', links: [pubmed('Lopez 2021', 33433148), ACSM] },
  {
    name: 'Rest between sets',
    research: 'More than 60 seconds helps a little. Over 90 seconds adds nothing measurable for muscle.',
    rack: '75–180 seconds, the longest for the heavy sets.',
    links: [pubmed('Singer 2024', 39205815)],
  },
  {
    name: 'Two exercises in turns',
    research: 'The same results in about a third less time.',
    rack: 'For the smaller exercises.',
    links: [
      ['Burke', 'https://rgu-repository.worktribe.com/output/2934908/less-time-same-gains-comparison-of-superset-vs-traditional-set-training-on-muscular-adaptations'],
      ['Review 2025', 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12011898/'],
    ],
  },
  { name: 'Main lift first', research: 'Helps strength.', rack: 'Always.', links: [ACSM] },
  {
    name: 'Full range of motion',
    research: 'Helps strength, and muscle in the legs.',
    rack: 'Every exercise says how deep. As deep as it feels good, without pain.',
    links: [ACSM, pubmed('Review 2021', 34170576)],
  },
  {
    name: 'Protein',
    research: 'About 1.6 g per kg of body weight a day, a bit more while losing weight.',
    rack: `${PROTEIN_PER_KG.other} g, in a Cut ${PROTEIN_PER_KG.cut.toFixed(1)} g.`,
    links: [pubmed('Morton 2018', 28698222), ['Refalo 2025', 'https://scholars.duke.edu/publication/1665427']],
  },
  {
    name: 'How fast a Cut goes',
    research: 'Up to 0.7 % of body weight a week worked together with muscle gain, in athletes. At about 500 kcal under, muscle gain stops on average.',
    rack: `${pct(CUT_RATES.gentle)} a week, about 300 kcal under. Or ${pct(CUT_RATES.faster)}, if you choose faster.`,
    links: [pubmed('Garthe 2011', 21558571), pubmed('Murphy 2022', 34623696)],
  },
  {
    name: 'A lighter week',
    research: 'A full week off brought no benefit and a bit less leg strength, in one study with 39 people.',
    rack: 'Offered only when you need one. You can always start one yourself.',
    links: [pubmed('Coleman 2024', 38274324)],
  },
  {
    name: 'A slow start after a break',
    research: 'After 10 weeks off, everything was back within 5 weeks.',
    rack: '1 to 4 easy weeks. Nothing is lost.',
    links: [pubmed('Halonen 2024', 39364857)],
  },
];

/** "Why this way?", from the programme page. */
export function WhyScreen({ nav }: { nav: Nav }) {
  return (
    <Screen title="Why this way?" onBack={nav.back}>
      <p className="px-1 text-[19px] leading-snug font-bold tracking-[-0.015em]">What matters most: showing up, and doing a little more over time.</p>
      <Section label="What the research says" right="and what Rack does">
        {TOPICS.map((t) => (
          <article key={t.name} className="space-y-1 border-t border-line pt-3 first:border-t-0 first:pt-0">
            <h3 className="text-[17px] leading-snug font-bold tracking-[-0.012em]">{t.name}</h3>
            <p className="text-[16px] leading-snug text-soft">{t.research}</p>
            <p className="text-[16px] leading-snug">
              <span className="font-bold">Rack: </span>
              {t.rack}
            </p>
            <p className="flex flex-wrap gap-x-4 text-[15px]">
              {t.links.map(([name, url]) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" className="flex min-h-12 items-center underline underline-offset-4">
                  {name}
                </a>
              ))}
            </p>
          </article>
        ))}
      </Section>
    </Screen>
  );
}

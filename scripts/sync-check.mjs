// §11.1 the whole way from the phone to the laptop and back, in two browsers: the phone runs the
// app with a pretend Android, the laptop runs the real website build with its address list. Google
// is played by a small server on this machine: sign-in window, Drive, run-out sign-ins, no internet.
// What it can't show: whether the real Google behaves like this. Run: npm run synccheck
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { build, createServer, preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));

// Three parts that don't need each other, at the same time: using both devices, a new phone and what
// sync costs the battery, and a clean start.
const PART = process.env.PART;
if (!PART) {
  const run = (part) =>
    new Promise((ok) => {
      let out = '';
      const p = spawn(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, PART: part } });
      for (const o of [p.stdout, p.stderr]) o.on('data', (d) => (out += d));
      p.on('close', (code) => (console.log(`---- ${part} ----\n${out}`), ok(code)));
    });
  process.exit(Math.max(...(await Promise.all([run('use'), run('phones'), run('clean')]))));
}
const PORT = { use: 5300, phones: 5310, clean: 5320 }[PART];
const PHONE = `http://localhost:${PORT}/`;
const LAPTOP = `http://localhost:${PORT + 1}/`;
const tmp = `${root}.cache/sync-check-${PART}`;
const shotsTo = `${root}.cache/screens`;
mkdirSync(tmp, { recursive: true });
mkdirSync(shotsTo, { recursive: true });

// ---- The pretend Google ----

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const google = { files: new Map(), tokens: new Set(), n: 0, lasts: 3600, asked: 0, refuse: false, calls: [], slow: 0 };
const newToken = () => {
  const t = `token-${++google.n}`;
  google.tokens.add(t);
  return t;
};
const GSI = `window.google = { accounts: { oauth2: { initTokenClient: (c) => ({ requestAccessToken() {
  const w = window.open('https://accounts.google.com/o/oauth2/v2/auth?hint=' + (c.login_hint ?? ''), 'g', 'popup,width=400,height=500');
  if (!w) return c.error_callback({ type: 'popup_failed_to_open' });
  addEventListener('message', function got(e) { if (e.origin !== 'https://accounts.google.com') return; removeEventListener('message', got);
    e.data.closed ? c.error_callback({ type: 'popup_closed' }) : c.callback(e.data); });
} }) } } };`;
const body = (req) => new Promise((ok) => {
  const parts = [];
  req.on('data', (d) => parts.push(d)).on('end', () => ok(Buffer.concat(parts)));
});
const meta = (f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime, ...(f.data ? { md5Checksum: createHash('md5').update(f.data).digest('hex') } : {}) });
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${tmp}/key.pem`, '-out', `${tmp}/cert.pem`, '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' });
const pretend = httpsServer({ key: readFileSync(`${tmp}/key.pem`), cert: readFileSync(`${tmp}/cert.pem`) }, async (req, res) => {
  const url = new URL(req.url, `https://${req.headers.host}`);
  const cors = { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH' };
  const send = (status, data, type = 'application/json') => res.writeHead(status, { ...cors, 'content-type': type }).end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
  if (req.method === 'OPTIONS') return send(204, '');
  if (url.host === 'accounts.google.com') {
    if (url.pathname === '/gsi/client') return send(200, GSI, 'text/javascript');
    google.asked++;
    const answer = google.refuse ? { closed: true } : { access_token: newToken(), expires_in: google.lasts, scope: SCOPE };
    return send(200, `<script>opener.postMessage(${JSON.stringify(answer)}, '*'); close();</script>`, 'text/html');
  }
  if (url.host.endsWith('openfoodfacts.org')) return send(200, { hits: [{ code: '4000000000001', product_name: 'Pretend Skyr', brands: ['Pretend'], nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 } }] });
  // Drive
  const data = await body(req);
  google.calls.push(`${req.method} ${url.pathname}`);
  if (google.slow) await new Promise((ok) => setTimeout(ok, google.slow));
  if (!google.tokens.has((req.headers.authorization ?? '').replace('Bearer ', ''))) return send(401, { error: { code: 401, message: 'Invalid Credentials', errors: [{ reason: 'authError' }] } });
  const id = url.pathname.match(/\/files\/([^/]+)$/)?.[1];
  if (url.pathname === '/drive/v3/about') return send(200, { user: { emailAddress: 'me@example.com' } });
  if (req.method === 'GET' && !id) return send(200, { files: [...google.files.values()].map(meta) });
  if (req.method === 'GET') return google.files.has(id) ? send(200, google.files.get(id).data, 'application/gzip') : send(404, {});
  if (req.method === 'POST') {
    const f = { id: `f${google.files.size + 1}`, modifiedTime: new Date().toISOString(), ...JSON.parse(data) };
    google.files.set(f.id, f);
    return send(200, meta(f));
  }
  const f = google.files.get(id);
  if (!f) return send(404, {});
  Object.assign(f, { data, modifiedTime: new Date().toISOString() });
  return send(200, meta(f));
});
await new Promise((ok) => pretend.listen(0, '127.0.0.1', ok));
const port = pretend.address().port;
// Every outside address the browsers ask for ends at the pretend server: nothing leaves this machine.
const gate = createHttp((req, res) => res.writeHead(502).end()).on('connect', (req, sock, head) => {
  const to = connect(port, '127.0.0.1', () => (sock.write('HTTP/1.1 200 OK\r\n\r\n'), to.write(head), sock.pipe(to).pipe(sock)));
  to.on('error', () => sock.destroy());
  sock.on('error', () => to.destroy());
});
await new Promise((ok) => gate.listen(0, '127.0.0.1', ok));

// ---- The two devices ----

process.env.VITE_GOOGLE_CLIENT = 'pretend.apps.googleusercontent.com';
await build({ root, mode: 'web', logLevel: 'error', build: { outDir: `${tmp}/site`, emptyOutDir: true } });
const site = await preview({ root, logLevel: 'error', build: { outDir: `${tmp}/site` }, preview: { port: PORT + 1, strictPort: true } });
const dev = await createServer({ root, logLevel: 'error', cacheDir: `node_modules/.vite-${PART}`, server: { port: PORT, strictPort: true, forwardConsole: false } });
await dev.listen();
const browser = await chromium.launch({ proxy: { server: `http://127.0.0.1:${gate.address().port}`, bypass: 'localhost' } });
const CTX = { timezoneId: 'Europe/Berlin', locale: 'en-GB', ignoreHTTPSErrors: true };

const errors = [];
const began = Date.now();
const watch = (page, who) => {
  page.on('console', (m) => process.env.LOUD && console.log(`${((Date.now() - began) / 1000).toFixed(1)} ${who}: ${m.text().slice(0, 300)}`));
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|status of 401/.test(m.text()) && errors.push(`${who}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
};
/** A browser that passes for the app on Android: the phone's own parts answer with something harmless. */
async function android(who) {
  const phoneCtx = await browser.newContext({ ...CTX, viewport: { width: 412, height: 915 } });
  await phoneCtx.exposeFunction('pretendDriveToken', (o) => {
    if (o.refused) google.tokens.delete(o.refused);
    return { token: newToken() };
  });
  await phoneCtx.addInitScript(() => {
    const now = Date.now();
    const answers = {
      systemDark: { dark: false },
      backups: { folder: 'Documents/Rack/Backups', files: [], lastAt: now, lastName: 'x', lastError: null, lastSentAt: now },
      writeBackup: { folder: 'Documents/Rack/Backups', files: [], lastAt: now, lastName: 'x', lastError: null, lastSentAt: now, written: 'x' },
      timer: { running: false, endAt: 0, startedAt: 0, title: '', lastRing: null },
      notificationsAllowed: { allowed: true },
      askNotifications: { allowed: true },
      scannerReady: { barcode: true, text: true },
      aiKeyStatus: { saved: false },
      takeNoteAnswers: { answers: [] },
      claudeInstalled: { installed: false },
      getInfo: { name: 'Rack', id: 'io.github.dom1911k.rack', version: '0.8.0', build: '1' },
    };
    window.native = [];
    const methods = ['systemDark', 'keepAwake', 'writeBackup', 'readFile', 'backups', 'startTimer', 'extendTimer', 'skipTimer', 'timer', 'notificationsAllowed', 'askNotifications', 'scannerReady', 'prepareScanner', 'aiKeyStatus', 'claudeInstalled', 'claudeCleanup', 'setNote', 'takeNoteAnswers', 'takeShortcutScan', 'setWidget', 'addWidget', 'driveToken'];
    window.CapacitorCustomPlatform = { name: 'android', plugins: {} };
    window.Capacitor = {
      PluginHeaders: [
        { name: 'App', methods: [{ name: 'getInfo', rtype: 'promise' }, { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }] },
        { name: 'Rack', methods: [...methods.map((name) => ({ name, rtype: 'promise' })), { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }] },
        { name: 'Updater', methods: ['check', 'current', 'download', 'install', 'state'].map((name) => ({ name, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'callback' }]) },
      ],
      nativePromise: async (plugin, method, o) => (window.native.push([method, o]), method === 'driveToken' ? window.pretendDriveToken(o) : (window.disk?.(method, o) ?? answers[method] ?? {})),
      nativeCallback: (_plugin, _method, o, heard) => ((window.heard ??= {})[o?.eventName] = heard, 'id'),
    };
  });
  phoneCtx.setDefaultTimeout(5000);
  const page = await phoneCtx.newPage();
  watch(page, who);
  return [phoneCtx, page];
}
const [phoneCtx, phone] = await android('phone');
const lapCtx = await browser.newContext({ ...CTX, viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
lapCtx.setDefaultTimeout(5000);
const lap = await lapCtx.newPage();
watch(lap, 'laptop');

/** A table straight out of the browser's database. */
const table = (page, name) =>
  page.evaluate(
    (name) =>
      new Promise((ok, no) => {
        const r = indexedDB.open('rack');
        r.onerror = () => no(r.error);
        r.onsuccess = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains(name)) return d.close(), ok([]);
          const q = d.transaction(name).objectStore(name).getAll();
          q.onsuccess = () => (d.close(), ok(q.result));
        };
      }),
    name,
  );
/** What's different between the two, row by row; empty if nothing is. */
const diff = async (name, here = phone) => {
  const list = async (page) => new Set((await table(page, name)).map((r) => JSON.stringify(r, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))));
  const [a, b] = [await list(here), await list(lap)];
  return [...[...a].filter((r) => !b.has(r)).map((r) => `phone ${r}`), ...[...b].filter((r) => !a.has(r)).map((r) => `laptop ${r}`)].join('\n        ');
};
const same = async (name, here) => (last = await diff(name, here)) === '';
let last = '';
let failed = 0;
const check = (what, ok, more = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '  ok  ' : 'FAILED'}  ${String(Math.round((Date.now() - began) / 1000)).padStart(3)} s  ${what}${!ok && more ? ` (${more})` : ''}`);
};
/** The device looks at Drive now, instead of within 20 seconds (as when the internet comes back). */
const nudge = (page) => page.evaluate(() => void window.dispatchEvent(new Event('online')));
/** Waits for it. `must`: everything after it depends on it. */
const until = async (what, test, { must = false, ms = 8000, nudged = [] } = {}) => {
  const end = Date.now() + ms;
  let ok = false;
  while (!(ok = await test()) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 400));
    for (const p of nudged) await nudge(p);
  }
  check(what, ok, last);
  last = '';
  if (must && !ok) throw new Error('the rest depends on this');
  return ok;
};
const click = (page, name, role = 'button') => page.getByRole(role, { name }).first().click();
/** The menu's Add, then Food: the sheet for this time of day. */
const addFood = async (page) => {
  await page.getByRole('navigation').getByRole('button', { name: /^Add( something)?$/ }).click();
  await click(page, 'Food');
};
/** On the phone, pages with a back arrow have no tab bar: back until it's there. */
const phoneTab = async (page, name) => {
  for (let i = 0; i < 5 && !(await page.getByRole('button', { name: 'Add something' }).count()); i++) {
    await click(page, 'Back');
    await page.waitForTimeout(200);
  }
  await click(page, name);
};
/** The way out of a workout is on the set screen. */
const inWorkout = (page) => page.getByRole('button', { name: 'Finish', exact: true });
const shot = (page, name) => page.screenshot({ path: `${shotsTo}/app-check-${name}.png` });
const TABLES = ['sessions', 'sets', 'foodLog', 'meals', 'usualMeals', 'weighIns', 'phases', 'goals', 'equipmentProfiles', 'pastRecords', 'foods'];

async function everyday() {
  // Food logged on the laptop.
  const before = (await table(phone, 'foodLog')).length;
  await click(lap, 'Eat');
  await addFood(lap);
  await click(lap, /^(Log|Plan) Korean beef and rice/);
  await addFood(lap);
  await click(lap, 'Search');
  await lap.getByPlaceholder('Reis, Skyr').fill('Reis');
  await click(lap, /Reis poliert, roh/);
  await lap.getByLabel('Amount').fill('90');
  await lap.waitForTimeout(200);
  await shot(lap, 'amount');
  await click(lap, /^(Log|Add)\b.*kcal/);
  // The search stays for the next food of the same meal.
  await click(lap, 'Done');
  await until('Phone: food logged on the laptop arrives by itself', async () => (await table(phone, 'foodLog')).length === before + 2, { ms: 26_000 });
  // Not "it was told again": in the morning the made-up lunch at 13:10 is still the last meal, so nothing changes for it.
  await until('Phone: the note after a long gap knows the last meal and which ones are logged', async () => {
    const eaten = (await table(phone, 'foodLog')).filter((e) => e.kind === 'food' && !e.planned);
    const told = await phone.evaluate(() => window.native.filter(([m]) => m === 'setNote').at(-1)?.[1]);
    return told?.ate === Math.max(...eaten.map((e) => e.at)) && eaten.every((e) => told.logged.includes(e.meal));
  });
  await addFood(lap);
  await click(lap, 'Search');
  await lap.getByPlaceholder('Reis, Skyr').fill('pretend');
  await click(lap, 'Search online');
  await until('Laptop: searching online works from the website', () => lap.getByText('Pretend Skyr').count());
  await lap.keyboard.press('Escape');
  await lap.waitForTimeout(150);
  await lap.keyboard.press('Escape');
  await until('Laptop: Esc closes what’s open', async () => !(await lap.getByRole('dialog').count()));

  // "Describe" without a key: by way of claude.ai and the clipboard.
  await addFood(lap);
  await click(lap, 'Describe');
  await lap.getByRole('textbox').last().fill('150 g salmon and rice');
  await click(lap, 'Copy the request for Claude');
  await lap.getByText('paste it into a chat on claude.ai').waitFor();
  check('Laptop: the request for Claude is on the clipboard', /150 g salmon and rice/.test(await lap.evaluate(() => navigator.clipboard.readText())));
  const claude = (name, name_de, grams, k, p, c, f) => ({ name, name_de, prep: 'cooked', grams, amount_given: true, kcal_100g: k, protein_100g: p, carbs_100g: c, fat_100g: f });
  await lap.evaluate((t) => navigator.clipboard.writeText(t), `Here you go:\n\`\`\`json\n${JSON.stringify({ items: [claude('salmon', 'Lachs', 150, 206, 22, 0, 13), claude('rice', 'Reis', 200, 130, 2.7, 28, 0.3)], saved_meal: '' })}\n\`\`\``);
  await click(lap, 'Paste Claude’s answer');
  await until('Laptop: Claude’s answer becomes a list to check', () => lap.getByRole('dialog').getByText(/salmon|Lachs/i).count());
  await shot(lap, 'described');
  await lap.keyboard.press('Escape');
  await lap.keyboard.press('Escape');

  // Tomorrow's dinner planned on the laptop, and a line of my own: the phone has them for the shop.
  await click(lap, 'Next day');
  await click(lap, 'Plan dinner');
  await click(lap, /^Plan Tofu stir-fry/);
  await click(lap, 'All the rest', 'radio');
  await click(lap, /^Your usual|^Plan \d/);
  await lap.getByText(/^Dinner, planned/).waitFor();
  await click(lap, /^Shopping list/);
  await lap.getByPlaceholder(/^Coffee/).fill('Kitchen roll');
  await lap.keyboard.press('Enter');
  await lap.getByRole('checkbox', { name: 'Kitchen roll' }).waitFor();
  await phoneTab(phone, /^Eat$/);
  await click(phone, /^Shopping list/);
  await until('Phone: tomorrow’s dinner from the laptop is on the shopping list, and my own line', async () => (await phone.getByText(/Tofu stir-fry.*\(/).count()) && (await phone.getByRole('checkbox', { name: 'Kitchen roll' }).count()) && (await same('pots')), { nudged: [phone] });
  await click(phone, 'Kitchen roll', 'checkbox');
  await until('Laptop: ticked on the phone is ticked here', () => lap.getByRole('checkbox', { name: 'Kitchen roll', checked: true }).count(), { nudged: [lap] });
  await shot(phone, 'shopping');
  await click(lap, 'Back');

  // A workout started on the laptop.
  await click(lap, 'Train');
  await click(lap, 'Get ready');
  await lap.waitForSelector('text=Feeling ok today');
  await click(lap, /^Start /);
  await inWorkout(lap).waitFor();
  for (let i = 0; i < 4; i++) {
    if (await lap.getByRole('button', { name: 'Skip rest' }).count()) await click(lap, 'Skip rest');
    await click(lap, /^Done/);
    await lap.waitForTimeout(250);
  }
  await until('Phone: the laptop’s sets arrive', async () => (await same('sets')) && (await same('sessions')), { nudged: [phone] });
  await shot(lap, 'workout');
  await lap.goBack();
  await until('Laptop: the browser’s Back stays in Rack', async () => (await lap.getByRole('button', { name: 'Today' }).count()) || (await lap.getByRole('button', { name: /^Get ready|Back to/ }).count()));
  await click(lap, 'Today');
  await click(lap, /Back to your workout/);
  await inWorkout(lap).waitFor();
  await phoneTab(phone, 'Today');
  await until('Phone: offers to go on with that workout', () => phone.getByRole('button', { name: /Back to your workout/ }).count());

  // Both without internet, both change something.
  await lapCtx.setOffline(true);
  await phoneCtx.setOffline(true);
  if (await lap.getByRole('button', { name: 'Skip rest' }).count()) await click(lap, 'Skip rest');
  await click(lap, /^Done/);
  await phone.evaluate(async () => {
    const f = await import('/src/lib/food.ts');
    await f.saveWeighIn(new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10), 86.9);
  });
  await until('Laptop: says it isn’t synced, and that the set is kept', () => lap.getByText(/Not synced\..*not sent yet/).count());
  await shot(lap, 'offline');
  await lapCtx.setOffline(false);
  await phoneCtx.setOffline(false);
  await until('Both changes are on both after the internet is back', async () => (await same('sets')) && (await same('weighIns')) && (await table(lap, 'weighIns')).length === 2, { nudged: [phone, lap] });

  // The laptop's sign-in runs out.
  google.tokens.clear();
  if (await lap.getByRole('button', { name: 'Skip rest' }).count()) await click(lap, 'Skip rest');
  await click(lap, /^Done/);
  await until('Laptop: asks to sign in again', () => lap.getByRole('button', { name: 'Sign in' }).count());
  const asked = google.asked;
  await shot(lap, 'signed-out');
  await click(lap, 'Sign in');
  await until('One click, and the set arrives on the phone', async () => google.asked === asked + 1 && (await same('sets')), { nudged: [phone] });
  await until('Laptop: “Synced” again', () => lap.getByText(/^Synced \d/).count());

  // Google's own time limit: used up before the next call, without a refusal.
  await lap.evaluate(() => sessionStorage.setItem('rack.google.token', JSON.stringify({ token: 'old', until: Date.now() + 30_000 })));
  await lap.reload();
  await until('Laptop: after a reload the data is there at once, only the sign-in is missing', async () => (await lap.getByRole('button', { name: 'Sign in' }).count()) && (await inWorkout(lap).count() + (await lap.getByRole('button', { name: /Back to your workout/ }).count())));
  await click(lap, 'Sign in');
  await until('Laptop: signed in again', () => lap.getByText(/^Synced \d/).count());

  // The website opened without internet: the program from the browser's copy, the data from its database.
  await lap.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => undefined), new Promise((ok) => setTimeout(ok, 4000))]));
  await lapCtx.setOffline(true);
  await lap.goto('about:blank');
  await lap.goto(LAPTOP).catch(() => undefined);
  await until('Laptop: opens without internet, with the workout', async () => (await inWorkout(lap).count()) + (await lap.getByRole('button', { name: /Back to your workout/ }).count()) > 0);
  await until('Laptop: says it isn’t synced', () => lap.getByText(/Not synced/).count());
  await shot(lap, 'opened-offline');
  if (await inWorkout(lap).count()) await click(lap, 'Back');
  await click(lap, 'Eat');
  await addFood(lap);
  await click(lap, 'Search');
  await lap.getByPlaceholder('Reis, Skyr').fill('Magerquark');
  await until('Laptop: finds food without internet', () => lap.getByText('66 kcal').count());
  await shot(lap, 'search-offline');
  await lap.keyboard.press('Escape');
  await lap.waitForTimeout(150);
  await lap.keyboard.press('Escape');
  await lapCtx.setOffline(false);
  await until('Laptop: synced again by itself', () => lap.getByText(/^Synced \d/).count(), { nudged: [lap] });

  // A second tab, and the same meal logged on both at the same time.
  const calls = google.calls.length;
  await lap.waitForTimeout(1500);
  check('Nothing is sent back and forth when nothing changed', !google.calls.slice(calls).some((c) => c.startsWith('PATCH')), google.calls.slice(calls).join(', '));

  // Off the laptop again.
  if (await inWorkout(lap).count()) {
    await click(lap, 'Back');
  }
  await click(lap, 'Settings');
  await click(lap, /^Sync/);
  await click(lap, 'Remove my data from this laptop');
  await lap.getByRole('button', { name: /^Remove/ }).last().click();
  await until('Laptop: back to the sign-in page', () => lap.getByRole('button', { name: 'Sign in with Google' }).count());
  const left = await lap.evaluate(async () => ({ db: (await indexedDB.databases()).map((d) => d.name), keys: [...Object.keys(localStorage), ...Object.keys(sessionStorage)] }));
  check('Laptop: nothing of mine is left in the browser', (await table(lap, 'foodLog')).length === 0 && !left.keys.some((k) => /google/.test(k)), JSON.stringify(left));
  // The two meals and the dinner planned for tomorrow.
  check('Phone: still has everything', (await table(phone, 'foodLog')).length === before + 3);
  await click(lap, 'Sign in with Google');
  await until('Laptop: signing in brings it all back, the open workout included', async () => (await inWorkout(lap).count()) && (await same('sets')) && (await same('foodLog')), { nudged: [phone] });

}

async function phones() {
  await phone.evaluate(async () => (await import('/src/lib/food.ts')).saveWeighIn(new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10), 86.9));
  await until('Laptop: has the second weigh-in too', async () => (await same('weighIns')) && (await table(lap, 'weighIns')).length === 2, { nudged: [phone, lap] });
  // A new phone, with a quick start and a weigh-in of its own, joins later.
  const [newCtx, fresh] = await android('new phone');
  await fresh.goto(PHONE);
  await fresh.evaluate(async () => {
    const m = await import('/src/lib/demoSeed.ts');
    await m.setup(m.today());
    await m.weigh('2026-01-05', 99);
  });
  errors.length = 0;
  await fresh.reload();
  await click(fresh, 'Settings');
  await click(fresh, /^Laptop/);
  await click(fresh, 'Connect Google Drive');
  await fresh.getByText('Use what’s in Drive?').waitFor();
  await shot(fresh, 'joins');
  await click(fresh, 'Cancel');
  await fresh.waitForTimeout(300);
  check('New phone: saying no changes nothing', (await table(fresh, 'weighIns')).length === 1 && !(await fresh.getByText('Last sync').count()));
  await click(fresh, 'Connect Google Drive');
  await click(fresh, 'Use Drive’s');
  await until('New phone: takes over what’s in Drive', () => fresh.getByText('Last sync').count());
  for (const t of TABLES) check(`New phone: same ${t}`, await same(t, fresh), last);
  check('New phone: what it had was saved first', await fresh.evaluate(() => window.native.some(([m, o]) => m === 'writeBackup' && o.kind === 'before-restore' && o.text.includes('99'))));
  await nudge(phone);
  await phone.waitForTimeout(1500);
  check('Old phone: its data didn’t change by that', (await same('weighIns')) && (await table(phone, 'weighIns')).length === 2);

  // What sync costs the phone's battery: how often it asks, with the clock running faster.
  let looks = 0;
  let loads = 0;
  fresh.on('request', (r) => {
    if (!r.url().includes('googleapis.com') || r.method() === 'OPTIONS') return;
    if (/\/drive\/v3\/files\?/.test(r.url())) looks++;
    else loads++;
  });
  const asks = () => fresh.evaluate(() => window.native.filter(([m]) => m === 'driveToken').length);
  const showAs = (state) =>
    fresh.evaluate((state) => {
      Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      if (state === 'visible') window.heard?.resume?.();
    }, state);
  const minutes = async (m) => {
    [looks, loads] = [0, 0];
    const before = await asks();
    for (let i = 0; i < m * 12; i++) {
      await fresh.clock.runFor(5000);
      await new Promise((r) => setTimeout(r, 12));
    }
    return { looks, loads, asks: (await asks()) - before };
  };
  await fresh.clock.install();
  await fresh.reload();
  await fresh.waitForSelector('main h1');
  const open = await minutes(15);
  check(`Phone open for 15 minutes, the laptop just used: asks Drive ${open.looks} times`, open.looks >= 12 && open.looks <= 20, JSON.stringify(open));
  const quiet = await minutes(15);
  check(`15 more minutes, the laptop quiet: ${quiet.looks} times, loads nothing, ${quiet.asks} times for the sign-in`, quiet.looks <= 5 && !quiet.loads && quiet.asks <= 1, JSON.stringify(quiet));
  await showAs('hidden');
  const hidden = await minutes(15);
  check(`15 minutes in the background: ${hidden.looks} times`, !hidden.looks && !hidden.loads, JSON.stringify(hidden));
  looks = 0;
  await showAs('visible');
  await fresh.clock.runFor(1000);
  await new Promise((r) => setTimeout(r, 500));
  check(`Back on screen: looks once (${looks})`, looks === 1);
  await newCtx.close();
}

async function cleanStart() {
  // §11.2 a clean start on the phone, while the laptop is offline with things nobody has heard of.
  const page = async () => {
    await phoneTab(phone, 'Today');
    await click(phone, 'Settings');
    await click(phone, 'Backup');
    await click(phone, 'Clean start…');
  };
  const goButton = phone.getByRole('button', { name: /^(Back up, then start|Choose above)$/ });
  const lastTrained = phone.getByRole('radio', { name: '4–8 weeks ago' });
  await phoneTab(phone, 'Train');
  await click(phone, 'Get ready');
  await phone.waitForSelector('text=Feeling ok today');
  await click(phone, /^Start /);
  await inWorkout(phone).waitFor();
  await click(phone, /^Done/);
  await page();
  check('Clean start: not while a workout is open', (await goButton.isDisabled()) && (await phone.getByRole('alert').getByText('still open').count()));
  await click(phone, 'Cancel');
  await phone.evaluate(async () => {
    const s = await import('/src/lib/session.ts');
    await s.finishSession(await s.activeSession());
  });
  await until('Laptop: that workout arrived, finished', async () => (await same('sessions')) && (await same('sets')), { nudged: [phone, lap] });
  /** Straight into the browser's database: the website has no way in for the check. The stamp is what the app would write. */
  const lapWrites = (table, row, key) =>
    lap.evaluate(
      ([table, row, key]) =>
        new Promise((ok, no) => {
          const r = indexedDB.open('rack');
          r.onsuccess = () => {
            const t = r.result.transaction([table, 'stamps'], 'readwrite');
            t.objectStore(table).put(row);
            t.objectStore('stamps').put({ id: `${table}/${key}`, at: Date.now(), dev: localStorage.getItem('rack.device') });
            t.oncomplete = () => (r.result.close(), ok());
            t.onerror = () => no(t.error);
          };
        }),
      [table, row, key],
    );
  const today = await phone.evaluate(async () => (await import('/src/lib/day.ts')).dayKey());
  const meal = (id, kcal) => ({ id, day: today, meal: 'lunch', at: Date.now(), kind: 'food', name: 'Bread', kcal, protein: 5, carbs: 50, fat: 5, createdAt: Date.now() });
  await lapCtx.setOffline(true);
  await lapWrites('foodLog', meal('old-unsent', 500), 'old-unsent');
  const had = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, (await table(phone, t)).length])));
  await phoneTab(phone, 'Today');
  await page();
  await phone.waitForTimeout(500);
  check('Clean start: not before I say when I last trained', await goButton.isDisabled());
  await lastTrained.click();
  await shot(phone, 'clean-ask');
  await goButton.click();
  await phone.getByText('Nothing was deleted').waitFor();
  check('Clean start: the backup isn’t in the folder, so nothing is deleted', (await Promise.all(TABLES.map(async (t) => (await table(phone, t)).length === had[t]))).every(Boolean));
  await phone.evaluate(() => {
    const files = [];
    window.disk = (method, o) => {
      if (method === 'writeBackup') files.unshift({ name: `${o.kind}-${o.day}-0740.json`, uri: `u${files.length}`, at: Date.now(), size: o.text.length, text: o.text });
      if (method === 'readFile') return { text: files.find((f) => f.uri === o.uri).text };
      if (method === 'writeBackup' || method === 'backups') return { folder: 'Documents/Rack/Backups', files, lastAt: Date.now(), lastName: files[0]?.name ?? null, lastError: null, lastSentAt: 0, written: files[0]?.name };
    };
  });
  await goButton.click();
  await phone.getByText(/before-clean-start-/).waitFor();
  await shot(phone, 'clean-done');
  await click(phone, 'To Today');
  const LOGS = ['sessions', 'sets', 'foodLog', 'weighIns', 'readiness', 'reviews', 'activities', 'pots'];
  const SETUP = ['meals', 'usualMeals', 'equipmentProfiles', 'pastRecords', 'foods'];
  check('Phone: the diary, workouts and weigh-ins are gone', (await Promise.all(LOGS.map(async (t) => (await table(phone, t)).length))).every((n) => n === 0));
  check('Phone: what I set up is still there', (await Promise.all(SETUP.map(async (t) => (await table(phone, t)).length === had[t]))).every(Boolean));
  // Still offline and unaware: an old set corrected, a snack logged now.
  const oldSet = (await table(lap, 'sets'))[0];
  await lapWrites('sets', { ...oldSet, reps: 12 }, oldSet.id);
  await lapWrites('foodLog', meal('snack-now', 150), 'snack-now');
  await nudge(phone);
  await phone.waitForTimeout(1500);
  await lapCtx.setOffline(false);
  await until('Laptop back online: only the snack from after the clean start is left, on both', async () => {
    const food = await Promise.all([phone, lap].map(async (p) => (await table(p, 'foodLog')).map((e) => e.id).join()));
    const others = await Promise.all([phone, lap].flatMap((p) => LOGS.filter((t) => t !== 'foodLog').map(async (t) => (await table(p, t)).length)));
    last = `${food.join(' / ')}; ${others.join()}`;
    return food.every((f) => f === 'snack-now') && others.every((n) => n === 0);
  }, { nudged: [lap, phone] });
  for (const t of [...SETUP, 'phases', 'goals']) check(`After the clean start: same ${t} on both`, (await same(t)) && (await table(lap, t)).length > 0, last);
  const training = await Promise.all([phone, lap].map(async (p) => (await table(p, 'meta')).find((m) => m.key === 'training').value.returnDay));
  check('“Since your return” counts from today on both', training.every((d) => d === today), training.join());
  await lap.reload();
  await lap.waitForSelector('main h1');
  await lap.waitForTimeout(1200);
  await shot(lap, 'clean-today');
}

try {
  // The phone, with some data, switches sync on.
  await phone.goto(PHONE);
  await phone.evaluate(async () => {
    const m = await import('/src/lib/demoSeed.ts');
    const day = m.today();
    await m.setup(day);
    await m.weigh(day, 86.4);
    await m.session('upper-a');
    await m.food(day, { lunch: 'wrap' });
    await m.eatSetup(day, day);
  });
  errors.length = 0; // filling in days of data within a second sets off the guard in lib/live.ts
  await phone.reload();
  await phone.waitForSelector('main h1');
  await click(phone, 'Settings');
  await click(phone, /^Laptop/);
  await click(phone, 'Connect Google Drive');
  await until('Phone: sync is on', () => phone.getByText('Last sync').count(), { must: true });
  const names = () => [...google.files.values()].map((f) => f.name.replace(/^(phone|laptop)-\w+\./, '$1-….')).sort();
  check('Drive holds one folder and the phone’s file', JSON.stringify(names()) === JSON.stringify(['Rack', 'phone-….json.gz']), names().join(', '));
  const sent = () => [...google.files.values()].map((f) => (f.data ? gunzipSync(f.data).toString() : '')).join('');
  check('No photos or key in what’s sent', !/"photos"|"progressPhotos"|aiKey|sk-ant/.test(sent()));

  // The laptop, for the first time.
  await lap.goto(LAPTOP);
  await lap.waitForSelector('h1');
  check('Laptop: shows only the sign-in page', (await lap.getByRole('button').count()) === 1);
  await lap.waitForTimeout(400);
  await shot(lap, 'signin');
  google.refuse = true;
  await click(lap, 'Sign in with Google');
  await until('Laptop: a closed Google window is explained', () => lap.getByRole('alert').count());
  google.refuse = false;
  await click(lap, 'Sign in with Google');
  await until('Laptop: opens with the phone’s data', () => lap.getByRole('button', { name: 'Today' }).count(), { must: true });
  for (const t of TABLES) check(`Same ${t} on both`, (await same(t)) && (await table(lap, t)).length > 0, `${(await table(phone, t)).length} and ${(await table(lap, t)).length}`);
  await shot(lap, 'today');

  await { use: everyday, phones, clean: cleanStart }[PART]();
  check('No errors in either browser', !errors.length, errors.join(' | '));
} catch (e) {
  failed++;
  console.log(`FAILED  stopped: ${e.message.split('\n').slice(0, 6).join('\n        ')}`);
  await shot(lap, 'stopped-laptop');
  await shot(phone, 'stopped-phone');
  if (errors.length) console.log(errors.join('\n'));
  console.log('Drive was asked:', google.calls.slice(-12).join(', '));
}
console.log(`${failed ? `${failed} FAILED` : 'All ok'}, ${Math.round((Date.now() - began) / 1000)} s`);
await browser.close();
await Promise.all([dev.close(), new Promise((ok) => site.httpServer.close(ok))]);
pretend.close();
gate.close();
process.exit(failed ? 1 : 0);

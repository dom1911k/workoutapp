import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { MEAL_SCHEMA, MEAL_SYSTEM } from '../engine/ai';
import { AI_EFFORT, AI_MAX_TOKENS } from '../engine/tuning';
import { callClaude, checkKey, cleanKey, failureText, type AiCall } from './ai';

/**
 * The request to Anthropic, with the network replaced: what is sent, and what each kind of
 * answer or problem turns into. No real key and no real request here; that's on the phone.
 */

const KEY = 'sk-ant-api03-' + 'x'.repeat(40);
const ANSWER = { items: [{ name: 'cooked rice', name_de: 'Reis', prep: 'cooked', grams: 200, amount_given: true, kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28, fat_100g: 0.3 }], saved_meal: '' };

interface Sent {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'retry-after-ms': '1' } });
const message = (o: { text?: string; stop?: string; usage?: Record<string, unknown> } = {}) =>
  json(200, {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: o.text ?? JSON.stringify(ANSWER) }],
    stop_reason: o.stop ?? 'end_turn',
    stop_sequence: null,
    usage: o.usage ?? { input_tokens: 2000, output_tokens: 500 },
  });
const apiError = (status: number, type: string, msg: string) => json(status, { type: 'error', error: { type, message: msg } });

/** A pretend network: answers in turn, and remembers what was sent. */
function net(...replies: (() => Response | Promise<Response>)[]) {
  const sent: Sent[] = [];
  let i = 0;
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    sent.push({ url: req.url, headers: req.headers, body: init?.body ? JSON.parse(String(init.body)) : {} });
    const r = replies[Math.min(i++, replies.length - 1)];
    return r();
  }) as typeof fetch;
  return { f, sent };
}

const call = (f: typeof fetch, o: Partial<AiCall> = {}) => callClaude({ key: KEY, model: 'claude-sonnet-5-5', system: MEAL_SYSTEM, schema: MEAL_SCHEMA as never, text: 'What I ate: 200 g cooked rice', fetch: f, ...o });

describe('a request', () => {
  it('sends one message with the fixed answer structure, capped length and low effort', async () => {
    const { f, sent } = net(() => message());
    const r = await call(f);
    expect(r.why).toBeUndefined();
    expect(r.json).toEqual(ANSWER);
    expect(sent).toHaveLength(1);
    const s = sent[0];
    expect(s.url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    // This version of Anthropic's library sends the key as a bearer token.
    expect(s.headers.get('authorization') ?? s.headers.get('x-api-key')).toContain(KEY);
    expect(s.body.model).toBe('claude-sonnet-5-5');
    expect(s.body.max_tokens).toBe(AI_MAX_TOKENS);
    expect(s.body.output_config).toEqual({ effort: AI_EFFORT, format: { type: 'json_schema', schema: MEAL_SCHEMA } });
    expect(s.body.messages).toHaveLength(1);
    expect(s.body).not.toHaveProperty('temperature');
  });

  it('asks Sonnet with the server-side fallback, Haiku without', async () => {
    const a = net(() => message());
    await call(a.f);
    expect(a.sent[0].headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(a.sent[0].body.fallbacks).toBe('default');
    const b = net(() => message());
    await call(b.f, { model: 'claude-haiku-5-5' });
    expect(b.sent[0].headers.get('anthropic-beta')).toBeNull();
    expect(b.sent[0].body).not.toHaveProperty('fallbacks');
  });

  it('asks once more without the fallback if it is turned down', async () => {
    const { f, sent } = net(() => apiError(400, 'invalid_request_error', 'fallbacks: not available'), () => message());
    const r = await call(f);
    expect(r.json).toEqual(ANSWER);
    expect(sent).toHaveLength(2);
    expect(sent[1].body).not.toHaveProperty('fallbacks');
  });

  it('puts the photo before the text, as a JPEG', async () => {
    const { f, sent } = net(() => message());
    await call(f, { photo: 'AAAA', text: 'Photo of my meal.' });
    const content = (sent[0].body.messages as { content: { type: string; source?: unknown }[] }[])[0].content;
    expect(content.map((c) => c.type)).toEqual(['image', 'text']);
    expect(content[0].source).toEqual({ type: 'base64', media_type: 'image/jpeg', data: 'AAAA' });
  });

  it('counts the cost of what was answered', async () => {
    const { f } = net(() => message({ usage: { input_tokens: 2000, output_tokens: 500 } }));
    const r = await call(f);
    expect(r.usd).toBeCloseTo((2000 * 2 + 500 * 10) / 1e6, 6);
    expect(r.answered).toBe(true);
  });
});

describe('every problem becomes a plain reason, never an error', () => {
  it('a declined request', async () => {
    const r = await call(net(() => message({ stop: 'refusal', text: '' })).f);
    expect(r).toMatchObject({ why: 'refused', answered: true });
  });
  it('an answer that hit the length cap', async () => {
    const r = await call(net(() => message({ stop: 'max_tokens', text: '{"items":[' })).f);
    expect(r.why).toBe('cut-off');
  });
  it('an answer that isn’t JSON', async () => {
    const r = await call(net(() => message({ text: 'Sorry, here is your list:' })).f);
    expect(r.why).toBe('invalid');
  });
  it('a wrong key', async () => {
    const r = await call(net(() => apiError(401, 'authentication_error', 'invalid x-api-key')).f);
    expect(r).toMatchObject({ why: 'key', answered: false, usd: 0 });
  });
  it('no credit left', async () => {
    const r = await call(net(() => apiError(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.')).f);
    expect(r.why).toBe('credit');
  });
  it('Anthropic busy, after one retry', async () => {
    const { f, sent } = net(() => apiError(529, 'overloaded_error', 'Overloaded'));
    const r = await call(f);
    expect(r.why).toBe('busy');
    expect(sent).toHaveLength(2);
  });
  it('no connection', async () => {
    const r = await call(
      (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch,
    );
    expect(r.why).toBe('offline');
  });
  it('no answer in time', async () => {
    const slow = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
    const r = await call(slow, { timeoutMs: 50 });
    expect(r.why).toBe('timeout');
    expect(r.ms).toBeLessThan(5000);
  });
  it('each reason has words', () => {
    for (const w of ['timeout', 'offline', 'invalid', 'refused', 'key', 'credit', 'limit', 'busy', 'cut-off', 'error'] as const) expect(failureText(w).length).toBeGreaterThan(10);
    expect(failureText('limit', '2027-01-01')).toContain('1 January');
  });
});

describe('the key', () => {
  it('is cleaned of spaces and line breaks, and checked for the right start', () => {
    expect(cleanKey(` ${KEY.slice(0, 20)}\n${KEY.slice(20)} `)).toEqual({ key: KEY });
    expect(cleanKey('').problem).toMatch(/Paste/);
    expect(cleanKey('sk-proj-abc').problem).toMatch(/sk-ant-/);
    expect(cleanKey('sk-ant-abc').problem).toMatch(/cut off/);
  });
  it('is checked with a free request', async () => {
    const ok = net(() => json(200, { type: 'model', id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5', created_at: '2026-01-01T00:00:00Z' }));
    expect(await checkKey(KEY, 'claude-sonnet-5-5', ok.f)).toBe('works');
    expect(ok.sent[0].url).toMatch(/\/v1\/models\/claude-sonnet-5-5/);
    expect(await checkKey(KEY, 'claude-sonnet-5-5', net(() => apiError(401, 'authentication_error', 'invalid x-api-key')).f)).toBe('rejected');
    expect(await checkKey(KEY, 'claude-sonnet-5-5', net(() => apiError(529, 'overloaded_error', 'Overloaded')).f)).toBe('unchecked');
  });
});

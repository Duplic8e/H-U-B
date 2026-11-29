import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildPrompt, clearGeminiKey, describePantry, GeminiError, getGeminiKey, setGeminiKey, suggestRecipes, testGeminiKey } from '../src/ai/gemini';
import { PantryDB } from '../src/data/db';
import { createRepo } from '../src/data/repo';
import type { Item } from '../src/data/types';

const KEY = 'AIzaFAKE_test_key_1234';
const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({ id, updatedAt: '', name, quantity: 1, ...extra });
const PANTRY = [
  item('b:1', 'Chopped tomatoes, 400 g', { brand: 'Mutti', quantity: 2 }),
  item('b:2', 'Spaghetti', { expiresOn: '2026-11-21' }),
  item('b:3', 'Takis Fuego'),
  item('b:4', '', { lookup: 'pending' }),
];
const answer = (recipes: unknown, finishReason = 'STOP') => new Response(JSON.stringify({ candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify({ recipes }) }] } }] }), { status: 200 });
const PASTA = { title: 'Tomato spaghetti', summary: 'Quick and cosy.', minutes: 20, servings: 2, kcalPerServing: 450,
  ingredients: [{ name: 'spaghetti', amount: '200 g', pantry: 1 }, { name: 'chopped tomatoes', amount: '1 can', pantry: 2 }, { name: 'garlic', amount: '2 cloves', pantry: 0 }, { name: 'ghost', amount: '1', pantry: 99 }],
  steps: ['1. Boil the spaghetti.', 'Warm the tomatoes.', ' '] };

beforeEach(() => { localStorage.clear(); });

describe('the Gemini key', () => {
  it('is kept on this device only, and can be removed', () => {
    expect(getGeminiKey()).toBeNull();
    setGeminiKey(`  ${KEY} `);
    expect(getGeminiKey()).toBe(KEY);
    clearGeminiKey();
    expect(getGeminiKey()).toBeNull();
  });
  it('is never part of the backup or the export', async () => {
    setGeminiKey(KEY);
    const repo = createRepo(new PantryDB('gemini-backup'));
    await repo.saveItem({ name: 'Rice', quantity: 1 });
    await repo.saveRecipe({ title: 'Rice', source: 'mine', ingredients: [{ name: 'rice', amount: '1 cup' }], steps: ['Cook.'] });
    expect(JSON.stringify(await repo.dumpAll())).not.toContain(KEY);
  });
});

describe('asking Gemini for recipes', () => {
  it('sends the key in a header (not the address), and only names, counts and dates', async () => {
    let url = '', init: RequestInit = {};
    await suggestRecipes(PANTRY, '2026-11-19', { quick: true, request: 'something warm' }, async (u, i) => { url = u; init = i!; return answer([PASTA]); }, KEY);
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:streamGenerateContent?alt=sse');
    expect(url).not.toContain(KEY);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(String(init.body));
    expect(body.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: { type: 'object', required: ['recipes'] }, thinkingConfig: { thinkingLevel: 'LOW' } });
    const prompt = body.contents[0].parts[0].text as string;
    expect(prompt).toContain('1. Spaghetti x1, expires in 2 days');
    expect(prompt).toContain('2. Chopped tomatoes, 400 g (Mutti) x2');
    expect(prompt).toContain('30 minutes or less');
    expect(prompt).toContain('"something warm"');
    expect(prompt).not.toMatch(/b:1|b:2/);
  });

  it('links ingredients to pantry items and cleans the answer up', async () => {
    const [r] = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => answer([PASTA, { title: 'No steps', ingredients: [{ name: 'x', amount: '', pantry: 0 }], steps: [] }]), KEY);
    expect(r).toEqual({ ...PASTA, appliances: [], ingredients: [{ name: 'spaghetti', amount: '200 g', itemId: 'b:2' }, { name: 'chopped tomatoes', amount: '1 can', itemId: 'b:1' }, { name: 'garlic', amount: '2 cloves' }, { name: 'ghost', amount: '1' }], steps: ['Boil the spaghetti.', 'Warm the tomatoes.'] });
  });

  it('switches to the newest Flash model when the default name is gone, and remembers it', async () => {
    const asked: string[] = [];
    const fake = async (u: string) => {
      asked.push(u.replace('https://generativelanguage.googleapis.com/v1beta/', ''));
      if (u.includes('gemini-flash-latest')) return new Response('{}', { status: 404 });
      if (u.includes('/models?')) return new Response(JSON.stringify({ models: [
        { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.6-flash-lite', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-9-flash', supportedGenerationMethods: ['embedContent'] },
      ] }));
      return answer([PASTA]);
    };
    await suggestRecipes(PANTRY, '2026-11-19', {}, fake, KEY);
    expect(asked).toEqual(['models/gemini-flash-latest:streamGenerateContent?alt=sse', 'models?pageSize=200', 'models/gemini-3.6-flash:streamGenerateContent?alt=sse']);
    asked.length = 0;
    await suggestRecipes(PANTRY, '2026-11-19', {}, fake, KEY);
    expect(asked).toEqual(['models/gemini-3.6-flash:streamGenerateContent?alt=sse']);
  });

  it('explains each way it can fail', async () => {
    const fail = (f: () => Promise<Response>, key: string | null = KEY) => suggestRecipes(PANTRY, '2026-11-19', {}, f, key).then(() => null, (e: GeminiError) => e.kind);
    expect(await fail(async () => answer([PASTA]), null)).toBe('no_key');
    expect(await fail(async () => new Response(JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } }), { status: 400 }))).toBe('bad_key');
    expect(await fail(async () => new Response('{}', { status: 429 }))).toBe('quota');
    expect(await fail(async () => answer([PASTA], 'SAFETY'))).toBe('blocked');
    expect(await fail(async () => new Response(JSON.stringify({ promptFeedback: { blockReason: 'OTHER' } })))).toBe('blocked');
    expect(await fail(async () => new Response(JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"recipes": [{"title": "Cut o' }] } }] })))).toBe('bad_response');
    expect(await fail(async () => answer([]))).toBe('bad_response');
    expect(await fail(() => Promise.reject(new TypeError('Failed to fetch')))).toBe('network');
  });

  it('checks a key without spending recipe quota', async () => {
    let url = '';
    await testGeminiKey(KEY, async (u) => { url = u; return new Response('{"models": []}'); });
    expect(url).toContain('/models?');
    await expect(testGeminiKey('nope', async () => new Response('{}', { status: 403 }))).rejects.toMatchObject({ kind: 'bad_key' });
  });

  it('describes the pantry soonest-expiring first, leaving out nameless items', () => {
    const { text, byNumber } = describePantry(PANTRY, '2026-11-19');
    expect(text.split('\n')).toEqual(['1. Spaghetti x1, expires in 2 days', '2. Chopped tomatoes, 400 g (Mutti) x2', '3. Takis Fuego x1']);
    expect(byNumber.get(3)?.id).toBe('b:3');
    expect(buildPrompt('', { onlyHave: true })).toContain('Use only pantry items');
  });
});

describe('appliances and units', () => {
  it('limits recipes to the kitchen\'s appliances, in the prompt and the answer schema', async () => {
    let body: { contents: Array<{ parts: Array<{ text: string }> }>; generationConfig: { responseJsonSchema: { properties: { recipes: { items: { properties: { appliances: unknown } } } } } } } | undefined;
    const kitchen = ['Air fryer', 'Microwave'];
    const result = await suggestRecipes([item('m:chicken-thigh:freezer', 'Chicken thighs (frozen)', { quantity: 6, unit: 'pieces' })], '2026-11-26', { appliances: kitchen }, async (_u, i) => {
      body = JSON.parse(String(i!.body));
      return answer([
        { ...PASTA, title: 'Air fryer thighs', appliances: ['Air fryer'] },
        { ...PASTA, title: 'Oven roast', appliances: ['Oven', 'Air fryer'] },
        { ...PASTA, title: 'No-cook salad', appliances: [] },
      ]);
    }, KEY);
    const prompt = body!.contents[0]!.parts[0]!.text;
    expect(prompt).toContain('1. Chicken thighs (frozen) x6 pieces');
    expect(prompt).toContain('only these appliances: Air fryer, Microwave');
    expect(body!.generationConfig.responseJsonSchema.properties.recipes.items.properties.appliances).toEqual({ type: 'array', description: 'Every appliance the recipe uses.', items: { type: 'string', enum: kitchen } });
    expect(result.map((r) => r.title)).toEqual(['Air fryer thighs', 'No-cook salad']);
    expect(result[0]!.appliances).toEqual(['Air fryer']);
  });
  it('leaves appliances open when none are set', async () => {
    let prompt = '';
    const [r] = await suggestRecipes(PANTRY, '2026-11-19', {}, async (_u, i) => { prompt = JSON.parse(String(i!.body)).contents[0].parts[0].text; return answer([{ ...PASTA, appliances: ['Oven'] }]); }, KEY);
    expect(prompt).not.toContain('appliances');
    expect(r!.appliances).toEqual(['Oven']);
  });
});

/** A server-sent-events body, delivered piece by piece, optionally stalling or breaking partway. */
function sse(pieces: string[], opts: { stallAfter?: number; breakAfter?: number; delayMs?: number } = {}) {
  let i = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (opts.breakAfter !== undefined && i === opts.breakAfter) { controller.error(new TypeError('network connection was lost')); return; }
      if (opts.stallAfter !== undefined && i === opts.stallAfter) { await new Promise(() => {}); }
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      if (i >= pieces.length) { controller.close(); return; }
      controller.enqueue(new TextEncoder().encode(pieces[i++]!));
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const event = (text: string, finishReason?: string) => `data: ${JSON.stringify({ candidates: [{ ...(finishReason ? { finishReason } : {}), content: { parts: [{ text }] } }] })}\r\n\r\n`.replace(/\r\n/g, '\n');

describe('a streamed answer', () => {
  const full = JSON.stringify({ recipes: [PASTA, { ...PASTA, title: 'Second' }] });
  const halves = [full.slice(0, 120), full.slice(120, 400), full.slice(400)];

  it('is put together from its pieces, reporting progress, even when events are split across reads', async () => {
    const seen: number[] = [];
    const evts = [event(halves[0]!), event(halves[1]!), event(halves[2]!, 'STOP')].join('');
    const raw = [evts.slice(0, 50), evts.slice(50, 333), evts.slice(333)];
    const result = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => sse(raw), KEY, (p) => seen.push(p.recipes));
    expect(result.map((r) => r.title)).toEqual(['Tomato spaghetti', 'Second']);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(2);
  });

  it('skips thinking parts', async () => {
    const thought = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }] } }] })}\n\n`;
    const result = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => sse([thought, event(full, 'STOP')]), KEY);
    expect(result).toHaveLength(2);
  });

  it('gives up when the stream goes quiet, and when it takes too long overall', async () => {
    const quiet = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => sse([event(halves[0]!)], { stallAfter: 1 }), KEY, undefined, { idleMs: 30, totalMs: 5000 }).catch((e: GeminiError) => e);
    expect(quiet).toMatchObject({ kind: 'timeout', message: expect.stringMatching(/stopped answering/) });
    const slow = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => sse(Array.from({ length: 1000 }, () => ': keep-alive\n\n'), { delayMs: 10 }), KEY, undefined, { idleMs: 5000, totalMs: 60 }).catch((e: GeminiError) => e);
    // A stream that keeps sending without finishing is cut off too.
    expect(slow).toMatchObject({ kind: 'timeout', message: expect.stringMatching(/taking too long/) });
    const never = await suggestRecipes(PANTRY, '2026-11-19', {}, (_u, init) => new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))), KEY, undefined, { idleMs: 30, totalMs: 5000 }).catch((e: GeminiError) => e);
    expect(never).toMatchObject({ kind: 'timeout' });
  });

  it('says so when the connection drops partway', async () => {
    const dropped = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => sse([event(halves[0]!), event(halves[1]!)], { breakAfter: 1 }), KEY).catch((e: GeminiError) => e);
    expect(dropped).toMatchObject({ kind: 'network', message: expect.stringMatching(/dropped while it was writing/) });
  });

  it('asks again without a thinking level when the model refuses one, and remembers', async () => {
    const bodies: Array<{ generationConfig: { thinkingConfig?: unknown } }> = [];
    const fake = async (_u: string, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body));
      bodies.push(body);
      if (body.generationConfig.thinkingConfig) return new Response(JSON.stringify({ error: { code: 400, message: 'Thinking level is not supported for this model.' } }), { status: 400 });
      return answer([PASTA]);
    };
    await suggestRecipes(PANTRY, '2026-11-19', {}, fake, KEY);
    await suggestRecipes(PANTRY, '2026-11-19', {}, fake, KEY);
    expect(bodies.map((b) => !!b.generationConfig.thinkingConfig)).toEqual([true, false, false]);
  });
});

describe('when Gemini is overloaded', () => {
  const busy = () => new Response(JSON.stringify({ error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } }), { status: 503 });
  const models = () => new Response(JSON.stringify({ models: [
    { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.6-flash-lite', supportedGenerationMethods: ['generateContent'] },
  ] }));
  const quick = { idleMs: 5000, totalMs: 5000, retryMs: [1, 1] };

  it('waits and asks again, saying so', async () => {
    let n = 0;
    const notes: string[] = [];
    const result = await suggestRecipes(PANTRY, '2026-11-19', {}, async () => (++n < 3 ? busy() : answer([PASTA])), KEY, (p) => { if (p.note) notes.push(p.note); }, quick);
    expect(result).toHaveLength(1);
    expect(n).toBe(3);
    expect(notes).toEqual(['Gemini is busy, trying again (2 of 3)…', 'Gemini is busy, trying again (3 of 3)…']);
  });

  it('then tries the other Flash models this key has', async () => {
    const asked: string[] = [];
    const result = await suggestRecipes(PANTRY, '2026-11-19', {}, async (u) => {
      const path = u.replace('https://generativelanguage.googleapis.com/v1beta/', '');
      asked.push(path);
      if (path.startsWith('models?')) return models();
      return path.includes('gemini-3.5-flash:') ? answer([PASTA]) : busy();
    }, KEY, undefined, quick);
    expect(result).toHaveLength(1);
    expect(asked.filter((p) => p.includes(':stream'))).toEqual([
      'models/gemini-flash-latest:streamGenerateContent?alt=sse', 'models/gemini-flash-latest:streamGenerateContent?alt=sse', 'models/gemini-flash-latest:streamGenerateContent?alt=sse',
      'models/gemini-3.6-flash:streamGenerateContent?alt=sse', 'models/gemini-3.5-flash:streamGenerateContent?alt=sse',
    ]);
    // The overload is temporary: the next request starts from the usual model again.
    expect(localStorage.getItem('pantry-gemini-model')).toBeNull();
  });

  it('says plainly that it is Google\'s side when every model is overloaded', async () => {
    const err = await suggestRecipes(PANTRY, '2026-11-19', {}, async (u) => (u.includes('/models?') ? models() : busy()), KEY, undefined, quick).catch((e: GeminiError) => e);
    expect(err).toMatchObject({ kind: 'busy', message: expect.stringMatching(/overloaded right now \(error 503 from Google\)/) });
  });
});

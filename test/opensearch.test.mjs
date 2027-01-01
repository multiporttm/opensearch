import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, convert } from '../lib/math.mjs';
import { knowledgeAnswer } from '../lib/knowledge.mjs';
import { search, shape } from '../lib/searxng.mjs';
import { instantAnswer } from '../lib/instant.mjs';
import { composeSystemPrompt } from '../lib/ask-prompt.mjs';
import { onRequestGet as searchApi } from '../functions/api/search.js';
import { onRequestPost as askApi } from '../functions/api/ask.js';

import { multiportResults } from '../lib/site-index.mjs';
import { onRequestGet as apiSearch } from '../functions/api/v1/search.js';
import { onRequestPost as makeKey, onRequestDelete as revokeKey } from '../functions/api/v1/keys.js';

const offline = async () => { throw new Error('offline'); };

test('calculator', () => {
  assert.equal(calculate('2+3*4').answer, '14');
  assert.equal(calculate('what is 15% of 80?').answer, '12');
  assert.equal(calculate('sqrt(16)^2').answer, '16');
  assert.equal(calculate('-2^2').answer, '-4');
  assert.equal(calculate('1,000 x 3').answer, '3,000');
  for (const q of ['iphone 15', '2026-10-01', '555-1234', '2019-2024', '24/7', '1/0', 'constructor(1)', 'process.exit(1)', 'c++ 20']) assert.equal(calculate(q), null, q);
});

test('unit conversion', () => {
  assert.equal(convert('10 km to miles').answer, '6.213712 mi');
  assert.equal(convert('100 f in c').answer, '37.78 °C');
  assert.equal(convert('5 kg to meters'), null);
});

test('PortAI knowledge answers Multiport questions', () => {
  assert.equal(knowledgeAnswer('who made multiport').title, 'About Multiport');
  assert.match(knowledgeAnswer('multiport').text, /Michael Elyan/);
  assert.equal(knowledgeAnswer('qzxv blorp'), null);
});

test('search sends the key and keeps only web links', async () => {
  let sent;
  const out = await search({ SEARXNG_KEY: 'k' }, { q: 'x' }, async (url, init) => {
    sent = { url, headers: init.headers };
    return new Response(JSON.stringify({ results: [{ url: 'javascript:alert(1)' }, { url: 'https://a.example', title: 'A' }, { url: 'https://a.example' }] }));
  });
  assert.equal(sent.headers['X-PortAI-Key'], 'k');
  assert.equal(sent.url.host, 'search.multiportllc.com');
  assert.deepEqual(out.results.map((r) => r.url), ['https://a.example']);
  assert.equal(shape({ infoboxes: [{ content: 'c', id: 'javascript:1' }] }).infobox.url, '');
});

test('search API explains a missing key', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 403 }));
  const res = await searchApi({ request: new Request('https://x.example/api/search?q=hi'), env: {} });
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /SEARXNG_KEY/);
});

test('instant answer still works when the network does not', async () => {
  assert.equal((await instantAnswer('6*7', offline)).text, '42');
  assert.equal(await instantAnswer('qzxv blorp', offline), null);
});

test('Ask PortAI grounds the model and rejects other sites', async (t) => {
  assert.match(composeSystemPrompt('who made portai', [{ title: 'T', url: 'https://a.example', content: 'c' }]), /Michael Elyan[\s\S]*web_results/);
  t.mock.method(globalThis, 'fetch', offline);
  let seen;
  const env = { AI: { run: async (model, input) => { seen = input; return { response: 'Hello' }; } } };
  const post = (origin) => askApi({ env, request: new Request('https://x.example/api/ask', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ q: 'who made portai' }) }) });
  assert.equal((await (await post('https://x.example')).json()).text, 'Hello');
  assert.equal(seen.messages[1].content, 'who made portai');
  assert.equal((await post('https://evil.example')).status, 403);
});

test('Multiport index puts our pages first and skips hardware', () => {
  assert.equal(multiportResults('multiport')[0].url, 'https://multiportllc.com/');
  assert.equal(multiportResults('multiport').length, 5);
  assert.equal(multiportResults('multiport games')[0].title, 'Multiport Games');
  assert.equal(multiportResults('portai')[0].title, 'PortAI');
  for (const q of ['multiport usb hub', 'multiport valve', 'free games', 'fonts']) assert.deepEqual(multiportResults(q), [], q);
});

test('API keys work until revoked', async (t) => {
  const keys = new Set();
  const db = { prepare: (sql) => ({ bind: (...a) => ({
    first: async () => (sql.includes('FROM api_keys') ? (keys.has(a[0]) ? 1 : null) : { value: 'salt' }),
    run: async () => { if (sql.startsWith('INSERT INTO api_keys')) keys.add(a[0]); if (sql.startsWith('DELETE FROM api_keys')) keys.delete(a[0]); },
  }) }), batch: async (s) => s.map(() => ({ results: [{ count: 1 }] })) };
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ results: [{ url: 'https://a.example', title: 'A' }] })));
  const env = { DB: db };
  const req = (path, method, key) => ({ env, request: new Request(`https://x.example${path}`, { method, headers: key ? { Authorization: `Bearer ${key}` } : {} }) });
  const { key } = await (await makeKey(req('/api/v1/keys', 'POST'))).json();
  assert.equal((await apiSearch(req('/api/v1/search?q=hi', 'GET'))).status, 401);
  assert.equal((await (await apiSearch(req('/api/v1/search?q=hi', 'GET', key))).json()).results[0].title, 'A');
  await revokeKey(req('/api/v1/keys', 'DELETE', key));
  assert.equal((await apiSearch(req('/api/v1/search?q=hi', 'GET', key))).status, 401);
});

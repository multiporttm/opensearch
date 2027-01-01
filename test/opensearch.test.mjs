import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, convert } from '../lib/math.mjs';
import { knowledgeAnswer } from '../lib/knowledge.mjs';
import { search, shape } from '../lib/searxng.mjs';
import { instantAnswer } from '../lib/instant.mjs';
import { composeSystemPrompt } from '../lib/ask-prompt.mjs';
import { onRequestGet as searchApi } from '../functions/api/search.js';
import { onRequestPost as askApi } from '../functions/api/ask.js';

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

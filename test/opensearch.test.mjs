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

import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { crawl, publicHost, disallowed, parsePage } from '../lib/crawl.mjs';
import { saveSite, searchIndex } from '../lib/index-store.mjs';
import { onRequestPost as consolePost, onRequestGet as consoleGet } from '../functions/api/console.js';
import { sha256 } from '../lib/cache.mjs';

import { stamp, pages } from '../scripts/stamp.mjs';

import { isBlocked } from '../lib/blocked.mjs';

import { pack, listed, urlKey } from '../lib/blockhash.mjs';

import { startCrawl, stepCrawl } from '../lib/crawler.mjs';
import { addClick, clickReport, countable } from '../lib/clicks.mjs';
import { officialResults } from '../lib/official.mjs';
import { isClickFix } from '../lib/crawl.mjs';

import { onRequestPost as clickApi } from '../functions/api/click.js';

import { countViews, countCited } from '../lib/views.mjs';
import { performance as sitePerformance, tips, blocks } from '../lib/report.mjs';

import { onRequestGet as loginGet } from '../functions/auth/login.js';
import { onRequestGet as callbackGet } from '../functions/auth/callback.js';

import { onRequestGet as statsGet } from '../functions/api/stats.js';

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
  assert.equal(knowledgeAnswer('google'), null); // general notes go to the AI, not onto the page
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
  assert.equal(multiportResults('multiport')[0].url, 'https://www.multiportllc.com/');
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

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => (/returning/i.test(sql) ? { results: db.prepare(sql).all(...args) } : (db.prepare(sql).run(...args), { results: [] })),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}
const site = (pages) => async (url) => {
  const body = pages[new URL(url).pathname];
  return body === undefined ? new Response('', { status: 404 }) : new Response(body, { headers: { 'Content-Type': 'text/html' } });
};

test('crawler stays public, obeys robots and noindex', async () => {
  for (const bad of ['localhost', '127.0.0.1', 'http://[::1]/', 'router.local', 'a.com:8080']) assert.equal(publicHost(bad), '', bad);
  assert.deepEqual(disallowed('User-agent: *\nDisallow: /private'), ['/private']);
  const pages = await crawl('a.com', { fetchImpl: site({
    '/robots.txt': 'User-agent: *\nDisallow: /private',
    '/': '<title>Home</title><body><a href="/two">2</a><a href="/private">p</a><a href="/hidden">h</a><a href="https://other.com/">o</a>',
    '/two': '<title>Two</title>Purple bananas', '/private': '<title>No</title>', '/hidden': '<meta name="robots" content="noindex"><title>No</title>',
  }) });
  assert.deepEqual(pages.map((p) => p.title), ['Home', 'Two']);
});

test('own index is searchable', async () => {
  const db = d1();
  await saveSite(db, 'a.com', [{ url: 'https://a.com/two', title: 'Two', description: '', text: 'Purple bananas' }]);
  assert.equal((await searchIndex(db, 'purple "bananas" OR'.replace(' OR', '')))[0].url, 'https://a.com/two');
  assert.deepEqual(await searchIndex(db, 'purple apples'), []);
});

test('Console indexes a site only after it is verified', async (t) => {
  const db = d1();
  const auth = await signedIn(db);
  const pages = { '/': '<title>Mine</title>' };
  t.mock.method(globalThis, 'fetch', site(pages));
  const call = async (body) => (await consolePost({ env: { DB: db }, request: new Request('https://x.example/api/console', { method: 'POST', headers: auth, body: JSON.stringify(body) }) })).json();
  const { token } = await call({ action: 'add', host: 'a.com' });
  assert.match((await call({ action: 'index', host: 'a.com' })).error, /Verify/);
  assert.match((await call({ action: 'verify', host: 'a.com' })).error, /not found/);
  pages['/'] = `<meta name="opensearch-verification" content="${token}"><title>Mine</title>`;
  assert.equal((await call({ action: 'verify', host: 'a.com' })).indexed, 1);
  const list = await (await consoleGet({ env: { DB: db }, request: new Request('https://x.example/api/console', { headers: auth }) })).json();
  assert.equal(list.sites[0].indexed, 1);
  for (const u of ['https://a.com/never-indexed', 'https://www.a.com/other', 'https://www.a.com/other', 'https://nota.com/x', 'https://a.com.evil.net/']) await addClick(db, u);
  const after = await (await consoleGet({ env: { DB: db }, request: new Request('https://x.example/api/console', { headers: auth }) })).json();
  assert.equal(after.sites[0].clicks.total, 3);
  assert.deepEqual(after.sites[0].clicks.links.map((l) => l.url), ['https://www.a.com/other', 'https://a.com/never-indexed']);
});

test('pages ask for the current CSS, scripts and logo (npm run stamp)', () => {
  for (const page of pages) assert.equal(fs.readFileSync(page, 'utf8'), stamp(fs.readFileSync(page, 'utf8')), String(page));
});

test('blocked sites stay out, look-alike names do not match', () => {
  for (const u of ['https://www.9minecraft.net/', 'https://builds.9minecraft.net/search/', 'https://www.youtube.com/@9minecraftofficial']) assert.ok(isBlocked(u), u);
  for (const u of ['https://not9minecraft.net/', 'https://www.youtube.com/@minecraft', 'https://www.minecraft.net/']) assert.ok(!isBlocked(u), u);
});

test('security lists block domains with subdomains, and exact addresses', () => {
  const table = pack(['bad.example', urlKey('http://shared.github.io/phish?x=1'), ...Array.from({ length: 5000 }, (_, i) => `n${i}.test`)]);
  for (const u of ['https://bad.example/a', 'https://login.bad.example/', 'https://shared.github.io/phish?x=1', 'https://n4999.test/']) assert.ok(listed(table, u), u);
  for (const u of ['https://notbad.example/', 'https://example/', 'https://shared.github.io/', 'https://shared.github.io/phish', 'https://github.io/']) assert.ok(!listed(table, u), u);
});

test('reported domains, loader files, toll look-alikes and ClickFix pages', () => {
  for (const u of ['https://offlice365.com/', 'https://books.ttc.edu.sg/x', 'https://cdn.example.com/a/Farmutils-Loader.jar', 'https://sunpass-tollpay.top/', 'https://e-zpass.invoice-help.com/']) assert.ok(isBlocked(u), u);
  for (const u of ['https://ttc.edu.sg/', 'https://www.sunpass.com/pay', 'https://www.ezpassnj.com/paytoll', 'https://ezpassmd.com/', 'https://www.paypal.com/', 'https://office365.com/']) assert.ok(!isBlocked(u), u);
  const lure = "<title>Check</title>Verify you are human<script>navigator.clipboard.writeText('powershell -enc AAAA')</script>";
  assert.equal(parsePage(lure, 'https://a.com/').noindex, true);
  assert.equal(parsePage('<title>Docs</title>Run powershell to install. Solve the captcha.', 'https://a.com/').noindex, false);
});

test('userinfo tricks, CrashFix, ConsentFix and official AI tool sites', () => {
  assert.ok(isBlocked('https://paypal.com@evil.example/login'));
  assert.ok(isBlocked('https://x.example/Farmutils%2DLoader.jar'));
  assert.ok(isClickFix("Your browser has crashed<script>navigator.clipboard.writeText('powershell -w hidden')</script>"));
  assert.ok(isClickFix('To verify your sign-in, paste the localhost URL here'));
  assert.ok(!isClickFix('How to fix this error: open PowerShell and read the log.'));
  assert.equal(officialResults('download claude desktop')[0].url, 'https://claude.com/download');
  assert.deepEqual(officialResults('claude monet paintings'), []);
});

test('the crawler works through a whole site in steps and forgets removed pages', async () => {
  const db = d1();
  const pages = { '/': `<title>Home</title>${Array.from({ length: 25 }, (_, i) => `<a href="/p${i}">x</a>`).join('')}` };
  for (let i = 0; i < 25; i++) pages[`/p${i}`] = `<title>Page ${i}</title>word${i}`;
  const run = async () => { await startCrawl(db, 'a.com', site(pages)); let s; do s = await stepCrawl(db, 'a.com', site(pages)); while (!s.done); return s; };
  assert.equal((await run()).indexed, 26);
  delete pages['/p3'];
  assert.equal((await run()).indexed, 25);
  assert.deepEqual(await searchIndex(db, 'word3'), []);
  assert.equal((await searchIndex(db, 'word24')).length, 1);
});

test('clicks are counted per address without search words', async () => {
  assert.equal(countable('https://a.com/s?q=secret#x'), 'https://a.com/s');
  assert.equal(countable('https://www.youtube.com/watch?v=abc&t=3'), 'https://www.youtube.com/watch?v=abc');
  assert.equal(countable('javascript:alert(1)'), '');
  const db = d1();
  for (const u of ['https://a.com/x', 'https://a.com/x?q=1', 'https://b.org/']) await addClick(db, u);
  const r = await clickReport(db);
  assert.equal(r.days.at(-1).n, 3);
  assert.equal(r.days.length, 28);
  assert.deepEqual({ ...r.links[0] }, { url: 'https://a.com/x', n: 2 });
  assert.deepEqual(r.sites.map((s) => [s.site, s.n]), [['a.com', 2], ['b.org', 1]]);
});

test('a clicks-only site is verified but never crawled', async (t) => {
  const db = d1();
  const auth = await signedIn(db);
  const pages = { '/': '<title>Mine</title>' };
  t.mock.method(globalThis, 'fetch', site(pages));
  const headers = auth;
  const call = async (body) => (await consolePost({ env: { DB: db }, request: new Request('https://x.example/api/console', { method: 'POST', headers, body: JSON.stringify(body) }) })).json();
  const { token } = await call({ action: 'add', host: 'b.com' });
  pages['/'] = `<meta name="opensearch-verification" content="${token}">`;
  assert.equal((await call({ action: 'verify', host: 'b.com', clicksOnly: true })).indexed, 0);
  assert.match((await call({ action: 'url', host: 'b.com', url: 'https://b.com/x' })).error, /clicks only/);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM crawls').first()).n, 0);
  await addClick(db, 'https://b.com/x');
  const list = await (await consoleGet({ env: { DB: db }, request: new Request('https://x.example/api/console', { headers }) })).json();
  assert.deepEqual([list.sites[0].clicksOnly, list.sites[0].clicks.total, list.sites[0].indexed], [true, 1, 0]);
});

test('a DNS TXT record alone verifies a site', async (t) => {
  const db = d1();
  const auth = await signedIn(db);
  let record = '';
  t.mock.method(globalThis, 'fetch', async (url) => (String(url).startsWith('https://cloudflare-dns.com/')
    ? new Response(JSON.stringify({ Answer: [{ data: '"v=spf1 -all"' }, { data: record }] }), { headers: { 'Content-Type': 'application/dns-json' } })
    : new Response('', { status: 404 })));
  const call = async (body) => (await consolePost({ env: { DB: db }, request: new Request('https://x.example/api/console', { method: 'POST', headers: auth, body: JSON.stringify(body) }) })).json();
  const { token } = await call({ action: 'add', host: 'c.com' });
  assert.match((await call({ action: 'verify', host: 'c.com', clicksOnly: true })).error, /not found/);
  record = `"opensearch-verification=${token}"`;
  assert.equal((await call({ action: 'verify', host: 'c.com', clicksOnly: true })).done, true);
});

test('clicks are counted from our own pages only', async () => {
  const db = d1();
  const send = (headers) => clickApi({ env: { DB: db }, request: new Request('https://x.example/api/click', { method: 'POST', headers, body: JSON.stringify({ url: 'https://a.com/' }) }) });
  await send({ Origin: 'https://x.example' });
  await send({ Origin: 'null', 'Sec-Fetch-Site': 'same-origin' });
  await send({ Origin: 'null', 'Sec-Fetch-Site': 'cross-site' });
  await send({ Origin: 'https://evil.example' });
  assert.equal((await clickReport(db)).days.at(-1).n, 2);
});

test('Console reports: views, position, reasons, tips and AI access', async (t) => {
  const db = d1();
  await db.prepare("INSERT INTO sites (host, owner, verified, indexed_at) VALUES ('a.com', 'o', 1, 0)").run();
  await countViews(db, [{ url: 'https://other.org/' }, { url: 'https://www.a.com/x?q=1' }]);
  await countViews(db, [{ url: 'https://www.a.com/x' }], 21);
  await countCited(db, [{ url: 'https://a.com/y' }]);
  await addClick(db, 'https://www.a.com/x');
  const p = await sitePerformance(db, 'a.com');
  assert.deepEqual([p.clicks, p.shown, p.position, p.ctr, p.topThree, p.cited], [1, 2, 11.5, 50, 50, 1]);

  const pages = { '/': '<title>Home page of A</title><a href="/gone">g</a><a href="/secret">s</a>', '/robots.txt': 'User-agent: *\nDisallow: /secret' };
  await startCrawl(db, 'a.com', site(pages));
  let state; do state = await stepCrawl(db, 'a.com', site(pages)); while (!state.done);
  const { results } = await db.prepare('SELECT url, reason FROM queue WHERE done = 2 ORDER BY url').all();
  assert.deepEqual(results.map((r) => r.reason), ['The server answered 404', 'Blocked by robots.txt']);

  assert.ok(tips([{ url: 'u', title: 'Hi', description: '', size: 5 }]).length >= 3);
  assert.equal(blocks('User-agent: GPTBot\nDisallow: /', 'GPTBot'), true);
  assert.equal(blocks('User-agent: GPTBot\nDisallow: /', 'ClaudeBot'), false);
});

test('Sign in with Multiport: only this browser\'s own sign-in, then sites belong to the account', async (t) => {
  const db = d1();
  const login = loginGet({ request: new Request('https://x.example/auth/login') });
  const state = login.headers.get('Set-Cookie').match(/os_state=([0-9a-f]+)/)[1];
  assert.match(login.headers.get('Location'), /^https:\/\/oauth\.multiportllc\.com\/connect\?url=/);
  t.mock.method(globalThis, 'fetch', async (url) => { assert.match(String(url), /connect\/verify\?site=https%3A%2F%2Fx\.example&code=abc/); return new Response(JSON.stringify({ sub: '7', username: 'mia' })); });
  const back = (cookie) => callbackGet({ env: { DB: db }, request: new Request(`https://x.example/auth/callback?state=${state}&multiport_code=abc`, { headers: { Cookie: cookie } }) });
  assert.match((await back('')).headers.get('Location'), /signin=failed/);
  const ok = await back(`__Host-os_state=${state}`);
  const session = ok.headers.getSetCookie().find((c) => c.startsWith('__Host-os_session=')).split(';')[0];
  const call = (method, headers, body) => (method === 'GET' ? consoleGet : consolePost)({ env: { DB: db }, request: new Request('https://x.example/api/console', { method, headers, body: body && JSON.stringify(body) }) });
  assert.equal((await (await call('GET', { Cookie: session })).json()).user, 'mia');
  // A cookie alone cannot change things from another site.
  assert.equal((await call('POST', { Cookie: session, Origin: 'https://evil.example' }, { action: 'add', host: 'a.com' })).status, 401);
  const key = `os_${'d'.repeat(48)}`;
  await db.prepare('INSERT INTO api_keys (hash, created) VALUES (?, 0)').bind(await sha256(key)).run();
  await db.prepare('INSERT INTO sites (host, owner, verified, indexed_at) VALUES (?, ?, 1, 0)').bind('a.com', await sha256(key)).run();
  const moved = await (await call('POST', { Cookie: session, Origin: 'https://x.example' }, { action: 'claim', key })).json();
  assert.equal(moved.moved, 1);
  assert.deepEqual((await (await call('GET', { Cookie: session })).json()).sites.map((s) => s.host), ['a.com']);
});

async function signedIn(db, owner = 'mp:1') {
  const token = 'f'.repeat(48);
  await db.prepare('INSERT OR REPLACE INTO os_sessions (hash, owner, username, expires) VALUES (?, ?, ?, ?)').bind(await sha256(token), owner, 'mia', Date.now() + 60_000).run();
  return { Cookie: `__Host-os_session=${token}`, Origin: 'https://x.example' };
}

test('an API key alone does not open the Console or click figures', async () => {
  const db = d1();
  const key = `os_${'e'.repeat(48)}`;
  await db.prepare('INSERT INTO api_keys (hash, created) VALUES (?, 0)').bind(await sha256(key)).run();
  const ask = (fn, headers) => fn({ env: { DB: db }, request: new Request('https://x.example/api/x', { headers }) });
  assert.equal((await ask(consoleGet, { Authorization: `Bearer ${key}` })).status, 401);
  assert.equal((await ask(statsGet, { Authorization: `Bearer ${key}` })).status, 401);
  const session = await signedIn(db);
  assert.equal((await ask(statsGet, session)).status, 403);
  await db.prepare("INSERT INTO sites (host, owner, verified, indexed_at) VALUES ('multiportllc.com', 'mp:1', 1, 0)").run();
  assert.equal((await ask(statsGet, session)).status, 200);
});

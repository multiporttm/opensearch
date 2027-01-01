// OpenSearch Console. Signed in with an API key: GET lists your sites, POST {action, host, url} changes them.
import { json, limited } from '../../lib/http.mjs';
import { sha256 } from '../../lib/cache.mjs';
import { apiError, keyHash } from '../../lib/api.mjs';
import { getText, metaContent, parsePage, publicHost } from '../../lib/crawl.mjs';
import { startCrawl, stepCrawl, MAX_PAGES } from '../../lib/crawler.mjs';
import { siteClicks } from '../../lib/clicks.mjs';
import { savePage } from '../../lib/index-store.mjs';

const MAX_SITES = 10;
const tokenFor = async (owner, host) => (await sha256(`verify:${owner}:${host}`)).slice(0, 32);

/** The owner can prove it three ways: a DNS TXT record, a meta tag, or a text file. */
async function proven(host, token) {
  try {
    // The DNS answer is JSON (application/dns-json), so it is fetched directly, not through the page reader.
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=TXT`, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) });
    if ((await res.json()).Answer?.some((a) => String(a.data).replace(/"/g, '').trim() === `opensearch-verification=${token}`)) return true;
  } catch { /* no DNS answer: try the website */ }
  if ((await getText(`https://${host}/opensearch-verification.txt`))?.trim() === token) return true;
  return metaContent((await getText(`https://${host}/`)) || '', 'opensearch-verification') === token;
}

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.DB) return apiError('The Console is not set up here.', 503);
  const owner = await keyHash(context);
  if (!owner) return apiError('Unknown API key.', 401);
  const { results: rows } = await env.DB.prepare('SELECT host, verified, indexed_at, clicks_only FROM sites WHERE owner = ? ORDER BY host').bind(owner).all();
  const sites = await Promise.all(rows.map(async (s) => ({
    host: s.host,
    verified: !!s.verified,
    clicksOnly: !!s.clicks_only,
    indexedAt: s.indexed_at,
    crawl: s.verified ? await env.DB.prepare('SELECT COUNT(*) AS total, SUM(done = 0) AS left FROM queue WHERE host = ?').bind(s.host).first() : null,
    token: await tokenFor(owner, s.host),
    indexed: s.verified ? (await env.DB.prepare('SELECT COUNT(*) AS n FROM pages WHERE host = ?').bind(s.host).first()).n : 0,
    clicks: s.verified ? await siteClicks(env.DB, s.host) : null,
  })));
  return json({ sites });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!env.DB) return apiError('The Console is not set up here.', 503);
  const owner = await keyHash(context);
  if (!owner) return apiError('Unknown API key.', 401);
  const { action, host: typed, url, clicksOnly } = await request.json().catch(() => ({}));
  const over = action === 'step' ? await limited(context, 'crawl', { perMinute: 40, perDay: 600 }) : await limited(context, 'console', { perMinute: 10, perDay: 100 });
  if (over) return over;
  const host = publicHost(String(typed || ''));
  if (!host) return apiError('Enter a domain such as example.com.', 400);
  const db = env.DB;
  const site = await db.prepare('SELECT verified, clicks_only FROM sites WHERE host = ? AND owner = ?').bind(host, owner).first();

  if (action === 'add') {
    if (!site) {
      const { n } = await db.prepare('SELECT COUNT(*) AS n FROM sites WHERE owner = ?').bind(owner).first();
      if (n >= MAX_SITES) return apiError(`A key can hold ${MAX_SITES} sites.`, 400);
      await db.prepare('INSERT INTO sites (host, owner, verified, indexed_at) VALUES (?, ?, 0, 0)').bind(host, owner).run();
    }
    return json({ host, token: await tokenFor(owner, host) });
  }
  if (!site) return apiError('Add the site first.', 404);

  if (action === 'remove') {
    if (site.verified) {
      await db.batch(['pages', 'queue', 'crawls'].map((t) => db.prepare(`DELETE FROM ${t} WHERE host = ?`).bind(host)));
    }
    await db.prepare('DELETE FROM sites WHERE host = ? AND owner = ?').bind(host, owner).run();
    return json({ removed: true });
  }

  if (action === 'verify' && !site.verified) {
    if (!(await proven(host, await tokenFor(owner, host)))) return apiError('The code was not found yet. DNS changes can take a few minutes.', 400);
    // Whoever proved control last is the owner.
    await db.batch([
      db.prepare('UPDATE sites SET verified = 0 WHERE host = ?').bind(host),
      db.prepare('UPDATE sites SET verified = 1, clicks_only = ? WHERE host = ? AND owner = ?').bind(clicksOnly ? 1 : 0, host, owner),
    ]);
    // "Clicks only" is for sites already on the big search engines: prove ownership, never crawl.
    if (clicksOnly) return json({ indexed: 0, done: true });
  } else if (!site.verified) return apiError('Verify the site first.', 403);

  if (site.clicks_only && (action === 'url' || action === 'step')) return apiError('This site is set to clicks only.', 400);

  if (action === 'url') {
    let target;
    try { target = new URL(url); } catch { return apiError('Enter a full https:// address.', 400); }
    if (target.protocol !== 'https:' || publicHost(target.href) !== host) return apiError(`The address must be on https://${host}.`, 400);
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM pages WHERE host = ?').bind(host).first();
    if (n >= MAX_PAGES) return apiError(`A site can hold ${MAX_PAGES} pages.`, 400);
    target.hash = '';
    const html = await getText(target.href);
    const page = html && parsePage(html, target.href);
    if (!page || page.noindex) return apiError('That page could not be indexed.', 400);
    await savePage(db, host, page);
    return json({ indexed: 1 });
  }
  if (action !== 'verify' && action !== 'index' && action !== 'step') return apiError('Unknown action.', 400);
  if (action !== 'step') {
    await startCrawl(db, host);
    await db.prepare('UPDATE sites SET indexed_at = ?, clicks_only = 0 WHERE host = ? AND owner = ?').bind(Date.now(), host, owner).run();
  }
  return json(await stepCrawl(db, host));
}

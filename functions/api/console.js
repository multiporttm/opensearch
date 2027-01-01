// OpenSearch Console. Signed in with an API key: GET lists your sites, POST {action, host, url} changes them.
import { json, limited } from '../../lib/http.mjs';
import { sha256 } from '../../lib/cache.mjs';
import { apiError, keyHash } from '../../lib/api.mjs';
import { crawl, getText, metaContent, parsePage, publicHost } from '../../lib/crawl.mjs';
import { saveSite, savePage } from '../../lib/index-store.mjs';

const MAX_SITES = 10;
const MAX_PAGES = 200;
const tokenFor = async (owner, host) => (await sha256(`verify:${owner}:${host}`)).slice(0, 32);

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.DB) return apiError('The Console is not set up here.', 503);
  const owner = await keyHash(context);
  if (!owner) return apiError('Unknown API key.', 401);
  const since = new Date(Date.now() - 27 * 86_400_000).toISOString().slice(0, 10);
  const { results: rows } = await env.DB.prepare('SELECT host, verified, indexed_at FROM sites WHERE owner = ? ORDER BY host').bind(owner).all();
  const sites = await Promise.all(rows.map(async (s) => ({
    host: s.host,
    verified: !!s.verified,
    indexedAt: s.indexed_at,
    token: await tokenFor(owner, s.host),
    pages: s.verified ? (await env.DB.prepare('SELECT p.url, p.title, COALESCE(SUM(s.impressions), 0) AS impressions, COALESCE(SUM(s.clicks), 0) AS clicks FROM pages p LEFT JOIN stats s ON s.url = p.url AND s.day >= ? WHERE p.host = ? GROUP BY p.url, p.title ORDER BY impressions DESC, p.url').bind(since, s.host).all()).results : [],
  })));
  return json({ sites });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!env.DB) return apiError('The Console is not set up here.', 503);
  const owner = await keyHash(context);
  if (!owner) return apiError('Unknown API key.', 401);
  const over = await limited(context, 'console', { perMinute: 10, perDay: 100 });
  if (over) return over;
  const { action, host: typed, url } = await request.json().catch(() => ({}));
  const host = publicHost(String(typed || ''));
  if (!host) return apiError('Enter a domain such as example.com.', 400);
  const db = env.DB;
  const site = await db.prepare('SELECT verified FROM sites WHERE host = ? AND owner = ?').bind(host, owner).first();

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
      await db.batch([db.prepare('DELETE FROM stats WHERE url IN (SELECT url FROM pages WHERE host = ?)').bind(host), db.prepare('DELETE FROM pages WHERE host = ?').bind(host)]);
    }
    await db.prepare('DELETE FROM sites WHERE host = ? AND owner = ?').bind(host, owner).run();
    return json({ removed: true });
  }

  if (action === 'verify' && !site.verified) {
    const token = await tokenFor(owner, host);
    const file = (await getText(`https://${host}/opensearch-verification.txt`))?.trim();
    const home = file === token ? '' : (await getText(`https://${host}/`)) || '';
    if (file !== token && metaContent(home, 'opensearch-verification') !== token) return apiError('The code was not found on the site yet.', 400);
    // Whoever proved control last is the owner.
    await db.batch([
      db.prepare('UPDATE sites SET verified = 0 WHERE host = ?').bind(host),
      db.prepare('UPDATE sites SET verified = 1 WHERE host = ? AND owner = ?').bind(host, owner),
    ]);
  } else if (!site.verified) return apiError('Verify the site first.', 403);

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
  if (action !== 'verify' && action !== 'index') return apiError('Unknown action.', 400);
  const count = await saveSite(db, host, await crawl(host));
  await db.prepare('UPDATE sites SET indexed_at = ? WHERE host = ? AND owner = ?').bind(Date.now(), host, owner).run();
  return json({ indexed: count });
}

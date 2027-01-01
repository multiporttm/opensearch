// Crawls a whole site a few pages at a time, so it fits inside Cloudflare's per-request limits.
// A queue in D1 remembers where it got to; the Console and a scheduled task keep it moving.
import { getText, readPage, disallowed, publicHost } from './crawl.mjs';

export const MAX_PAGES = 500; // per site
const STEP = 10; // pages per request
const rows = (n, row) => Array(n).fill(row).join(', ');
const bare = (h) => h.replace(/^www\./, '');
const onSite = (u, host) => u.startsWith('https:') && bare(publicHost(u)) === bare(host) && !/\.(xml|png|jpe?g|gif|svg|webp|pdf|zip|css|js|woff2?|mp4|dmg|exe)$/i.test(u);

async function queue(db, host, urls) {
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM queue WHERE host = ?').bind(host).first();
  const add = urls.slice(0, Math.max(0, MAX_PAGES - n));
  for (let i = 0; i < add.length; i += 50) {
    const part = add.slice(i, i + 50);
    await db.prepare(`INSERT OR IGNORE INTO queue (host, url) VALUES ${rows(part.length, '(?, ?)')}`).bind(...part.flatMap((u) => [host, u])).run();
  }
}

/** Every address the sitemaps name, including sitemaps listed in robots.txt and sitemap indexes. */
async function sitemapUrls(host, robots, fetchImpl) {
  const maps = [...new Set([...String(robots).matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map((m) => m[1]).concat(`https://${host}/sitemap.xml`))];
  const found = [];
  for (let i = 0; i < maps.length && i < 8 && found.length < MAX_PAGES; i++) {
    const xml = onSite(maps[i].replace(/\.xml$/i, ''), host) ? (await getText(maps[i], fetchImpl)) || '' : '';
    for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      const u = m[1].replace(/&amp;/g, '&');
      if (/\.xml$/i.test(u)) { if (!maps.includes(u)) maps.push(u); } else if (onSite(u, host)) found.push(u);
    }
  }
  return found;
}

export async function startCrawl(db, host, fetchImpl = fetch) {
  const robots = (await getText(`https://${host}/robots.txt`, fetchImpl)) || '';
  const listed = await sitemapUrls(host, robots, fetchImpl);
  await db.batch([
    db.prepare('DELETE FROM queue WHERE host = ?').bind(host),
    db.prepare('INSERT OR REPLACE INTO crawls (host, started, stepped, finished) VALUES (?, ?, 0, 0)').bind(host, Date.now()),
  ]);
  await queue(db, host, [...new Set([`https://${host}/`, ...listed])]);
}

/** Read the next few pages. Returns how far the crawl has got. */
export async function stepCrawl(db, host, fetchImpl = fetch) {
  await db.prepare('UPDATE crawls SET stepped = ? WHERE host = ?').bind(Date.now(), host).run();
  const { results } = await db.prepare('SELECT url FROM queue WHERE host = ? AND done = 0 LIMIT ?').bind(host, STEP).all();
  const urls = results.map((r) => r.url);
  if (urls.length) {
    const closed = disallowed((await getText(`https://${host}/robots.txt`, fetchImpl)) || '');
    const read = await Promise.all(urls.map(async (u) => (closed.some((p) => new URL(u).pathname.startsWith(p)) ? { error: 'Blocked by robots.txt' } : readPage(u, fetchImpl))));
    const good = read.filter((r) => !r.error).map((r) => r.page);
    const marks = (list) => list.map(() => '?').join(', ');
    const writes = [db.prepare(`DELETE FROM pages WHERE url IN (${marks(urls)})`).bind(...urls)];
    if (good.length) writes.push(db.prepare(`INSERT INTO pages (url, host, title, description, body) VALUES ${rows(good.length, '(?, ?, ?, ?, ?)')}`).bind(...good.flatMap((p) => [p.url, host, p.title, p.description, p.text])));
    // done: 1 = indexed, 2 = left out, with the reason
    const ok = good.map((p) => p.url);
    if (ok.length) writes.push(db.prepare(`UPDATE queue SET done = 1, reason = '' WHERE host = ? AND url IN (${marks(ok)})`).bind(host, ...ok));
    read.forEach((r, i) => { if (r.error) writes.push(db.prepare('UPDATE queue SET done = 2, reason = ? WHERE host = ? AND url = ?').bind(r.error, host, urls[i])); });
    await db.batch(writes);
    await queue(db, host, [...new Set(read.flatMap((r) => r.page?.links || []))].filter((u) => onSite(u, host)));
  }
  const count = await db.prepare('SELECT COUNT(*) AS total, SUM(done = 0) AS left, SUM(done = 1) AS indexed FROM queue WHERE host = ?').bind(host).first();
  const state = { total: count.total, left: count.left || 0, indexed: count.indexed || 0, done: !count.left };
  if (state.done) {
    const writes = [db.prepare('UPDATE crawls SET finished = ? WHERE host = ?').bind(Date.now(), host)];
    // Forget pages that are gone, unless the whole site failed to answer.
    if (state.indexed) writes.push(db.prepare('DELETE FROM pages WHERE host = ? AND url NOT IN (SELECT url FROM queue WHERE host = ? AND done = 1)').bind(host, host));
    await db.batch(writes);
  }
  return state;
}

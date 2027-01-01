// Our own index in D1 (SQLite full-text search). Statistics are counts per page per day:
// no search words, addresses or anything about who was searching.
const today = () => new Date().toISOString().slice(0, 10);
export const plainUrl = (u) => String(u).replace(/\/$/, '');

const insert = (db, host, p) => db.prepare('INSERT INTO pages (url, host, title, description, body) VALUES (?, ?, ?, ?, ?)').bind(p.url, host, p.title, p.description, p.text);

export async function saveSite(db, host, pages) {
  if (!pages.length) return 0; // a site that is briefly down keeps its old pages
  await db.batch([db.prepare('DELETE FROM pages WHERE host = ?').bind(host), ...pages.map((p) => insert(db, host, p))]);
  return pages.length;
}

export async function savePage(db, host, page) {
  await db.batch([db.prepare('DELETE FROM pages WHERE url = ?').bind(page.url), insert(db, host, page)]);
}

export async function searchIndex(db, q, max = 3) {
  const words = String(q).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((w) => w.length > 1).slice(0, 8);
  if (!words) return [];
  const { results } = await db.prepare('SELECT url, title, description, substr(body, 1, 220) AS start FROM pages WHERE pages MATCH ? ORDER BY bm25(pages, 0, 0, 10, 4, 1) LIMIT ?')
    .bind(words.map((w) => `"${w}"`).join(' '), max).all();
  return (results || []).map((r) => ({ title: r.title, url: r.url, content: r.description || r.start, engines: ['OpenSearch index'], date: '', thumbnail: '', indexed: true }));
}

export const countShown = (db, urls) => db.batch(urls.map((url) => db.prepare('INSERT INTO stats (url, day, impressions, clicks) VALUES (?, ?, 1, 0) ON CONFLICT (url, day) DO UPDATE SET impressions = impressions + 1').bind(url, today())));

/** A click only counts for a page that was shown today. */
export const countClick = (db, url) => db.prepare('UPDATE stats SET clicks = clicks + 1 WHERE url = ? AND day = ? AND clicks < impressions').bind(url, today()).run();

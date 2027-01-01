// How often pages of verified sites are shown, where they rank, and how often an AI answer cites them.
// Counted per address and day; nothing about the search or the person.
import { countable } from './clicks.mjs';

const today = () => new Date().toISOString().slice(0, 10);
const bare = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const cache = new WeakMap();

/** Verified domains, remembered for a minute so most searches cost nothing extra. */
async function watched(db) {
  const saved = cache.get(db);
  if (saved && saved.until > Date.now()) return saved.hosts;
  const { results } = await db.prepare('SELECT host FROM sites WHERE verified = 1').all();
  const hosts = new Set(results.map((r) => r.host.replace(/^www\./, '')));
  cache.set(db, { hosts, until: Date.now() + 60_000 });
  return hosts;
}

const upsert = 'INSERT INTO site_stats (url, day, shown, position, top, cited) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (url, day) DO UPDATE SET shown = shown + excluded.shown, position = position + excluded.position, top = top + excluded.top, cited = cited + excluded.cited';

async function count(db, list, values) {
  const hosts = await watched(db);
  const writes = list.map((r, i) => ({ url: countable(r.url), i })).filter((r) => r.url && hosts.has(bare(r.url)))
    .map((r) => db.prepare(upsert).bind(r.url, today(), ...values(r.i)));
  if (writes.length) await db.batch(writes);
}

/** `first` is the rank of the first result on this page. */
export const countViews = (db, results, first = 1) => count(db, results, (i) => [1, first + i, first + i <= 3 ? 1 : 0, 0]);
export const countCited = (db, sources) => count(db, sources, () => [0, 0, 0, 1]);

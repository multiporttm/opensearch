import { search, CATEGORIES, TIME_RANGES } from './searxng.mjs';
import { searchIndex, countShown, plainUrl } from './index-store.mjs';
import { officialResults } from './official.mjs';
import { allowed } from './blocked.mjs';
import { multiportResults, HARDWARE } from './site-index.mjs';

const FRESH = 10 * 60 * 1000; // after this, serve the copy and refresh it in the background
const KEEP = 12 * 60 * 60; // seconds (news: one hour)

// Repeat searches come from Cloudflare's cache. The cache key is a hash of the search,
// with nothing about who asked.
export async function cached(context, options) {
  const keep = options.category === 'news' || options.time ? 3600 : KEEP;
  const cache = globalThis.caches?.default;
  if (!cache) return search(context.env, options);
  const key = new Request(`https://cache.opensearch.invalid/${await sha256(JSON.stringify(options))}`);
  const refresh = async () => {
    const found = await search(context.env, options);
    if (found.results.length) await cache.put(key, new Response(JSON.stringify({ at: Date.now(), found }), { headers: { 'Cache-Control': `max-age=${keep}` } }));
    return found;
  };
  const hit = await cache.match(key);
  const saved = hit && (await hit.json());
  if (!saved?.found) return refresh();
  if (Date.now() - saved.at > FRESH) context.waitUntil(refresh().catch(() => {}));
  return saved.found;
}

export async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Search from URL parameters, with Multiport's own pages first. Used by the site and the API. */
export async function runSearch(context, p, q) {
  const options = {
    q,
    category: CATEGORIES.includes(p.get('category')) ? p.get('category') : 'general',
    page: Math.min(Math.max(parseInt(p.get('page'), 10) || 1, 1), 20),
    time: TIME_RANGES.includes(p.get('time')) ? p.get('time') : '',
    safe: ['0', '1', '2'].includes(p.get('safe')) ? Number(p.get('safe')) : 1,
  };
  const own = options.category === 'general' && options.page === 1 && !options.time ? multiportResults(q) : [];
  const first = options.category === 'general' && options.page === 1 && !options.time;
  const official = first ? officialResults(q) : [];
  const indexed = first && context.env.DB ? searchIndex(context.env.DB, q).catch(() => []) : [];
  // The blocklist loads while the search server works, not after it.
  const timing = context.timing || {};
  const started = Date.now();
  const screening = allowed(context).then((ok) => { timing.list = Date.now() - started; return ok; });
  let found;
  try {
    found = await cached(context, options);
    timing.search = Date.now() - started;
  } catch (e) {
    if (!own.length && !official.length && !(await indexed).length) throw e; // our own pages still work when the search server is down
    found = { results: [], answers: [], infobox: null, suggestions: [], corrections: [] };
  }
  // Filtered after the cache, so a newly blocked site disappears at once.
  const ok = await screening;
  const keep = (r) => ok(r.url);
  const clean = { ...found, results: found.results.filter(keep).map((r) => (r.thumbnail && !ok(r.thumbnail) ? { ...r, thumbnail: '' } : r)), infobox: found.infobox?.url && !ok(found.infobox.url) ? null : found.infobox };
  return merge(context, clean, own, (await indexed).filter(keep), official);
}

/** Multiport first, then the web, with pages from our own index after the third web result. */
function merge(context, found, own, indexed, official) {
  if (!own.length && !indexed.length && !official.length) return found;
  const ours = new Set([...official, ...own].map((r) => plainUrl(r.url)));
  const fromIndex = indexed.filter((r) => !ours.has(plainUrl(r.url)));
  fromIndex.forEach((r) => ours.add(plainUrl(r.url)));
  const web = found.results.filter((r) => !ours.has(plainUrl(r.url)) && !(own.length && HARDWARE.test(`${r.title} ${r.url}`)));
  if (fromIndex.length) context.waitUntil?.(countShown(context.env.DB, fromIndex.map((r) => r.url)).catch(() => {}));
  return { ...found, corrections: own.length ? [] : found.corrections, results: [...official, ...own, ...web.slice(0, 3), ...fromIndex, ...web.slice(3)] };
}

export function searchError(e) {
  if (e.status === 403) return e.keySet ? 'The search server rejected the key.' : 'The SEARXNG_KEY secret is not set.';
  return 'The search server did not respond.';
}

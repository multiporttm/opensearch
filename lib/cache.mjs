import { search, CATEGORIES, TIME_RANGES } from './searxng.mjs';
import { multiportResults, HARDWARE } from './site-index.mjs';

const TTL = 600; // seconds

// Repeat searches are answered from Cloudflare's cache for 10 minutes. The cache key is a
// hash of the search, with nothing about who asked.
async function cached(context, options) {
  const cache = globalThis.caches?.default;
  if (!cache) return search(context.env, options);
  const key = new Request(`https://cache.opensearch.invalid/${await sha256(JSON.stringify(options))}`);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const found = await search(context.env, options);
  if (found.results.length) context.waitUntil(cache.put(key, new Response(JSON.stringify(found), { headers: { 'Cache-Control': `max-age=${TTL}` } })));
  return found;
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
  let found;
  try {
    found = await cached(context, options);
  } catch (e) {
    if (!own.length) throw e; // our own pages still work when the search server is down
    found = { results: [], answers: [], infobox: null, suggestions: [], corrections: [] };
  }
  if (!own.length) return found;
  const ours = new Set(own.map((r) => r.url.replace(/\/$/, '')));
  return { ...found, corrections: [], results: [...own, ...found.results.filter((r) => !ours.has(r.url.replace(/\/$/, '')) && !HARDWARE.test(`${r.title} ${r.url}`))] };
}

export function searchError(e) {
  if (e.status === 403) return e.keySet ? 'The search server rejected the key.' : 'The SEARXNG_KEY secret is not set.';
  return 'The search server did not respond.';
}

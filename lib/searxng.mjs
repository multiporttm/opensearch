// Talks to the SearXNG server. The key stays on the server side.
export const CATEGORIES = ['general', 'images', 'videos', 'news'];
export const TIME_RANGES = ['day', 'month', 'year'];

const isHttp = (u) => typeof u === 'string' && /^https?:\/\//i.test(u);
const httpOr = (u) => (isHttp(u) ? u : '');
const text = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export async function search(env, { q, category = 'general', page = 1, time = '', safe = 1 }, fetchImpl = fetch) {
  const url = new URL('/search', env.SEARXNG_URL || 'https://search.multiportllc.com');
  const params = { q, format: 'json', categories: category, pageno: String(page), safesearch: String(safe), language: 'en' };
  if (time) params.time_range = time;
  // Don't wait on slow engines: SearXNG answers with whatever has arrived by then.
  params.timeout_limit = env.SEARXNG_TIMEOUT || (category === 'general' || category === 'news' ? '1.3' : '2');
  url.search = new URLSearchParams(params).toString();
  const key = env.SEARXNG_KEY || env.PORTAI_SEARXNG_KEY;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'OpenSearch/0.1', Accept: 'application/json', ...(key ? { 'X-PortAI-Key': key } : {}) },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw Object.assign(new Error(`searxng_http_${res.status}`), { status: res.status, keySet: !!key });
  return shape(await res.json());
}

/** Keep only what the page shows, and only web links. */
export function shape(j) {
  const seen = new Set();
  const results = (j.results || [])
    .filter((r) => isHttp(r.url) && !seen.has(r.url) && seen.add(r.url))
    .map((r) => ({
      title: text(r.title || r.url, 200),
      url: r.url,
      content: text(r.content, 400),
      engines: (r.engines || (r.engine ? [r.engine] : [])).slice(0, 6),
      date: r.publishedDate ? String(r.publishedDate).slice(0, 10) : '',
      thumbnail: httpOr(r.thumbnail_src || r.thumbnail),
    }));
  const box = (j.infoboxes || [])[0];
  return {
    results,
    answers: (j.answers || []).map((a) => text(typeof a === 'string' ? a : a?.answer, 400)).filter(Boolean).slice(0, 3),
    infobox: box?.content ? { title: text(box.infobox, 160), content: text(box.content, 700), url: httpOr(box.id) || httpOr(box.urls?.[0]?.url) } : null,
    suggestions: (j.suggestions || []).slice(0, 8),
    corrections: (j.corrections || []).slice(0, 2),
  };
}

// GET /api/search?q=…&category=general&page=1&time=&safe=1  (used by the website)
import { countViews } from '../../lib/views.mjs';
import { runSearch, searchError } from '../../lib/cache.mjs';
import { json, limited, query } from '../../lib/http.mjs';

export async function onRequestGet(context) {
  const p = new URL(context.request.url).searchParams;
  const q = query(p.get('q'));
  if (!q) return json({ error: 'Type something to search for.' }, 400);
  const over = await limited(context, 'search', { perMinute: 30, perDay: 600 });
  if (over) return over;
  try {
    context.timing = {};
    const found = await runSearch(context, p, q);
    // Verified sites see how often, and how high, they were shown.
    if (context.env.DB && !['images', 'videos', 'news'].includes(p.get('category'))) {
      const first = (Math.min(Math.max(parseInt(p.get('page'), 10) || 1, 1), 20) - 1) * 20 + 1;
      context.waitUntil?.(countViews(context.env.DB, found.results, first).catch(() => {}));
    }
    const res = json(found);
    // How long each part took, readable in the browser's network tools.
    res.headers.set('Server-Timing', Object.entries(context.timing).map(([k, v]) => `${k};dur=${v}`).join(', '));
    return res;
  } catch (e) {
    return json({ error: searchError(e) }, 502);
  }
}

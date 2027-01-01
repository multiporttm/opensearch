// GET /api/search?q=…&category=general&page=1&time=&safe=1  (used by the website)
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
    const res = json(await runSearch(context, p, q));
    // How long each part took, readable in the browser's network tools.
    res.headers.set('Server-Timing', Object.entries(context.timing).map(([k, v]) => `${k};dur=${v}`).join(', '));
    return res;
  } catch (e) {
    return json({ error: searchError(e) }, 502);
  }
}

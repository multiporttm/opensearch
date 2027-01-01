// GET /api/instant?q=…  (separate from results so neither waits for the other)
import { instantAnswer } from '../../lib/instant.mjs';
import { json, limited, query } from '../../lib/http.mjs';

export async function onRequestGet(context) {
  const q = query(new URL(context.request.url).searchParams.get('q'));
  if (!q) return json({ answer: null });
  return (await limited(context, 'instant', { perMinute: 30, perDay: 600 })) || json({ answer: await instantAnswer(q) });
}

// POST /api/ask {q}: an AI answer from PortAI's knowledge plus the top search results.
import { countCited } from '../../lib/views.mjs';
import { runSearch, sha256 } from '../../lib/cache.mjs';
import { composeSystemPrompt } from '../../lib/ask-prompt.mjs';
import { rateLimit, rateLimitResponse } from '../../lib/portai/portai-ratelimit.mjs';
import { aboutMultiportOnly } from '../../lib/portai/portai-core.mjs';
import { json, limited, query } from '../../lib/http.mjs';

export async function onRequestPost(context) {
  const { env, request } = context;
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Not allowed.' }, 403);
  const q = query((await request.json().catch(() => ({}))).q);
  if (!q) return json({ error: 'Nothing to answer.' }, 400);
  if (!env.AI) return json({ error: 'AI answers are not set up here.' }, 503);
  const model = env.AI_MODEL || '@cf/zai-org/glm-4.7-flash';
  // The same question gets the same answer for an hour, without spending AI allowance again.
  const cache = globalThis.caches?.default;
  const key = new Request(`https://answers.opensearch.invalid/${await sha256(q.toLowerCase())}`);
  const hit = await cache?.match(key);
  const cite = (sources) => env.DB && context.waitUntil?.(countCited(env.DB, sources).catch(() => {}));
  if (hit) { const saved = await hit.json(); cite(saved.sources); return json(saved); }
  const over = await limited(context, 'ask', { perMinute: 10, perDay: 80 });
  if (over) return over;
  // Everyone together: this allowance is shared with PortAI.
  const all = await rateLimit(env, 'os-ask-all', 'all', { perDay: 250 });
  if (!all.ok) return rateLimitResponse(all);

  // Questions about Multiport are answered from PortAI's knowledge: the web only knows multiport valves.
  const found = aboutMultiportOnly([{ role: 'user', content: q }]) ? { results: [] } : await runSearch(context, new URLSearchParams(), q).catch(() => ({ results: [] }));
  const sources = found.results.slice(0, 5);
  try {
    const out = await env.AI.run(model, {
      messages: [{ role: 'system', content: composeSystemPrompt(q, sources) }, { role: 'user', content: q }],
      max_tokens: 500,
      chat_template_kwargs: { enable_thinking: false },
    });
    const text = (out?.response ?? out?.choices?.[0]?.message?.content ?? '').trim();
    if (!text) throw new Error('empty');
    const answer = { text, sources: sources.map(({ title, url }) => ({ title, url })) };
    if (cache) context.waitUntil(cache.put(key, new Response(JSON.stringify(answer), { headers: { 'Cache-Control': 'max-age=3600' } })));
    cite(answer.sources);
    return json(answer);
  } catch {
    return json({ error: 'PortAI could not answer just now.' }, 502);
  }
}

// POST /api/ask {q}: an AI answer from PortAI's knowledge plus the top search results.
import { search } from '../../lib/searxng.mjs';
import { composeSystemPrompt } from '../../lib/ask-prompt.mjs';
import { aboutMultiportOnly } from '../../lib/portai/portai-core.mjs';
import { json, limited, query } from '../../lib/http.mjs';

export async function onRequestPost(context) {
  const { env, request } = context;
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Not allowed.' }, 403);
  const q = query((await request.json().catch(() => ({}))).q);
  if (!q) return json({ error: 'Nothing to answer.' }, 400);
  if (!env.AI) return json({ error: 'AI answers are not set up here.' }, 503);
  const over = await limited(context, 'ask', { perMinute: 4, perDay: 20 });
  if (over) return over;

  // Questions about Multiport are answered from PortAI's knowledge: the web only knows multiport valves.
  const found = aboutMultiportOnly([{ role: 'user', content: q }]) ? { results: [] } : await search(env, { q }).catch(() => ({ results: [] }));
  const sources = found.results.slice(0, 5);
  const model = env.AI_MODEL || '@cf/zai-org/glm-4.7-flash';
  try {
    const out = await env.AI.run(model, {
      messages: [{ role: 'system', content: composeSystemPrompt(q, sources) }, { role: 'user', content: q }],
      max_tokens: 500,
      chat_template_kwargs: { enable_thinking: false },
    });
    const text = (out?.response ?? out?.choices?.[0]?.message?.content ?? '').trim();
    if (!text) throw new Error('empty');
    return json({ text, sources: sources.map(({ title, url }) => ({ title, url })) });
  } catch {
    return json({ error: 'PortAI could not answer just now.' }, 502);
  }
}

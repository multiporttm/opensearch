// PortAI's system prompt (with Multiport knowledge), adapted to answering a search.
import { composeSystemPrompt as portaiPrompt } from './portai/portai-core.mjs';
import { searchContext } from './portai/portai-search.mjs';

export function composeSystemPrompt(q, sources) {
  const system = portaiPrompt({ systemPrompt: 'You are PortAI, answering inside the OpenSearch search engine. Answer in at most 120 words of plain text, no Markdown.' }, '', undefined, [{ role: 'user', content: q }]);
  const web = sources.length ? searchContext(q, sources.map((s) => ({ title: s.title, url: s.url, description: s.content }))) : '';
  return [system, web].filter(Boolean).join('\n\n');
}

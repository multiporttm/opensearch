// The Instant Answer box: first source that has an answer wins.
import { calculate, convert } from './math.mjs';
import { knowledgeAnswer } from './knowledge.mjs';
import { toolResults } from './portai/portai-sources.mjs';
import { duckduckgoInstant } from './portai/portai-search.mjs';

export async function instantAnswer(q, fetchImpl = fetch) {
  const math = convert(q) || calculate(q);
  if (math) return { type: 'math', source: 'Calculator', title: math.title, text: math.answer };

  const [tool] = await toolResults(q, fetchImpl).catch(() => []);
  if (tool) return { type: 'tool', source: 'Live data', title: tool.title, text: tool.description, url: tool.url };

  const known = knowledgeAnswer(q);
  if (known) return known;

  const [ddg] = await duckduckgoInstant(q, fetchImpl).catch(() => []);
  if (ddg) return { type: 'summary', source: 'DuckDuckGo', title: ddg.title, text: ddg.description, url: ddg.url };
  return null;
}

// Instant answers from PortAI's Multiport knowledge.
import { MULTIPORT_KNOWLEDGE, MULTIPORT_KNOWLEDGE_DETAILS } from './portai/multiport-knowledge.mjs';
import { pickLibrary, pickDetails, needsDetails, headingAnchor } from './portai/portai-core.mjs';

const SOURCE = 'https://github.com/multiporttm/PortAI/blob/main/MULTIPORT_KNOWLEDGE.md';
const card = (heading, body) => ({ type: 'knowledge', source: 'PortAI knowledge', title: heading, text: body.trim().replace(/(?<!\n)\n[ \t]*(?![-*] |[#|\n \t]|\d+\. )/g, ' ').slice(0, 1600), url: `${SOURCE}#${headingAnchor(heading)}` });
const section = (md, heading) => (md.split(new RegExp(`^## ${heading}\\s*$`, 'm'))[1] || '').split(/^## /m)[0];
const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();

export function products(md = MULTIPORT_KNOWLEDGE) {
  return section(md, 'Products').split(/\n- /).slice(1).map((b) => {
    const clean = b.replace(/\s+/g, ' ').trim();
    const [head, ...rest] = clean.split(' — ');
    return { name: head.replace(/\*\*/g, '').replace(/\(.*?\)/g, '').trim(), text: rest.join(' — ') || clean };
  });
}

export function knowledgeAnswer(q) {
  const query = ` ${plain(q)} `;
  const messages = [{ role: 'user', content: q }];
  const aboutUs = / (multiport\w*|port ?ai) /.test(query);

  // A product by name: the whole query, or the query mentions Multiport too.
  const hit = products().find((p) => {
    const name = ` ${plain(p.name)} `;
    return name.trim() && (query === name || (aboutUs && query.includes(name) && name !== ' portai '));
  });
  if (hit) return { ...card('Products', hit.text), title: hit.name };

  if (/ port ?ai /.test(query) && needsDetails(messages) && query.trim().split(' ').length > 1) {
    return card('PortAI user guide', pickDetails(messages, MULTIPORT_KNOWLEDGE_DETAILS, 1));
  }
  if (aboutUs) {
    const intro = MULTIPORT_KNOWLEDGE.split(/^## /m)[0].replace(/^# .*$/m, '');
    return card('About Multiport', intro);
  }
  // Library sections, only when the query is a short topic lookup that the section really covers.
  const [sec] = pickLibrary(messages, undefined, 1);
  if (!sec || query.trim().split(' ').length > 8) return null;
  return card(sec.title, sec.text.replace(/<!--[\s\S]*?-->/g, '').replace(/^## .*$/m, ''));
}

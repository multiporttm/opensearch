// Fake installers pose as popular AI tools. For download searches, the real site goes first.
const TOOLS = [
  ['ChatGPT', /\bchat ?gpt\b/, 'https://chatgpt.com/download/'],
  ['Claude', /\bclaude\b/, 'https://claude.com/download'],
  ['DeepSeek', /\bdeep ?seek\b/, 'https://www.deepseek.com/'],
  ['Gemini', /\bgemini\b/, 'https://gemini.google.com/'],
  ['Grok', /\bgrok\b/, 'https://grok.com/'],
  ['OpenClaw', /\bopen ?claw\b/, 'https://openclaw.ai/'],
  ['Cursor', /\bcursor\b/, 'https://cursor.com/download'],
  ['Devin', /\bdevin\b/, 'https://devin.ai/'],
  ['Manus', /\bmanus\b/, 'https://manus.im/'],
  ['LangGraph', /\blang ?graph\b/, 'https://www.langchain.com/langgraph'],
  ['LangChain', /\blang ?chain\b/, 'https://www.langchain.com/'],
  ['Aider', /\baider\b/, 'https://aider.chat/'],
];
const GETTING = /\b(download|install(er)?|desktop|app|setup|cli|windows|mac(os)?|apk)\b/;

export function officialResults(q) {
  const query = String(q).toLowerCase();
  if (!GETTING.test(query)) return [];
  return TOOLS.filter(([, name]) => name.test(query)).slice(0, 3)
    .map(([title, , url]) => ({ title: `${title}: official site`, url, content: `Get ${title} from its maker. Installers offered elsewhere may be fake.`, engines: ['Official site'], date: '', thumbnail: '' }));
}

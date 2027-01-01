// Everything the Console shows about one verified site.
import { getText } from './crawl.mjs';

const day = (back) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
const round = (n) => Math.round(n * 10) / 10;

/** Address ranges for a site, with and without www. */
function ranges(host) {
  const bare = host.replace(/^www\./, '');
  const prefixes = [bare, `www.${bare}`].flatMap((h) => [`https://${h}/`, `http://${h}/`]);
  return { where: prefixes.map(() => '(url >= ? AND url < ?)').join(' OR '), values: prefixes.flatMap((p) => [p, `${p}\uffff`]) };
}

export async function performance(db, host) {
  const { where, values } = ranges(host);
  const all = async (sql) => (await db.prepare(sql).bind(day(27), ...values).all()).results;
  const clicks = await all(`SELECT url, day, n FROM clicks WHERE day >= ? AND (${where})`);
  const seen = await all(`SELECT url, day, shown, position, top, cited FROM site_stats WHERE day >= ? AND (${where})`);
  const days = new Map(Array.from({ length: 28 }, (_, i) => [day(27 - i), { day: day(27 - i), clicks: 0, shown: 0 }]));
  const pages = new Map();
  const total = { clicks: 0, shown: 0, position: 0, top: 0, cited: 0 };
  const page = (url) => pages.get(url) || pages.set(url, { url, clicks: 0, shown: 0, position: 0, cited: 0 }).get(url);
  for (const c of clicks) { total.clicks += c.n; page(c.url).clicks += c.n; if (days.has(c.day)) days.get(c.day).clicks += c.n; }
  for (const s of seen) {
    for (const k of ['shown', 'position', 'top', 'cited']) total[k] += s[k];
    const p = page(s.url); p.shown += s.shown; p.position += s.position; p.cited += s.cited;
    if (days.has(s.day)) days.get(s.day).shown += s.shown;
  }
  return {
    clicks: total.clicks, shown: total.shown, cited: total.cited,
    ctr: total.shown ? round(Math.min(1, total.clicks / total.shown) * 100) : 0,
    position: total.shown ? round(total.position / total.shown) : 0,
    topThree: total.shown ? Math.round((total.top / total.shown) * 100) : 0,
    days: [...days.values()],
    pages: [...pages.values()].map((p) => ({ ...p, position: p.shown ? round(p.position / p.shown) : 0 })).sort((a, b) => b.clicks - a.clicks || b.shown - a.shown).slice(0, 100),
  };
}

export async function indexing(db, host) {
  const all = async (sql) => (await db.prepare(sql).bind(host).all()).results;
  const indexed = await all('SELECT url, title, description, length(body) AS size FROM pages WHERE host = ? ORDER BY url LIMIT 500');
  const queue = await all('SELECT url, done, reason FROM queue WHERE host = ? AND done != 1 LIMIT 500');
  const crawl = await db.prepare('SELECT started, finished FROM crawls WHERE host = ?').bind(host).first();
  return {
    indexed: indexed.map(({ url, title }) => ({ url, title })),
    waiting: queue.filter((q) => q.done === 0).length,
    excluded: queue.filter((q) => q.done === 2).map(({ url, reason }) => ({ url, reason: reason || 'No page to index' })),
    lastCrawl: crawl?.finished || 0,
    tips: tips(indexed),
  };
}

/** Plain advice from what the crawler actually read. */
export function tips(pages) {
  const repeated = (key) => {
    const seen = new Map();
    for (const p of pages) if (p[key]) seen.set(p[key], [...(seen.get(p[key]) || []), p.url]);
    return [...seen.values()].filter((urls) => urls.length > 1).flat();
  };
  const checks = [
    ['Add a meta description', 'Search results show it under the title.', pages.filter((p) => !p.description).map((p) => p.url)],
    ['Make short titles more descriptive', 'Titles under 15 characters say little about a page.', pages.filter((p) => p.title.length < 15).map((p) => p.url)],
    ['Shorten long titles', 'Titles over 65 characters are usually cut off.', pages.filter((p) => p.title.length > 65).map((p) => p.url)],
    ['Give each page its own title', 'These share a title with another page.', repeated('title')],
    ['Write a different description for each page', 'These share a description with another page.', repeated('description')],
    ['Put more text in the page itself', 'Very little text was found. Content that only appears after JavaScript runs is not read.', pages.filter((p) => p.size < 200).map((p) => p.url)],
  ];
  return checks.filter(([, , urls]) => urls.length).map(([title, why, urls]) => ({ title, why, count: urls.length, urls: urls.slice(0, 10) }));
}

const AI_BOTS = [['GPTBot', 'OpenAI training'], ['OAI-SearchBot', 'ChatGPT search'], ['ClaudeBot', 'Anthropic'], ['PerplexityBot', 'Perplexity'], ['Google-Extended', 'Google AI'], ['CCBot', 'Common Crawl']];

/** Whether robots.txt closes the whole site to this crawler (its own group, else "*"). */
export function blocks(robots, agent) {
  const groups = new Map(); let current = []; let inRules = false;
  for (const line of String(robots).split('\n')) {
    const [, field = '', value = ''] = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) || [];
    const f = field.toLowerCase();
    if (f === 'user-agent') {
      if (inRules) { current = []; inRules = false; }
      current.push(value.toLowerCase());
      if (!groups.has(value.toLowerCase())) groups.set(value.toLowerCase(), []);
    } else if (f === 'disallow' || f === 'allow') {
      inRules = true;
      for (const a of current) groups.get(a).push([f, value]);
    }
  }
  const rules = groups.get(agent.toLowerCase()) || groups.get('*') || [];
  return rules.some(([f, v]) => f === 'disallow' && v === '/') && !rules.some(([f, v]) => f === 'allow' && v === '/');
}

export async function aiAccess(host, fetchImpl = fetch) {
  const [robots, llms] = await Promise.all([getText(`https://${host}/robots.txt`, fetchImpl), getText(`https://${host}/llms.txt`, fetchImpl)]);
  return { bots: AI_BOTS.map(([name, who]) => ({ name, who, allowed: !blocks(robots || '', name) })), llms: !!llms && !/<html/i.test(llms) };
}

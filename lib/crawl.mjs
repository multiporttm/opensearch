// OpenSearch's crawler (OpenSearchBot): reads a site's public pages for our own index.
export const AGENT = 'OpenSearchBot/1.0 (+https://opensearch.multiportllc.com/console)';
const MAX_BYTES = 500_000;

/** A public domain name from what someone typed, or ''. No IP addresses or local names. */
export function publicHost(input) {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    const h = u.hostname.toLowerCase();
    const ok = /^([a-z0-9-]{1,63}\.)+([a-z]{2,24}|xn--[a-z0-9-]+)$/.test(h) && !/\.(local|localhost|internal|lan|home|arpa|invalid|test)$/.test(h);
    return ok && !u.port && !u.username ? h : '';
  } catch { return ''; }
}

const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp|trade|mdash|ndash|rsquo);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ', trade: '™', mdash: '—', ndash: '–', rsquo: '’' })[e]);
const clean = (s, max) => decode(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, max);
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(2).find((v) => v !== undefined) ?? '';

export function metaContent(html, name) {
  const tag = (html.match(/<meta\b[^>]*>/gi) || []).find((t) => attr(t, 'name').toLowerCase() === name);
  return tag ? attr(tag, 'content') : '';
}

/** "ClickFix" and its spin-offs (CrashFix, ConsentFix): a fake check, crash or sign-in step that has you paste a command or code. */
export function isClickFix(html) {
  const lure = /captcha|verify (that )?you(’|'| a)?re (a )?human|i.?m not a robot|browser (has )?(crashed|stopped working)|fix (the |this )?(issue|error|crash)/i.test(html);
  const copies = /clipboard\.write(Text)?\s*\(|execCommand\(\s*['"]copy/i.test(html);
  const command = /powershell|mshta|cmd(\.exe)?\s+\/c|curl\s+[^'"\n]{0,200}\|\s*(ba|z)?sh|osascript/i.test(html);
  const handOver = /(paste|drag)[^<]{0,80}(localhost|callback) (url|link|address)/i.test(html) && /verify|consent|sign.?in/i.test(html);
  return (lure && copies && command) || handOver;
}

export function parsePage(html, url) {
  const body = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ');
  const links = [...new Set([...body.matchAll(/<a\b[^>]*>/gi)].map((m) => {
    try {
      const u = new URL(decode(attr(m[0], 'href')), url);
      u.hash = '';
      return u.protocol === 'https:' && !u.username && !u.password && sameSite(u.href, url) && !u.search && !/\.(png|jpe?g|gif|svg|webp|pdf|zip|css|js|woff2?|mp4|dmg|exe)$/i.test(u.pathname) ? u.href : '';
    } catch { return ''; }
  }).filter(Boolean))];
  return {
    url,
    title: clean(body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1], 200) || new URL(url).hostname,
    description: clean(metaContent(html, 'description'), 300),
    text: clean(body.replace(/<head\b[\s\S]*?<\/head>/i, ' ').replace(/<[^>]+>/g, ' '), 8000),
    noindex: isClickFix(html) || /noindex/i.test(`${metaContent(html, 'robots')} ${metaContent(html, 'opensearchbot')}`),
    links,
  };
}

/** Paths robots.txt closes to us (or to everyone). */
export function disallowed(robots) {
  const groups = { '*': [], opensearchbot: [] };
  let agents = []; let inRules = false; let named = false;
  for (const line of String(robots).split('\n')) {
    const [, field, value = ''] = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i) || [];
    if (!field) continue;
    if (field.toLowerCase() === 'user-agent') {
      if (inRules) { agents = []; inRules = false; }
      const a = value.toLowerCase().split('/')[0];
      agents.push(a);
      if (a === 'opensearchbot') named = true;
    } else {
      inRules = true;
      if (field.toLowerCase() === 'disallow' && value) for (const a of agents) groups[a]?.push(value.replace(/[*$].*$/, ''));
    }
  }
  return named ? groups.opensearchbot : groups['*'];
}

// example.com and www.example.com are one site.
const sameSite = (a, b) => new URL(a).host.replace(/^www\./, '') === new URL(b).host.replace(/^www\./, '');

/** The text at a URL, only if it stays on the same site. Says why when there is none. */
export async function inspect(url, fetchImpl = fetch) {
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': AGENT, Accept: 'text/html,application/xml,text/plain' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { error: `The server answered ${res.status}` };
    if (res.url && !sameSite(res.url, url)) return { error: 'Redirects to another site' };
    if (!/text|html|xml/i.test(res.headers.get('Content-Type') || '')) return { error: 'Not a web page' };
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let out = ''; let size = 0;
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      out += decoder.decode(value, { stream: true });
    }
    reader.cancel().catch(() => {});
    return { text: out };
  } catch { return { error: 'Could not be reached' }; }
}

export const getText = async (url, fetchImpl = fetch) => (await inspect(url, fetchImpl)).text ?? null;

/** A page ready for the index, or the reason it is left out. */
export async function readPage(url, fetchImpl = fetch) {
  const got = await inspect(url, fetchImpl);
  if (got.error) return { error: got.error };
  const page = parsePage(got.text, url);
  if (isClickFix(got.text)) return { page, error: 'Looks like a fake verification (ClickFix) page' };
  if (page.noindex) return { page, error: 'Marked noindex' };
  return { page };
}

/** Up to `max` pages: the home page, the sitemap, then links. */
export async function crawl(host, { max = 20, fetchImpl = fetch } = {}) {
  const root = `https://${host}/`;
  const closed = disallowed((await getText(`${root}robots.txt`, fetchImpl)) || '');
  const allowed = (u) => !closed.some((p) => new URL(u).pathname.startsWith(p));
  const map = (await getText(`${root}sitemap.xml`, fetchImpl)) || '';
  const listed = [...map.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => decode(m[1])).filter((u) => publicHost(u) === host && u.startsWith('https:') && !/\.xml$/i.test(u));
  const queue = [...new Set([root, ...listed])];
  const seen = new Set(); const pages = [];
  while (queue.length && seen.size < max) {
    const batch = [];
    while (queue.length && batch.length < 4 && seen.size < max) {
      const u = queue.shift();
      if (!seen.has(u) && allowed(u)) { seen.add(u); batch.push(u); }
    }
    for (const page of await Promise.all(batch.map(async (u) => { const html = await getText(u, fetchImpl); return html && parsePage(html, u); }))) {
      if (!page) continue;
      if (!page.noindex && !pages.some((p) => p.title === page.title && p.text === page.text)) pages.push(page);
      for (const l of page.links) if (!seen.has(l) && !queue.includes(l)) queue.push(l);
    }
  }
  return pages;
}

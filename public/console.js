import { chart } from '/chart.js?v=2c2c3f53b4';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k || k === 0));
  return node;
};
let key = sessionStorage.getItem('os-key') || ''; // empty when signed in with Multiport
let sites = [];
let current = sessionStorage.getItem('os-site') || '';
let tab = 'Performance';
let report = null;
const TABS = ['Performance', 'Visibility', 'Indexing', 'Errors', 'SEO tips', 'AI visibility', 'Settings'];
const note = (text) => { $('note').textContent = text; };

async function api(method, body, query = '') {
  const res = await fetch(`/api/console${query}`, { method, headers: { ...(key && { Authorization: `Bearer ${key}` }), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

async function act(body, button, done) {
  if (button) button.disabled = true;
  note('Working… reading a site can take a minute.');
  try {
    let out = await api('POST', body);
    // Crawls go a few pages at a time; keep going while this page is open.
    while (out.left > 0) {
      note(`Crawling ${body.host}: ${out.indexed} pages indexed, ${out.left} to go. You can close this page; it carries on.`);
      out = await api('POST', { action: 'step', host: body.host });
    }
    await load();
    note(done?.(out) || 'Done.');
  } catch (e) { note(e.message); if (button) button.disabled = false; }
}

const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, className, onclick: (e) => onclick(e.target) });
const card = (...kids) => el('section', { className: 'card' }, ...kids);
const text = (textContent) => el('p', { textContent });
const stats = (...list) => el('div', { className: 'stats' }, ...list.map(([label, value]) => el('div', {}, el('strong', { textContent: typeof value === 'number' ? value.toLocaleString() : value }), el('small', { textContent: label }))));
const table = (heads, rows, empty) => (rows.length
  ? el('div', { className: 'scroll' }, el('table', {}, el('tr', {}, ...heads.map((h) => el('th', { textContent: h }))), ...rows.map((cells) => el('tr', {}, ...cells.map((c) => el('td', {}, c))))))
  : text(empty));
const graph = (title, days, field, unit) => {
  const readout = el('p', { className: 'readout' });
  return card(el('h2', { textContent: title }), chart(days, field, unit, readout), readout);
};

function verification(s) {
  const way = (title, help, code, open) => el('details', { open }, el('summary', { textContent: title }), text(help), el('pre', { textContent: code }));
  // At DNS providers the Name is "@" for a main domain, or just the part before it for a subdomain.
  const name = s.host.split('.').slice(0, -2).join('.') || '@';
  const value = `opensearch-verification=${s.token}`;
  const copy = (v) => button('Copy', (b) => navigator.clipboard.writeText(v).then(() => { b.textContent = 'Copied'; }));
  const field = (label, v, help) => el('tr', {}, el('th', { textContent: label }), el('td', {}, el('code', { textContent: v }), help ? el('small', { textContent: help }) : ''), el('td', {}, copy(v)));
  return card(el('h2', { textContent: s.host }), text('Prove it is yours. Pick any one way:'),
    el('details', { open: true }, el('summary', { textContent: 'DNS record' }),
      text('Where your domain’s DNS is managed (for example Cloudflare → DNS → Add record), create one record:'),
      el('div', { className: 'scroll' }, el('table', {}, field('Type', 'TXT'), field('Name', name, name === '@' ? `@ means ${s.host} itself` : `the full name is ${s.host}`), field('Value', value, 'Called “Content” in Cloudflare'))),
      text('Leave TTL as it is. Save, wait a few minutes, then press Verify.')),
    way('Code snippet', 'Add this tag inside <head> on your home page:', `<meta name="opensearch-verification" content="${s.token}">`),
    way('Text file', `Serve a file at https://${s.host}/opensearch-verification.txt containing:`, s.token),
    text('Already on Google, Bing, Brave, DuckDuckGo or any other search engine? Choose “clicks only”: you get the dashboard and we never crawl your site.'),
    el('p', { className: 'row' },
      button('Verify for clicks only', (b) => act({ action: 'verify', host: s.host, clicksOnly: true }, b, () => 'Verified.'), 'primary'),
      button('Verify and crawl', (b) => act({ action: 'verify', host: s.host }, b, (o) => `Verified. ${o.indexed} pages indexed.`)),
      button('Remove', (b) => remove(s, b))));
}
function remove(s, b) { if (confirm(`Remove ${s.host}?`)) act({ action: 'remove', host: s.host }, b, () => 'Removed.'); }
const needsCrawl = (s) => card(el('h2', { textContent: 'Crawling is off' }), text('This site is set to clicks only, so there is nothing to report here. Switch crawling on to get indexing, errors and SEO tips.'),
  button('Crawl my site', (b) => act({ action: 'index', host: s.host }, b, (o) => `${o.indexed} pages indexed.`), 'primary'));

const views = {
  Performance(s, { performance: p }) {
    return [stats(['Clicks', p.clicks], ['Times shown', p.shown], ['Click rate', `${p.ctr}%`], ['Average position', p.position || '–']),
      graph('Clicks per day', p.days, 'clicks', 'click'), graph('Times shown per day', p.days, 'shown', 'view'),
      el('h3', { textContent: 'Pages' }), table(['Page', 'Clicks', 'Shown', 'Position'], p.pages.map((x) => [x.url, x.clicks, x.shown, x.position || '–']), 'No clicks or views yet.'),
      text('Last 28 days. Search words are never recorded, so there is no list of queries.')];
  },
  Visibility(s, { performance: p }) {
    return [stats(['Times shown', p.shown], ['Average position', p.position || '–'], ['Shown in the top 3', `${p.topThree}%`], ['Pages that appeared', p.pages.filter((x) => x.shown).length]),
      el('h3', { textContent: 'Where your pages rank' }), table(['Page', 'Shown', 'Average position'], p.pages.filter((x) => x.shown).sort((a, b) => a.position - b.position).map((x) => [x.url, x.shown, x.position]), 'Your site has not appeared in results since counting began.'),
      text('Counted on OpenSearch web results only, not on other search engines.')];
  },
  Indexing(s, { indexing: i }) {
    if (!i) return [needsCrawl(s)];
    const url = el('input', { type: 'url', placeholder: `https://${s.host}/new-page`, ariaLabel: 'Page address' });
    const check = () => {
      const address = url.value.trim();
      const page = i.indexed.find((x) => x.url === address);
      const out = i.excluded.find((x) => x.url === address);
      note(page ? `Indexed: ${page.title}` : out ? `Not indexed: ${out.reason}.` : 'Not in the index. Press Request indexing to add it.');
    };
    return [stats(['Indexed', i.indexed.length], ['Waiting', i.waiting], ['Not indexed', i.excluded.length], ['Last full crawl', i.lastCrawl ? new Date(i.lastCrawl).toLocaleDateString() : 'In progress']),
      card(el('h2', { textContent: 'Inspect or request indexing' }), el('p', { className: 'row' }, url, button('Inspect', check), button('Request indexing', (b) => act({ action: 'url', host: s.host, url: url.value.trim() }, b, () => 'Indexed.'), 'primary')),
        el('p', { className: 'row' }, button('Crawl the whole site again', (b) => act({ action: 'index', host: s.host }, b, (o) => `${o.indexed} pages indexed.`)))),
      el('h3', { textContent: 'Indexed pages' }), table(['Title', 'Address'], i.indexed.map((x) => [x.title, x.url]), 'Nothing indexed yet.')];
  },
  Errors(s, { indexing: i }) {
    if (!i) return [needsCrawl(s)];
    const groups = new Map();
    for (const x of i.excluded) groups.set(x.reason, (groups.get(x.reason) || 0) + 1);
    return [stats(['Pages not indexed', i.excluded.length]),
      table(['Reason', 'Pages'], [...groups], 'No errors found.'),
      i.excluded.length ? el('h3', { textContent: 'Affected pages' }) : '',
      i.excluded.length ? table(['Address', 'Reason'], i.excluded.map((x) => [x.url, x.reason]), '') : ''];
  },
  'SEO tips'(s, { indexing: i }) {
    if (!i) return [needsCrawl(s)];
    if (!i.indexed.length) return [text('Tips appear once pages are indexed.')];
    return i.tips.length ? i.tips.map((t) => card(el('h2', { textContent: `${t.title} (${t.count})` }), text(t.why), el('details', {}, el('summary', { textContent: 'Show pages' }), el('ul', {}, ...t.urls.map((u) => el('li', { textContent: u })))))) : [text('No problems found in titles, descriptions or page text.')];
  },
  'AI visibility'(s, { performance: p, ai }) {
    return [stats(['Cited in OpenSearch AI answers', p.cited], ['AI crawlers allowed', `${ai.bots.filter((b) => b.allowed).length} of ${ai.bots.length}`], ['llms.txt', ai.llms ? 'Found' : 'Missing']),
      el('h3', { textContent: 'What your robots.txt tells AI crawlers' }), table(['Crawler', 'Used for', 'Your site'], ai.bots.map((b) => [b.name, b.who, b.allowed ? 'Allowed' : 'Blocked']), ''),
      table(['Page cited', 'Times'], p.pages.filter((x) => x.cited).map((x) => [x.url, x.cited]), 'No AI answer has cited your pages yet.'),
      text('Whether to allow AI crawlers is your choice. We cannot see how often ChatGPT, Claude or others mention you; the citation count is for OpenSearch only.')];
  },
  Settings(s) {
    return [card(el('h2', { textContent: s.host }), text(s.clicksOnly ? 'Clicks only: OpenSearch does not crawl this site.' : 'Crawled daily, up to 500 pages.'), el('p', { className: 'row' }, button('Remove this site', (b) => remove(s, b))))];
  },
};

function draw() {
  const site = sites.find((s) => s.host === current);
  $('sites').replaceChildren(...sites.map((s) => button(s.host, () => select(s.host), s.host === current ? 'chip primary' : 'chip')));
  if (!site) return $('panel').replaceChildren();
  if (!site.verified) return $('panel').replaceChildren(verification(site));
  const nav = el('nav', { className: 'tabs' }, ...TABS.map((t) => button(t, () => { tab = t; draw(); }, t === tab ? 'on' : '')));
  $('panel').replaceChildren(nav, ...(report?.host === site.host ? views[tab](site, report) : [text('Loading…')]));
}

async function select(host) {
  current = host;
  sessionStorage.setItem('os-site', host);
  note('');
  draw();
  if (!sites.find((s) => s.host === host)?.verified) return;
  try {
    const data = await api('GET', undefined, `?${new URLSearchParams({ host })}`);
    if (current === host) { report = data; draw(); }
  } catch (e) { note(e.message); }
}

async function load() {
  const data = await api('GET');
  sites = data.sites;
  if (key) sessionStorage.setItem('os-key', key);
  $('signin').hidden = true;
  $('app').hidden = false;
  $('who').replaceChildren(el('span', { textContent: data.user ? `Signed in as ${data.user}` : 'Signed in with an API key' }),
    button('Sign out', async () => {
      sessionStorage.removeItem('os-key');
      if (!key) await fetch('/auth/logout', { method: 'POST' });
      location.href = '/console';
    }));
  $('claim').hidden = !data.user;
  report = null;
  if (!sites.some((s) => s.host === current)) current = sites[0]?.host || '';
  if (current) await select(current); else { draw(); note('Add your first site.'); }
}

$('open').addEventListener('click', () => { key = $('key').value.trim(); load().catch((e) => note(e.message)); });
$('make').addEventListener('click', async () => {
  const res = await fetch('/api/v1/keys', { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return note(data.error || 'Could not create a key.');
  $('key').value = data.key;
  $('new-key').textContent = data.key;
  $('new-key').hidden = false;
  note('Save this key: it is your Console sign-in and is shown only now. Then press Open Console.');
});
$('add').addEventListener('submit', (e) => {
  e.preventDefault();
  current = $('host').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  act({ action: 'add', host: current }, null, () => 'Added. Now verify it.');
  $('host').value = '';
});
$('claim-form').addEventListener('submit', (e) => {
  e.preventDefault();
  act({ action: 'claim', key: $('claim-key').value.trim() }, null, (o) => `${o.moved} verified site${o.moved === 1 ? '' : 's'} moved to your account.`);
  $('claim-key').value = '';
});
const failed = new URLSearchParams(location.search).has('signin');
// Try the saved key, or the Multiport sign-in cookie.
load().catch((e) => {
  sessionStorage.removeItem('os-key');
  key = '';
  if (failed) note('Multiport sign-in did not work. Please try again.');
});

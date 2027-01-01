const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
};
let key = sessionStorage.getItem('os-key') || '';
const note = (text) => { $('note').textContent = text; };

async function api(method, body) {
  const res = await fetch('/api/console', { method, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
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
  }
  catch (e) { note(e.message); if (button) button.disabled = false; }
}

const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, className, onclick: (e) => onclick(e.target) });

function siteCard(s) {
  const remove = button('Remove', (b) => { if (confirm(`Remove ${s.host}?`)) act({ action: 'remove', host: s.host }, b); });
  if (!s.verified) {
    const way = (title, help, code, open) => el('details', { open }, el('summary', { textContent: title }), el('p', { textContent: help }), el('pre', { textContent: code }));
    // At DNS providers the Name is "@" for a main domain, or just the part before it for a subdomain.
    const name = s.host.split('.').slice(0, -2).join('.') || '@';
    const value = `opensearch-verification=${s.token}`;
    const copy = (text) => button('Copy', (b) => navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copied'; }));
    const field = (label, text, help) => el('tr', {}, el('th', { textContent: label }), el('td', {}, el('code', { textContent: text }), help ? el('small', { textContent: help }) : ''), el('td', {}, copy(text)));
    const dns = el('details', { open: true }, el('summary', { textContent: 'DNS record' }),
      el('p', { textContent: 'Where your domain’s DNS is managed (for example Cloudflare → DNS → Add record), create one record:' }),
      el('div', { className: 'scroll' }, el('table', {}, field('Type', 'TXT'), field('Name', name, name === '@' ? `@ means ${s.host} itself` : `the full name is ${s.host}`), field('Value', value, 'Called “Content” in Cloudflare'))),
      el('p', { textContent: 'Leave TTL as it is. Save, wait a few minutes, then press Verify.' }));
    return el('section', { className: 'card' }, el('h2', { textContent: s.host }),
      el('p', { textContent: 'Prove it is yours. Pick any one way:' }),
      dns,
      way('Code snippet', 'Add this tag inside <head> on your home page:', `<meta name="opensearch-verification" content="${s.token}">`),
      way('Text file', `Serve a file at https://${s.host}/opensearch-verification.txt containing:`, s.token),
      el('p', { textContent: 'Already on Google, Bing, Brave, DuckDuckGo or any other search engine? Choose “clicks only”: you get the click dashboard and we never crawl your site.' }),
      el('p', { className: 'row' },
        button('Verify for clicks only', (b) => act({ action: 'verify', host: s.host, clicksOnly: true }, b, () => 'Verified. Your clicks are shown below.'), 'primary'),
        button('Verify and crawl', (b) => act({ action: 'verify', host: s.host }, b, (o) => `Verified. ${o.indexed} pages indexed.`)),
        remove));
  }
  const url = el('input', { type: 'url', placeholder: `https://${s.host}/new-page`, ariaLabel: 'Page to index' });
  const stat = (label, value) => el('div', {}, el('strong', { textContent: value.toLocaleString() }), el('small', { textContent: label }));
  const crawled = !s.clicksOnly;
  return el('section', { className: 'card' }, el('h2', { textContent: s.host }),
    el('div', { className: 'stats' }, stat('Clicks to your site, last 28 days', s.clicks.total), crawled ? stat('Pages indexed', s.indexed) : ''),
    crawled && s.crawl?.left ? el('p', { textContent: `Still crawling: ${s.crawl.left} pages to go.` }) : '',
    crawled ? '' : el('p', { textContent: 'Clicks only: OpenSearch does not crawl this site.' }),
    el('p', { className: 'row' }, crawled ? button('Crawl the site again', (b) => act({ action: 'index', host: s.host }, b, (o) => `${o.indexed} pages indexed.`), 'primary') : button('Also crawl my site', (b) => act({ action: 'index', host: s.host }, b, (o) => `${o.indexed} pages indexed.`)), remove),
    crawled ? el('p', { className: 'row' }, url, button('Index this page', (b) => act({ action: 'url', host: s.host, url: url.value }, b))) : '',
    el('h3', { textContent: 'Clicked pages' }),
    s.clicks.links.length
      ? el('div', { className: 'scroll' }, el('table', {}, el('tr', {}, ...['Page', 'Clicks'].map((t) => el('th', { textContent: t }))),
        ...s.clicks.links.map((l) => el('tr', {}, el('td', { textContent: l.url }), el('td', { textContent: l.n })))))
      : el('p', { textContent: 'No clicks from OpenSearch results yet.' }));
}

async function load() {
  const { sites } = await api('GET');
  sessionStorage.setItem('os-key', key);
  $('signin').hidden = true;
  $('app').hidden = false;
  $('sites').replaceChildren(...sites.map(siteCard));
  if (!sites.length) note('Add your first site.');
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
$('add').addEventListener('submit', (e) => { e.preventDefault(); act({ action: 'add', host: $('host').value }, null, () => 'Added. Now verify it.'); $('host').value = ''; });
if (key) load().catch(() => sessionStorage.removeItem('os-key'));

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const svg = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const note = (text) => { $('note').textContent = text; };
const table = (heads, rows) => el('table', {}, el('tr', {}, ...heads.map((h) => el('th', { textContent: h }))), ...rows.map((cells) => el('tr', {}, ...cells.map((c) => el('td', {}, c)))));
const nice = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

// One series, so no legend: thin columns with rounded tops on a single baseline.
function chart(days) {
  const W = 840; const H = 200; const left = 36; const base = H - 22;
  const top = Math.max(4, Math.ceil(Math.max(...days.map((d) => d.n)) / 4) * 4);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Clicks per day for the last 28 days' });
  for (const v of [0, top / 2, top]) {
    const y = base - (v / top) * (base - 12);
    root.append(svg('line', { x1: left, x2: W, y1: y, y2: y, class: 'grid' }));
    const t = svg('text', { x: left - 6, y: y + 4, 'text-anchor': 'end' }); t.textContent = v.toLocaleString(); root.append(t);
  }
  const step = (W - left) / days.length;
  days.forEach((d, i) => {
    const x = left + i * step + 2; const w = step - 4; const h = (d.n / top) * (base - 12); const r = Math.min(4, h, w / 2);
    if (h > 0) root.append(svg('path', { d: `M${x} ${base}V${base - h + r}Q${x} ${base - h} ${x + r} ${base - h}H${x + w - r}Q${x + w} ${base - h} ${x + w} ${base - h + r}V${base}Z`, class: 'bar' }));
    const hit = svg('rect', { x: left + i * step, y: 0, width: step, height: base, class: 'hit', tabindex: 0 });
    const show = () => { $('readout').textContent = `${nice(d.day)}: ${d.n.toLocaleString()} ${d.n === 1 ? 'click' : 'clicks'}`; };
    hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show); hit.addEventListener('click', show);
    const title = svg('title', {}); title.textContent = `${nice(d.day)}: ${d.n}`; hit.append(title);
    root.append(hit);
    if (i % 7 === 6) { const t = svg('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle' }); t.textContent = nice(d.day); root.append(t); }
  });
  return root;
}

async function load(key) {
  const res = await fetch('/api/stats', { headers: { Authorization: `Bearer ${key}` } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 && data.id) return note(`To make this key the dashboard owner, add a variable named ADMIN_KEY_HASH with this value in the Cloudflare project, then redeploy: ${data.id}`);
  if (!res.ok) return note(data.error || 'Something went wrong.');
  sessionStorage.setItem('os-key', key);
  $('signin').hidden = true;
  $('report').hidden = false;
  note('');
  const sum = (n) => data.days.slice(-n).reduce((a, d) => a + d.n, 0);
  $('tiles').replaceChildren(...[['Today', sum(1)], ['Last 7 days', sum(7)], ['Last 28 days', sum(28)]].map(([label, n]) => el('div', {}, el('strong', { textContent: n.toLocaleString() }), el('small', { textContent: label }))));
  $('chart').replaceChildren(chart(data.days));
  $('day-table').replaceChildren(table(['Day', 'Clicks'], [...data.days].reverse().map((d) => [nice(d.day), String(d.n)])));
  $('links').replaceChildren(data.links.length ? table(['Link', 'Clicks'], data.links.map((l) => [el('a', { href: l.url, textContent: l.url, rel: 'noreferrer noopener' }), String(l.n)])) : el('p', { textContent: 'No clicks yet.' }));
  $('sites').replaceChildren(data.sites.length ? table(['Site', 'Clicks'], data.sites.map((s) => [s.site, String(s.n)])) : el('p', { textContent: 'No clicks yet.' }));
}

$('open').addEventListener('click', () => load($('key').value.trim()));
$('make').addEventListener('click', async () => {
  const res = await fetch('/api/v1/keys', { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return note(data.error || 'Could not create a key.');
  $('key').value = data.key;
  $('new-key').textContent = data.key;
  $('new-key').hidden = false;
  note('Save this key: it is shown only now. Then press Open.');
});
if (sessionStorage.getItem('os-key')) load(sessionStorage.getItem('os-key'));

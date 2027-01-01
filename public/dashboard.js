import { chart, nice } from '/chart.js?v=2c2c3f53b4';
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const note = (text) => { $('note').textContent = text; };
const table = (heads, rows) => el('table', {}, el('tr', {}, ...heads.map((h) => el('th', { textContent: h }))), ...rows.map((cells) => el('tr', {}, ...cells.map((c) => el('td', {}, c)))));

async function load() {
  const res = await fetch('/api/stats');
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { $('signin').hidden = false; return; }
  if (!res.ok) return note(data.error || 'Something went wrong.');
  $('report').hidden = false;
  note('');
  const sum = (n) => data.days.slice(-n).reduce((a, d) => a + d.n, 0);
  $('tiles').replaceChildren(...[['Today', sum(1)], ['Last 7 days', sum(7)], ['Last 28 days', sum(28)]].map(([label, n]) => el('div', {}, el('strong', { textContent: n.toLocaleString() }), el('small', { textContent: label }))));
  $('chart').replaceChildren(chart(data.days, 'n', 'click', $('readout')));
  $('day-table').replaceChildren(table(['Day', 'Clicks'], [...data.days].reverse().map((d) => [nice(d.day), String(d.n)])));
  $('links').replaceChildren(data.links.length ? table(['Link', 'Clicks'], data.links.map((l) => [el('a', { href: l.url, textContent: l.url, rel: 'noreferrer noopener' }), String(l.n)])) : el('p', { textContent: 'No clicks yet.' }));
  $('sites').replaceChildren(data.sites.length ? table(['Site', 'Clicks'], data.sites.map((s) => [s.site, String(s.n)])) : el('p', { textContent: 'No clicks yet.' }));
}

load();

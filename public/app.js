const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
};
// All remote text goes in as text nodes, and only http(s) links are made.
const link = (url, props, ...kids) => el('a', { ...props, ...(/^https?:\/\//i.test(url) ? { href: url, rel: 'noreferrer noopener' } : {}) }, ...kids);

const wantsAnswer = (q) => /\?$|^(who|what|when|where|why|how|which|can|does|do|is|are|should|explain|define)\b|\b(multiport|portai|vs|versus|difference between)\b/i.test(q);

// Only Multiport's own domain and its subdomains get the official mark.
const isOfficial = (url) => { try { return /(^|\.)multiportllc\.com$/.test(new URL(url).hostname); } catch { return false; } };
const officialMark = (url) => (isOfficial(url) ? el('span', { className: 'official', textContent: '✓', title: 'Official Multiport site', role: 'img', ariaLabel: 'Official Multiport site' }) : '');

// A readable name and breadcrumb for a result's site.
const NAMES = { youtube: 'YouTube', github: 'GitHub', linkedin: 'LinkedIn', wikipedia: 'Wikipedia', multiportllc: 'Multiport', stackoverflow: 'Stack Overflow' };
function siteOf(url) {
  try {
    const u = new URL(url);
    const parts = u.hostname.replace(/^www\./, '').split('.');
    const main = parts.length > 2 && parts[parts.length - 2].length <= 3 ? parts[parts.length - 3] : parts[parts.length - 2] || parts[0];
    const path = u.pathname.split('/').filter(Boolean).slice(0, 2).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
    return { host: u.hostname, name: NAMES[main] || main.charAt(0).toUpperCase() + main.slice(1), trail: [u.hostname.replace(/^www\./, ''), ...path].join(' › ') };
  } catch { return { host: '', name: url, trail: url }; }
}

const params = () => new URLSearchParams(location.search);
let run = 0;

function go(changes) {
  const p = params();
  for (const [k, v] of Object.entries(changes)) v ? p.set(k, v) : p.delete(k);
  history.pushState(null, '', p.get('q') ? `/?${p}` : '/');
  render();
}

async function api(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Something went wrong.');
  return body;
}

function render() {
  const p = params();
  const q = (p.get('q') || '').trim();
  const category = p.get('c') || 'general';
  const page = Math.max(parseInt(p.get('p'), 10) || 1, 1);
  const id = ++run;
  $('q').value = q;
  $('time').value = p.get('t') || '';
  $('safe').value = p.get('safe') || '1';
  document.title = q ? `${q} · OpenSearch` : 'OpenSearch';
  document.body.className = q ? `results-page ${category}` : 'home';
  $('main').hidden = $('tabs').hidden = !q;
  if (!q) return;

  for (const a of $('tabs').querySelectorAll('a')) {
    const next = new URLSearchParams(p);
    next.set('c', a.dataset.c); next.delete('p');
    a.href = `/?${next}`;
    a.toggleAttribute('aria-current', a.dataset.c === category);
  }
  $('results').replaceChildren();
  $('side').replaceChildren();
  $('pager').hidden = true;
  $('answer').hidden = true;
  $('answer').className = 'card';
  $('answer-body').replaceChildren();
  $('ask-btn').hidden = false;
  $('ask-btn').disabled = false;
  $('continue').href = `https://portai.multiportllc.com/#${new URLSearchParams({ q })}`;
  $('status').textContent = 'Searching…';
  $('results').replaceChildren(...Array.from({ length: 5 }, () => el('div', { className: 'loading' })));

  const answering = category === 'general' && page === 1;
  // Calculator, live data and knowledge show first; PortAI's answer follows the results.
  const instant = answering
    ? api(`/api/instant?${new URLSearchParams({ q })}`).then(({ answer }) => { if (id === run && answer) showInstant(answer); return answer; }).catch(() => null)
    : Promise.resolve(null);
  api(`/api/search?${new URLSearchParams({ q, category, page, time: p.get('t') || '', safe: p.get('safe') || '1' })}`)
    .then(async (data) => {
      if (id !== run) return;
      showResults(data, category, page);
      if (!answering) return;
      const known = await instant;
      if (id !== run) return;
      // The box only appears when there is something to put in it: an answer, or a question for PortAI.
      // Calculator and live data already are the answer.
      if (!['math', 'tool'].includes(known?.type) && wantsAnswer(q)) askPortAI(q, id);
    })
    .catch((e) => { if (id === run) { $('results').replaceChildren(); $('status').textContent = e.message; } });
}

function showInstant(a) {
  $('answer').className = `card ${a.type}`;
  $('answer-body').replaceChildren(
    el('small', { textContent: `Instant Answer · ${a.source}` }),
    el('h2', { textContent: a.title }),
    el('p', { textContent: a.type === 'knowledge' ? a.text.replace(/\*\*|`|^#+ /gm, '') : a.text }),
    a.url ? link(a.url, { textContent: 'Read more' }) : '',
  );
  $('ask-btn').hidden = ['math', 'tool'].includes(a.type);
  $('answer').hidden = false;
}

async function askPortAI(q, id) {
  const before = [...$('answer-body').childNodes];
  $('answer').hidden = false;
  $('ask-btn').hidden = true;
  $('answer-body').replaceChildren(el('small', { textContent: 'Instant Answer · PortAI is thinking…' }), el('div', { className: 'loading' }));
  try {
    const a = await api('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) });
    if (id !== run) return;
    $('answer').className = 'card';
    $('answer-body').replaceChildren(
      el('small', { textContent: 'Instant Answer · PortAI' }),
      el('p', { textContent: a.text }),
      a.sources.length ? el('p', { className: 'sources' }, ...a.sources.slice(0, 3).map((s) => link(s.url, { textContent: s.title }))) : '',
    );
  } catch (e) {
    if (id !== run) return;
    // Keep what was there; say why PortAI didn't answer. With nothing there, close the box.
    if (!before.length) { $('answer').hidden = true; return; }
    $('answer-body').replaceChildren(...before, el('p', { textContent: e.message }));
    $('ask-btn').hidden = false;
  }
}

function showResults(data, category, page) {
  const box = $('results');
  box.replaceChildren();
  for (const c of data.corrections) box.append(el('p', {}, 'Did you mean ', el('button', { className: 'chip', textContent: c, onclick: () => go({ q: c, p: '' }) })));
  for (const text of data.answers) box.append(el('p', { className: 'card', textContent: text }));
  if (data.infobox && category === 'general') {
    $('side').replaceChildren(el('section', { className: 'card' }, el('h2', { textContent: data.infobox.title }), el('p', { textContent: data.infobox.content }), data.infobox.url ? link(data.infobox.url, { textContent: 'Read more' }) : null));
  }
  for (const r of data.results) {
    const thumb = r.thumbnail && category !== 'general' ? el('img', { src: r.thumbnail, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : null;
    if (category === 'images') {
      box.append(link(r.url, { className: 'shot', title: r.title }, thumb, el('span', { textContent: r.title })));
      continue;
    }
    const site = siteOf(r.url);
    box.append(el('article', {},
      el('div', {},
        el('div', { className: 'site' },
          el('img', { className: 'favicon', src: `/api/icon?${new URLSearchParams({ host: site.host })}`, alt: '', width: 28, height: 28, loading: 'lazy' }),
          el('div', {}, el('span', { className: 'name' }, site.name, officialMark(r.url)), el('cite', { textContent: site.trail }))),
        el('h3', {}, link(r.url, { textContent: r.title })),
        el('p', { textContent: [r.date, r.content].filter(Boolean).join(' · ') })),
      thumb));
  }
  if (data.suggestions.length && category === 'general') {
    box.append(el('div', { className: 'related' }, el('strong', { textContent: 'Related: ' }), ...data.suggestions.map((s) => el('button', { className: 'chip', textContent: s, onclick: () => go({ q: s, p: '' }) }))));
  }
  $('status').textContent = data.results.length ? '' : 'No results.';
  $('pager').hidden = !data.results.length && page === 1;
  $('page').textContent = `Page ${page}`;
  $('prev').disabled = page === 1;
  $('next').disabled = !data.results.length;
}

$('ask-btn').addEventListener('click', () => askPortAI(params().get('q'), run));

// Count clicks on result links (the address only), including opening in a new tab.
for (const type of ['click', 'auxclick']) {
  $('main').addEventListener(type, (e) => {
    const a = e.target.closest('#results a[href], #side a[href], #answer-body a[href]');
    if (a && e.button < 2) navigator.sendBeacon('/api/click', new Blob([JSON.stringify({ url: a.href })], { type: 'application/json' }));
  });
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); go({ q: $('q').value.trim(), p: '' }); });
$('tabs').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  go({ c: a.dataset.c, p: '' });
});
$('time').addEventListener('change', () => go({ t: $('time').value, p: '' }));
$('safe').addEventListener('change', () => go({ safe: $('safe').value, p: '' }));
$('prev').addEventListener('click', () => { go({ p: String((parseInt(params().get('p'), 10) || 1) - 1) }); scrollTo(0, 0); });
$('next').addEventListener('click', () => { go({ p: String((parseInt(params().get('p'), 10) || 1) + 1) }); scrollTo(0, 0); });
addEventListener('popstate', render);
render();

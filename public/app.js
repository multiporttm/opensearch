const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
};
// All remote text goes in as text nodes, and only http(s) links are made.
const link = (url, props, ...kids) => el('a', { ...props, ...(/^https?:\/\//i.test(url) ? { href: url, rel: 'noreferrer noopener' } : {}) }, ...kids);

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
  $('pager').hidden = true;
  $('instant').hidden = true;
  $('instant').replaceChildren();
  $('ask').hidden = category !== 'general';
  $('ask-out').replaceChildren();
  $('ask-btn').hidden = false;
  $('ask-btn').disabled = false;
  $('status').textContent = 'Searching…';
  $('results').replaceChildren(...Array.from({ length: 5 }, () => el('div', { className: 'loading' })));

  if (category === 'general' && page === 1) {
    api(`/api/instant?${new URLSearchParams({ q })}`).then(({ answer }) => { if (id === run && answer) showInstant(answer); }).catch(() => {});
  }
  api(`/api/search?${new URLSearchParams({ q, category, page, time: p.get('t') || '', safe: p.get('safe') || '1' })}`)
    .then((data) => { if (id === run) showResults(data, category, page); })
    .catch((e) => { if (id === run) { $('results').replaceChildren(); $('status').textContent = e.message; } });
}

function showInstant(a) {
  $('instant').className = `card ${a.type}`;
  $('instant').replaceChildren(
    el('small', { textContent: a.source }),
    el('h2', { textContent: a.title }),
    el('p', { textContent: a.type === 'knowledge' ? a.text.replace(/\*\*|`|^#+ /gm, '') : a.text }),
    a.url ? link(a.url, { textContent: 'Read more' }) : null,
  );
  $('instant').hidden = false;
}

function showResults(data, category, page) {
  const box = $('results');
  box.replaceChildren();
  for (const c of data.corrections) box.append(el('p', {}, 'Did you mean ', el('button', { className: 'chip', textContent: c, onclick: () => go({ q: c, p: '' }) })));
  for (const text of data.answers) box.append(el('p', { className: 'card', textContent: text }));
  if (data.infobox && category === 'general') {
    box.append(el('section', { className: 'card' }, el('h2', { textContent: data.infobox.title }), el('p', { textContent: data.infobox.content }), data.infobox.url ? link(data.infobox.url, { textContent: 'Read more' }) : null));
  }
  for (const r of data.results) {
    const thumb = r.thumbnail && category !== 'general' ? el('img', { src: r.thumbnail, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' }) : null;
    if (category === 'images') {
      box.append(link(r.url, { className: 'shot', title: r.title }, thumb, el('span', { textContent: r.title })));
      continue;
    }
    box.append(el('article', {}, thumb,
      el('div', {},
        el('cite', { textContent: r.url }),
        el('h3', {}, link(r.url, { textContent: r.title })),
        el('p', { textContent: [r.date, r.content].filter(Boolean).join(' · ') }),
        el('small', { textContent: r.engines.join(', ') }))));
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

$('ask-btn').addEventListener('click', async () => {
  const id = run;
  $('ask-btn').disabled = true;
  $('ask-out').replaceChildren(el('p', { textContent: 'PortAI is thinking…' }));
  try {
    const a = await api('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: params().get('q') }) });
    if (id !== run) return;
    $('ask-btn').hidden = true;
    $('ask-out').replaceChildren(el('small', { textContent: 'PortAI' }), el('p', { textContent: a.text }), el('ul', {}, ...a.sources.map((s) => el('li', {}, link(s.url, { textContent: s.title })))));
  } catch (e) {
    if (id !== run) return;
    $('ask-btn').disabled = false;
    $('ask-out').replaceChildren(el('p', { textContent: e.message }));
  }
});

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

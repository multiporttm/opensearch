const $ = (id) => document.getElementById(id);
const pres = [...document.querySelectorAll('pre[data-snippet]')];
const originals = pres.map((p) => p.textContent.replaceAll('ORIGIN', location.origin));

const copyButton = (text) => {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'copy', textContent: 'Copy' });
  b.addEventListener('click', () => navigator.clipboard.writeText(text()).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); }));
  return b;
};
function fill(key) {
  pres.forEach((p, i) => {
    const text = originals[i].replaceAll('YOUR_KEY', key || 'YOUR_KEY');
    p.replaceChildren(text, copyButton(() => text));
  });
}
fill();

$('make').addEventListener('click', async () => {
  $('make').disabled = true;
  const res = await fetch('/api/v1/keys', { method: 'POST' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { $('note').textContent = body.error || 'Could not create a key.'; $('make').disabled = false; return; }
  $('key').replaceChildren(body.key, copyButton(() => body.key));
  $('key').hidden = false;
  $('note').textContent = 'Copy it now: it will not be shown again. The examples below include it.';
  fill(body.key);
});

$('revoke').addEventListener('click', async () => {
  const res = await fetch('/api/v1/keys', { method: 'DELETE', headers: { Authorization: `Bearer ${$('old').value.trim()}` } });
  const body = await res.json().catch(() => ({}));
  $('note').textContent = res.ok ? 'Key revoked.' : body.error || 'Could not revoke it.';
  if (res.ok) $('old').value = '';
});

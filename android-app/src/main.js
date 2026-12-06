// Ucloud Android: login, auto-upload of new photos/videos (when app is open), document scan, gallery of the server.
// Backup mode: nothing here ever deletes anything on the server.
import { Media } from '@capacitor-community/media';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { FileTransfer } from '@capacitor/file-transfer';
import { Preferences } from '@capacitor/preferences';

const $ = i => document.getElementById(i);
let S = '', T = '', K = '', busy = false;
const say = t => { $('msg').textContent = t; };
const get = async k => (await Preferences.get({ key: k })).value || '';
const set = (k, v) => Preferences.set({ key: k, value: v });
const H = () => ({ authorization: 'Bearer ' + T });

async function auth(kind) {
  S = $('srv').value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(S)) { $('err').textContent = 'Adresse invalide'; return; }
  try {
    const r = await fetch(S + '/api/' + kind, { method: 'POST', body: JSON.stringify({ name: $('u').value, password: $('p').value }) });
    const j = await r.json();
    if (!j.token) { $('err').textContent = j.error || 'Erreur'; return; }
    T = j.token; await set('srv', S); await set('tok', T); start();
  } catch (e) { $('err').textContent = 'Serveur injoignable: ' + e.message; }
}
async function load() {
  const r = await fetch(S + '/api/items' + (K ? '?kind=' + K : ''), { headers: H() });
  if (r.status === 401) { await set('tok', ''); return location.reload(); }
  const { items } = await r.json(); const g = $('grid'); g.innerHTML = '';
  for (const it of items) {
    const d = document.createElement('div'); d.className = 'c'; const src = S + '/api/file/' + it.id + '?token=' + T;
    if (it.kind === 'photo') d.innerHTML = '<img loading="lazy" src="' + src + '">';
    else if (it.kind === 'video') d.innerHTML = '<video preload="metadata" src="' + src + '#t=0.1"></video><span class="b">▶</span>';
    else d.innerHTML = '<div class="doc">' + it.name.replace(/</g, '') + '</div>';
    d.onclick = () => { const v = $('view'); v.style.display = 'flex';
      v.innerHTML = it.kind === 'photo' ? '<img src="' + src + '">' : it.kind === 'video' ? '<video controls autoplay src="' + src + '"></video>' : '<img src="' + src + '">'; };
    g.appendChild(d);
  }
}
$('view').onclick = e => { if (e.target.tagName !== 'VIDEO') { $('view').style.display = 'none'; $('view').innerHTML = ''; } };

async function uploadPath(path, name, taken, kind) {
  const q = '?name=' + encodeURIComponent(name) + '&taken=' + taken + (kind ? '&kind=' + kind : '');
  const res = await FileTransfer.uploadFile({ url: S + '/api/upload' + q, path, method: 'PUT', chunkedMode: true,
    headers: { ...H(), 'Content-Type': 'application/octet-stream' } });
  if (String(res.responseCode) !== '200') throw new Error('HTTP ' + res.responseCode);
}
async function syncNow() {
  if (busy) return; busy = true;
  try {
    const done = new Set(JSON.parse((await get('done')) || '[]'));
    const { medias } = await Media.getMedias({ quantity: 1000, types: 'all', thumbnailWidth: 8, thumbnailHeight: 8, thumbnailQuality: 10 });
    const todo = medias.filter(m => !done.has(m.identifier));
    let ok = 0, fail = 0;
    for (const m of todo) {
      say('Envoi ' + (ok + fail + 1) + '/' + todo.length + '...');
      try {
        const p = m.identifier.startsWith('/') ? 'file://' + m.identifier : m.identifier;
        await uploadPath(p, m.identifier.split('/').pop() || 'media', Date.parse(m.creationDate) || Date.now());
        done.add(m.identifier); ok++;
        if (ok % 5 === 0) await set('done', JSON.stringify([...done]));
      } catch (e) { fail++; say('Erreur: ' + e.message); }
    }
    await set('done', JSON.stringify([...done]));
    say(todo.length ? 'Sync: ' + ok + ' envoyés, ' + fail + ' échecs' : 'Tout est à jour');
    load();
  } catch (e) { say('Sync impossible: ' + (e.message || e)); }
  busy = false;
}
async function scan() {
  try {
    const ph = await Camera.getPhoto({ resultType: CameraResultType.Uri, source: CameraSource.Camera, quality: 92 });
    say('Envoi du scan...');
    const path = ph.path || ph.webPath;
    await uploadPath(path, 'scan_' + Date.now() + '.jpg', Date.now(), 'document');
    say('Scan enregistré'); load();
  } catch (e) { say('Scan annulé/erreur: ' + (e.message || e)); }
}
function start() {
  $('login').style.display = 'none'; $('app').style.display = 'block'; load(); syncNow();
  setInterval(syncNow, 10 * 60 * 1000);
}
$('bl').onclick = () => auth('login'); $('br').onclick = () => auth('register');
$('scan').onclick = scan; $('sync').onclick = syncNow;
$('out').onclick = async () => { await set('tok', ''); location.reload(); };
document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { K = b.dataset.k;
  document.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); load(); });
(async () => { S = await get('srv'); T = await get('tok'); if (S) $('srv').value = S; if (S && T) start(); })();

// Ucloud Android entry: login with server address, shared UI, native auto-sync of chosen phone folders.
import { Media } from '@capacitor-community/media';
import { FileTransfer } from '@capacitor/file-transfer';
import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';
import { Camera } from '@capacitor/camera';
import { mountApp } from './app.js';

const VERSION = 7; // bump on each release; also publish /version.json
const CONF = 'https://ucloud-dl.pages.dev';
const BAKED = 'https://shakira-therapy-facts-code.trycloudflare.com';

const $ = i => document.getElementById(i);
const get = async k => (await Preferences.get({ key: k })).value || '';
const set = (k, v) => Preferences.set({ key: k, value: v });
let S = '', T = '', busy = false, ctxRef = null;

async function ok(url) { try { const c = new AbortController(); setTimeout(() => c.abort(), 7000); const r = await fetch(url + '/api/items', { signal: c.signal }); return r.status === 401 || r.status === 200; } catch { return false; } }
// Order: manual override (Avancé) > address published in server.json > last working > baked-in.
async function resolveServer() {
  const cands = [];
  const ov = (await get('override')).replace(/\/+$/, ''); if (ov) cands.push(ov);
  try {
    const j = await (await fetch(CONF + '/server.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (j.lan) cands.push(String(j.lan).replace(/\/+$/, ''));
    if (j.url) cands.push(String(j.url).replace(/\/+$/, ''));
  } catch {}
  const last = await get('srv'); if (last) cands.push(last); cands.push(BAKED);
  const tried = [];
  for (const c of [...new Set(cands)]) { if (await ok(c)) { await set('srv', c); return { url: c }; } tried.push(c); }
  return { url: '', tried };
}
async function auth(kind) {
  $('err').textContent = 'Connexion...';
  const ov = $('srv').value.trim(); if (ov) await set('override', ov); 
  const r0 = await resolveServer();
  if (!r0.url) { $('err').textContent = 'Serveur injoignable. Essayé: ' + (r0.tried || []).join(', ') + ' (le serveur est peut-être éteint, réessaie dans 1 min)'; return; }
  S = r0.url;
  try {
    const r = await fetch(S + '/api/' + kind, { method: 'POST', body: JSON.stringify({ name: $('u').value, password: $('p').value }) });
    const j = await r.json();
    if (!j.token) { $('err').textContent = j.error || 'Erreur'; return; }
    T = j.token; await set('tok', T); start();
  } catch (e) { $('err').textContent = 'Erreur réseau: ' + (e && e.message || e) + ' (' + S + ')'; }
}
async function checkUpdate() {
  try {
    const j = await (await fetch(CONF + '/version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (j.version > VERSION) {
      const v = $('view'); v.style.display = 'flex'; v.onclick = null;
      v.innerHTML = '<div style="background:#111936;padding:20px;border-radius:12px;width:85%;text-align:center"><b>Nouvelle version ' + j.version + '</b><p>' + (j.notes || '').replace(/</g, '') + '</p><button id="upn" style="background:#1f9d55;color:#fff;border:0;border-radius:8px;padding:10px 16px">Mettre à jour</button> <button id="upl" style="background:#444;color:#fff;border:0;border-radius:8px;padding:10px 16px">Plus tard</button></div>';
      $('upn').onclick = () => { Browser.open({ url: CONF + '/u/Ucloud.apk' }); };
      $('upl').onclick = () => { v.style.display = 'none'; v.innerHTML = ''; };
    }
  } catch {}
}
async function uploadPath(path, name, taken) {
  const p = path.startsWith('file://') ? path.slice(7) : path;
  const res = await FileTransfer.uploadFile({ url: S + '/api/upload?name=' + encodeURIComponent(name) + '&taken=' + taken, path: p, method: 'PUT',
    headers: { authorization: 'Bearer ' + T, 'Content-Type': 'application/octet-stream' } });
  if (String(res.responseCode) !== '200') throw new Error('HTTP ' + res.responseCode);
}
async function chosenAlbums() { try { return JSON.parse(await get('albums') || '[]'); } catch { return []; } }
// Auto-sync toggle (default ON) + foreground service so sync continues with the screen off.
function syncPlugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.UcloudSync) || null; }
async function syncOn() { return (await get('syncOn')) !== '0'; }
async function doneSet() {
  const forUrl = await get('doneFor');
  if (forUrl !== S) { await set('done', '[]'); await set('doneFor', S); return new Set(); }
  try { return new Set(JSON.parse((await get('done')) || '[]')); } catch { return new Set(); }
}
function hhmm() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
async function applySyncSvc() { const P = syncPlugin(); if (!P) return; try { if (await syncOn()) await P.start(); else await P.stop(); } catch (e) {} }
// Files shared to Ucloud from other apps (Android share sheet): the native plugin copies them to the cache dir, we upload from there.
function sharePlugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ShareTarget) || null; }
async function drainShares() {
  const SP = sharePlugin(); if (!SP || !S || !T) return;
  try {
    const r = await SP.getPending();
    for (const f of (r.files || [])) {
      try {
        if (ctxRef) ctxRef.say('Envoi du partage: ' + f.name + '...');
        await uploadPath(f.path, f.name, Date.now());
        if (ctxRef) { ctxRef.say('Partage reçu: ' + f.name); ctxRef.reload(); }
      } catch (e) { if (ctxRef) ctxRef.say('Erreur partage ' + f.name + ': ' + (e.message || e)); }
    }
  } catch (e) {}
}
async function pickFolders() {
  const say = ctxRef.say;
  let albums = []; try { albums = (await Media.getAlbums()).albums || []; } catch (e) { say('Dossiers illisibles (permission photos/vidéos?): ' + (e.message || e)); return; }
  const chosen = new Set((await chosenAlbums()).map(a => a.identifier));
  const v = $('view'); v.style.display = 'flex'; v.onclick = null;
  v.innerHTML = '<div style="background:#111936;padding:16px;border-radius:12px;max-height:80vh;overflow:auto;width:88%"><b>Dossiers à synchroniser</b><div style="font-size:12px;color:#9fb3ff;margin:4px 0">Rien de coché = toute la galerie (photos et vidéos)</div><div id="al"></div><button id="alok" style="margin-top:10px;background:#1f9d55;color:#fff;border:0;border-radius:8px;padding:10px 14px">Enregistrer et synchroniser</button></div>';
  $('al').innerHTML = albums.map((a, i) => '<label style="display:block;padding:8px 0"><input type="checkbox" data-i="' + i + '" ' + (chosen.has(a.identifier) ? 'checked' : '') + '> ' + (a.name || a.identifier).replace(/</g, '') + '</label>').join('') || 'Aucun dossier trouvé';
  $('alok').onclick = async () => {
    const sel = [...document.querySelectorAll('#al input:checked')].map(c => { const a = albums[c.dataset.i]; return { identifier: a.identifier, name: a.name }; });
    await set('albums', JSON.stringify(sel)); v.style.display = 'none'; v.innerHTML = ''; syncNow();
  };
}
async function syncNow(manual) {
  const say = ctxRef.say; if (busy) return;
  if (!manual && !(await syncOn())) return;
  const stored = await chosenAlbums();
  const albums = stored.length ? stored : [{ identifier: null, name: 'Galerie' }];
  busy = true;
  let okc = 0, fail = 0, total = 0, lastErr = '';
  try {
    const done = await doneSet();
    for (const al of albums) {
      let medias;
      try {
        const q = { quantity: 2000, types: 'all', thumbnailWidth: 8, thumbnailHeight: 8, thumbnailQuality: 10 };
        if (al.identifier) q.albumIdentifier = al.identifier;
        const r = await Media.getMedias(q); medias = r.medias;
      } catch (e) {
        lastErr = 'photos illisibles (autorise l\'accès aux photos dans Paramètres > Applications > Ucloud): ' + (e.message || e);
        continue;
      }
      const todo = medias.filter(m => !done.has(m.identifier)); total += todo.length;
      for (const m of todo) {
        say('Sync ' + (al.name || '') + ': ' + (okc + fail + 1) + '/' + total + '...');
        try {
          const p = m.identifier.startsWith('/') ? 'file://' + m.identifier : m.identifier;
          await uploadPath(p, m.identifier.split('/').pop() || 'media', Date.parse(m.creationDate) || Date.now());
          done.add(m.identifier); okc++; if (okc % 5 === 0) await set('done', JSON.stringify([...done]));
        } catch (e) { fail++; lastErr = (m.identifier.split('/').pop()) + ': ' + (e.message || e); }
      }
    }
    await set('done', JSON.stringify([...done]));
    say((total ? 'Sync ' + hhmm() + ': ' + okc + ' envoyé(s)' + (fail ? ', ' + fail + ' échec(s)' : '') : 'Tout est à jour (' + hhmm() + ')') + (lastErr ? ' — ' + lastErr : ''));
    ctxRef.reload();
  } catch (e) { say('Sync impossible (' + hhmm() + '): ' + (e.message || e)); }
  busy = false;
}
function start() {
  $('login').style.display = 'none'; $('app').style.display = 'block'; checkUpdate();
  try { Camera.requestPermissions({ permissions: ['camera'] }); } catch (e) {}
  try { Media.requestPermissions().catch(() => {}); } catch (e) {}
  mountApp({ base: S, token: T, onLogout: async () => { try { const P = syncPlugin(); if (P) await P.stop(); } catch (e) {} await set('tok', ''); location.reload(); },
    extra(el, ctx) { ctxRef = ctx;
      el.innerHTML = '<button id="fold">Dossiers</button> <button id="sync">Sync maintenant</button> <button id="synct"></button>';
      el.querySelector('#fold').onclick = pickFolders; el.querySelector('#sync').onclick = () => syncNow(true);
      const st = el.querySelector('#synct');
      const paint = async () => { const on = await syncOn(); st.textContent = on ? 'Sync auto: OUI' : 'Sync auto: NON'; st.style.background = on ? '#1f9d55' : '#b3261e'; };
      st.onclick = async () => { await set('syncOn', (await syncOn()) ? '0' : '1'); await paint(); applySyncSvc(); if (await syncOn()) syncNow(true); };
      paint();
      el.querySelectorAll('button').forEach(b => { if (!b.style.background) b.style.cssText = 'background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:8px 11px;font-size:14px;margin:2px'; });
      applySyncSvc(); syncNow(false); setInterval(() => syncNow(false), 60 * 1000); drainShares(); setInterval(drainShares, 4000); } });
}
$('bl').onclick = () => auth('login'); $('br').onclick = () => auth('register');
(async () => {
  T = await get('tok'); $('srv').value = await get('override');
  if (T) { $('err').textContent = 'Connexion au serveur...'; const r = await resolveServer(); if (r.url) { S = r.url; start(); } else { $('err').textContent = 'Serveur injoignable (' + (r.tried || []).join(', ') + '). Réessaie dans 1 min.'; setTimeout(() => location.reload(), 30000); checkUpdate(); } }
  else checkUpdate();
})();

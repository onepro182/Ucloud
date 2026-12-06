// Ucloud Android entry: login with server address, shared UI, native auto-sync of chosen phone folders.
import { Media } from '@capacitor-community/media';
import { FileTransfer } from '@capacitor/file-transfer';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';
import { Camera } from '@capacitor/camera';
import { mountApp } from './app.js';

const VERSION = 8; // bump on each release; also publish /version.json
const CONF = 'https://ucloud-dl.pages.dev';
const BAKED = 'https://shakira-therapy-facts-code.trycloudflare.com';

const $ = i => document.getElementById(i);
const get = async k => (await Preferences.get({ key: k })).value || '';
const set = (k, v) => Preferences.set({ key: k, value: v });
let S = '', T = '', busy = false, ctxRef = null;

async function ok(url) { try { const c = new AbortController(); setTimeout(() => c.abort(), 7000); const r = await fetch(url + '/api/items', { signal: c.signal }); return r.status === 401 || r.status === 200; } catch { return false; } }
// Order: manual override (Avancé) > address published in server.json (LAN first, then tunnel) > last working > baked-in.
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
// In-app update: download the APK to the cache dir, then open the Android installer (one system confirmation).
async function doUpdate(st) {
  try {
    st.textContent = 'Téléchargement de la nouvelle version...';
    const uri = await Filesystem.getUri({ directory: Directory.Cache, path: 'ucloud-update.apk' });
    await FileTransfer.downloadFile({ url: CONF + '/u/Ucloud.apk?t=' + Date.now(), path: uri.uri.replace('file://', '') });
    st.textContent = 'Ouverture de l\'installateur Android... (autorise l\'installation si demandé)';
    const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ApkInstall;
    if (!P) throw new Error('plugin install absent');
    await P.install({ path: uri.uri });
  } catch (e) {
    st.textContent = 'Erreur: ' + (e && e.message || e) + ' — ouverture du navigateur...';
    try { await Browser.open({ url: CONF + '/u/Ucloud.apk' }); } catch (e2) {}
  }
}
async function checkUpdate(manual) {
  try {
    const j = await (await fetch(CONF + '/version.json?t=' + Date.now(), { cache: 'no-store' })).json();
    if (j.version > VERSION) {
      const v = $('view'); v.style.display = 'flex'; v.onclick = null;
      v.innerHTML = '<div style="background:#111936;padding:20px;border-radius:12px;width:85%;max-width:340px;text-align:center"><b>Nouvelle version ' + j.version + ' (installée: ' + VERSION + ')</b><p style="color:#c9d4ff;font-size:14px">' + (j.notes || '').replace(/</g, '') + '</p><div id="upm" style="font-size:13px;color:#9fb3ff;min-height:18px;margin-bottom:8px"></div><button id="upn" style="background:#1f9d55;color:#fff;border:0;border-radius:8px;padding:10px 16px">Mettre à jour</button> <button id="upl" style="background:#444;color:#fff;border:0;border-radius:8px;padding:10px 16px">Plus tard</button></div>';
      $('upn').onclick = () => { $('upn').disabled = true; doUpdate($('upm')); };
      $('upl').onclick = () => { v.style.display = 'none'; v.innerHTML = ''; };
      return { update: j.version };
    }
    return { latest: true };
  } catch (e) { return { error: (e && e.message) || String(e) }; }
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
async function autoUpdOn() { return (await get('autoUpd')) !== '0'; }
async function doneSet() {
  const forUrl = await get('doneFor');
  if (forUrl !== S + '#2') { await set('done', '[]'); await set('doneFor', S + '#2'); return new Set(); }
  try { return new Set(JSON.parse((await get('done')) || '[]')); } catch { return new Set(); }
}
function hhmm() { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
async function applySyncSvc() { const P = syncPlugin(); if (!P) return; try { if (await syncOn()) await P.start(); else await P.stop(); } catch (e) {} }
// Persistent sync status + journal (last 50 events) so errors stay visible and can be screenshotted.
async function slog(t) {
  t = String(t);
  const b = $('syncst'); if (b) b.textContent = t;
  try {
    const a = JSON.parse((await get('synclog')) || '[]');
    a.push({ t: new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }), m: t.slice(0, 300) });
    while (a.length > 50) a.shift();
    await set('synclog', JSON.stringify(a));
  } catch (e) {}
}
async function openJournal() {
  const v = $('view'); v.style.display = 'flex'; v.onclick = null;
  let a = []; try { a = JSON.parse((await get('synclog')) || '[]'); } catch (e) {}
  v.innerHTML = '<div style="background:#111936;padding:14px;border-radius:12px;width:92%;max-width:420px;height:80vh;display:flex;flex-direction:column">'
    + '<b style="font-size:16px">Journal de synchro</b>'
    + '<div style="overflow:auto;flex:1;font-size:13px;color:#c9d4ff;margin:8px 0">'
    + (a.length ? a.slice().reverse().map(e => '<div style="padding:4px 0;border-bottom:1px solid #222c55"><span style="color:#9fb3ff">' + e.t + '</span><br>' + String(e.m).replace(/</g, '&lt;') + '</div>').join('') : 'Aucun événement pour le moment.')
    + '</div><button id="jx" style="background:#444;color:#fff;border:0;border-radius:8px;padding:10px">Fermer</button></div>';
  $('jx').onclick = () => { v.style.display = 'none'; v.innerHTML = ''; };
}
// Settings: sync toggle, auto-update toggle, version number, manual update check.
async function openSettings() {
  const v = $('view'); v.style.display = 'flex'; v.onclick = null;
  const row = (label, id) => '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #222c55"><span>' + label + '</span><button id="' + id + '" style="color:#fff;border:0;border-radius:8px;padding:8px 14px"></button></div>';
  v.innerHTML = '<div style="background:#111936;padding:18px;border-radius:12px;width:86%;max-width:340px">'
    + '<b style="font-size:17px">Paramètres</b>'
    + '<div style="color:#9fb3ff;font-size:13px;margin:6px 0 2px">Version installée: <b>' + VERSION + '</b></div>'
    + row('Synchronisation auto', 'st_sync')
    + row('Mises à jour auto', 'st_upd')
    + '<button id="st_chk" style="margin-top:12px;background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:10px 14px;width:100%">Vérifier les mises à jour</button>'
    + '<div id="st_msg" style="font-size:13px;color:#9fb3ff;min-height:18px;margin-top:8px"></div>'
    + '<button id="st_x" style="margin-top:6px;background:#444;color:#fff;border:0;border-radius:8px;padding:10px 14px;width:100%">Fermer</button></div>';
  const paintT = async () => { const on = await syncOn(); const b = $('st_sync'); if (!b) return; b.textContent = on ? 'OUI' : 'NON'; b.style.background = on ? '#1f9d55' : '#b3261e'; };
  const paintU = async () => { const on = await autoUpdOn(); const b = $('st_upd'); if (!b) return; b.textContent = on ? 'OUI' : 'NON'; b.style.background = on ? '#1f9d55' : '#b3261e'; };
  $('st_sync').onclick = async () => { await set('syncOn', (await syncOn()) ? '0' : '1'); await paintT(); applySyncSvc(); if (await syncOn()) syncNow(true); };
  $('st_upd').onclick = async () => { await set('autoUpd', (await autoUpdOn()) ? '0' : '1'); await paintU(); };
  $('st_chk').onclick = async () => { $('st_msg').textContent = 'Vérification...'; const r = await checkUpdate(true); if (r && r.latest) $('st_msg').textContent = 'Ucloud est à jour (version ' + VERSION + ')'; else if (r && r.error) $('st_msg').textContent = 'Erreur: ' + r.error; };
  $('st_x').onclick = () => { v.style.display = 'none'; v.innerHTML = ''; };
  paintT(); paintU();
}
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
async function start() {
  $('login').style.display = 'none'; $('app').style.display = 'block';
  try { Camera.requestPermissions({ permissions: ['camera'] }); } catch (e) {}
  try { Media.requestPermissions().catch(() => {}); } catch (e) {}
  mountApp({ base: S, token: T, onLogout: async () => { try { const P = syncPlugin(); if (P) await P.stop(); } catch (e) {} await set('tok', ''); location.reload(); },
    extra(el, ctx) { ctxRef = ctx;
      // Dedicated persistent status bar under the header (load() never touches it).
      const bar = document.createElement('div'); bar.id = 'syncst';
      bar.style.cssText = 'padding:4px 14px;font-size:12px;color:#ffd479;background:#111936';
      el.parentNode.parentNode.insertBefore(bar, el.parentNode.nextSibling);
      ctx.say = slog;
      get('synclog').then(j => { try { const a = JSON.parse(j || '[]'); if (a.length) bar.textContent = a[a.length - 1].m; } catch (e) {} });
      el.innerHTML = '<button id="fold">Dossiers</button> <button id="sync">Sync maintenant</button> <button id="jrnl">Journal</button> <button id="prefs">Paramètres</button>';
      el.querySelector('#fold').onclick = pickFolders; el.querySelector('#sync').onclick = () => syncNow(true);
      el.querySelector('#jrnl').onclick = openJournal; el.querySelector('#prefs').onclick = openSettings;
      el.querySelectorAll('button').forEach(b => { if (!b.style.background) b.style.cssText = 'background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:8px 11px;font-size:14px;margin:2px'; });
      applySyncSvc(); syncNow(false); setInterval(() => syncNow(false), 60 * 1000); drainShares(); setInterval(drainShares, 4000); } });
  if (await autoUpdOn()) checkUpdate();
}
$('bl').onclick = () => auth('login'); $('br').onclick = () => auth('register');
(async () => {
  T = await get('tok'); $('srv').value = await get('override');
  if (T) { $('err').textContent = 'Connexion au serveur...'; const r = await resolveServer(); if (r.url) { S = r.url; start(); } else { $('err').textContent = 'Serveur injoignable (' + (r.tried || []).join(', ') + '). Réessaie dans 1 min.'; setTimeout(() => location.reload(), 30000); if (await autoUpdOn()) checkUpdate(); } }
  else if (await autoUpdOn()) checkUpdate();
})();

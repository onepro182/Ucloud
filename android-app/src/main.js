// Ucloud Android entry: login with server address, shared UI, native auto-sync of chosen phone folders.
import { FileTransfer } from '@capacitor/file-transfer';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';
import { App } from '@capacitor/app';
import { Camera } from '@capacitor/camera';
import { mountApp } from './app.js';

const VERSION = 14; // bump on each release; also publish /version.json
const CONF = 'https://ucloud-dl.pages.dev';
const BAKED = 'https://shakira-therapy-facts-code.trycloudflare.com';

const $ = i => document.getElementById(i);
const get = async k => (await Preferences.get({ key: k })).value || '';
const set = (k, v) => Preferences.set({ key: k, value: v });
const esc = s => String(s).replace(/</g, '&lt;');
let S = '', T = '', busy = false, ctxRef = null;
let doneCache = new Set(); // uploaded media keys (path|taken), kept in memory for the cloud badges
let localCache = null, localAt = 0;
async function localMediaCached() { if (localCache && Date.now() - localAt < 60000) return localCache; localCache = await listMedia(); localAt = Date.now(); return localCache; }
const isSynced = m => doneCache.has(m.path + '|' + m.taken);
let INSTALLED = VERSION; // real installed versionName once known (App plugin)
App.getInfo().then(i => { const v = Number(i.version); if (v) INSTALLED = v; }).catch(() => {});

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
    const r = await fetch(S + '/api/' + kind, { method: 'POST', body: JSON.stringify({ name: $('u').value, password: $('p').value, invite: ($('inv') && $('inv').value.trim()) || '' }) });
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
    if (j.version > INSTALLED) {
      const v = $('view'); v.style.display = 'flex'; v.onclick = null;
      v.innerHTML = '<div style="background:#111936;padding:20px;border-radius:12px;width:85%;max-width:340px;text-align:center"><b>Nouvelle version ' + j.version + ' (installée: ' + INSTALLED + ')</b><p style="color:#c9d4ff;font-size:14px">' + esc(j.notes || '') + '</p><div id="upm" style="font-size:13px;color:#9fb3ff;min-height:18px;margin-bottom:8px"></div><button id="upn" style="background:#1f9d55;color:#fff;border:0;border-radius:8px;padding:10px 16px">Mettre à jour</button> <button id="upl" style="background:#444;color:#fff;border:0;border-radius:8px;padding:10px 16px">Plus tard</button></div>';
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
  try { return JSON.parse(res.response || '{}'); } catch { return {}; }
}
// Small JPEG thumbnail made on the phone (server stores it next to the item for a fast grid).
function makeThumb(path) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, 320 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? ok(b) : ko(new Error('thumb')), 'image/jpeg', 0.72);
    };
    img.onerror = () => ko(new Error('img'));
    img.src = window.Capacitor.convertFileSrc('file://' + path);
  });
}
async function thumbUpload(id, blob) {
  await new Promise((ok, ko) => {
    const x = new XMLHttpRequest(); x.open('PUT', S + '/api/thumb-upload?id=' + id);
    x.setRequestHeader('authorization', 'Bearer ' + T); x.setRequestHeader('content-type', 'image/jpeg');
    x.onload = () => x.status === 200 ? ok() : ko(new Error('HTTP ' + x.status)); x.onerror = ko; x.send(blob);
  });
}
async function chosenAlbums() { try { return JSON.parse(await get('albums') || '[]'); } catch { return []; } }
// Native gallery access (own plugin: the community Media plugin has no Android getMedias).
function mediaPlugin() { const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.UcloudMedia; if (!P) throw new Error('plugin galerie absent (mets à jour l\'appli)'); return P; }
async function listMedia() { const r = await mediaPlugin().listMedia({ limit: 5000 }); return r.medias || []; }
// Auto-sync toggle (default ON) + foreground service so sync continues with the screen off.
function syncPlugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.UcloudSync) || null; }
async function syncOn() { return (await get('syncOn')) !== '0'; }
async function autoUpdOn() { return (await get('autoUpd')) !== '0'; }
// Done-set keyed by account (not server URL: the tunnel address changes on every restart).
async function doneSet() {
  const forKey = await get('doneFor');
  if (forKey !== 'acct:' + T + '#5') { await set('done', '[]'); await set('doneFor', 'acct:' + T + '#5'); return new Set(); }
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
    + (a.length ? a.slice().reverse().map(e => '<div style="padding:4px 0;border-bottom:1px solid #222c55"><span style="color:#9fb3ff">' + esc(e.t) + '</span><br>' + esc(e.m) + '</div>').join('') : 'Aucun événement pour le moment.')
    + '</div><button id="jx" style="background:#444;color:#fff;border:0;border-radius:8px;padding:10px">Fermer</button></div>';
  $('jx').onclick = () => { v.style.display = 'none'; v.innerHTML = ''; };
}
// Settings page (bottom nav "Paramètres"): sync toggle + per-folder sources, updates, journal, logout.
async function renderSettings(el) {
  el.innerHTML = '<div class="prow"><span>Synchronisation auto</span><button id="st_sync"></button></div>'
    + '<div class="ptitle">Dossiers synchronisés</div><div class="phint">Rien de coché = toute la galerie (photos, vidéos) et les documents. La synchro est automatique.</div>'
    + '<div id="st_folders" class="pfolders">Chargement des dossiers...</div>'
    + '<div class="prow"><span>Mises à jour auto</span><button id="st_upd"></button></div>'
    + '<button id="st_chk" class="pbtn">Vérifier les mises à jour</button>'
    + '<div id="st_msg" class="pmsg"></div>'
    + '<button id="st_allfiles" class="pbtn sec" style="display:none">Autoriser l\'accès aux documents (tous les fichiers)</button>'
    + '<button id="st_free" class="pbtn sec">Libérer l\'espace (photos déjà sauvegardées)</button>'
    + '<button id="st_j" class="pbtn sec">Journal de synchro</button>'
    + '<button id="st_out" class="pbtn danger">Se déconnecter</button>'
    + '<div class="pver">Version installée: <b>' + INSTALLED + '</b></div>';
  const paintT = async () => { const on = await syncOn(); const b = $('st_sync'); if (!b) return; b.textContent = on ? 'OUI' : 'NON'; b.style.background = on ? '#1f9d55' : '#b3261e'; };
  const paintU = async () => { const on = await autoUpdOn(); const b = $('st_upd'); if (!b) return; b.textContent = on ? 'OUI' : 'NON'; b.style.background = on ? '#1f9d55' : '#b3261e'; };
  $('st_sync').onclick = async () => { await set('syncOn', (await syncOn()) ? '0' : '1'); await paintT(); applySyncSvc(); if (await syncOn()) syncNow(true); };
  $('st_upd').onclick = async () => { await set('autoUpd', (await autoUpdOn()) ? '0' : '1'); await paintU(); };
  $('st_chk').onclick = async () => { $('st_msg').textContent = 'Vérification...'; const r = await checkUpdate(true); if (r && r.latest) $('st_msg').textContent = 'Ucloud est à jour (version ' + INSTALLED + ')'; else if (r && r.error) $('st_msg').textContent = 'Erreur: ' + r.error; };
  $('st_j').onclick = openJournal;
  $('st_free').onclick = freeSpace;
  $('st_out').onclick = () => ctxRef.onLogout();
  paintT(); paintU();
  try {
    const P = mediaPlugin();
    if (P && P.hasAllFilesAccess) {
      const showAllFiles = async () => { const r = await P.hasAllFilesAccess(); const b = $('st_allfiles'); if (b) b.style.display = (r && r.granted) ? 'none' : 'block'; };
      await showAllFiles();
      const b = $('st_allfiles'); if (b) b.onclick = async () => { try { await P.requestAllFilesAccess(); } catch (e) {} setTimeout(showAllFiles, 1500); };
    }
  } catch (e) {}
  try {
    const chosen = new Set((await chosenAlbums()).map(a => a.identifier));
    const fl = $('st_folders'); if (!fl) return;
    const paintFolders = (counts) => {
      const albums = Object.keys(counts).sort();
      fl.innerHTML = albums.length ? albums.map(b => '<label><input type="checkbox" data-b="' + esc(b).replace(/"/g, '') + '" ' + (chosen.has(b) ? 'checked' : '') + '> ' + esc(b) + ' <span style="color:#9fb3ff;font-size:12px">(' + counts[b] + ')</span></label>').join('') : 'Aucune photo trouvée';
    };
    try { const c = JSON.parse((await get('buckets')) || '{}'); if (Object.keys(c).length) paintFolders(c); } catch (e) {}
    const r = await mediaPlugin().listBuckets();
    const counts = {}; for (const b of (r.buckets || [])) counts[b.bucket || 'Autres'] = b.count;
    await set('buckets', JSON.stringify(counts));
    if (!$('st_folders')) return; paintFolders(counts);
    fl.querySelectorAll('input').forEach(cb => cb.onchange = async () => {
      const sel = [...fl.querySelectorAll('input:checked')].map(c => ({ identifier: c.dataset.b, name: c.dataset.b }));
      await set('albums', JSON.stringify(sel));
      await set('done', '[]'); // re-check the newly enabled folders on the next sync
      syncNow(true);
    });
  } catch (e) { const fl = $('st_folders'); if (fl) fl.innerHTML = '<div style="color:#ffb3b3;font-size:13px">Dossiers illisibles: ' + esc(e.message || e) + '</div>'; }
}
// "Libérer l'espace": delete only photos/videos already backed up on the server, after confirmation.
async function freeSpace() {
  const m = $('st_msg');
  try {
    m.textContent = 'Calcul...';
    const medias = await localMediaCached();
    const done = await doneSet();
    const deletable = medias.filter(x => done.has(x.path + '|' + x.taken));
    if (!deletable.length) { m.textContent = 'Rien à libérer: aucune photo sauvegardée trouvée sur le téléphone.'; return; }
    const total = deletable.reduce((a, x) => a + (x.size || 0), 0);
    const mb = total > 1e9 ? (total / 1e9).toFixed(2) + ' Go' : Math.round(total / 1e6) + ' Mo';
    const v = $('view'); v.style.display = 'flex'; v.onclick = null;
    v.innerHTML = '<div style="background:#111936;padding:20px;border-radius:12px;width:85%;max-width:340px;text-align:center"><b>Libérer l\'espace</b><p style="color:#c9d4ff;font-size:14px">Supprimer ' + deletable.length + ' photo(s)/vidéo(s) du téléphone (' + mb + ')?<br>Elles restent sauvegardées sur le serveur.</p><button id="fy" style="background:#b3261e;color:#fff;border:0;border-radius:8px;padding:10px 16px">Supprimer</button> <button id="fn" style="background:#444;color:#fff;border:0;border-radius:8px;padding:10px 16px">Annuler</button></div>';
    $('fn').onclick = () => { v.style.display = 'none'; v.innerHTML = ''; m.textContent = ''; };
    $('fy').onclick = async () => {
      v.style.display = 'none'; v.innerHTML = ''; m.textContent = 'Suppression (confirme sur l\'écran système)...';
      try {
        const r = await mediaPlugin().deleteMedia({ uris: deletable.map(x => x.uri) });
        m.textContent = r && r.deleted ? deletable.length + ' élément(s) supprimé(s) du téléphone (' + mb + ' libérés)' : 'Suppression annulée';
      } catch (e) { m.textContent = 'Erreur: ' + (e.message || e); }
      localCache = null; if (ctxRef) ctxRef.reload();
    };
  } catch (e) { m.textContent = 'Erreur: ' + (e.message || e); }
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
async function syncNow(manual) {
  const say = ctxRef.say; if (busy) { if (manual) say('Sync déjà en cours...'); return; }
  if (!manual && !(await syncOn())) return;
  busy = true;
  let okc = 0, fail = 0, total = 0, lastErr = '';
  try {
    if (!manual) { try { const b = await navigator.getBattery(); if (b && !b.charging && b.level < 0.2) { say('Sync en pause (batterie faible)'); busy = false; return; } } catch (e) {} }
    const done = doneCache = await doneSet();
    const chosen = new Set((await chosenAlbums()).map(a => a.identifier));
    let medias;
    try { medias = await listMedia(); }
    catch (e) { say('Sync impossible (' + hhmm() + '): photos illisibles (autorise l\'accès aux photos dans Paramètres > Applications > Ucloud): ' + (e.message || e)); busy = false; return; }
    // Cross-check with the server: anything already there (by name+date) counts as done, so sync resumes after restarts/reinstalls.
    try {
      const rj = await (await fetch(S + '/api/items?limit=10000', { headers: { authorization: 'Bearer ' + T } })).json();
      const onServer = new Set((rj.items || []).map(i => i.name + '|' + i.taken));
      for (const m of medias) { const k = m.name + '|' + m.taken; if (onServer.has(k) && !done.has(m.path + '|' + m.taken)) done.add(m.path + '|' + m.taken); }
      await set('done', JSON.stringify([...done]));
    } catch (e) {}
    const todo = medias.filter(m => m.path && (!chosen.size || chosen.has(m.bucket || 'Autres')) && !done.has(m.path + '|' + m.taken));
    total = todo.length;
    for (const m of todo) {
      say('Sync: ' + (okc + fail + 1) + '/' + total + '...');
      try {
        const r = await uploadPath(m.path, m.name || 'media', m.taken || Date.now());
        done.add(m.path + '|' + m.taken); okc++; if (okc % 5 === 0) await set('done', JSON.stringify([...done]));
        if (r && r.id && !r.duplicate && m.mime && String(m.mime).startsWith('image/')) { try { const b = await makeThumb(m.path); await thumbUpload(r.id, b); } catch (e) {} }
      } catch (e) { fail++; lastErr = (m.name || '?') + ': ' + (e.message || e); }
    }
    await set('done', JSON.stringify([...done]));
    localCache = null;
    say((total ? 'Sync ' + hhmm() + ': ' + okc + ' envoyé(s)' + (fail ? ', ' + fail + ' échec(s)' : '') : 'Tout est à jour (' + hhmm() + ')') + (lastErr ? ' — ' + lastErr : ''));
    ctxRef.reload();
  } catch (e) { say('Sync impossible (' + hhmm() + '): ' + (e.message || e)); }
  busy = false;
}
async function start() {
  $('login').style.display = 'none'; $('app').style.display = 'block';
  try { Camera.requestPermissions({ permissions: ['camera'] }); } catch (e) {}
  doneCache = await doneSet();
  const downloadToCache = async (it) => {
    // Chunked download with resume: partial file kept as dl-<id>.part in cache,
    // interrupted downloads continue where they stopped (server supports Range).
    const CHUNK = 4 * 1024 * 1024;
    const part = 'dl-' + it.id + '.part';
    const head = await fetch(S + '/api/file/' + it.id + '?token=' + T, { headers: { Range: 'bytes=0-0' } });
    if (!head.ok && head.status !== 206) throw new Error('HTTP ' + head.status);
    const total = Number(String(head.headers.get('content-range') || '/0').split('/')[1]);
    let have = 0;
    try { const st = await Filesystem.stat({ path: part, directory: Directory.Cache }); have = st.size; } catch (e) {}
    if (have > 0 && have < total) slog('Reprise: ' + it.name);
    if (have >= total) { await Filesystem.deleteFile({ path: part, directory: Directory.Cache }).catch(() => {}); have = 0; }
    while (have < total) {
      const end = Math.min(have + CHUNK - 1, total - 1);
      const r = await fetch(S + '/api/file/' + it.id + '?token=' + T, { headers: { Range: 'bytes=' + have + '-' + end } });
      if (!r.ok && r.status !== 206) throw new Error('HTTP ' + r.status);
      const b = await r.blob();
      const b64 = await new Promise((ok2, ko2) => { const fr = new FileReader(); fr.onload = () => ok2(String(fr.result).split(',')[1]); fr.onerror = ko2; fr.readAsDataURL(b); });
      if (have === 0) { await Filesystem.writeFile({ path: part, data: b64, directory: Directory.Cache }); }
      else { await Filesystem.appendFile({ path: part, data: b64, directory: Directory.Cache }); }
      have += b.size;
    }
    const f = await Filesystem.getUri({ path: part, directory: Directory.Cache });
    return f.uri.replace('file://', '');
  };
  const c = { base: S, token: T, downloadToCache, shareNative: async (items) => { await mediaPlugin().shareFiles({ items }); }, deleteLocal: async (uris) => { await mediaPlugin().deleteMedia({ uris }); }, downloadNative: async (it) => {
    const path = await downloadToCache(it);
    await mediaPlugin().saveToGallery({ path, name: it.name, mime: it.mime || 'application/octet-stream' });
    await Filesystem.deleteFile({ path: 'dl-' + it.id + '.part', directory: Directory.Cache }).catch(() => {});
  }, onLogout: async () => { try { const P = syncPlugin(); if (P) await P.stop(); } catch (e) {} await set('tok', ''); location.reload(); }, onSettings: renderSettings, localMedia: localMediaCached, isSynced, version: INSTALLED };
  mountApp(c);
  ctxRef = c; c.say = slog;
  get('synclog').then(j => { try { const a = JSON.parse(j || '[]'); if (a.length) c.say(a[a.length - 1].m); } catch (e) {} });
  applySyncSvc(); syncNow(false); setInterval(() => syncNow(false), 60 * 1000); drainShares(); setInterval(drainShares, 4000);
  try { App.addListener('resume', () => { localCache = null; c.reload(); syncNow(false); }); } catch (e) {}
  if (await autoUpdOn()) checkUpdate();
}
$('bl').onclick = () => auth('login'); $('br').onclick = () => auth('register');
(async () => {
  T = await get('tok'); $('srv').value = await get('override');
  if (T) { $('err').textContent = 'Connexion au serveur...'; const r = await resolveServer(); if (r.url) { S = r.url; start(); } else { $('err').textContent = 'Serveur injoignable (' + (r.tried || []).join(', ') + '). Réessaie dans 1 min.'; setTimeout(() => location.reload(), 30000); if (await autoUpdOn()) checkUpdate(); } }
  else if (await autoUpdOn()) checkUpdate();
})();

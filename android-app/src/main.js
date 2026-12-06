// Ucloud Android entry: login with server address, shared UI, native auto-sync of chosen phone folders.
import { Media } from '@capacitor-community/media';
import { FileTransfer } from '@capacitor/file-transfer';
import { Preferences } from '@capacitor/preferences';
import { mountApp } from './app.js';

const $ = i => document.getElementById(i);
const get = async k => (await Preferences.get({ key: k })).value || '';
const set = (k, v) => Preferences.set({ key: k, value: v });
let S = '', T = '', busy = false, ctxRef = null;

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
async function uploadPath(path, name, taken) {
  const res = await FileTransfer.uploadFile({ url: S + '/api/upload?name=' + encodeURIComponent(name) + '&taken=' + taken, path, method: 'PUT', chunkedMode: true,
    headers: { authorization: 'Bearer ' + T, 'Content-Type': 'application/octet-stream' } });
  if (String(res.responseCode) !== '200') throw new Error('HTTP ' + res.responseCode);
}
async function chosenAlbums() { try { return JSON.parse(await get('albums') || '[]'); } catch { return []; } }
async function pickFolders() {
  const say = ctxRef.say;
  let albums = []; try { albums = (await Media.getAlbums()).albums || []; } catch (e) { say('Dossiers illisibles (permission photos/vidéos?): ' + (e.message || e)); return; }
  const chosen = new Set((await chosenAlbums()).map(a => a.identifier));
  const v = $('view'); v.style.display = 'flex'; v.onclick = null;
  v.innerHTML = '<div style="background:#111936;padding:16px;border-radius:12px;max-height:80vh;overflow:auto;width:88%"><b>Dossiers à synchroniser</b><div id="al"></div><button id="alok" style="margin-top:10px;background:#1f9d55;color:#fff;border:0;border-radius:8px;padding:10px 14px">Enregistrer et synchroniser</button></div>';
  $('al').innerHTML = albums.map((a, i) => '<label style="display:block;padding:8px 0"><input type="checkbox" data-i="' + i + '" ' + (chosen.has(a.identifier) ? 'checked' : '') + '> ' + (a.name || a.identifier).replace(/</g, '') + '</label>').join('') || 'Aucun dossier trouvé';
  $('alok').onclick = async () => {
    const sel = [...document.querySelectorAll('#al input:checked')].map(c => { const a = albums[c.dataset.i]; return { identifier: a.identifier, name: a.name }; });
    await set('albums', JSON.stringify(sel)); v.style.display = 'none'; v.innerHTML = ''; syncNow();
  };
}
async function syncNow() {
  const say = ctxRef.say; if (busy) return;
  const albums = await chosenAlbums();
  if (!albums.length) { say('Choisis d\'abord les dossiers à synchroniser (bouton Dossiers)'); return; }
  busy = true;
  try {
    const done = new Set(JSON.parse((await get('done')) || '[]')); let ok = 0, fail = 0, total = 0;
    for (const al of albums) {
      const { medias } = await Media.getMedias({ quantity: 2000, types: 'all', albumIdentifier: al.identifier, thumbnailWidth: 8, thumbnailHeight: 8, thumbnailQuality: 10 });
      const todo = medias.filter(m => !done.has(m.identifier)); total += todo.length;
      for (const m of todo) {
        say('Sync ' + (al.name || '') + ': ' + (ok + fail + 1) + '/' + total + '...');
        try {
          const p = m.identifier.startsWith('/') ? 'file://' + m.identifier : m.identifier;
          await uploadPath(p, m.identifier.split('/').pop() || 'media', Date.parse(m.creationDate) || Date.now());
          done.add(m.identifier); ok++; if (ok % 5 === 0) await set('done', JSON.stringify([...done]));
        } catch (e) { fail++; say('Erreur ' + (m.identifier.split('/').pop()) + ': ' + (e.message || e)); }
      }
    }
    await set('done', JSON.stringify([...done]));
    say(total ? 'Sync terminée: ' + ok + ' envoyés, ' + fail + ' échecs' : 'Tout est à jour'); ctxRef.reload();
  } catch (e) { say('Sync impossible: ' + (e.message || e)); }
  busy = false;
}
function start() {
  $('login').style.display = 'none'; $('app').style.display = 'block';
  mountApp({ base: S, token: T, onLogout: async () => { await set('tok', ''); location.reload(); },
    extra(el, ctx) { ctxRef = ctx;
      el.innerHTML = '<button id="fold">Dossiers</button> <button id="sync">Sync</button> ';
      el.querySelector('#fold').onclick = pickFolders; el.querySelector('#sync').onclick = syncNow;
      el.querySelectorAll('button').forEach(b => b.style.cssText = 'background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:8px 11px;font-size:14px;margin:2px');
      syncNow(); setInterval(syncNow, 10 * 60 * 1000); } });
}
$('bl').onclick = () => auth('login'); $('br').onclick = () => auth('register');
(async () => { S = await get('srv'); T = await get('tok'); if (S) $('srv').value = S; if (S && T) start(); })();

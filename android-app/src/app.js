// Ucloud app UI (Android + web). mountApp({ base, token, onLogout, onSettings, localMedia?, isSynced? })
import { openScanner } from './scan.js';
const fmtSize = n => n > 1e9 ? (n / 1e9).toFixed(2) + ' Go' : n > 1e6 ? (n / 1e6).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' Ko';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function bioRegister() {
  if (!window.PublicKeyCredential) throw new Error('non supporté sur cet appareil');
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Ucloud' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'ucloud', displayName: 'Ucloud' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } });
  localStorage.uclock = b64u(cred.rawId);
}
async function bioUnlock() {
  try {
    const a = await navigator.credentials.get({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: unb64(localStorage.uclock) }],
      userVerification: 'required', timeout: 60000 } });
    return !!a;
  } catch { return false; }
}

export function mountApp(ctx) {
  const root = document.getElementById('app');
  if (localStorage.uclock && !window.__uclockOk) {
    root.innerHTML = '<div style="max-width:300px;margin:38vh auto 0;text-align:center"><h2>Ucloud</h2>'
      + '<button id="lk" style="background:#3b6cff;color:#fff;border:0;border-radius:10px;padding:14px 22px;font-size:16px">Déverrouiller</button>'
      + '<div id="lkerr" style="color:#ffb3b3;font-size:13px;margin-top:10px"></div></div>';
    document.getElementById('lk').onclick = async () => {
      if (await bioUnlock()) { window.__uclockOk = true; mountApp(ctx); }
      else document.getElementById('lkerr').textContent = 'Empreinte / Face ID refusée. Réessaie.';
    };
    return;
  }
  const base = ctx.base || '', T = ctx.token; const H = () => ({ authorization: 'Bearer ' + T });
  root.innerHTML = `<header class="bar"><b>Ucloud</b><span style="font-size:11px;color:#9fb3ff;margin-left:6px">v${esc(String(ctx.version || '?'))}</span><span id="syncst" class="chip"></span></header>
   <main id="main"></main>
   <div id="fabm" class="fabm" style="display:none">
     <button data-a="up">⬆️&nbsp; Envoyer des fichiers</button>
     <button data-a="scan">📄&nbsp; Scanner un document</button>
   </div>
   <button id="fab" class="fab">+</button>
   <nav class="nav">
     <button data-v="photos" class="on">🖼️<span>Photos</span></button>
     <button data-v="albums">🗂️<span>Albums</span></button>
     <button data-v="files">📁<span>Fichiers</span></button>
     <button data-v="music">🎵<span>Musique</span></button>
     <button data-v="video">🎬<span>Vidéo</span></button>
     <button data-v="prefs">⚙️<span>Paramètres</span></button>
   </nav>
   <input id="up" type="file" multiple hidden>
   <div id="scanroot"></div>`;
  const $ = i => root.querySelector('#' + i);
  const say = t => { const c = $('syncst'); if (c) c.textContent = t; };
  ctx.say = say; ctx.reload = load;
  let items = [], local = null, V = 'photos';
  const cs = u => (window.Capacitor && window.Capacitor.convertFileSrc) ? window.Capacitor.convertFileSrc(u) : u;

  async function load() {
    try { if (ctx.localMedia) local = (await ctx.localMedia()).filter(m => /^(image|video)\//.test(String(m.mime || ''))); } catch (e) {}
    let r; try { r = await fetch(base + '/api/items', { headers: H() }); } catch (e) { if (V !== 'prefs') render(); return; }
    if (r.status === 401) { ctx.onLogout(); return; }
    const j = await r.json(); items = j.items || [];
    try { localStorage.setItem('itemsCache', JSON.stringify(items.slice(0, 200))); } catch (e) {}
    if (V !== 'prefs') render();
  }
  const srcOf = it => base + '/api/file/' + it.id + '?token=' + T;
  const thumbOf = it => base + '/api/thumb/' + it.id + '?token=' + T;
  const dayKey = ms => new Date(ms || 0).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  function localCell(m) {
    const sync = (ctx.isSynced && ctx.isSynced(m)) ? '<span class="ok">☁</span>' : '';
    const vb = String(m.mime || '').startsWith('video') ? '<span class="b">▶</span>' : '';
    return '<div class="c" data-l="' + esc(m.uri) + '"><img loading="lazy" src="' + cs(m.uri) + '">' + vb + sync + '</div>';
  }
  function serverCell(it) {
    if (it.kind === 'photo') return '<div class="c" data-s="' + it.id + '"><img loading="lazy" src="' + thumbOf(it) + '" data-f="' + srcOf(it) + '" onerror="this.onerror=null;this.src=this.dataset.f"></div>';
    return '<div class="c" data-s="' + it.id + '"><video preload="metadata" src="' + srcOf(it) + '#t=0.1"></video><span class="b">▶</span></div>';
  }
  function openViewer(html) {
    const v = document.getElementById('view'); v.style.display = 'flex';
    v.innerHTML = html + '<div style="position:absolute;top:10px;right:14px;font-size:28px">✕</div>';
    v.onclick = e => { if (e.target.tagName !== 'VIDEO' && e.target.tagName !== 'A') { v.style.display = 'none'; v.innerHTML = ''; } };
  }
  async function deleteItem(it) {
    if (!confirm('Supprimer « ' + it.name + ' » du serveur ? Cette action est définitive.')) return;
    try {
      const r = await fetch(base + '/api/file/' + it.id, { method: 'DELETE', headers: H() });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const v = document.getElementById('view'); v.style.display = 'none'; v.innerHTML = '';
      say('Supprimé du serveur: ' + it.name);
      load();
    } catch (err) { alert('Suppression impossible: ' + (err.message || err) + ' - le serveur doit etre mis a jour.'); say('Erreur suppression: ' + (err.message || err)); }
  }
  function openLocal(m) {
    let srv = items.find(i => i.name === m.name && String(i.taken) === String(m.taken));
    if (!srv) { const same = items.filter(i => i.name === m.name); if (same.length === 1) srv = same[0]; }
    openViewer((String(m.mime || '').startsWith('video') ? '<video controls autoplay src="' + cs(m.uri) + '"></video>' : '<img src="' + cs(m.uri) + '">')
      + '<button id="shb" style="position:absolute;bottom:18px;left:14px;background:#3b6cff;color:#fff;border:0;border-radius:10px;padding:12px 14px;font-size:15px">↗ Partager</button>'
      + (srv ? '<button id="delb" style="position:absolute;bottom:18px;right:14px;background:#b3261e;color:#fff;border:0;border-radius:10px;padding:12px 14px;font-size:15px">🗑 Supprimer</button>' : ''));
    const db = document.getElementById('delb'); if (db) db.onclick = e => { e.stopPropagation(); deleteItem(srv); };
    const shb = document.getElementById('shb'); if (shb) shb.onclick = e => { e.stopPropagation(); shareItems([], [m]); };
  }
  async function downloadOne(it) {
    if (ctx.downloadNative) { say('Téléchargement: ' + it.name + '...'); await ctx.downloadNative(it); say('Enregistré sur le téléphone: ' + it.name); }
    else { const a = document.createElement('a'); a.href = srcOf(it); a.download = it.name; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); }
  }
  function openServer(it) {
    const body = it.kind === 'photo' ? '<img src="' + srcOf(it) + '">' : it.kind === 'video' ? '<video controls autoplay src="' + srcOf(it) + '"></video>'
      : '<div style="background:#111936;padding:20px;border-radius:12px;text-align:center"><p>' + esc(it.name) + '</p><p>' + fmtSize(it.size) + ' · ' + new Date(it.taken).toLocaleString('fr-FR') + '</p></div>';
    openViewer(body + '<button id="dlb" style="position:absolute;bottom:18px;left:50%;transform:translateX(-50%);background:#3b6cff;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-size:15px">⬇ Enregistrer</button>'
      + '<button id="shb2" style="position:absolute;bottom:18px;left:14px;background:#3b6cff;color:#fff;border:0;border-radius:10px;padding:12px 14px;font-size:15px">↗</button>'
      + '<button id="delb" style="position:absolute;bottom:18px;right:14px;background:#b3261e;color:#fff;border:0;border-radius:10px;padding:12px 14px;font-size:15px">🗑 Supprimer</button>');
    const b = document.getElementById('dlb'); if (b) b.onclick = async e => { e.stopPropagation(); try { await downloadOne(it); } catch (err) { say('Erreur téléchargement: ' + (err.message || err)); } };
    const shb2 = document.getElementById('shb2'); if (shb2) shb2.onclick = e => { e.stopPropagation(); shareItems([it], []); };
    const db = document.getElementById('delb'); if (db) db.onclick = e => { e.stopPropagation(); deleteItem(it); };
  }
  let selMode = false; const sel = new Set();
  function paintBar() {
    let bar = $('selbar');
    if (!selMode) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; bar.style.cssText = 'position:sticky;top:0;z-index:5;background:#111936;padding:8px;display:flex;gap:10px;align-items:center;border-radius:10px;margin-bottom:6px'; $('main').prepend(bar); }
    bar.innerHTML = '<button id="selsh" style="background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:8px 12px">↗ Partager (' + sel.size + ')</button>'
      + '<button id="seldl" style="background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:8px 12px">⬇</button>'
      + '<button id="selmv" style="background:#111936;color:#fff;border:1px solid #222c55;border-radius:8px;padding:8px 12px">🗂 Album</button>'
      + '<button id="seldel" style="background:#b3261e;color:#fff;border:0;border-radius:8px;padding:8px 12px">🗑</button>'
      + '<button id="selx" style="background:#444;color:#fff;border:0;border-radius:8px;padding:8px 12px">Annuler</button>';
    bar.querySelector('#selsh').onclick = async () => { const { srv, loc } = selLists(); await shareItems(srv, loc); selMode = false; sel.clear(); render(); };
    bar.querySelector('#selmv').onclick = async () => {
      const { srv, loc } = selLists();
      if (loc.length) { alert('Le déplacement vers un album marche pour les photos du serveur. Les photos du téléphone ne peuvent pas être déplacées ici.'); return; }
      const name = prompt("Nom de l'album (vide = retirer de l'album) :"); if (name === null) return;
      let okc = 0, fails = 0;
      for (const it of srv) { try { const r = await fetch(base + '/api/item/' + it.id + '/album', { method: 'PUT', headers: { ...H(), 'content-type': 'application/json' }, body: JSON.stringify({ album: name }) }); if (r.ok) okc++; else fails++; } catch (e) { fails++; } }
      if (fails) alert('Déplacement impossible pour ' + fails + ' élément(s) - le serveur doit etre mis a jour.');
      say(okc + '/' + srv.length + ' déplacé(s)'); selMode = false; sel.clear(); load();
    };
    bar.querySelector('#seldel').onclick = async () => {
      const { srv, loc } = selLists();
      if (!confirm('Supprimer ' + (srv.length + loc.length) + ' élément(s) ? Cette action est définitive.')) return;
      let okc = 0, fails = 0;
      if (loc.length && ctx.deleteLocal) { try { await ctx.deleteLocal(loc.map(x => x.uri)); okc += loc.length; } catch (e) { fails += loc.length; } }
      for (const it of srv) { try { const r = await fetch(base + '/api/file/' + it.id, { method: 'DELETE', headers: H() }); if (r.ok) okc++; else fails++; } catch (e) { fails++; } }
      if (fails) alert('Suppression impossible pour ' + fails + ' élément(s) - le serveur doit etre mis a jour.');
      say(okc + ' supprimé(s)'); selMode = false; sel.clear(); load();
    };
    bar.querySelector('#seldl').onclick = async () => { const { srv } = selLists(); if (!srv.length) { say('Le téléchargement concerne les photos du serveur'); return; } let okc = 0; for (const it of srv) { try { await downloadOne(it); okc++; } catch (e) {} } say(okc + '/' + srv.length + ' enregistré(s)'); selMode = false; sel.clear(); render(); };
    bar.querySelector('#selx').onclick = () => { selMode = false; sel.clear(); render(); };
  }
  function bindCell(d, it) {
    d.oncontextmenu = e => { e.preventDefault(); selMode = true; sel.add('S:' + it.id); d.style.outline = '2px solid #3b6cff'; paintBar(); };
    d.onclick = () => { if (selMode) { const id = 'S:' + it.id; if (sel.has(id)) { sel.delete(id); d.style.outline = ''; } else { sel.add(id); d.style.outline = '2px solid #3b6cff'; } paintBar(); } else openServer(it); };
  }
  function bindCellLocal(d, m) {
    d.oncontextmenu = e => { e.preventDefault(); selMode = true; sel.add('L:' + m.uri); d.style.outline = '2px solid #3b6cff'; paintBar(); };
    d.onclick = () => { if (selMode) { const id = 'L:' + m.uri; if (sel.has(id)) { sel.delete(id); d.style.outline = ''; } else { sel.add(id); d.style.outline = '2px solid #3b6cff'; } paintBar(); } else openLocal(m); };
  }
  function selLists() {
    const srv = items.filter(i => sel.has('S:' + i.id));
    const loc = (local || []).filter(x => sel.has('L:' + x.uri));
    return { srv, loc };
  }
  async function shareItems(srv, loc) {
    const toShare = loc.map(x => ({ uri: x.uri }));
    if (srv.length) {
      say('Préparation du partage (' + srv.length + ' fichier(s) du serveur)...');
      for (const it of srv) { try { toShare.push({ path: await ctx.downloadToCache(it) }); } catch (e) {} }
    }
    if (!toShare.length) { say('Rien à partager (téléchargement impossible)'); return; }
    if (ctx.shareNative) { try { await ctx.shareNative(toShare); } catch (e) { say('Partage impossible: ' + (e.message || e)); } }
    else if (navigator.canShare) { try { const fs = []; for (const s2 of toShare) { const b = await (await fetch(s2.uri || ('file://' + s2.path))).blob(); fs.push(new File([b], 'photo.jpg', { type: b.type })); } if (navigator.canShare({ files: fs })) await navigator.share({ files: fs }); } catch (e) {} }
    else say('Partage non supporté ici');
  }
  function gridLocal(list) {
    let html = '', last = '';
    for (const m of list) { const k = dayKey(m.taken); if (k !== last) { html += '<h3>' + esc(k) + '</h3>'; last = k; } html += localCell(m); }
    return '<div class="gal">' + html + '</div>';
  }
  function render() {
    const m = $('main');
    if (V === 'photos') {
      if (local) {
        const serverOnly = items.filter(i => (i.kind === 'photo' || i.kind === 'video') && !local.some(x => x.name === i.name));
        m.innerHTML = (local.length ? gridLocal(local) : '') + (serverOnly.length ? '<h3>☁ Sur le serveur seulement</h3><div class="gal">' + serverOnly.map(serverCell).join('') + '</div>' : (local.length ? '' : '<p class="empty">Aucune photo sur ce téléphone</p>'));
        m.querySelectorAll('.c[data-l]').forEach(d => bindCellLocal(d, local.find(x => x.uri === d.dataset.l)));
        m.querySelectorAll('.c[data-s]').forEach(d => bindCell(d, items.find(i => i.id == d.dataset.s)));
      } else {
        const ms = items.filter(i => i.kind === 'photo' || i.kind === 'video');
        let html = '', last = '';
        for (const it of ms) { const k = dayKey(it.taken); if (k !== last) { html += '<h3>' + esc(k) + '</h3>'; last = k; } html += serverCell(it); }
        m.innerHTML = html ? '<div class="gal">' + html + '</div>' : '<p class="empty">Aucune photo pour le moment.<br>Active la synchro dans Paramètres.</p>';
        m.querySelectorAll('.c').forEach(d => bindCell(d, items.find(i => i.id == d.dataset.s)));
      }
    } else if (V === 'albums') {
      if (local) {
        const byB = {}; for (const x of local) { const b = x.bucket || 'Autres'; (byB[b] = byB[b] || []).push(x); }
        const ks = Object.keys(byB).sort();
        m.innerHTML = ks.length ? '<div class="alb">' + ks.map(k => {
          const arr = byB[k]; const cover = arr.find(x => String(x.mime || '').startsWith('image')) || arr[0];
          return '<div class="acard" data-k="' + esc(k) + '"><img loading="lazy" src="' + cs(cover.uri) + '"><div class="an">' + esc(k) + '<small>' + arr.length + ' élément(s)</small></div></div>';
        }).join('') + '</div>' : '<p class="empty">Aucun album</p>';
        m.querySelectorAll('.acard').forEach(c => c.onclick = () => {
          const arr = byB[c.dataset.k];
          m.innerHTML = gridLocal(arr);
          m.querySelectorAll('.c').forEach(d => bindCellLocal(d, arr.find(x => x.uri === d.dataset.l)));
        });
      } else {
        const byM = {}; for (const it of items.filter(i => i.kind === 'photo' || i.kind === 'video')) { const k = it.album ? '📁 ' + it.album : new Date(it.taken || 0).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); (byM[k] = byM[k] || []).push(it); }
        const ks = Object.keys(byM);
        m.innerHTML = ks.length ? '<div class="alb">' + ks.map(k => {
          const arr = byM[k]; const cover = arr.find(i => i.kind === 'photo') || arr[0];
          return '<div class="acard" data-k="' + esc(k) + '">' + (cover.kind === 'photo' ? '<img loading="lazy" src="' + thumbOf(cover) + '">' : '<div class="docc">▶</div>')
            + '<div class="an">' + esc(k) + '<small>' + arr.length + ' élément(s)</small></div></div>';
        }).join('') + '</div>' : '<p class="empty">Aucun album</p>';
        m.querySelectorAll('.acard').forEach(c => c.onclick = () => {
          const arr = byM[c.dataset.k]; let html = '<h3 style="grid-column:1/-1;font-size:14px;color:#9fb3ff;margin:4px 2px 8px">' + esc(c.dataset.k) + '</h3>';
          for (const it of arr) html += serverCell(it);
          m.innerHTML = '<div class="gal">' + html + '</div>';
          m.querySelectorAll('.c').forEach(d => bindCell(d, items.find(i => i.id == d.dataset.s)));
        });
      }
    } else if (V === 'files') {
      const fs = items.filter(i => i.kind !== 'photo' && i.kind !== 'video');
      m.innerHTML = fs.length ? '<div class="flist">' + fs.map(it => '<div class="frow" data-s="' + it.id + '"><span class="fi">📄</span><div><div>' + esc(it.name) + '</div><small>' + fmtSize(it.size) + ' · ' + new Date(it.taken).toLocaleDateString('fr-FR') + '</small></div></div>').join('') + '</div>' : '<p class="empty">Aucun fichier</p>';
      m.querySelectorAll('.frow').forEach(d => bindCell(d, items.find(i => i.id == d.dataset.s)));
    } else if (V === 'music') {
      fetch(base + '/api/music', { headers: H() }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => {
        playlist = (j.tracks || []).sort((a, b) => ((a.dir || '') + '/' + a.n).localeCompare((b.dir || '') + '/' + b.n));
        if (!playlist.length) { m.innerHTML = '<p class="empty">Aucun fichier audio dans le dossier music du serveur.</p>'; return; }
        const byD = {}; for (const t of playlist) { (byD[t.dir || 'Musique'] = byD[t.dir || 'Musique'] || []).push(t); }
        const ds = Object.keys(byD).sort();
        const wireSp = () => {
          const go = m.querySelector('#spgo'); if (!go) return;
          go.onclick = async () => {
            const q = m.querySelector('#spq').value.trim(); if (!q) return;
            const box = m.querySelector('#spres'); box.innerHTML = '<p class="empty">Recherche...</p>';
            try {
              const r = await fetch('https://ucloud-dl.pages.dev/api/spotify-search?q=' + encodeURIComponent(q));
              const j2 = await r.json();
              const ts = j2.tracks || [];
              box.innerHTML = ts.length ? '<div class="flist">' + ts.map(t => '<div class="frow"><span class="fi">🎵</span><div><div>' + esc(t.n) + '</div><small>' + esc(t.artist) + '</small></div>'
                + (t.preview ? '<button class="sppv" data-u="' + esc(t.preview) + '" data-n="' + esc(t.n + ' - ' + t.artist) + '" style="background:#1db954;color:#fff;border:0;border-radius:8px;padding:6px 10px">▶</button>' : '')
                + '<button class="spop" data-u="' + esc(t.url) + '" style="background:#191414;color:#1db954;border:1px solid #1db954;border-radius:8px;padding:6px 10px">Spotify</button></div>').join('') + '</div>' : '<p class="empty">Aucun résultat</p>';
              box.querySelectorAll('.sppv').forEach(b => b.onclick = () => playPreview(b.dataset.u, b.dataset.n));
              box.querySelectorAll('.spop').forEach(b => b.onclick = () => window.open(b.dataset.u, '_blank'));
            } catch { box.innerHTML = '<p class="empty">Recherche impossible (réseau).</p>'; }
          };
        };
        const paintFolders = () => {
          m.innerHTML = '<div style="display:flex;gap:6px;margin:2px 2px 10px"><input id="spq" placeholder="Recherche Spotify..." style="flex:1;background:#0b1020;border:1px solid #2a3565;border-radius:8px;color:#e8ecf8;padding:10px;font-size:14px"><button id="spgo" style="background:#1db954;color:#fff;border:0;border-radius:8px;padding:10px 12px">Spotify</button></div><div id="spres"></div>'
            + '<div class="alb">' + ds.map(d => '<div class="acard" data-d="' + esc(d) + '"><div class="docc">🎵</div><div class="an">' + esc(d) + '<small>' + byD[d].length + ' piste(s)</small></div></div>').join('') + '</div>';
          m.querySelectorAll('.acard').forEach(c => c.onclick = () => paintTracks(c.dataset.d));
          wireSp();
        };
        const paintTracks = d => {
          const arr = byD[d];
          m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="mbck" style="cursor:pointer;color:#3b6cff">← Dossiers</span> · 📁 ' + esc(d) + '</h3><div class="flist">'
            + arr.map(t => '<div class="frow mrow" data-i="' + playlist.indexOf(t) + '"><span class="fi">🎵</span><div><div>' + esc(t.n) + '</div><small>' + fmtSize(t.size) + '</small></div><span class="fi mdel" data-d="' + playlist.indexOf(t) + '" style="cursor:pointer;color:#fff;background:#b3261e;border-radius:6px;padding:4px 8px;font-size:12px">🗑 Suppr.</span></div>').join('') + '</div>';
          m.querySelector('#mbck').onclick = paintFolders;
          m.querySelectorAll('.mrow').forEach(x => x.onclick = () => playTrack(Number(x.dataset.i)));
          m.querySelectorAll('.mdel').forEach(x => x.onclick = async e => {
            e.stopPropagation();
            const t = playlist[Number(x.dataset.d)];
            if (!t || !confirm('Supprimer « ' + t.n + ' » du serveur ? Cette action est définitive.')) return;
            try {
              const r = await fetch(base + '/api/music-file/' + t.p.split('/').map(encodeURIComponent).join('/'), { method: 'DELETE', headers: H() });
              if (!r.ok) throw new Error('HTTP ' + r.status);
              say('Supprimé du serveur: ' + t.n);
              render();
            } catch (err) { alert('Suppression impossible: ' + (err.message || err) + ' - le serveur doit etre mis a jour.'); say('Erreur suppression: ' + (err.message || err)); }
          });
        };
        paintFolders();
      }).catch(() => { m.innerHTML = '<p class="empty">Musique indisponible (mets le serveur à jour).</p>'; });
    } else if (V === 'video') {
      const iptvKey = 'ucloud_iptv';
      const getIptv = () => { try { return JSON.parse(localStorage.getItem(iptvKey) || '[]'); } catch { return []; } };
      const parseM3U = txt => { const chans = []; let nm = '';
        for (const ln of txt.split(/\r?\n/)) {
          if (ln.startsWith('#EXTINF')) nm = (ln.split(',').slice(1).join(',') || '').trim();
          else if (ln.trim() && !ln.startsWith('#')) { chans.push({ n: nm || ln.trim().split('/').pop(), u: ln.trim() }); nm = ''; } }
        return chans; };
      const paintHome = () => {
        m.innerHTML = '<div class="alb">'
          + '<div class="acard" data-mm="srv"><div class="docc">🎬</div><div class="an">Vidéos du serveur<small>dossier video du serveur</small></div></div>'
          + '<div class="acard" data-mm="iptv"><div class="docc">📺</div><div class="an">IPTV / M3U<small>coller un lien de playlist</small></div></div>'
          + '</div>';
        m.querySelector('[data-mm="srv"]').onclick = paintSrv;
        m.querySelector('[data-mm="iptv"]').onclick = paintIptv;
      };
      const paintSrv = () => {
        m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck" style="cursor:pointer;color:#3b6cff">← Retour</span> · 🎬 Vidéos du serveur</h3><p class="empty">Chargement...</p>';
        m.querySelector('#vbck').onclick = paintHome;
        fetch(base + '/api/videos', { headers: H() }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => {
          vlist = (j.tracks || []).sort((a, b) => ((a.dir || '') + '/' + a.n).localeCompare((b.dir || '') + '/' + b.n));
          const paintFolders = () => {
            if (!vlist.length) { m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck" style="cursor:pointer;color:#3b6cff">← Retour</span> · 🎬 Vidéos du serveur</h3><p class="empty">Aucune vidéo dans le dossier video du serveur.</p>'; m.querySelector('#vbck').onclick = paintHome; return; }
            const byD = {}; for (const t of vlist) { (byD[t.dir || 'Vidéos'] = byD[t.dir || 'Vidéos'] || []).push(t); }
            const ds = Object.keys(byD).sort();
            m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck" style="cursor:pointer;color:#3b6cff">← Retour</span> · 🎬 Vidéos du serveur</h3>'
              + '<div class="alb">' + ds.map(d => '<div class="acard" data-d="' + esc(d) + '"><div class="docc">🎬</div><div class="an">' + esc(d) + '<small>' + byD[d].length + ' vidéo(s)</small></div></div>').join('') + '</div>';
            m.querySelector('#vbck').onclick = paintHome;
            m.querySelectorAll('.acard').forEach(c => c.onclick = () => paintTracksV(c.dataset.d));
          };
          const paintTracksV = d => {
            const byD = {}; for (const t of vlist) { (byD[t.dir || 'Vidéos'] = byD[t.dir || 'Vidéos'] || []).push(t); }
            const arr = byD[d] || [];
            m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck2" style="cursor:pointer;color:#3b6cff">← Dossiers</span> · 📁 ' + esc(d) + '</h3><div class="flist">'
              + arr.map(t => '<div class="frow vrow" data-i="' + vlist.indexOf(t) + '"><span class="fi">' + (/\.m3u8?$/i.test(t.p) ? '📺' : '🎬') + '</span><div><div>' + esc(t.n) + '</div><small>' + fmtSize(t.size) + '</small></div></div>').join('') + '</div>';
            m.querySelector('#vbck2').onclick = paintFolders;
            m.querySelectorAll('.vrow').forEach(x => x.onclick = () => { const t = vlist[Number(x.dataset.i)];
              const u2 = base + '/api/video-file/' + t.p.split('/').map(encodeURIComponent).join('/') + '?token=' + T;
              if (/\.m3u8?$/i.test(t.p)) {
                m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck5" style="cursor:pointer;color:#3b6cff">← Retour</span> · 📺 ' + esc(t.n) + '</h3><p class="empty">Chargement des chaînes...</p>';
                m.querySelector('#vbck5').onclick = () => paintTracksV(d);
                fetch(u2).then(r => r.text()).then(txt => {
                  const chans = parseM3U(txt);
                  m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck5" style="cursor:pointer;color:#3b6cff">← Retour</span> · 📺 ' + esc(t.n) + '</h3><div class="flist">'
                    + (chans.length ? chans.map((c, i) => '<div class="frow crow" data-i="' + i + '"><span class="fi">▶</span><div><div>' + esc(c.n) + '</div><small>' + esc(c.u.slice(0, 60)) + '</small></div></div>').join('') : '<p class="empty">Aucune chaîne dans cette playlist.</p>') + '</div>';
                  m.querySelector('#vbck5').onclick = () => paintTracksV(d);
                  m.querySelectorAll('.crow').forEach(x2 => x2.onclick = () => playVideo(chans[Number(x2.dataset.i)].u, chans[Number(x2.dataset.i)].n, true));
                }).catch(() => { m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck5" style="cursor:pointer;color:#3b6cff">← Retour</span> · 📺 ' + esc(t.n) + '</h3><p class="empty">Playlist illisible.</p>'; m.querySelector('#vbck5').onclick = () => paintTracksV(d); });
              } else playVideo(u2, t.n, false); });
          };
          paintFolders();
        }).catch(() => { m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck" style="cursor:pointer;color:#3b6cff">← Retour</span> · 🎬 Vidéos du serveur</h3><p class="empty">Vidéos indisponibles (mets le serveur à jour).</p>'; m.querySelector('#vbck').onclick = paintHome; });
      };
      const paintChans = (src, chans) => {
        m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck4" style="cursor:pointer;color:#3b6cff">← Playlists</span> · 📺 ' + esc(src.name || 'Chaînes') + '</h3><div class="flist">'
          + (chans.length ? chans.map((c, i) => '<div class="frow crow" data-i="' + i + '"><span class="fi">▶</span><div><div>' + esc(c.n) + '</div><small>' + esc(c.u.slice(0, 60)) + '</small></div></div>').join('') : '<p class="empty">Aucune chaîne dans cette playlist.</p>') + '</div>';
        m.querySelector('#vbck4').onclick = paintIptv;
        m.querySelectorAll('.crow').forEach(x => x.onclick = () => playVideo(chans[Number(x.dataset.i)].u, chans[Number(x.dataset.i)].n, true));
      };
      const paintIptv = () => {
        const srcs = getIptv();
        m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck3" style="cursor:pointer;color:#3b6cff">← Retour</span> · 📺 IPTV / M3U</h3>'
          + '<div style="display:flex;gap:6px;margin:6px 2px 10px"><input id="vurl" placeholder="https://.../playlist.m3u" style="flex:1;background:#0b1020;border:1px solid #2a3565;border-radius:8px;color:#e8ecf8;padding:10px;font-size:14px"><button id="vadd" style="background:#3b6cff;color:#fff;border:0;border-radius:8px;padding:10px 14px">+</button></div>'
          + (srcs.length ? '<div class="flist">' + srcs.map((s2, i) => '<div class="frow irow" data-i="' + i + '"><span class="fi">📺</span><div><div>' + esc(s2.name || s2.url) + '</div><small>' + esc(s2.url.slice(0, 60)) + '</small></div><span class="fi" data-x="' + i + '" style="cursor:pointer">✕</span></div>').join('') + '</div>' : '<p class="empty">Aucune playlist. Colle un lien M3U ci-dessus.</p>');
        m.querySelector('#vbck3').onclick = paintHome;
        m.querySelector('#vadd').onclick = () => {
          const u = m.querySelector('#vurl').value.trim(); if (!u) return;
          const a = getIptv(); a.push({ url: u, name: u.split('?')[0].split('/').pop().slice(0, 40) }); localStorage.setItem(iptvKey, JSON.stringify(a)); paintIptv();
        };
        m.querySelectorAll('[data-x]').forEach(x => x.onclick = e => { e.stopPropagation(); const a = getIptv(); a.splice(Number(x.dataset.x), 1); localStorage.setItem(iptvKey, JSON.stringify(a)); paintIptv(); });
        m.querySelectorAll('.irow').forEach(x => x.onclick = async () => {
          const src = getIptv()[Number(x.dataset.i)];
          m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck4" style="cursor:pointer;color:#3b6cff">← Playlists</span> · 📺 ' + esc(src.name || 'Chaînes') + '</h3><p class="empty">Chargement des chaînes...</p>';
          m.querySelector('#vbck4').onclick = paintIptv;
          try {
            let chans;
            try { chans = parseM3U(await (await fetch(src.url)).text()); if (!chans.length) throw 0; }
            catch { chans = parseM3U(await (await fetch(base + '/api/proxy?u=' + encodeURIComponent(src.url) + '&token=' + T)).text()); }
            paintChans(src, chans);
          } catch { m.innerHTML = '<h3 style="margin:6px 2px 10px;font-size:14px;color:#9fb3ff"><span id="vbck4" style="cursor:pointer;color:#3b6cff">← Playlists</span> · 📺 ' + esc(src.name || 'Chaînes') + '</h3><p class="empty">Playlist illisible (lien mort ou serveur injoignable).</p>'; m.querySelector('#vbck4').onclick = paintIptv; }
        });
      };
      paintHome();
    } else if (V === 'prefs') {
      m.innerHTML = '<div id="prefsc" class="prefs"></div>';
      const head = document.createElement('div');
      head.innerHTML = '<div class="ptitle">Inviter quelqu\'un</div><div class="phint">Code d\'invitation: <b id="pinv" style="color:#e8ecf8">...</b> (à donner pour Créer le compte)</div>'
        + '<div class="ptitle">Verrouillage</div>'
        + '<button class="pbtn sec" id="pfl">' + (localStorage.uclock ? 'Désactiver le verrou biométrique' : 'Activer le verrou biométrique (Face ID / empreinte)') + '</button>'
        + '<div class="phint">Demande Face ID ou l\'empreinte à l\'ouverture de l\'app.</div>';
      $('prefsc') ? $('prefsc').appendChild(head) : null;
      if (ctx.onSettings) ctx.onSettings($('prefsc'));
      fetch(base + '/api/invite', { headers: H() }).then(r => r.json()).then(j => { const e = head.querySelector('#pinv'); if (e && j.invite) e.textContent = j.invite; }).catch(() => { const e = head.querySelector('#pinv'); if (e) e.textContent = '(serveur à jour requis)'; });
      head.querySelector('#pfl').onclick = async () => {
        try {
          if (localStorage.uclock) { if (confirm('Désactiver le verrou biométrique ?')) { localStorage.removeItem('uclock'); window.__uclockOk = false; } }
          else { await bioRegister(); window.__uclockOk = true; alert('Verrou activé. Il sera demandé à la prochaine ouverture.'); }
          render();
        } catch (e) { alert('Verrou impossible sur cet appareil: ' + (e.message || e)); }
      };
    }
  }
  root.querySelectorAll('.nav button').forEach(b => b.onclick = () => {
    V = b.dataset.v; root.querySelectorAll('.nav button').forEach(x => x.classList.toggle('on', x === b));
    $('fab').style.display = (V === 'prefs' || V === 'music' || V === 'video') ? 'none' : 'block';
    const pb = $('pbar'); if (pb) { if (V === 'music') paintPlayer(); else pb.style.display = 'none'; }
    render();
  });
  // Music player (streams from the server's music folder)
  let playlist = [], pidx = -1, audio = null, vlist = [];
  function paintPlayer() {
    let bar = $('pbar');
    if (pidx < 0 || !playlist[pidx]) { if (bar) bar.style.display = 'none'; return; }
    const t = playlist[pidx];
    if (!bar) { bar = document.createElement('div'); bar.id = 'pbar'; bar.style.cssText = 'display:none;position:fixed;left:8px;right:8px;bottom:74px;z-index:4'; root.appendChild(bar); }
    bar.style.display = 'block';
    const playing = audio && !audio.paused;
    bar.innerHTML = '<div class="cassette' + (playing ? ' playing' : '') + '">'
      + '<div class="clabel">' + esc(t.n) + '</div>'
      + '<div class="cwin"><div class="reel"></div><div class="ctape"></div><div class="reel"></div></div>'
      + '<div class="ctns"><button id="pprev">⏮</button><button id="pplay">' + (playing ? '⏸' : '▶') + '</button><button id="pnext">⏭</button><button id="pstop">⏹</button>' + (t.p ? '<button id="pdel" style="color:#ff8080;font-size:12px">🗑 Suppr.</button>' : '') + '</div>'
      + '</div>';
    if (t.p) { const pd = bar.querySelector('#pdel'); if (pd) pd.onclick = async e => {
      e.stopPropagation();
      if (!confirm('Supprimer « ' + t.n + ' » du serveur ? Cette action est définitive.')) return;
      try {
        const r = await fetch(base + '/api/music-file/' + t.p.split('/').map(encodeURIComponent).join('/'), { method: 'DELETE', headers: H() });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        say('Supprimé du serveur: ' + t.n);
        if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
        pidx = -1; playlist = [];
        paintPlayer(); render();
      } catch (err) { alert('Suppression impossible: ' + (err.message || err) + ' - le serveur doit etre mis a jour.'); say('Erreur suppression: ' + (err.message || err)); }
    }; }
    bar.querySelector('#pplay').onclick = () => { clack(); if (audio) { audio.paused ? audio.play().catch(() => {}) : audio.pause(); paintPlayer(); } };
    bar.querySelector('#pprev').onclick = () => { clack(); playTrack(pidx - 1); };
    bar.querySelector('#pnext').onclick = () => { clack(); playTrack(pidx + 1); };
    bar.querySelector('#pstop').onclick = () => { clack(); if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); } pidx = -1; playlist = []; paintPlayer(); };
  }
  let AC = null;
  function clack() { // mechanical deck-button clack (Web Audio, no file needed) + haptic
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      const t = AC.currentTime;
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(1800, t); o.frequency.exponentialRampToValueAtTime(400, t + 0.03);
      g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + 0.07);
      const b = AC.createBuffer(1, 2205, 22050), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const n = AC.createBufferSource(), g2 = AC.createGain();
      n.buffer = b; g2.gain.setValueAtTime(0.3, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      n.connect(g2); g2.connect(AC.destination); n.start(t);
    } catch {}
    try { navigator.vibrate && navigator.vibrate(15); } catch {}
  }
  function playPreview(u, label) {
    playlist = [{ n: label, prev: u }]; pidx = 0;
    if (!audio) { audio = new Audio(); audio.onplay = paintPlayer; audio.onpause = paintPlayer; }
    audio.onended = null; audio.onerror = () => say('Aperçu indisponible');
    audio.src = u; audio.play().catch(() => {}); paintPlayer();
  }
  function playTrack(i) {
    if (!playlist.length) return;
    pidx = (i + playlist.length) % playlist.length;
    const t = playlist[pidx];
    if (!audio) { audio = new Audio(); audio.onended = () => playTrack(pidx + 1); audio.onplay = paintPlayer; audio.onpause = paintPlayer; }
    audio.onerror = () => say('Erreur lecture: ' + t.n + ' (mets le serveur à jour)');
    audio.src = t.prev ? t.prev : base + '/api/music-file/' + t.p.split('/').map(encodeURIComponent).join('/') + '?token=' + T;
    audio.play().catch(() => {});
    paintPlayer();
  }

  function loadHls() { return new Promise((ok, ko) => { if (window.Hls) return ok(); const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/hls.js@1'; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc); }); }
  function playVideo(u, name, mayProxy) {
    openViewer('<video id="vv" controls autoplay playsinline style="width:100%;max-height:80vh;background:#000"></video><div style="position:absolute;bottom:18px;left:14px;font-size:13px;color:#c9d4ff;background:rgba(0,0,0,.5);padding:4px 8px;border-radius:8px">' + esc(name || '') + '</div>');
    const v = document.getElementById('vv');
    const prox = src => base + '/api/proxy?u=' + encodeURIComponent(src) + '&token=' + T;
    const start = async (src, first) => {
      const isHls = /\.m3u8?(\?|$)/i.test(src);
      if (isHls) {
        try { await loadHls(); } catch {}
        if (window.Hls && Hls.isSupported()) {
          const h = new Hls();
          h.on(Hls.Events.ERROR, (e, d) => { if (d && d.fatal && first && mayProxy) start(prox(u), false); });
          h.loadSource(src); h.attachMedia(v); return;
        }
      }
      v.onerror = () => { if (first && mayProxy) start(prox(u), false); };
      v.src = src;
    };
    start(mayProxy && /\.m3u8?(\?|$)/i.test(u) ? prox(u) : u, true);
  }
  // Upload with progress (XHR gives upload progress).
  function putBlob(blob, name, taken, kind, onp) {
    return new Promise((ok, ko) => {
      const x = new XMLHttpRequest(); x.open('PUT', base + '/api/upload?name=' + encodeURIComponent(name) + '&taken=' + (taken || Date.now()) + (kind ? '&kind=' + kind : ''));
      x.setRequestHeader('authorization', 'Bearer ' + T); x.setRequestHeader('content-type', blob.type || 'application/octet-stream');
      x.upload.onprogress = e => e.lengthComputable && onp && onp(e.loaded / e.total);
      x.onload = () => x.status === 200 ? ok(JSON.parse(x.responseText)) : ko(new Error('HTTP ' + x.status + ' ' + x.responseText.slice(0, 80)));
      x.onerror = () => ko(new Error('réseau/serveur injoignable')); x.send(blob);
    });
  }
  ctx.putBlob = putBlob;
  async function sendFiles(files, kind) {
    const list = [...files]; let okc = 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      try { await putBlob(f, f.name, f.lastModified, kind, p => say('(' + (i + 1) + '/' + list.length + ') ' + f.name + ': ' + Math.round(p * 100) + '%')); okc++; }
      catch (e) { say('✗ ' + f.name + ': ' + e.message); }
    }
    say(okc + '/' + list.length + ' envoyé(s)'); load();
  }
  $('fab').onclick = () => { const m = $('fabm'); m.style.display = m.style.display === 'none' ? 'flex' : 'none'; };
  $('fabm').querySelector('[data-a="up"]').onclick = () => { $('fabm').style.display = 'none'; $('up').click(); };
  $('fabm').querySelector('[data-a="scan"]').onclick = () => { $('fabm').style.display = 'none'; openScanner($('scanroot'), { onSave: async (blob, name) => { await putBlob(blob, name, Date.now(), 'document'); say('Scan PDF enregistré: ' + name); load(); } }); };
  $('up').onchange = e => { sendFiles(e.target.files); e.target.value = ''; };
  try { const c = JSON.parse(localStorage.getItem('itemsCache') || '[]'); if (c.length) items = c; } catch (e) {}
  load();
}

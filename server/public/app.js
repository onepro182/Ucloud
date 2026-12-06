// Shared Ucloud UI (web + Android). mountApp({ base, token, onLogout, extra? })
import { openScanner } from './scan.js';
const fmtSize = n => n > 1e9 ? (n / 1e9).toFixed(2) + ' Go' : n > 1e6 ? (n / 1e6).toFixed(1) + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' Ko';
const fmtDate = ms => new Date(ms).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function mountApp(ctx) {
  const root = document.getElementById('app'); let K = '', V = 'grid';
  const base = ctx.base || '', T = ctx.token; const H = () => ({ authorization: 'Bearer ' + T });
  root.innerHTML = `<header><b>Ucloud</b>
   <button class="t on" data-k="">Tout</button><button class="t" data-k="photo">Photos</button><button class="t" data-k="video">Vidéos</button><button class="t" data-k="document">Docs</button>
   <button class="t" id="vw">Liste</button>
   <label class="btn">Envoyer<input id="up" type="file" multiple hidden></label>
   <button id="scan">Scanner</button><span id="extra"></span><button class="t" id="out">Sortir</button></header>
   <div id="msg"></div><div id="prog"></div><div id="grid"></div><div id="scanroot"></div>`;
  const $ = i => root.querySelector('#' + i); const say = t => { $('msg').textContent = t; };
  ctx.say = say; ctx.reload = load;

  async function load() {
    let r; try { r = await fetch(base + '/api/items' + (K ? '?kind=' + K : ''), { headers: H() }); } catch (e) { say('Serveur injoignable: ' + e.message); return; }
    if (r.status === 401) { ctx.onLogout(); return; }
    const { items } = await r.json(); const g = $('grid'); g.innerHTML = '';
    say(items.length + ' élément(s)' + (items.length >= 200 ? ' (200 derniers)' : ''));
    if (V === 'list') {
      g.className = 'list';
      g.innerHTML = '<table><tr><th>Nom</th><th>Type</th><th>Taille</th><th>Date</th></tr>' + items.map(it =>
        `<tr data-id="${it.id}"><td>${esc(it.name)}</td><td>${it.kind}</td><td>${fmtSize(it.size)}</td><td>${fmtDate(it.taken)}</td></tr>`).join('') + '</table>';
      g.querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => open(items.find(i => i.id == tr.dataset.id)));
      return;
    }
    g.className = 'grid';
    for (const it of items) {
      const d = document.createElement('div'); d.className = 'c'; const src = base + '/api/file/' + it.id + '?token=' + T;
      if (it.kind === 'photo') d.innerHTML = '<img loading="lazy" src="' + src + '">';
      else if (it.kind === 'video') d.innerHTML = '<video preload="metadata" src="' + src + '#t=0.1"></video><span class="b">▶</span>';
      else d.innerHTML = '<div class="doc">' + esc(it.name) + '<br><small>' + fmtSize(it.size) + '</small></div>';
      d.onclick = () => open(it); g.appendChild(d);
    }
  }
  function open(it) {
    const src = base + '/api/file/' + it.id + '?token=' + T; let v = document.getElementById('view');
    v.style.display = 'flex'; const body = it.kind === 'photo' ? '<img src="' + src + '">' : it.kind === 'video' ? '<video controls autoplay src="' + src + '"></video>'
      : '<div style="background:#111936;padding:20px;border-radius:12px;text-align:center"><p>' + esc(it.name) + '</p><p>' + fmtSize(it.size) + ' · ' + fmtDate(it.taken) + '</p></div>'
      + '<a style="position:absolute;bottom:18px;left:50%;transform:translateX(-50%);background:#3b6cff;color:#fff;border-radius:10px;padding:12px 18px;font-size:15px;text-decoration:none" href="' + src + '" download="' + esc(it.name) + '">⬇ Télécharger</a>';
    v.innerHTML = body + '<div style="position:absolute;top:10px;right:14px;font-size:28px">✕</div>';
    v.onclick = e => { if (e.target.tagName !== 'VIDEO' && e.target.tagName !== 'A') { v.style.display = 'none'; v.innerHTML = ''; } };
  }
  // Upload with progress and per-file result (XHR gives upload progress).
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
    const list = [...files]; const log = []; let okc = 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      try { const r = await putBlob(f, f.name, f.lastModified, kind, p => { $('prog').textContent = `(${i + 1}/${list.length}) ${f.name}: ${Math.round(p * 100)}%`; });
        okc++; log.push('✓ ' + f.name + (r.duplicate ? ' (déjà présent)' : ' (' + fmtSize(f.size) + ')')); }
      catch (e) { log.push('✗ ' + f.name + ': ' + e.message); }
    }
    $('prog').innerHTML = log.map(esc).join('<br>'); say(okc + '/' + list.length + ' envoyé(s)'); load();
  }
  $('up').onchange = e => { sendFiles(e.target.files); e.target.value = ''; };
  $('scan').onclick = () => openScanner($('scanroot'), { onSave: async (blob, name) => { await putBlob(new File([blob], name, { type: 'application/pdf' }), '' , 0, 'document').catch(e => { throw e; }); say('Scan enregistré: ' + name); load(); } });
  // putBlob needs a filename; wrap for scanner
  $('scan').onclick = () => openScanner($('scanroot'), { onSave: async (blob, name) => { await putBlob(blob, name, Date.now(), 'document'); say('Scan PDF enregistré: ' + name); load(); } });
  $('vw').onclick = () => { V = V === 'grid' ? 'list' : 'grid'; $('vw').classList.toggle('on', V === 'list'); load(); };
  $('out').onclick = () => ctx.onLogout();
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { K = b.dataset.k; root.querySelectorAll('[data-k]').forEach(x => x.classList.toggle('on', x === b)); load(); });
  if (ctx.extra) ctx.extra($('extra'), ctx);
  load();
}

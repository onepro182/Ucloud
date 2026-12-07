// Document scanner shared by web and Android UI. Capture -> crop (sliders) -> enhance -> pages -> PDF.
// openScanner(container, { onSave(blob, filename), onClose() })
export function openScanner(root, { onSave, onClose }) {
  const pages = []; let img = null, mode = 'bw', rot = 0; const crop = { t: 0, b: 0, l: 0, r: 0 };
  root.innerHTML = `<div style="position:fixed;inset:0;background:#0b1020;z-index:9;overflow:auto;padding:10px;font-family:system-ui;color:#e8ecf8">
  <b>Scanner de document</b> <span id="sc_n"></span>
  <div><label class="btn" style="display:inline-block;background:#3b6cff;padding:8px 12px;border-radius:8px;margin:6px 0">Prendre une page<input id="sc_in" type="file" accept="image/*" capture="environment" hidden></label>
  <label class="btn" style="display:inline-block;background:#222c55;padding:8px 12px;border-radius:8px;margin:6px 4px">Depuis la galerie<input id="sc_in2" type="file" accept="image/*" hidden></label></div>
  <div id="sc_ed" style="display:none"><canvas id="sc_cv" style="max-width:100%;max-height:55vh;background:#222"></canvas>
  <div style="font-size:13px">Rogner: haut <input id="sc_t" type="range" min="0" max="40" value="0"> bas <input id="sc_b" type="range" min="0" max="40" value="0"><br>gauche <input id="sc_l" type="range" min="0" max="40" value="0"> droite <input id="sc_r" type="range" min="0" max="40" value="0"></div>
  <div style="margin:6px 0"><button data-m="bw">Noir et blanc</button> <button data-m="gray">Gris net</button> <button data-m="color">Couleur</button> <button id="sc_rot">Pivoter</button></div>
  <button id="sc_add" style="background:#3b6cff">Ajouter cette page</button></div>
  <div id="sc_pg" style="margin:8px 0;font-size:13px"></div>
  <button id="sc_save" style="background:#1f9d55" disabled>Enregistrer en PDF</button> <button id="sc_x" style="background:#444">Fermer</button>
  <div id="sc_msg" style="font-size:13px;margin-top:6px"></div></div>`;
  const $ = i => root.querySelector('#' + i); const cv = $('sc_cv'); const ctx = cv.getContext('2d');
  const btnStyle = 'color:#fff;border:0;border-radius:8px;padding:8px 11px;margin:2px;font-size:14px';
  root.querySelectorAll('button').forEach(b => { b.style.cssText += ';' + btnStyle + (b.style.background ? '' : ';background:#222c55'); });
  function render(maxW = 1600) {
    if (!img) return;
    const sw = img.naturalWidth, sh = img.naturalHeight;
    const x = sw * crop.l / 100, y = sh * crop.t / 100, w = sw * (1 - (crop.l + crop.r) / 100), h = sh * (1 - (crop.t + crop.b) / 100);
    const sc = Math.min(1, maxW / Math.max(w, h)); const cw = Math.round(w * sc), ch = Math.round(h * sc);
    const swap = rot % 2 === 1; cv.width = swap ? ch : cw; cv.height = swap ? cw : ch;
    ctx.save(); ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(rot * Math.PI / 2);
    ctx.drawImage(img, x, y, w, h, -cw / 2, -ch / 2, cw, ch); ctx.restore();
    if (mode !== 'color') enhance();
  }
  function enhance() {
    const d = ctx.getImageData(0, 0, cv.width, cv.height), p = d.data; const n = p.length / 4; let lo = 255, hi = 0; const g = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const v = (p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11) | 0; g[i] = v; }
    const hist = new Uint32Array(256); for (let i = 0; i < n; i += 7) hist[g[i]]++;
    let c = 0, tot = n / 7; for (let v = 0; v < 256; v++) { c += hist[v]; if (c > tot * 0.02 && lo === 255) lo = v; if (c > tot * 0.9) { hi = v; break; } }
    if (hi <= lo) { lo = 0; hi = 255; }
    for (let i = 0; i < n; i++) {
      let v = Math.max(0, Math.min(255, ((g[i] - lo) * 255) / (hi - lo)));
      if (mode === 'bw') v = v > 150 ? 255 : v < 90 ? 0 : (v - 90) * 255 / 60;
      p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
  }
  function load(file) {
    if (!file) return; const u = URL.createObjectURL(file); const im = new Image();
    im.onload = () => { img = im; rot = 0; for (const k in crop) crop[k] = 0; ['t', 'b', 'l', 'r'].forEach(k => $('sc_' + k).value = 0); $('sc_ed').style.display = 'block'; render(); };
    im.onerror = () => { $('sc_msg').textContent = 'Image illisible'; }; im.src = u;
  }
  $('sc_in').onchange = e => load(e.target.files[0]); $('sc_in2').onchange = e => load(e.target.files[0]);
  ['t', 'b', 'l', 'r'].forEach(k => $('sc_' + k).oninput = e => { crop[k] = Number(e.target.value); render(700); });
  root.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; render(); });
  $('sc_rot').onclick = () => { rot = (rot + 1) % 4; render(); };
  $('sc_add').onclick = () => { render(1700); cv.toBlob(b => { pages.push({ blob: b, w: cv.width, h: cv.height });
    $('sc_n').textContent = '(' + pages.length + ' page' + (pages.length > 1 ? 's' : '') + ')'; $('sc_pg').textContent = 'Pages: ' + pages.length; $('sc_save').disabled = false;
    $('sc_ed').style.display = 'none'; img = null; }, 'image/jpeg', 0.85); };
  $('sc_save').onclick = async () => { $('sc_msg').textContent = 'Création du PDF...';
    const pdf = await makePdf(pages); const name = 'Scan_' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.pdf';
    try { await onSave(pdf, name); root.innerHTML = ''; onClose && onClose(); } catch (e) { $('sc_msg').textContent = 'Erreur: ' + (e.message || e); } };
  $('sc_x').onclick = () => { root.innerHTML = ''; onClose && onClose(); };
}
async function makePdf(pages) { // one JPEG per page, page size = image size at 72 dpi / 2
  const enc = new TextEncoder(); const chunks = []; const offs = []; let len = 0;
  const add = b => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); len += u.length; };
  const obj = (n, body) => { offs[n] = len; add(n + ' 0 obj\n'); add(body); add('\nendobj\n'); };
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'); const kids = pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], jpg = new Uint8Array(await p.blob.arrayBuffer()); const W = Math.round(p.w * 0.5), H = Math.round(p.h * 0.5); const n = 3 + i * 3;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    offs[n + 1] = len; add(`${n + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); add(jpg); add('\nendstream\nendobj\n');
    const c = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`; obj(n + 2, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  }
  const total = 3 + pages.length * 3; const xref = len; add(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) add(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}

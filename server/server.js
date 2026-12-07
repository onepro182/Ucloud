// Ucloud server: zero dependencies, Node >= 22.13. Backup-style storage: clients can ADD, never delete.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8090);
const DATA = process.env.UCLOUD_DATA || path.join(__dir, 'data');
const FILES = path.join(DATA, 'files');
const SERVER_VERSION = 2; // bump on server.js changes; GET /api/version is public
fs.mkdirSync(FILES, { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'ucloud.db'));
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE, salt TEXT, hash TEXT);
CREATE TABLE IF NOT EXISTS tokens(token TEXT PRIMARY KEY, user_id INTEGER, created INTEGER);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, user_id INTEGER, sha TEXT, name TEXT, kind TEXT,
  mime TEXT, size INTEGER, taken INTEGER, uploaded INTEGER, path TEXT, UNIQUE(user_id, sha));
CREATE INDEX IF NOT EXISTS idx_items ON items(user_id, taken);
`);
try { db.exec("ALTER TABLE items ADD COLUMN album TEXT DEFAULT ''"); } catch {}
const MIME = { '.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.gif':'image/gif','.webp':'image/webp','.heic':'image/heic',
  '.mp4':'video/mp4','.mov':'video/quicktime','.webm':'video/webm','.mkv':'video/x-matroska','.m4v':'video/mp4','.ts':'video/mp2t','.m2ts':'video/mp2t','.mpg':'video/mpeg','.mpeg':'video/mpeg','.avi':'video/x-msvideo','.m3u8':'application/vnd.apple.mpegurl','.pdf':'application/pdf',
  '.mp3':'audio/mpeg','.m4a':'audio/mp4','.aac':'audio/aac','.ogg':'audio/ogg','.oga':'audio/ogg','.flac':'audio/flac','.wav':'audio/wav','.opus':'audio/ogg','.wma':'audio/x-ms-wma' };
const AUDIO = new Set(['.mp3','.m4a','.aac','.ogg','.oga','.flac','.wav','.opus','.wma']);
let musicCache = { ts: 0, tracks: [] };
function scanMusic() {
  if (Date.now() - musicCache.ts < 30000) return musicCache.tracks;
  const root = path.join(FILES, 'music'); const out = [];
  const walk = d => { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (AUDIO.has(path.extname(e.name).toLowerCase())) { const rel = path.relative(root, full).split(path.sep).join('/');
        try { out.push({ n: e.name, p: rel, dir: path.dirname(rel) === '.' ? '' : path.dirname(rel), size: fs.statSync(full).size }); } catch {} } } };
  walk(root); musicCache = { ts: Date.now(), tracks: out }; return out;
}
const VIDEO = new Set(['.mp4','.mkv','.avi','.mov','.webm','.m4v','.ts','.m2ts','.mpg','.mpeg','.m3u','.m3u8']);
let videoCache = { ts: 0, tracks: [] };
function scanVideos() {
  if (Date.now() - videoCache.ts < 30000) return videoCache.tracks;
  const root = path.join(FILES, 'video'); const out = [];
  const walk = d => { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (VIDEO.has(path.extname(e.name).toLowerCase())) { const rel = path.relative(root, full).split(path.sep).join('/');
        try { out.push({ n: e.name, p: rel, dir: path.dirname(rel) === '.' ? '' : path.dirname(rel), size: fs.statSync(full).size }); } catch {} } } };
  walk(root); videoCache = { ts: Date.now(), tracks: out }; return out;
}
const kindOf = (mime, name) => mime.startsWith('image/') ? 'photo' : mime.startsWith('video/') ? 'video'
  : (/scan|doc/i.test(name) || mime === 'application/pdf') ? 'document' : 'file';
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const readBody = (req, limit = 1e6) => new Promise((ok, ko) => { let b = ''; req.on('data', c => { b += c; if (b.length > limit) { ko(new Error('big')); req.destroy(); } }); req.on('end', () => ok(b)); req.on('error', ko); });

// First account can be created freely; after that, only with the invite code.
// Code: UCLOUD_INVITE env, else a generated code persisted in DATA/invite.txt (readable via GET /api/invite for any logged-in user).
let INVITE = process.env.UCLOUD_INVITE || '';
if (!INVITE) { try { INVITE = fs.readFileSync(path.join(DATA, 'invite.txt'), 'utf8').trim(); } catch {}
  if (!INVITE) { INVITE = crypto.randomBytes(4).toString('hex'); try { fs.writeFileSync(path.join(DATA, 'invite.txt'), INVITE); } catch {} } }
function userFrom(req, url) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
  if (!t) return null;
  const r = db.prepare('SELECT user_id FROM tokens WHERE token=?').get(t);
  return r ? r.user_id : null;
}
const newToken = uid => { const t = crypto.randomBytes(32).toString('hex'); db.prepare('INSERT INTO tokens VALUES(?,?,?)').run(t, uid, Date.now()); return t; };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-headers', 'authorization, content-type');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try {
    if (url.pathname === '/api/register' && req.method === 'POST') {
      const { name, password, invite } = JSON.parse(await readBody(req));
      if (!name || !password || password.length < 8) return json(res, 400, { error: 'name + password (8+) required' });
      const n = db.prepare('SELECT count(*) c FROM users').get().c;
      if (n > 0 && invite !== INVITE) return json(res, 403, { error: "code d'invitation invalide" });
      const salt = crypto.randomBytes(16).toString('hex');
      try { const r = db.prepare('INSERT INTO users(name,salt,hash) VALUES(?,?,?)').run(name, salt, hashPw(password, salt));
        return json(res, 200, { token: newToken(Number(r.lastInsertRowid)) }); }
      catch { return json(res, 409, { error: 'name taken' }); }
    }
    if (url.pathname === '/api/health') return json(res, 200, { ok: true, ts: Date.now() });
    if (url.pathname === '/api/version') return json(res, 200, { version: SERVER_VERSION });

    if (url.pathname === '/api/invite' && req.method === 'GET') { const uidI = userFrom(req, url); if (!uidI) return json(res, 401, { error: 'login required' }); return json(res, 200, { invite: INVITE }); }
    if (url.pathname === '/api/login' && req.method === 'POST') {
      const { name, password } = JSON.parse(await readBody(req));
      const u = db.prepare('SELECT * FROM users WHERE name=?').get(name || '');
      if (!u || hashPw(password || '', u.salt) !== u.hash) return json(res, 401, { error: 'bad credentials' });
      return json(res, 200, { token: newToken(u.id) });
    }
    if (url.pathname === '/api/thumb-upload' && req.method === 'PUT') {
      const uidT = userFrom(req, url); if (!uidT) return json(res, 401, { error: 'login required' });
      const id = Number(url.searchParams.get('id')) || 0;
      const own = db.prepare('SELECT id FROM items WHERE id=? AND user_id=?').get(id, uidT);
      if (!own) return json(res, 404, { error: 'no such item' });
      const tmp = path.join(DATA, 'tmp-' + crypto.randomBytes(6).toString('hex'));
      const out = fs.createWriteStream(tmp); let size = 0;
      await new Promise((ok, ko) => { req.on('data', c => { size += c.length; if (size > 3e6) req.destroy(); }); req.pipe(out); out.on('finish', ok); out.on('error', ko); req.on('error', ko); });
      fs.mkdirSync(path.join(FILES, 'thumbs'), { recursive: true });
      fs.renameSync(tmp, path.join(FILES, 'thumbs', id + '.jpg'));
      return json(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) {
      const uid = userFrom(req, url);
      if (!uid) return json(res, 401, { error: 'login required' });
      // Upload: PUT /api/upload?name=IMG.jpg&taken=<ms>&kind=document  body = raw bytes. Idempotent by SHA-256.
      if (url.pathname === '/api/upload' && req.method === 'PUT') {
        const name = path.basename(url.searchParams.get('name') || 'file');
        const ext = path.extname(name).toLowerCase();
        const mime = req.headers['content-type'] && req.headers['content-type'] !== 'application/octet-stream' ? req.headers['content-type'] : (MIME[ext] || 'application/octet-stream');
        const tmp = path.join(DATA, 'tmp-' + crypto.randomBytes(6).toString('hex'));
        const hash = crypto.createHash('sha256'); let size = 0;
        const out = fs.createWriteStream(tmp);
        await new Promise((ok, ko) => { req.on('data', c => { hash.update(c); size += c.length; }); req.pipe(out); out.on('finish', ok); out.on('error', ko); req.on('error', ko); });
        const sha = hash.digest('hex');
        const dup = db.prepare('SELECT id FROM items WHERE user_id=? AND sha=?').get(uid, sha);
        if (dup) { fs.unlinkSync(tmp); return json(res, 200, { id: dup.id, duplicate: true }); }
        const taken = Number(url.searchParams.get('taken')) || Date.now();
        // Replace an older/corrupt copy of the same photo (same name: same date, or old file is a raw multipart body).
        for (const o of db.prepare('SELECT id,path,taken FROM items WHERE user_id=? AND name=?').all(uid, name)) {
          let bad = o.taken === taken;
          if (!bad) { try { const fd = fs.openSync(path.join(FILES, o.path), 'r'); const b = Buffer.alloc(2); fs.readSync(fd, b, 0, 2, 0); fs.closeSync(fd); bad = b[0] === 0x2d && b[1] === 0x2d; } catch {} }
          if (bad) { try { fs.unlinkSync(path.join(FILES, o.path)); } catch {} try { fs.unlinkSync(path.join(FILES, 'thumbs', o.id + '.jpg')); } catch {} db.prepare('DELETE FROM items WHERE id=?').run(o.id); }
        }
        const rel = path.join(String(uid), new Date(taken).toISOString().slice(0, 7));
        fs.mkdirSync(path.join(FILES, rel), { recursive: true });
        const final = path.join(rel, sha.slice(0, 8) + '_' + name);
        fs.renameSync(tmp, path.join(FILES, final));
        const kind = url.searchParams.get('kind') || kindOf(mime, name);
        const r = db.prepare('INSERT INTO items(user_id,sha,name,kind,mime,size,taken,uploaded,path) VALUES(?,?,?,?,?,?,?,?,?)').run(uid, sha, name, kind, mime, size, taken, Date.now(), final);
        try { fs.appendFileSync(path.join(DATA, 'activity.log'), new Date().toISOString().slice(0, 16).replace('T', ' ') + ' upload ' + name + ' (' + size + ' o)\n'); } catch {}
        return json(res, 200, { id: Number(r.lastInsertRowid), duplicate: false });
      }
      if (url.pathname === '/api/exists' && req.method === 'POST') { // client asks which hashes are already stored
        const { shas } = JSON.parse(await readBody(req, 5e6));
        const have = (shas || []).filter(s => db.prepare('SELECT 1 FROM items WHERE user_id=? AND sha=?').get(uid, s));
        return json(res, 200, { have });
      }
      if (url.pathname === '/api/items' && req.method === 'GET') {
        const kind = url.searchParams.get('kind');
        const before = Number(url.searchParams.get('before')) || 9e15;
        const limit = Math.min(Number(url.searchParams.get('limit')) || 200, 10000);
        const rows = db.prepare(`SELECT id,name,kind,mime,size,taken,uploaded,album FROM items WHERE user_id=? AND taken<? ${kind === 'document' ? "AND kind IN ('document','file')" : kind ? 'AND kind=?' : ''} ORDER BY taken DESC LIMIT ${limit}`)
          .all(...(kind && kind !== 'document' ? [uid, before, kind] : [uid, before]));
        return json(res, 200, { items: rows });
      }
      const tm = url.pathname.match(/^\/api\/thumb\/(\d+)$/);
      if (tm && req.method === 'GET') { // small cached thumbnail; falls back to the full file
        const it = db.prepare('SELECT * FROM items WHERE id=? AND user_id=?').get(Number(tm[1]), uid);
        if (!it) return json(res, 404, { error: 'not found' });
        const tp = path.join(FILES, 'thumbs', it.id + '.jpg');
        if (fs.existsSync(tp)) { res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' }); return fs.createReadStream(tp).pipe(res); }
        const full = path.join(FILES, it.path);
        if (!fs.existsSync(full)) return json(res, 404, { error: 'not found' });
        res.writeHead(200, { 'content-type': it.mime, 'cache-control': 'private, max-age=86400' });
        return fs.createReadStream(full).pipe(res);
      }
      const m = url.pathname.match(/^\/api\/file\/(\d+)$/);
      if (m && req.method === 'GET') { // streams with Range support (video seeking)
        const it = db.prepare('SELECT * FROM items WHERE id=? AND user_id=?').get(Number(m[1]), uid);
        if (!it) return json(res, 404, { error: 'not found' });
        const full = path.join(FILES, it.path); const size = fs.statSync(full).size;
        const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        const hdr = { 'content-type': it.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400' };
        if (rg) { const s = rg[1] ? Number(rg[1]) : 0; const e = rg[2] ? Math.min(Number(rg[2]), size - 1) : size - 1;
          res.writeHead(206, { ...hdr, 'content-range': `bytes ${s}-${e}/${size}`, 'content-length': e - s + 1 });
          return fs.createReadStream(full, { start: s, end: e }).pipe(res); }
        res.writeHead(200, { ...hdr, 'content-length': size }); return fs.createReadStream(full).pipe(res);
      }
      const am = url.pathname.match(/^\/api\/item\/(\d+)\/album$/);
      if (am && req.method === 'PUT') { // assign/remove album (explicit user action only)
        const own = db.prepare('SELECT id FROM items WHERE id=? AND user_id=?').get(Number(am[1]), uid);
        if (!own) return json(res, 404, { error: 'not found' });
        const { album } = JSON.parse(await readBody(req));
        db.prepare('UPDATE items SET album=? WHERE id=?').run(String(album || '').slice(0, 80), own.id);
        return json(res, 200, { ok: true });
      }
      const dm = url.pathname.match(/^\/api\/file\/(\d+)$/);
      if (dm && req.method === 'DELETE') { // explicit server-side delete (never automatic; phone deletes never propagate)
        const it = db.prepare('SELECT * FROM items WHERE id=? AND user_id=?').get(Number(dm[1]), uid);
        if (!it) return json(res, 404, { error: 'not found' });
        try { fs.unlinkSync(path.join(FILES, it.path)); } catch {}
        try { fs.unlinkSync(path.join(FILES, 'thumbs', it.id + '.jpg')); } catch {}
        db.prepare('DELETE FROM items WHERE id=?').run(it.id);
        try { fs.appendFileSync(path.join(DATA, 'activity.log'), new Date().toISOString().slice(0, 16).replace('T', ' ') + ' delete ' + it.name + '\n'); } catch {}
        return json(res, 200, { ok: true });
      }
      if (url.pathname === '/api/music' && req.method === 'GET') return json(res, 200, { tracks: scanMusic() });
      const mm = url.pathname.match(/^\/api\/music-file\/(.+)$/);
      if (mm && req.method === 'DELETE') { // explicit music delete (user action in the app)
        const rel = decodeURIComponent(mm[1]); const full = path.join(FILES, 'music', rel);
        if (!full.startsWith(path.join(FILES, 'music') + path.sep) || !fs.existsSync(full)) return json(res, 404, { error: 'not found' });
        try { fs.unlinkSync(full); } catch (e) { return json(res, 500, { error: String(e) }); }
        try { fs.appendFileSync(path.join(DATA, 'activity.log'), new Date().toISOString().slice(0, 16).replace('T', ' ') + ' delete music ' + rel + '\n'); } catch {}
        return json(res, 200, { ok: true });
      }
      if (mm && req.method === 'GET') { // stream music with Range (for the player)
        const rel = decodeURIComponent(mm[1]); const full = path.join(FILES, 'music', rel);
        if (!full.startsWith(path.join(FILES, 'music') + path.sep) || !fs.existsSync(full)) return json(res, 404, { error: 'not found' });
        const mime = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
        const size = fs.statSync(full).size;
        const hdr = { 'content-type': mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400' };
        const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const s0 = rg[1] ? Number(rg[1]) : 0; const e0 = rg[2] ? Math.min(Number(rg[2]), size - 1) : size - 1;
          res.writeHead(206, { ...hdr, 'content-range': `bytes ${s0}-${e0}/${size}`, 'content-length': e0 - s0 + 1 });
          return fs.createReadStream(full, { start: s0, end: e0 }).pipe(res); }
        res.writeHead(200, { ...hdr, 'content-length': size }); return fs.createReadStream(full).pipe(res);
      }
      if (url.pathname === '/api/videos' && req.method === 'GET') return json(res, 200, { tracks: scanVideos() });
      const vm = url.pathname.match(/^\/api\/video-file\/(.+)$/);
      if (vm && req.method === 'GET') { // stream video with Range (for the player)
        const rel = decodeURIComponent(vm[1]); const full = path.join(FILES, 'video', rel);
        if (!full.startsWith(path.join(FILES, 'video') + path.sep) || !fs.existsSync(full)) return json(res, 404, { error: 'not found' });
        const mime = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
        const size = fs.statSync(full).size;
        const hdr = { 'content-type': mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=86400' };
        const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const s0 = rg[1] ? Number(rg[1]) : 0; const e0 = rg[2] ? Math.min(Number(rg[2]), size - 1) : size - 1;
          res.writeHead(206, { ...hdr, 'content-range': `bytes ${s0}-${e0}/${size}`, 'content-length': e0 - s0 + 1 });
          return fs.createReadStream(full, { start: s0, end: e0 }).pipe(res); }
        res.writeHead(200, { ...hdr, 'content-length': size }); return fs.createReadStream(full).pipe(res);
      }
      if (url.pathname === '/api/proxy' && req.method === 'GET') { // IPTV proxy: fixes CORS + rewrites m3u8 segment URLs
        const u = url.searchParams.get('u') || '';
        if (!/^https?:\/\//i.test(u)) return json(res, 400, { error: 'bad url' });
        try {
          const r = await fetch(u, { headers: { 'user-agent': req.headers['user-agent'] || 'Mozilla/5.0', ...(req.headers.range ? { range: req.headers.range } : {}) }, redirect: 'follow' });
          const ct = r.headers.get('content-type') || '';
          const tok = url.searchParams.get('token') || '';
          const px = p => '/api/proxy?u=' + encodeURIComponent(new URL(p, u).href) + '&token=' + tok;
          if (/mpegurl/i.test(ct) || /\.m3u8?(\?|$)/i.test(u)) {
            const txt = await r.text();
            const rw = txt.split(/\r?\n/).map(l => { const t = l.trim();
              if (!t) return l;
              if (t.startsWith('#')) return l.replace(/URI="([^"]+)"/g, (mm2, p) => 'URI="' + px(p) + '"');
              return px(t); }).join('\n');
            res.writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl', 'access-control-allow-origin': '*' });
            return res.end(rw);
          }
          const hdr = { 'content-type': ct || 'application/octet-stream', 'access-control-allow-origin': '*' };
          const cr = r.headers.get('content-range'); if (cr) hdr['content-range'] = cr;
          const cl = r.headers.get('content-length'); if (cl) hdr['content-length'] = cl;
          res.writeHead(r.status, hdr);
          const { Readable } = await import('node:stream');
          return Readable.fromWeb(r.body).pipe(res);
        } catch (e) { return json(res, 502, { error: 'proxy failed' }); }
      }
      return json(res, 404, { error: 'unknown route' });
    }
    // static web UI
    const f = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
    const p = path.join(__dir, 'public', f);
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
    const ctype = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') || f.endsWith('.webmanifest') ? 'application/manifest+json' : f.endsWith('.png') ? 'image/png' : f.endsWith('.ico') ? 'image/x-icon' : 'text/html; charset=utf-8';
    res.writeHead(200, { 'content-type': ctype });
    fs.createReadStream(p).pipe(res);
  } catch (e) { json(res, 500, { error: String(e.message || e) }); }
});
server.listen(PORT, '0.0.0.0', () => console.log(`Ucloud server on :${PORT}, data in ${DATA}`));

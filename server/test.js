import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uc-')); const PORT = 8191;
const p = spawn('node', ['server.js'], { env: { ...process.env, PORT, UCLOUD_DATA: dir }, stdio: 'inherit' });
await new Promise(r => setTimeout(r, 800)); const B = `http://localhost:${PORT}`;
const j = async (u, o) => (await fetch(B + u, o)).json();
try {
  const { token } = await j('/api/register', { method: 'POST', body: JSON.stringify({ name: 'jamal', password: 'password123' }) });
  assert(token); const H = { authorization: 'Bearer ' + token };
  assert((await fetch(B + '/api/register', { method: 'POST', body: JSON.stringify({ name: 'x', password: 'password123' }) })).status === 403);
  const data = Buffer.from('fake-image-bytes');
  const a = await j('/api/upload?name=a.jpg&taken=1700000000000', { method: 'PUT', headers: H, body: data }); assert(a.id && !a.duplicate);
  const b = await j('/api/upload?name=a.jpg&taken=1700000000000', { method: 'PUT', headers: H, body: data }); assert(b.duplicate);
  await j('/api/upload?name=scan1.pdf&kind=document', { method: 'PUT', headers: H, body: Buffer.from('pdf') });
  const { items } = await j('/api/items', { headers: H }); assert.equal(items.length, 2);
  assert.equal((await j('/api/items?kind=photo', { headers: H })).items.length, 1);
  const r = await fetch(B + '/api/file/' + a.id, { headers: { ...H, range: 'bytes=0-3' } }); assert.equal(r.status, 206); assert.equal(await r.text(), 'fake');
  assert((await fetch(B + '/api/file/' + a.id)).status === 401);
  assert((await fetch(B + '/api/file/' + a.id, { method: 'DELETE', headers: H })).status !== 200);
  console.log('ALL OK');
} finally { p.kill(); }

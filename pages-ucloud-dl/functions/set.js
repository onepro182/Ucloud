// POST {key, url}: first key ever used is remembered (hash); only that key can change the address afterwards.
const OK = /^https:\/\/[a-z0-9.-]+\.(trycloudflare\.com|lhr\.life|ts\.net|pages\.dev)$/;
const LANOK = /^http:\/\/\d{1,3}(\.\d{1,3}){3}:8090$/;
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return new Response('bad', { status: 400 }); }
  if (!b.key || String(b.key).length < 16 || !OK.test(b.url || '')) return new Response('bad', { status: 400 });
  const h = await sha(b.key); const cur = await env.ADDR.get('keyhash');
  if (!cur) await env.ADDR.put('keyhash', h); else if (cur !== h) return new Response('forbidden', { status: 403 });
  await env.ADDR.put('url', b.url); await env.ADDR.put('ts', String(Math.floor(Date.now() / 1000)));
  if (b.lan && LANOK.test(b.lan)) await env.ADDR.put('lan', b.lan);
  return new Response('ok');
}

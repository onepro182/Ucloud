// Pages advanced-mode worker: /server.json (phone reads address) + /set (server publishes address), rest = static.
const OK = /^https:\/\/[a-z0-9.-]+\.(trycloudflare\.com|lhr\.life|ts\.net|pages\.dev)$/;
const LANOK = /^http:\/\/\d{1,3}(\.\d{1,3}){3}:8090$/;
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (u.pathname === '/server.json') {
      const url = (await env.ADDR.get('url')) || '';
      return new Response(JSON.stringify({ url, lan: (await env.ADDR.get('lan')) || '', ts: Number(await env.ADDR.get('ts')) || 0 }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });
    }
    if (u.pathname === '/set') {
      if (request.method !== 'POST') return new Response('method', { status: 405 });
      let b; try { b = await request.json(); } catch { return new Response('bad', { status: 400 }); }
      if (!b.key || String(b.key).length < 16 || !OK.test(b.url || '')) return new Response('bad', { status: 400 });
      const h = await sha(b.key); const cur = await env.ADDR.get('keyhash');
      if (!cur) await env.ADDR.put('keyhash', h); else if (cur !== h) return new Response('forbidden', { status: 403 });
      await env.ADDR.put('url', b.url); await env.ADDR.put('ts', String(Math.floor(Date.now() / 1000)));
      if (b.lan && LANOK.test(b.lan)) await env.ADDR.put('lan', b.lan);
      return new Response('ok');
    }
    return env.ASSETS.fetch(request);
  }
};

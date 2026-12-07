// Pages advanced-mode worker: /server.json (phone reads address) + /set (server publishes address), rest = static.
const OK = /^https:\/\/[a-z0-9.-]+\.(trycloudflare\.com|lhr\.life|ts\.net|pages\.dev)$/;
const LANOK = /^http:\/\/\d{1,3}(\.\d{1,3}){3}:8090$/;
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (u.pathname.startsWith('/u/pinggcdp/')) {
      const name = u.pathname.slice('/u/pinggcdp/'.length);
      if (name === '' || name === 'index.html') return env.ASSETS.fetch(request);
      if (!/^[\w.-]+$/.test(name)) return new Response('bad', { status: 400 });
      let rel = await env.ADDR.get('pg-rel'); const ts = Number(await env.ADDR.get('pg-rel-ts')) || 0;
      if (!rel || Date.now() / 1000 - ts > 300) {
        const r = await fetch('https://api.github.com/repos/onepro182/PingGCDP/releases/tags/latest', { headers: { authorization: 'Bearer ' + env.GH_TOKEN, 'user-agent': 'ucloud-dl', accept: 'application/vnd.github+json' } });
        if (!r.ok) return new Response('upstream', { status: 502 });
        rel = await r.text(); await env.ADDR.put('pg-rel', rel); await env.ADDR.put('pg-rel-ts', String(Math.floor(Date.now() / 1000)));
      }
      let asset; try { const assets = JSON.parse(rel).assets; asset = assets.find(a => a.name === name) || (name === 'PingGCDP-Setup.exe' ? assets.find(a => a.name.endsWith('.exe')) : null) || (name === 'PingGCDP-portable.zip' ? assets.find(a => a.name.endsWith('.zip')) : null); } catch {}
      if (!asset) return new Response('not found', { status: 404 });
      const g = await fetch('https://api.github.com/repos/onepro182/PingGCDP/releases/assets/' + asset.id, { headers: { authorization: 'Bearer ' + env.GH_TOKEN, 'user-agent': 'ucloud-dl', accept: 'application/octet-stream' } });
      if (!g.ok || !g.body) return new Response('upstream', { status: 502 });
      const h = new Headers();
      h.set('content-type', name.endsWith('.yml') ? 'text/yaml' : 'application/octet-stream');
      const len = g.headers.get('content-length'); if (len) h.set('content-length', len);
      h.set('content-disposition', 'attachment; filename="' + name + '"');
      h.set('cache-control', name === 'latest.yml' ? 'no-store' : 'public, max-age=3600');
      return new Response(g.body, { headers: h });
    }
    if (u.pathname === '/api/spotify-search') {
      const q = u.searchParams.get('q') || '';
      const jh = { 'content-type': 'application/json', 'access-control-allow-origin': '*' };
      if (!q.trim()) return new Response('{"tracks":[]}', { headers: jh });
      try {
        let tok = await env.ADDR.get('spotify-tok'); const te = Number(await env.ADDR.get('spotify-tok-exp')) || 0;
        if (!tok || Date.now() / 1000 > te - 60) {
          const tr = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + btoa(env.SPOTIFY_ID + ':' + env.SPOTIFY_SECRET) }, body: 'grant_type=client_credentials' });
          if (!tr.ok) return new Response('{"error":"spotify auth"}', { status: 502, headers: jh });
          const tj = await tr.json(); tok = tj.access_token;
          await env.ADDR.put('spotify-tok', tok); await env.ADDR.put('spotify-tok-exp', String(Math.floor(Date.now() / 1000) + (tj.expires_in || 3600)));
        }
        const sr = await fetch('https://api.spotify.com/v1/search?q=' + encodeURIComponent(q) + '&type=track&limit=15', { headers: { authorization: 'Bearer ' + tok } });
        const sj = await sr.json();
        const tracks = ((sj.tracks || {}).items || []).map(t => ({ n: t.name, artist: (t.artists || []).map(a => a.name).join(', '), url: (t.external_urls || {}).spotify, preview: t.preview_url, img: (((t.album || {}).images || [])[2] || {}).url || '' }));
        return new Response(JSON.stringify({ tracks }), { headers: jh });
      } catch (e) { return new Response('{"error":"spotify"}', { status: 502, headers: jh }); }
    }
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

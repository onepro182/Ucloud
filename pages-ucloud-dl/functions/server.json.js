export async function onRequestGet({ env }) {
  const url = (await env.ADDR.get('url')) || '';
  return new Response(JSON.stringify({ url, lan: (await env.ADDR.get('lan')) || '', ts: Number(await env.ADDR.get('ts')) || 0 }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });
}

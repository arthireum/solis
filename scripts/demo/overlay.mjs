// Marks the demo so nobody mistakes simulated coins for real ones, and keeps the browser from calling real providers.
export function withOverlay(worker) {
  return { async fetch(req, env) {
    if (new URL(req.url).pathname.startsWith('/api/')) return new Response('Offline demo', {status: 404});
    const r = await worker.fetch(req, env); if (new URL(req.url).pathname !== '/' || r.status !== 200) return r;
    const page = (await r.text()).replace('<html ', '<html data-demo ');
    const headers = new Headers(r.headers); headers.delete('etag'); headers.set('content-security-policy', headers.get('content-security-policy').replace(/connect-src [^;]+/, "connect-src 'self'")); return new Response(page, { status: 200, headers });
  } };
}

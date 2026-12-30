// Serves the documentation site on Cloudflare. Pages, scripts and styles come straight from the
// built files. This code answers video seeking, which static files alone don't support and
// Safari needs, and addresses that don't exist.
const rangePattern = /^bytes=(\d*)-(\d*)$/;

function byteOffsets(start, end, size) {
  if (!start) return [Math.max(0, size - Number(end)), size - 1];
  return [Number(start), end ? Math.min(Number(end), size - 1) : size - 1];
}

async function partial(response, start, end) {
  const bytes = await response.arrayBuffer();
  const [first, last] = byteOffsets(start, end, bytes.byteLength);
  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  if (first > last) {
    headers.set('Content-Range', `bytes */${bytes.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${first}-${last}/${bytes.byteLength}`);
  headers.set('Content-Length', String(last - first + 1));
  return new Response(bytes.slice(first, last + 1), { status: 206, headers });
}

async function media(request, env, range) {
  const headers = new Headers(request.headers);
  headers.delete('Range');
  const response = await env.ASSETS.fetch(new Request(request, { headers }));
  return response.status === 200 ? partial(response, range[1], range[2]) : response;
}

export default {
  async fetch(request, env) {
    const range = rangePattern.exec(request.headers.get('Range') ?? '');
    const seeking = request.method === 'GET' && !request.headers.has('If-Range') && range?.slice(1).some(Boolean);
    const response = seeking ? await media(request, env, range) : await env.ASSETS.fetch(request);
    if (response.status !== 404) return response;
    return new Response('This page could not be found. Start at /llms.txt or /index.html.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  },
};

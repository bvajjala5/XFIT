// A missing static asset must never be served the SPA index.html with a
// 200: the PWA service worker precaches module scripts by URL, so an HTML
// body cached under a .js filename permanently breaks that chunk
// (2026-12-15 /home outage). _redirects cannot achieve this — the SPA
// fallback rule wins over asset 404 rules — so rewrite here instead:
// any asset-like path whose response came back as HTML is a real 404.
export async function onRequest(context) {
  const { request, next } = context;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return next();
  }
  const isAssetLike =
    /\.[a-z0-9]+$/i.test(url.pathname) &&
    !/\.(html?|txt|json|xml)$/i.test(url.pathname);
  if (!isAssetLike) return next();
  try {
    const res = await next();
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      return new Response('Not found', {
        status: 404,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }
    return res;
  } catch {
    try {
      return await next();
    } catch {
      return new Response('Not found', { status: 404 });
    }
  }
}

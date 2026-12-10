/* Cloudflare Worker: serves the static site from ./public and tells the page
 * which optional sources are set up. Simkl is called straight from the browser.
 *
 * Configuration (Cloudflare dashboard -> this Worker -> Settings -> Variables and Secrets,
 * or the "vars" block in wrangler.jsonc, since the id is public):
 *   SIMKL_CLIENT_ID  from simkl.com/settings/developer (AUTH V2, "TV, devices & command line")
 * Without it, the Simkl row is simply hidden on the page.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (request.method === 'GET' && url.pathname === '/api/config') {
      return json({ simkl: env.SIMKL_CLIENT_ID || null });
    }
    return json({ error: 'not_found' }, 404);
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

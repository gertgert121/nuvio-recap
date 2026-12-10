/* Cloudflare Worker: serves the static site from ./public and adds a small API.
 *
 * Older Trakt apps need a client secret at the token step, which can't live in
 * browser code, so Trakt's sign-in calls go through here. Newer Trakt apps have
 * no secret; then TRAKT_CLIENT_SECRET is simply left unset. Everything else
 * (Trakt history, Simkl, Nuvio) is called straight from the browser.
 *
 * Configuration (Cloudflare dashboard -> this Worker -> Settings -> Variables and Secrets,
 * or the "vars" block in wrangler.jsonc for the public ids):
 *   TRAKT_CLIENT_ID      public, from trakt.tv/oauth/applications
 *   TRAKT_CLIENT_SECRET  only if your Trakt app shows one; add it as type "Secret"
 *   SIMKL_CLIENT_ID      public, from simkl.com/settings/developer
 * A source without its settings is simply hidden on the page.
 */
const TRAKT = 'https://api.trakt.tv';
const UA = 'nuvio-recap/1.0 (+https://github.com/gertgert121/nuvio-recap)';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch {
      return json({ error: 'server_error' }, 500);
    }
  },
};

async function api(request, env, url) {
  const route = `${request.method} ${url.pathname}`;

  if (route === 'GET /api/config') {
    return json({
      trakt: env.TRAKT_CLIENT_ID || null,
      simkl: env.SIMKL_CLIENT_ID || null,
    });
  }

  // Everything below changes state at Trakt: only accept calls from this site's own pages.
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  const origin = request.headers.get('Origin');
  if (!origin || new URL(origin).host !== url.host) return json({ error: 'forbidden' }, 403);
  if (!env.TRAKT_CLIENT_ID) return json({ error: 'trakt_not_configured' }, 503);
  const body = await request.json().catch(() => ({}));

  if (route === 'POST /api/trakt/device/code') {
    const r = await trakt('/oauth/device/code', { client_id: env.TRAKT_CLIENT_ID });
    if (!r.ok) return json({ error: 'trakt_error', status: r.status }, 502);
    const d = await r.json();
    return json({
      device_code: d.device_code, user_code: d.user_code, verification_url: d.verification_url,
      expires_in: d.expires_in, interval: d.interval,
    });
  }

  if (route === 'POST /api/trakt/device/token') {
    if (typeof body.code !== 'string' || body.code.length > 200) return json({ error: 'bad_request' }, 400);
    const r = await trakt('/oauth/device/token', {
      code: body.code, ...creds(env),
    });
    // Trakt signals the poll state through status codes.
    const states = { 400: 'pending', 404: 'invalid', 409: 'used', 410: 'expired', 418: 'denied', 429: 'slow_down' };
    if (r.status === 200) {
      const d = await r.json();
      return json({ status: 'approved', access_token: d.access_token }); // refresh token is deliberately dropped
    }
    return json({ status: states[r.status] || 'error' });
  }

  if (route === 'POST /api/trakt/revoke') {
    if (typeof body.token !== 'string' || body.token.length > 200) return json({ error: 'bad_request' }, 400);
    await trakt('/oauth/revoke', { token: body.token, ...creds(env) });
    return json({ ok: true });
  }

  return json({ error: 'not_found' }, 404);
}

// The secret is sent only when one is configured.
function creds(env) {
  return env.TRAKT_CLIENT_SECRET
    ? { client_id: env.TRAKT_CLIENT_ID, client_secret: env.TRAKT_CLIENT_SECRET }
    : { client_id: env.TRAKT_CLIENT_ID };
}

function trakt(path, payload) {
  return fetch(TRAKT + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify(payload),
  });
}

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

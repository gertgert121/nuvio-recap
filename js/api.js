/* Nuvio sync API client.
 * Nuvio's backend is Supabase. Each server publishes /.well-known/nuvio with
 * its backend URL and public (publishable) key; the official one is api.nuvio.tv,
 * self-hosted servers (e.g. Mellon) publish the same document.
 * Everything runs in the browser, and sign-in happens on Nuvio's own site. */
window.NR = window.NR || {};
NR.api = (() => {
  const OFFICIAL = 'https://api.nuvio.tv';

  function normalizeServer(input) {
    let base = (input || '').trim() || OFFICIAL;
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    base = base.replace(/\/\.well-known\/nuvio\/?$/, '').replace(/\/+$/, '');
    if (/^https?:\/\/(www\.)?nuvio\.tv$/i.test(base)) base = OFFICIAL;
    return base;
  }

  async function discover(server) {
    const base = normalizeServer(server);
    let r;
    try { r = await fetch(base + '/.well-known/nuvio'); }
    catch { throw new Error(`Couldn't reach ${base}. Check the address and your connection.`); }
    if (!r.ok) throw new Error(`No Nuvio server found at ${base} (HTTP ${r.status}).`);
    const d = await r.json().catch(() => ({}));
    if (d.service !== 'nuvio' || !d.backend_url || !d.publishable_key) {
      throw new Error(`${base} did not return a Nuvio discovery document.`);
    }
    const url = d.backend_url.replace(/\/+$/, '');
    // The official server's approval pages live on nuvio.tv; self-hosted ones serve them from the backend.
    const web = url === OFFICIAL ? 'https://nuvio.tv' : url;
    return { url, key: d.publishable_key, caps: d.capabilities || {}, linkBase: web + '/link', legacyBase: web + '/tv-login' };
  }

  /* Device-link sign-in, the same flow Nuvio's TV app uses for its QR code:
   * 1. start a session with a random nonce -> a short code and a nuvio.tv/link URL
   * 2. the person signs in on Nuvio's own page and approves this device
   * 3. poll until approved, then exchange code + nonce for an access token.
   * This page never sees a password. The token lives in memory only. */
  async function anon(srv, path, body) {
    const r = await fetch(srv.url + path, {
      method: 'POST',
      headers: { apikey: srv.key, Authorization: 'Bearer ' + srv.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    let d; try { d = JSON.parse(text); } catch { d = text; }
    if (!r.ok) throw new Error((d && (d.error || d.message)) || `HTTP ${r.status}`);
    return d;
  }

  function nonce() {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  }

  async function startLink(srv) {
    const n = nonce();
    try {
      const [d] = await anon(srv, '/rest/v1/rpc/start_device_login_session', {
        p_device_nonce: n, p_redirect_base_url: srv.linkBase, p_device_type: 'web', p_device_name: 'Nuvio Recap (web)',
      });
      return { nonce: n, code: d.device_code, userCode: d.user_code, url: d.verification_uri_complete, expiresAt: Date.parse(d.expires_at), interval: d.poll_interval_seconds || 3 };
    } catch (e) {
      if (!/could not find the function/i.test(e.message)) throw e;
      // Older servers only have the legacy TV login.
      const [d] = await anon(srv, '/rest/v1/rpc/start_tv_login_session', { p_device_nonce: n, p_redirect_base_url: srv.legacyBase });
      return { nonce: n, code: d.code, userCode: d.code, url: d.web_url, expiresAt: Date.parse(d.expires_at), interval: d.poll_interval_seconds || 3 };
    }
  }

  async function pollLink(srv, link) {
    const [d] = await anon(srv, '/rest/v1/rpc/poll_tv_login_session', { p_code: link.code, p_device_nonce: link.nonce });
    return d || { status: 'pending' };
  }

  // Optional email sign-in: the password goes straight to the Nuvio server and is never kept.
  async function signIn(srv, email, password) {
    const r = await fetch(`${srv.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: srv.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.access_token) {
      const msg = d.error_description || d.msg || d.message || `HTTP ${r.status}`;
      throw new Error(/invalid/i.test(msg) ? 'That email and password did not match a Nuvio account.' : `Sign-in failed: ${msg}`);
    }
    return { ...srv, token: d.access_token, userId: d.user && d.user.id };
  }

  async function finishLink(srv, link) {
    const d = await anon(srv, '/functions/v1/tv-logins-exchange', { code: link.code, device_nonce: link.nonce });
    if (!d || !d.access_token) throw new Error('Nuvio approved the sign-in but sent no session.');
    return { ...srv, token: d.access_token, userId: d.user && d.user.id };
  }

  async function rpc(s, name, params = {}) {
    const r = await fetch(`${s.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: s.key, Authorization: 'Bearer ' + s.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      throw new Error(`${name} failed (HTTP ${r.status}) ${t.slice(0, 160)}`);
    }
    return r.json();
  }

  // Pages until a short page comes back; stops if the server repeats a page.
  async function paged(fetchPage, size, maxPages = 200) {
    const all = [];
    let prevFirst = null;
    for (let i = 0; i < maxPages; i++) {
      const page = await fetchPage(i);
      if (!Array.isArray(page) || !page.length) break;
      const first = JSON.stringify(page[0]);
      if (first === prevFirst) break;
      prevFirst = first;
      all.push(...page);
      if (page.length < size) break;
    }
    return all;
  }

  // Ends the session on the server so it can't be refreshed or reused once the data is in.
  async function signOut(s) {
    if (!s || !s.token) return;
    try {
      await fetch(`${s.url}/auth/v1/logout?scope=local`, {
        method: 'POST', keepalive: true, headers: { apikey: s.key, Authorization: 'Bearer ' + s.token },
      });
    } catch { /* the token is dropped either way */ }
    s.token = null;
  }

  const profiles = (s) => rpc(s, 'sync_pull_profiles');

  const watched = (s, profileId) => paged(
    (i) => rpc(s, 'sync_pull_watched_items', { p_profile_id: profileId, p_page: i + 1, p_page_size: 500 }), 500);

  const progress = (s, profileId) => rpc(s, 'sync_pull_watch_progress', { p_profile_id: profileId });

  const library = (s, profileId) => paged(
    (i) => rpc(s, 'sync_pull_library', { p_profile_id: profileId, p_limit: 500, p_offset: i * 500 }), 500);

  return { OFFICIAL, normalizeServer, discover, startLink, pollLink, finishLink, signIn, signOut, profiles, watched, progress, library };
})();

/* Trakt and Simkl as extra history sources.
 * Both sign in with a device code: the person approves on trakt.tv / simkl.com,
 * this page never sees a password. Each client turns the service's history into
 * the same event shape the recap uses:
 *   { id, kind: 'movie'|'series', season, episode, at (ms), title, dur (min), genres, year, src }
 * Tokens stay in memory and are revoked as soon as the history is read. */
window.NR = window.NR || {};

// Prefer IMDb ids (what Nuvio and Cinemeta use), then TMDB in Nuvio's "tmdb:123" form.
NR.idFrom = (ids, fallbackKey) => {
  if (!ids) return null;
  if (ids.imdb && /^tt\d+$/.test(ids.imdb)) return ids.imdb;
  if (ids.tmdb) return 'tmdb:' + ids.tmdb;
  if (fallbackKey && ids[fallbackKey]) return fallbackKey + ':' + ids[fallbackKey];
  return null;
};

NR.config = (async () => {
  try {
    const r = await fetch('/api/config', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    return await r.json();
  } catch { return { trakt: null, simkl: null }; } // plain static hosting: Nuvio only
})();

NR.trakt = (() => {
  const API = 'https://api.trakt.tv';
  const post = async (path, body) => {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error === 'trakt_not_configured' ? 'Trakt isn\'t set up on this site yet.' : 'Trakt sign-in failed. Try again.');
    return d;
  };
  const get = async (s, path) => {
    const r = await fetch(API + path, {
      headers: { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': s.clientId, Authorization: 'Bearer ' + s.token },
    });
    if (r.status === 429) { await new Promise((res) => setTimeout(res, 2000)); return get(s, path); }
    if (!r.ok) throw new Error(`Trakt returned ${r.status} for your history.`);
    return { data: await r.json(), pages: +(r.headers.get('X-Pagination-Page-Count') || 1) };
  };

  async function start() {
    const d = await post('/api/trakt/device/code');
    return { code: d.device_code, userCode: d.user_code, url: d.verification_url || 'https://trakt.tv/activate', expiresAt: Date.now() + d.expires_in * 1000, interval: d.interval || 5 };
  }
  async function poll(link) {
    const d = await post('/api/trakt/device/token', { code: link.code });
    return d.status === 'approved' ? { status: 'approved', token: d.access_token } : { status: d.status };
  }

  // Every play from fromYear onwards, newest first, 1000 per page.
  async function load(clientId, token, fromYear, onPage) {
    const s = { clientId, token };
    const user = await get(s, '/users/settings').then((r) => r.data.user || {}).catch(() => ({}));
    const start = new Date(Date.UTC(fromYear, 0, 1) - 864e5).toISOString(), end = new Date(Date.UTC(fromYear + 1, 0, 1) + 864e5).toISOString();
    const events = [];
    for (let page = 1, pages = 1; page <= pages && page <= 100; page++) {
      const r = await get(s, `/sync/history?start_at=${start}&end_at=${end}&limit=1000&page=${page}&extended=full`);
      pages = r.pages;
      for (const h of r.data) {
        const at = Date.parse(h.watched_at);
        if (h.type === 'movie' && h.movie) {
          const id = NR.idFrom(h.movie.ids, 'trakt');
          if (id) events.push({ id, kind: 'movie', at, title: h.movie.title || '', dur: h.movie.runtime || 0, genres: cap(h.movie.genres), year: h.movie.year, src: 'trakt' });
        } else if (h.type === 'episode' && h.show && h.episode) {
          const id = NR.idFrom(h.show.ids, 'trakt');
          if (id) events.push({ id, kind: 'series', season: h.episode.season, episode: h.episode.number, at, title: h.show.title || '', dur: h.episode.runtime || h.show.runtime || 0, genres: cap(h.show.genres), year: h.show.year, src: 'trakt' });
        }
      }
      if (onPage) onPage(page, pages);
    }
    return { name: user.name || user.username || '', events };
  }

  const revoke = (token) => post('/api/trakt/revoke', { token }).catch(() => {});
  return { start, poll, load, revoke };
})();

NR.simkl = (() => {
  const API = 'https://api.simkl.com';
  const qs = (cid) => `client_id=${encodeURIComponent(cid)}&app-name=nuvio-recap&app-version=1.0`;
  const form = (o) => new URLSearchParams(o).toString();

  async function start(cid) {
    const r = await fetch(`${API}/oauth2/device?${qs(cid)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ client_id: cid, scope: 'media:read' }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.device_code) throw new Error('Simkl sign-in failed. Try again.');
    return { code: d.device_code, userCode: d.user_code, url: d.verification_uri_complete || d.verification_uri, expiresAt: Date.now() + (d.expires_in || 900) * 1000, interval: d.interval || 5 };
  }
  async function poll(cid, link) {
    const r = await fetch(`${API}/oauth2/token?${qs(cid)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form({ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: cid, device_code: link.code }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.access_token) return { status: 'approved', token: d.access_token };
    const map = { authorization_pending: 'pending', slow_down: 'slow_down', expired_token: 'expired', access_denied: 'denied' };
    return { status: map[d.error] || (r.status === 401 ? 'invalid' : 'pending') };
  }
  const get = async (cid, token, path) => {
    const r = await fetch(`${API}${path}${path.includes('?') ? '&' : '?'}${qs(cid)}`, { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error(`Simkl returned ${r.status} for your history.`);
    return r.json();
  };

  // Simkl returns the whole library per type; episodes carry their own watched_at.
  async function load(cid, token, onStep) {
    const user = await get(cid, token, '/users/settings').then((d) => d.user || {}).catch(() => ({}));
    const events = [];
    const types = ['movies', 'shows', 'anime'];
    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      const extra = t === 'movies' ? 'extended=full' : 'extended=full&episode_watched_at=yes&include_all_episodes=original';
      const d = await get(cid, token, `/sync/all-items/${t}/all?${extra}`).catch(() => ({}));
      for (const row of d[t] || []) addRow(row, t, events);
      if (onStep) onStep(i + 1, types.length);
    }
    return { name: user.name || '', events };
  }

  function addRow(row, type, out) {
    const item = row.movie || row.show || row.anime || {};
    const id = NR.idFrom(item.ids, 'simkl');
    if (!id) return;
    const base = { id, title: item.title || '', year: item.year, dur: item.runtime || 0, src: 'simkl' };
    const isMovie = type === 'movies' || item.anime_type === 'movie' || row.anime_type === 'movie';
    if (isMovie) {
      const at = Date.parse(row.last_watched_at);
      if (at && row.status !== 'plantowatch') out.push({ ...base, kind: 'movie', at });
      return;
    }
    const seasons = row.seasons || item.seasons || [];
    for (const s of seasons) {
      for (const ep of s.episodes || []) {
        const at = Date.parse(ep.watched_at);
        if (at) out.push({ ...base, kind: 'series', season: s.number, episode: ep.number, at });
      }
    }
    for (const ep of row.episodes || []) { // anime: flat episode list
      const at = Date.parse(ep.watched_at);
      if (at) out.push({ ...base, kind: 'series', season: ep.season || 1, episode: ep.number, at });
    }
  }

  async function revoke(cid, token) {
    try {
      await fetch(`${API}/oauth2/revoke?${qs(cid)}`, {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ token, client_id: cid }),
      });
    } catch { /* token is dropped either way */ }
  }
  return { start, poll, load, revoke, addRow };
})();

// Trakt genre slugs ("science-fiction") to display names ("Science Fiction").
function cap(list) { return (list || []).map((g) => String(g).split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')); }

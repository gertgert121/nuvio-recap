/* Metadata from Stremio-compatible addons (the same ones Nuvio uses).
 * The user's addon is tried first (e.g. a TMDB or AIOMetadata manifest URL,
 * useful for non-IMDb ids or localized titles); Cinemeta is the fallback. */
window.NR = window.NR || {};
NR.meta = (() => {
  const CINEMETA = 'https://v3-cinemeta.strem.io';
  const CACHE_KEY = 'nr-meta-v1';
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { cache = {}; }

  function addonBase(url) {
    let u = (url || '').trim();
    if (!u) return CINEMETA;
    if (u.startsWith('stremio://')) u = 'https://' + u.slice(10);
    return u.replace(/\/manifest\.json.*$/i, '').replace(/\/+$/, '');
  }

  function parseRuntime(v) {
    if (v == null) return null;
    if (typeof v === 'number') return v > 0 ? v : null;
    const s = String(v).toLowerCase();
    const h = s.match(/(\d+)\s*h/), m = s.match(/(\d+)\s*m/);
    if (h || m) return (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) || null;
    const n = parseInt(s, 10);
    return n > 0 ? n : null;
  }

  function parseYear(m) {
    const src = String(m.year || m.releaseInfo || m.released || '');
    const y = src.match(/(18|19|20)\d{2}/);
    return y ? +y[0] : null;
  }

  function slim(m) {
    const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(String);
    return {
      name: m.name || '',
      poster: m.poster || null,
      background: m.background || null,
      genres: arr(m.genres || m.genre).slice(0, 6),
      runtime: parseRuntime(m.runtime),
      year: parseYear(m),
      rating: parseFloat(m.imdbRating) || null,
      cast: arr(m.cast).slice(0, 6),
      director: arr(m.director).slice(0, 3),
    };
  }

  function save() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch { /* storage full or blocked */ }
  }

  async function fetchOne(base, type, id) {
    try {
      const r = await fetch(`${base}/meta/${type}/${id}.json`);
      if (!r.ok) return null;
      const d = await r.json();
      return d && d.meta && d.meta.name ? slim(d.meta) : null;
    } catch { return null; }
  }

  async function get(type, id, bases) {
    const key = type + ':' + id;
    if (cache[key]) return cache[key];
    for (const base of bases) {
      if (base === CINEMETA && !/^tt\d+$/.test(id)) continue;
      const m = await fetchOne(base, type, id);
      if (m) { cache[key] = m; return m; }
    }
    return null;
  }

  // items: [{type, id}] -> Map key "type:id" -> meta. Runs a few at a time.
  async function getMany(items, addonUrl, onProgress) {
    const custom = addonBase(addonUrl);
    const bases = custom === CINEMETA ? [CINEMETA] : [custom, CINEMETA];
    const out = new Map();
    let done = 0, i = 0;
    async function worker() {
      while (i < items.length) {
        const it = items[i++];
        out.set(it.type + ':' + it.id, await get(it.type, it.id, bases));
        done++;
        if (onProgress) onProgress(done, items.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(8, items.length) }, worker));
    save();
    return out;
  }

  return { CINEMETA, addonBase, getMany, parseRuntime };
})();

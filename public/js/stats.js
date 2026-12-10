/* Turns Nuvio's raw sync rows into the year's recap numbers.
 * watched items: one row per finished movie/episode, stamped when marked watched.
 * watch progress: resume points; finished ones (>= 90%) that never got a
 * watched row still count, unfinished ones add only the minutes watched. */
window.NR = window.NR || {};
NR.stats = (() => {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // Nuvio stores epoch ms, but some rows use a compact UTC yyyyMMddHHmmss form.
  function toMs(v) {
    v = Number(v) || 0;
    if (v >= 1e13 && v < 1e14) {
      const s = String(Math.trunc(v)).padStart(14, '0');
      const d = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14));
      return isNaN(d) ? 0 : d;
    }
    if (v > 0 && v < 1e11) return v * 1000;
    return v;
  }
  const durMin = (x) => (!x ? 0 : x > 20000 ? x / 60000 : x / 60);
  const isMovie = (t) => String(t || '').toLowerCase() === 'movie';
  const kind = (t, season) => (isMovie(t) && season == null ? 'movie' : 'series');
  const key = (id, s, e) => `${id}|${s ?? ''}|${e ?? ''}`;
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // Step 1: the year's events, and which titles need metadata.
  function collect(year, raw) {
    const inYear = (ms) => ms > 0 && new Date(ms).getFullYear() === year;
    const events = [], seen = new Set(), progDur = new Map();
    let partialMinutes = 0;

    for (const p of raw.progress || []) {
      const k = key(p.content_id, p.season, p.episode);
      if (p.duration) progDur.set(k, durMin(p.duration));
    }
    for (const w of raw.watched || []) {
      const at = toMs(w.watched_at);
      if (!inYear(at) || !w.content_id) continue;
      const k = key(w.content_id, w.season, w.episode);
      if (seen.has(k)) continue;
      seen.add(k);
      events.push({ id: w.content_id, kind: kind(w.content_type, w.season), season: w.season, episode: w.episode, at, title: w.title || '', dur: progDur.get(k) || 0 });
    }
    for (const p of raw.progress || []) {
      const at = toMs(p.last_watched);
      if (!inYear(at) || !p.content_id) continue;
      const k = key(p.content_id, p.season, p.episode);
      if (seen.has(k)) continue;
      const frac = p.duration ? p.position / p.duration : 0;
      if (frac >= 0.9) {
        seen.add(k);
        events.push({ id: p.content_id, kind: kind(p.content_type, p.season), season: p.season, episode: p.episode, at, title: '', dur: durMin(p.duration) });
      } else {
        partialMinutes += durMin(p.position);
      }
    }

    // Watches from Trakt / Simkl. Nuvio often logs to those too, so a watch of the
    // same movie or episode within 12 hours of one already counted is the same watch.
    // Further apart, it's a rewatch and counts again (Trakt keeps every play).
    const times = new Map();
    for (const e of events) times.set(key(e.id, e.season, e.episode), [e.at]);
    for (const x of raw.extra || []) {
      if (!x || !x.id || !inYear(x.at)) continue;
      const k = key(x.id, x.season, x.episode);
      const ats = times.get(k) || [];
      if (ats.some((t) => Math.abs(t - x.at) < 12 * 3600e3)) continue;
      ats.push(x.at);
      times.set(k, ats);
      events.push(x);
    }
    events.sort((a, b) => a.at - b.at);

    const libYear = (raw.library || []).filter((l) => inYear(toMs(l.added_at)));
    const need = new Map();
    for (const e of events) need.set(`${e.kind}:${e.id}`, { type: e.kind, id: e.id });
    return { year, events, partialMinutes, libYear, need: [...need.values()] };
  }

  function topN(map, n) {
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  }

  // Step 2: the numbers.
  function compute(ctx, metaMap, raw) {
    const libMeta = new Map((raw.library || []).map((l) => [l.content_id, l]));
    const metaFor = (e) => {
      const m = metaMap.get(`${e.kind}:${e.id}`);
      const l = libMeta.get(e.id);
      return {
        name: (m && m.name) || (l && l.name) || e.title || e.id,
        poster: (m && m.poster) || (l && l.poster) || null,
        genres: (m && m.genres.length ? m.genres : (l && l.genres) || e.genres || []),
        runtime: m && m.runtime, year: (m && m.year) || e.year || null, rating: (m && m.rating) || (l && l.imdb_rating) || null,
        cast: (m && m.cast) || [], director: (m && m.director) || [],
      };
    };

    const shows = new Map(), movies = [], genre = new Map(), people = new Map(), directors = new Map();
    const decades = new Map(), months = Array(12).fill(0), weekdays = Array(7).fill(0), hours = Array(24).fill(0);
    const days = new Set(), binge = new Map(), counted = new Set();
    let minutes = 0;

    for (const e of ctx.events) {
      const m = metaFor(e);
      const mins = Math.round(m.runtime || e.dur || (e.kind === 'movie' ? 110 : 45));
      const d = new Date(e.at);
      minutes += mins;
      months[d.getMonth()] += mins;
      weekdays[d.getDay()]++;
      hours[d.getHours()]++;
      days.add(dayKey(d));
      for (const g of m.genres) genre.set(g, (genre.get(g) || 0) + mins);

      if (!counted.has(e.id)) {
        counted.add(e.id);
        for (const c of m.cast.slice(0, 4)) people.set(c, (people.get(c) || 0) + 1);
        for (const c of m.director) directors.set(c, (directors.get(c) || 0) + 1);
        if (m.year) { const dec = Math.floor(m.year / 10) * 10; decades.set(dec, (decades.get(dec) || 0) + 1); }
      }
      if (e.kind === 'movie') {
        movies.push({ ...m, id: e.id, at: e.at, mins });
      } else {
        const s = shows.get(e.id) || { id: e.id, name: m.name, poster: m.poster, genres: m.genres, eps: 0, minutes: 0, first: e.at };
        s.eps++; s.minutes += mins;
        shows.set(e.id, s);
        const bk = dayKey(d) + '|' + e.id;
        binge.set(bk, (binge.get(bk) || 0) + 1);
      }
    }
    minutes += Math.round(ctx.partialMinutes);

    // Longest run of consecutive days.
    const sortedDays = [...days].sort();
    let streak = 0, run = 0, prev = null, streakEnd = null;
    for (const k of sortedDays) {
      const t = new Date(k + 'T12:00:00').getTime();
      run = prev != null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
      if (run > streak) { streak = run; streakEnd = k; }
      prev = t;
    }

    const showList = [...shows.values()].sort((a, b) => b.eps - a.eps || b.minutes - a.minutes);
    const [bingeKey, bingeCount] = topN(binge, 1)[0] || [null, 0];
    const bingeShow = bingeKey ? shows.get(bingeKey.split('|')[1]) : null;
    const genreTotal = [...genre.values()].reduce((a, b) => a + b, 0) || 1;
    const topGenres = topN(genre, 5).map(([name, v]) => ({ name, share: v / genreTotal }));
    const peakMonth = months.indexOf(Math.max(...months));
    const peakDay = weekdays.indexOf(Math.max(...weekdays));
    const night = [22, 23, 0, 1, 2, 3, 4].reduce((a, h) => a + hours[h], 0) / (ctx.events.length || 1);
    const peakHour = hours.indexOf(Math.max(...hours));
    const rated = movies.filter((m) => m.rating);
    const movieYears = movies.filter((m) => m.year);
    const oldest = movieYears.slice().sort((a, b) => a.year - b.year)[0] || null;
    const avgYear = movieYears.length ? movieYears.reduce((a, m) => a + m.year, 0) / movieYears.length : null;
    const allWatchedIds = new Set([...(raw.watched || []).map((w) => w.content_id), ...(raw.extra || []).map((x) => x.id)]);
    const waiting = ctx.libYear.filter((l) => !allWatchedIds.has(l.content_id));

    const out = {
      year: ctx.year,
      total: ctx.events.length,
      minutes, hours: Math.round(minutes / 60), days: +(minutes / 1440).toFixed(1),
      movieCount: movies.length,
      episodeCount: ctx.events.length - movies.length,
      showCount: shows.size,
      titleCount: counted.size,
      shows: showList,
      movies: movies.slice().sort((a, b) => (b.rating || 0) - (a.rating || 0)),
      topGenres,
      months, peakMonth: MONTHS[peakMonth], peakMonthIdx: peakMonth,
      weekdays, peakDay: DAYS[peakDay],
      hourly: hours, peakHour, nightShare: night,
      activeDays: days.size, streak, streakEnd,
      binge: bingeShow ? { show: bingeShow, count: bingeCount, date: bingeKey.split('|')[0] } : null,
      first: ctx.events[0] ? metaFor(ctx.events[0]) : null,
      firstAt: ctx.events[0] ? ctx.events[0].at : null,
      decades: [...decades.entries()].sort((a, b) => a[0] - b[0]),
      oldest, avgYear,
      avgRating: rated.length ? rated.reduce((a, m) => a + m.rating, 0) / rated.length : null,
      topActor: topN(people, 3).filter(([, n]) => n > 1),
      topDirector: (topN(directors, 1)[0] || [])[1] > 1 ? topN(directors, 1)[0] : null,
      library: { added: ctx.libYear.length, waiting: waiting.length, waitingPosters: waiting.map((l) => l.poster).filter(Boolean).slice(0, 6) },
      posters: [...new Set([...showList.map((s) => s.poster), ...movies.map((m) => m.poster)].filter(Boolean))],
    };
    out.persona = persona(out);
    return out;
  }

  function persona(s) {
    const epShare = s.total ? s.episodeCount / s.total : 0;
    const top = s.topGenres[0];
    if (epShare > 0.7 && s.binge && s.binge.count >= 6) return { name: 'The Marathoner', line: `Once you start a series, you finish it. ${s.binge.count} episodes of ${s.binge.show.name} in one day says so.` };
    if (s.movieCount >= 10 && s.avgYear && s.avgYear < 1995) return { name: 'The Archivist', line: `Your average film came out in ${Math.round(s.avgYear)}. Old prints, no apologies.` };
    if (s.nightShare > 0.35) return { name: 'The Night Owl', line: `${Math.round(s.nightShare * 100)}% of what you finished, you finished after 10 pm.` };
    if (1 - epShare > 0.6 && s.movieCount >= 8) return { name: 'The Cinephile', line: `Films over series, ${s.movieCount} of them, with an average rating of ${s.avgRating ? s.avgRating.toFixed(1) : '—'}.` };
    if (top && top.share > 0.35) return { name: `The ${top.name} Devotee`, line: `${Math.round(top.share * 100)}% of your screen time went to ${top.name.toLowerCase()}. You know what you like.` };
    if (s.titleCount >= 25 && s.topGenres.length >= 5) return { name: 'The Explorer', line: `${s.titleCount} different titles across every genre going. Nothing stays unwatched for long.` };
    return { name: 'The Comfort Watcher', line: 'You found your shows and you stayed with them. That counts.' };
  }

  return { collect, compute, toMs, MONTHS, DAYS };
})();

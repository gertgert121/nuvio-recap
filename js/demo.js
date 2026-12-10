/* Sample data in the same row shapes Nuvio's sync RPCs return,
 * so the recap can be previewed without an account. */
window.NR = window.NR || {};
NR.demo = (year) => {
  let seed = 20261;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  const shows = [
    ['tt0903747', 'Breaking Bad', [7, 13, 13, 13, 16]],
    ['tt11280740', 'Severance', [9, 10]],
    ['tt14452776', 'The Bear', [8, 10, 10]],
    ['tt7366338', 'Chernobyl', [5]],
    ['tt2085059', 'Black Mirror', [3, 4, 6]],
    ['tt0386676', 'The Office', [6, 22, 25]],
    ['tt7660850', 'Succession', [10, 10]],
  ];
  const movies = [
    ['tt15398776', 'Oppenheimer'], ['tt15239678', 'Dune: Part Two'], ['tt1375666', 'Inception'],
    ['tt0816692', 'Interstellar'], ['tt6751668', 'Parasite'], ['tt0245429', 'Spirited Away'],
    ['tt1856101', 'Blade Runner 2049'], ['tt2582802', 'Whiplash'], ['tt6710474', 'Everything Everywhere All at Once'],
    ['tt0047478', 'Seven Samurai'], ['tt0034583', 'Casablanca'], ['tt1392190', 'Mad Max: Fury Road'],
    ['tt0209144', 'Memento'], ['tt0482571', 'The Prestige'], ['tt0110912', 'Pulp Fiction'], ['tt0114369', 'Se7en'],
  ];

  const watched = [], progress = [], library = [];
  const evening = () => (rnd() < 0.35 ? 22 + Math.floor(rnd() * 3) : 18 + Math.floor(rnd() * 4)) % 24;
  const stamp = (month, day, hour) => new Date(year, month, day, hour, Math.floor(rnd() * 60)).getTime();
  const lastMonth = new Date().getFullYear() === year ? new Date().getMonth() : 11;

  shows.forEach(([id, title, seasons], si) => {
    let month = Math.min(lastMonth, Math.floor(rnd() * 10)), day = 1 + Math.floor(rnd() * 20);
    const share = si === 0 ? 1 : 0.4 + rnd() * 0.6;
    seasons.forEach((n, s) => {
      for (let e = 1; e <= n; e++) {
        if (rnd() > share) continue;
        const perDay = si === 0 && s === 3 ? 9 : 3;
        if (e % perDay === 0) { day += 1 + Math.floor(rnd() * 3); }
        if (day > 27) { day = 1; month = Math.min(lastMonth, month + 1); }
        watched.push({ content_id: id, content_type: 'series', title, season: s + 1, episode: e, watched_at: stamp(month, day, evening() + Math.floor(e % perDay / 2)) });
      }
    });
    library.push({ content_id: id, content_type: 'series', name: title, added_at: stamp(Math.max(0, month - 1), 3, 20) });
  });

  movies.forEach(([id, title]) => {
    const m = Math.floor(rnd() * (lastMonth + 1));
    const day = 1 + Math.floor(rnd() * 27);
    const at = stamp(m, day, new Date(year, m, day).getDay() % 6 === 0 ? 15 + Math.floor(rnd() * 8) : evening());
    watched.push({ content_id: id, content_type: 'movie', title, watched_at: at });
  });

  // A couple of films left half-finished, and a watchlist that never got watched.
  progress.push({ content_id: 'tt0172495', content_type: 'movie', video_id: 'tt0172495', position: 3_600_000, duration: 9_300_000, last_watched: stamp(3, 12, 21) });
  progress.push({ content_id: 'tt0102926', content_type: 'movie', video_id: 'tt0102926', position: 7_000_000, duration: 7_080_000, last_watched: stamp(9, 30, 23) });
  ['tt0068646', 'tt0080684', 'tt0083658', 'tt0120737', 'tt0137523', 'tt0407887'].forEach((id, i) =>
    library.push({ content_id: id, content_type: 'movie', name: '', poster: `https://images.metahub.space/poster/medium/${id}/img`, added_at: stamp(i, 5 + i, 19) }));

  return { profile: { name: 'Sample viewer', profile_index: 1 }, watched, progress, library };
};

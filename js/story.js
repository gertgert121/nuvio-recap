/* The recap as a tap-through story: one full-bleed colour field per slide. */
window.NR = window.NR || {};
NR.story = (() => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString();
  const pct = (x) => Math.round(x * 100) + '%';
  const hr12 = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
  const img = (src, cls = '') => src
    ? `<img class="${cls}" src="${esc(src)}" alt="" loading="eager" referrerpolicy="no-referrer">`
    : `<span class="ph ${cls}"></span>`;

  const C = {
    blue: ['#2131d8', '#f7f0e4', '#ffd23f'], red: ['#e4352b', '#fff5ea', '#16121c'],
    butter: ['#ffd23f', '#16121c', '#e4352b'], ink: ['#16121c', '#f7f0e4', '#ff6a45'],
    teal: ['#0d6b5f', '#f1fae8', '#ffd23f'], pink: ['#ff9fc6', '#16121c', '#2131d8'],
    cream: ['#f7f0e4', '#16121c', '#e4352b'],
  };

  function slides(s, who) {
    const out = [];
    const add = (c, html, cls = '') => out.push({ c: C[c], html, cls });
    const top = s.shows[0];

    add('blue', `
      <div class="wall">${s.posters.slice(0, 15).map((p) => img(p)).join('')}</div>
      <div class="foot">
        <p class="k">Nuvio Recap ${s.year}</p>
        <h1 class="t xl">${esc(who)}, this was your year on screen.</h1>
        <p class="sub">Tap to begin</p>
      </div>`, 'intro');

    add('red', `
      <p class="k">You spent</p>
      <p class="big" data-count="${s.hours}">${num(s.hours)}</p>
      <p class="t">hours watching</p>
      <p class="sub">That's ${s.days} full days, spread over ${num(s.activeDays)} different days of the year.${s.streak > 2 ? ` Your longest run: ${s.streak} days in a row.` : ''}</p>`);

    add('butter', `
      <p class="k">You finished</p>
      <p class="big" data-count="${s.total}">${num(s.total)}</p>
      <div class="split">
        <div><b data-count="${s.movieCount}">${num(s.movieCount)}</b><span>films</span></div>
        <div><b data-count="${s.episodeCount}">${num(s.episodeCount)}</b><span>episodes from ${num(s.showCount)} series</span></div>
      </div>`);

    if (s.first) add('ink', `
      <p class="k">It started on ${fmtDate(s.firstAt)}</p>
      <div class="hero">${img(s.first.poster, 'poster')}</div>
      <p class="sub">Your first finish of ${s.year}</p>
      <h2 class="t">${esc(s.first.name)}</h2>`);

    if (s.topGenres.length) add('teal', `
      <p class="k">Your top genres</p>
      <h2 class="t">Mostly ${esc(s.topGenres[0].name.toLowerCase())}.</h2>
      <div class="rows">${s.topGenres.map((g, i) => `
        <div class="row"><span class="n">${i + 1}</span><span class="nm">${esc(g.name)}</span><span class="v">${pct(g.share)}</span>
        <i style="--w:${(g.share / s.topGenres[0].share) * 100}%"></i></div>`).join('')}</div>`);

    if (top) add('pink', `
      <p class="k">Your series of the year</p>
      <div class="hero">${img(top.poster, 'poster')}</div>
      <h2 class="t">${esc(top.name)}</h2>
      <p class="sub"><b data-count="${top.eps}">${top.eps}</b> episodes, about ${num(Math.round(top.minutes / 60))} hours</p>`);

    if (s.shows.length > 1) add('cream', `
      <p class="k">Your top series</p>
      <ol class="rank">${s.shows.slice(0, 5).map((x, i) => `
        <li><span class="n">${i + 1}</span>${img(x.poster, 'thumb')}<span class="nm">${esc(x.name)}<small>${x.eps} episodes</small></span></li>`).join('')}</ol>`);

    if (s.binge && s.binge.count >= 3) add('red', `
      <p class="k">Your biggest binge</p>
      <p class="big" data-count="${s.binge.count}">${s.binge.count}</p>
      <p class="t">episodes of ${esc(s.binge.show.name)}</p>
      <p class="sub">All on ${fmtDate(new Date(s.binge.date + 'T12:00:00').getTime())}. No regrets.</p>`);

    if (s.movieCount) add('ink', `
      <p class="k">Your film year</p>
      <h2 class="t"><b data-count="${s.movieCount}">${s.movieCount}</b> ${s.movieCount === 1 ? 'film' : 'films'}</h2>
      <div class="grid">${s.movies.slice(0, 6).map((m) => img(m.poster)).join('')}</div>
      <p class="sub">${s.movies[0] && s.movies[0].rating ? `Highest rated: <b>${esc(s.movies[0].name)}</b> (${s.movies[0].rating}).` : ''}
      ${s.oldest ? ` Oldest: <b>${esc(s.oldest.name)}</b> from ${s.oldest.year}.` : ''}</p>`);

    const maxM = Math.max(...s.months) || 1;
    add('blue', `
      <p class="k">Month by month</p>
      <h2 class="t">${s.peakMonth} was your big month.</h2>
      <div class="cols">${s.months.map((m, i) => `
        <div class="col${i === s.peakMonthIdx ? ' on' : ''}"><i style="--h:${Math.max(2, (m / maxM) * 100)}%"></i><span>${NR.stats.MONTHS[i][0]}</span></div>`).join('')}</div>
      <p class="sub">${num(Math.round(s.months[s.peakMonthIdx] / 60))} hours in ${s.peakMonth} alone.</p>`);

    const maxH = Math.max(...s.hourly) || 1;
    add('butter', `
      <p class="k">When you watch</p>
      <h2 class="t">Peak time: ${hr12(s.peakHour)}.</h2>
      <div class="cols hrs">${s.hourly.map((h, i) => `
        <div class="col${i === s.peakHour ? ' on' : ''}"><i style="--h:${Math.max(2, (h / maxH) * 100)}%"></i><span>${i % 6 === 0 ? hr12(i) : ''}</span></div>`).join('')}</div>
      <p class="sub">${s.peakDay}s were your night in${s.nightShare > 0.2 ? `, and ${pct(s.nightShare)} of it happened after 10 pm` : ''}.</p>`);

    if (s.topActor.length) add('teal', `
      <p class="k">Familiar faces</p>
      <h2 class="t">You kept coming back to ${esc(s.topActor[0][0])}.</h2>
      <div class="rows">${s.topActor.map(([n, c], i) => `<div class="row"><span class="n">${i + 1}</span><span class="nm">${esc(n)}</span><span class="v">${c} titles</span></div>`).join('')}</div>
      ${s.topDirector ? `<p class="sub">Most-watched director: <b>${esc(s.topDirector[0])}</b>, ${s.topDirector[1]} titles.</p>` : ''}`);
    else if (s.topDirector) add('teal', `
      <p class="k">Behind the camera</p>
      <p class="big" data-count="${s.topDirector[1]}">${s.topDirector[1]}</p>
      <h2 class="t">titles by ${esc(s.topDirector[0])}</h2>
      <p class="sub">Your most-watched director of ${s.year}.</p>`);

    if (s.decades.length > 1) {
      const maxD = Math.max(...s.decades.map((d) => d[1]));
      add('cream', `
        <p class="k">Time travel</p>
        <h2 class="t">Your titles spanned ${s.decades.length} decades.</h2>
        <div class="rows">${s.decades.map(([d, c]) => `<div class="row"><span class="nm">${d}s</span><span class="v">${c}</span><i style="--w:${(c / maxD) * 100}%"></i></div>`).join('')}</div>`);
    }

    if (s.library.added) add('pink', `
      <p class="k">Your library</p>
      <h2 class="t">You saved ${s.library.added} titles for later.</h2>
      ${s.library.waitingPosters.length ? `<div class="fan">${s.library.waitingPosters.map((p) => img(p)).join('')}</div>` : ''}
      <p class="sub">${s.library.waiting ? `${s.library.waiting} of them are still waiting for you. Maybe in ${s.year + 1}.` : 'And you watched every one. Impressive.'}</p>`);

    add('ink', `
      <p class="k">Your viewing personality</p>
      <h1 class="t xl accent">${esc(s.persona.name)}</h1>
      <p class="sub lg">${esc(s.persona.line)}</p>`, 'persona');

    add('blue', `
      <p class="k">That's a wrap</p>
      <div class="card"><canvas id="shareCanvas" width="1080" height="1920"></canvas></div>
      <div class="acts">
        <button class="btn" data-act="download">Save image</button>
        <button class="btn ghost" data-act="copy">Copy summary</button>
        <button class="btn ghost" data-act="replay">Replay</button>
        <button class="btn ghost" data-act="exit">Start over</button>
      </div>`, 'final');
    return out;
  }

  function countUp(root) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.querySelectorAll('[data-count]').forEach((el) => {
      const end = +el.dataset.count, t0 = performance.now(), dur = 1100;
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / dur), e = 1 - (1 - p) ** 3;
        el.textContent = Math.round(end * e).toLocaleString();
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // Player: tap right/left, arrow keys, hold to pause, auto-advance.
  function play(root, s, who, hooks) {
    const list = slides(s, who);
    const DUR = 7000;
    let i = 0, timer = null, start = 0, elapsed = 0, paused = false;
    root.innerHTML = `<div class="bars">${list.map(() => '<span><i></i></span>').join('')}</div><div class="stage"></div>
      <button class="nav prev" aria-label="Previous"></button><button class="nav next" aria-label="Next"></button>
      <button class="close" aria-label="Close recap">×</button>`;
    const stage = root.querySelector('.stage'), bars = [...root.querySelectorAll('.bars i')];

    function show(n) {
      i = Math.max(0, Math.min(list.length - 1, n));
      const sl = list[i];
      root.style.setProperty('--bg', sl.c[0]); root.style.setProperty('--fg', sl.c[1]); root.style.setProperty('--ac', sl.c[2]);
      stage.className = 'stage ' + sl.cls;
      root.classList.toggle('at-final', sl.cls === 'final');
      stage.innerHTML = `<div class="slide">${sl.html}</div>`;
      // Swap posters that fail to load for a plain tile.
      stage.querySelectorAll('img').forEach((im) => im.addEventListener('error', () => {
        const ph = document.createElement('span');
        ph.className = ('ph ' + im.className).trim();
        im.replaceWith(ph);
      }, { once: true }));
      bars.forEach((b, k) => { b.style.transition = 'none'; b.style.width = k < i ? '100%' : '0%'; });
      countUp(stage);
      if (sl.cls === 'final' && hooks.onFinal) hooks.onFinal(stage);
      elapsed = 0; run();
    }
    function run() {
      clearTimeout(timer);
      if (paused || i === list.length - 1) return;
      start = performance.now();
      const b = bars[i];
      b.style.transition = 'none'; b.style.width = (elapsed / DUR) * 100 + '%';
      requestAnimationFrame(() => { b.style.transition = `width ${DUR - elapsed}ms linear`; b.style.width = '100%'; });
      timer = setTimeout(() => show(i + 1), DUR - elapsed);
    }
    function pause(on) {
      if (on === paused || i === list.length - 1) return;
      paused = on;
      if (on) {
        clearTimeout(timer); elapsed += performance.now() - start;
        const b = bars[i]; b.style.transition = 'none'; b.style.width = (elapsed / DUR) * 100 + '%';
      } else run();
    }
    let downAt = 0;
    root.querySelector('.next').onclick = () => { if (performance.now() - downAt < 300) show(i + 1); };
    root.querySelector('.prev').onclick = () => { if (performance.now() - downAt < 300) show(i - 1); };
    root.querySelectorAll('.nav').forEach((n) => {
      n.onpointerdown = () => { downAt = performance.now(); setTimeout(() => { if (downAt && performance.now() - downAt >= 280) pause(true); }, 300); };
      n.onpointerup = n.onpointerleave = () => { pause(false); };
    });
    root.querySelector('.close').onclick = () => hooks.onExit();
    const key = (e) => {
      if (!root.isConnected || root.hidden) return;
      if (e.key === 'ArrowRight') show(i + 1);
      else if (e.key === 'ArrowLeft') show(i - 1);
      else if (e.key === 'Escape') hooks.onExit();
    };
    document.addEventListener('keydown', key);
    root._stop = () => { clearTimeout(timer); document.removeEventListener('keydown', key); };
    stage.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'replay') show(0); else hooks.onAction(a.dataset.act, a);
    });
    show(0);
  }

  return { play, esc };
})();

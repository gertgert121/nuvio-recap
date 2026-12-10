/* A 1080x1920 summary card drawn on canvas, ready to post to a story.
 * Poster CDNs send no CORS headers, so posters go through the wsrv.nl image
 * proxy; if that fails the card is drawn without them. */
window.NR = window.NR || {};
NR.share = (() => {
  const proxied = (u) => `https://wsrv.nl/?url=${encodeURIComponent(u)}&w=360&h=540&fit=cover&output=jpg`;
  const load = (src) => new Promise((res) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im); im.onerror = () => res(null);
    im.src = src;
    setTimeout(() => res(null), 6000);
  });

  function fit(ctx, text, max) {
    let t = text;
    while (ctx.measureText(t).width > max && t.length > 1) t = t.slice(0, -2) + '…';
    return t;
  }

  async function draw(canvas, s, who) {
    const ctx = canvas.getContext('2d');
    const W = 1080, H = 1920, D = 'Big Shoulders Display', B = 'Instrument Sans';
    await document.fonts.ready;
    const posters = (await Promise.all(s.posters.slice(0, 3).map((p) => load(proxied(p))))).filter(Boolean);

    ctx.fillStyle = '#2131d8'; ctx.fillRect(0, 0, W, H);
    // Film-strip perforations along both edges.
    ctx.fillStyle = '#1a27b0';
    for (let y = 30; y < H; y += 70) { ctx.fillRect(22, y, 34, 40); ctx.fillRect(W - 56, y, 34, 40); }

    ctx.fillStyle = '#ffd23f';
    ctx.font = `600 38px ${B}`; ctx.fillText(`Nuvio Recap ${s.year}`, 100, 150);
    ctx.fillStyle = '#f7f0e4';
    ctx.font = `900 88px ${D}`; ctx.fillText(fit(ctx, who.toUpperCase(), 880), 100, 250);

    // Posters, fanned.
    const pw = 260, ph = 390, cx = W / 2;
    posters.forEach((im, k) => {
      const off = k - (posters.length - 1) / 2;
      ctx.save();
      ctx.translate(cx + off * 230, 330 + ph / 2 + Math.abs(off) * 30);
      ctx.rotate(off * 0.12);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-pw / 2 + 10, -ph / 2 + 14, pw, ph);
      ctx.drawImage(im, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    });

    let y = posters.length ? 860 : 420;
    ctx.fillStyle = '#ffd23f'; ctx.font = `900 260px ${D}`;
    ctx.fillText(s.hours.toLocaleString(), 96, y + 220);
    ctx.fillStyle = '#f7f0e4'; ctx.font = `600 44px ${B}`;
    ctx.fillText(`hours · ${s.movieCount} films · ${s.episodeCount} episodes`, 100, y + 290);

    y += 380;
    const col = (x, title, items) => {
      ctx.fillStyle = '#ffd23f'; ctx.font = `600 34px ${B}`; ctx.fillText(title, x, y);
      ctx.fillStyle = '#f7f0e4'; ctx.font = `700 44px ${B}`;
      items.slice(0, 5).forEach((t, k) => ctx.fillText(fit(ctx, `${k + 1}  ${t}`, 420), x, y + 70 + k * 62));
    };
    col(100, 'Top series', s.shows.map((x) => x.name));
    col(580, 'Top genres', s.topGenres.map((g) => g.name));

    ctx.fillStyle = '#e4352b'; ctx.fillRect(0, H - 250, W, 250);
    ctx.fillStyle = '#fff5ea'; ctx.font = `600 34px ${B}`; ctx.fillText('Viewing personality', 100, H - 165);
    ctx.font = `900 86px ${D}`; ctx.fillText(fit(ctx, s.persona.name.toUpperCase(), 880), 100, H - 70);
  }

  function text(s, who) {
    return [
      `${who}'s ${s.year} on screen (Nuvio Recap)`,
      `${s.hours.toLocaleString()} hours · ${s.movieCount} films · ${s.episodeCount} episodes from ${s.showCount} series`,
      s.shows.length ? `Top series: ${s.shows.slice(0, 3).map((x) => x.name).join(', ')}` : '',
      s.topGenres.length ? `Top genres: ${s.topGenres.slice(0, 3).map((g) => g.name).join(', ')}` : '',
      `Biggest month: ${s.peakMonth}`,
      `Personality: ${s.persona.name}`,
    ].filter(Boolean).join('\n');
  }

  function download(canvas, year) {
    try {
      canvas.toBlob((b) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = `nuvio-recap-${year}.png`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }, 'image/png');
      return true;
    } catch { return false; }
  }

  return { draw, text, download };
})();

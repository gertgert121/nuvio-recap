/* Page flow: link on nuvio.tv (or email sign-in) -> pick profile -> load + enrich -> story. */
{
  const $ = (s) => document.querySelector(s);
  const steps = ['signin', 'link', 'pick', 'load', 'empty'];
  const show = (id) => steps.forEach((s) => { $('#' + s).hidden = s !== id; });
  const store = {
    get: (k) => { try { return localStorage.getItem('nr-' + k) || ''; } catch { return ''; } },
    set: (k, v) => { try { localStorage.setItem('nr-' + k, v); } catch { /* ignore */ } },
  };

  const thisYear = new Date().getFullYear();
  // Before March the previous year is the one worth recapping.
  const defYear = new Date().getMonth() < 2 ? thisYear - 1 : thisYear;
  $('#year').innerHTML = [thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => `<option${y === defYear ? ' selected' : ''}>${y}</option>`).join('');
  $('#server').value = store.get('server');
  $('#addon').value = store.get('addon');
  if ($('#server').value || $('#addon').value) $('details').open = true;

  let session = null;

  // ---- Trakt / Simkl: connect, read the history, revoke, keep only the events in memory.
  const extras = {}; // src -> { name, events }
  let cfg = { trakt: null, simkl: null };
  NR.config.then((c) => {
    cfg = c || cfg;
    let any = false;
    for (const src of ['trakt', 'simkl']) {
      const on = !!cfg[src];
      $(`.tk[data-src="${src}"]`).hidden = !on;
      any = any || on;
    }
    $('#trackers').hidden = !any;
  });
  const extraEvents = () => Object.values(extras).flatMap((x) => x.events);
  const extraName = () => (Object.values(extras).find((x) => x.name) || {}).name || '';
  function paintTrackers() {
    for (const src of ['trakt', 'simkl']) {
      const row = $(`.tk[data-src="${src}"]`), x = extras[src];
      row.querySelector('.tk-state').textContent = x ? `${x.count.toLocaleString()} ${x.count === 1 ? "watch" : "watches"} from ${$("#year").value}` : 'Not connected';
      row.classList.toggle('on', !!x);
      row.querySelector('button').textContent = x ? 'Remove' : 'Connect';
    }
    $('#trackOnly').hidden = !Object.keys(extras).length;
  }
  $('#year').addEventListener('change', () => { for (const k of Object.keys(extras)) delete extras[k]; paintTrackers(); });

  const LINK_TEXT = {
    trakt: ['Approve on Trakt', 'Sign in to Trakt in the new tab and enter this code to let <b>Nuvio Recap</b> read your history. If no tab opened, use the button.', 'Open trakt.tv/activate'],
    simkl: ['Approve on Simkl', 'Sign in to Simkl in the new tab and approve <b>Nuvio Recap</b>. The code is filled in for you; check it matches:', 'Open simkl.com/pin'],
  };

  document.querySelectorAll('[data-connect]').forEach((b) => b.addEventListener('click', async () => {
    const src = b.dataset.connect;
    $('#err').hidden = true;
    if (extras[src]) { delete extras[src]; paintTrackers(); return; }
    let win = null;
    try { win = window.open('', '_blank'); } catch { win = null; }
    const run = ++linkRun;
    const client = NR[src], cid = cfg[src];
    let token = null;
    b.disabled = true;
    try {
      const link = src === 'trakt' ? await client.start() : await client.start(cid);
      if (win) { try { win.opener = null; win.location.href = link.url; } catch { win = null; } }
      const [title, text, open] = LINK_TEXT[src];
      $('#linkTitle').textContent = title; $('#linkText').innerHTML = text; $('#linkOpen').textContent = open;
      $('#linkCode').textContent = link.userCode;
      $('#linkOpen').href = link.url;
      $('#linkStatus').textContent = 'Waiting for approval…';
      show('link');
      let wait = link.interval;
      for (;;) {
        await sleep(wait * 1000);
        if (run !== linkRun) return;
        if (Date.now() > link.expiresAt) throw new Error('The code expired. Start again.');
        const st = await (src === 'trakt' ? client.poll(link) : client.poll(cid, link)).catch(() => ({ status: 'pending' }));
        if (run !== linkRun) { if (st.token) revokeExtra(src, st.token); return; }
        if (st.status === 'approved') { token = st.token; break; }
        if (st.status === 'slow_down') wait += 5;
        if (['expired', 'used', 'denied', 'invalid'].includes(st.status)) throw new Error(`The ${src === 'trakt' ? 'Trakt' : 'Simkl'} sign-in was ${st.status === 'invalid' ? 'rejected' : st.status}. Start again.`);
      }
      $('#linkStatus').textContent = 'Approved. Reading your history…';
      const year = +$('#year').value;
      const got = src === 'trakt'
        ? await client.load(cid, token, year, (p, n) => { $('#linkStatus').textContent = `Reading your history… page ${p} of ${n}`; })
        : await client.load(cid, token, (p, n) => { $('#linkStatus').textContent = `Reading your history… ${p} of ${n}`; });
      const inYear = got.events.filter((e) => new Date(e.at).getFullYear() === year);
      extras[src] = { name: got.name, events: inYear, count: inYear.length };
      show('signin');
    } catch (err) {
      if (win) try { win.close(); } catch { /* ignore */ }
      if (run === linkRun) fail(err.message || String(err));
    } finally {
      if (token) revokeExtra(src, token); // everything needed is in memory now
      b.disabled = false;
      paintTrackers();
      resetLinkText();
    }
  }));
  function revokeExtra(src, token) { if (src === 'trakt') NR.trakt.revoke(token); else NR.simkl.revoke(cfg.simkl, token); }
  const NUVIO_LINK = [$('#linkTitle').textContent, $('#linkText').innerHTML, $('#linkOpen').textContent];
  function resetLinkText() { [$('#linkTitle').textContent, $('#linkText').innerHTML, $('#linkOpen').textContent] = NUVIO_LINK; }
  $('#trackOnly').addEventListener('click', () => runRecap({ name: extraName() }, null, true));

  function fail(msg) {
    show('signin');
    $('#err').textContent = msg; $('#err').hidden = false;
    $('#go').disabled = false; $('#go').textContent = 'Sign in with Nuvio';
  }

  function stepList(items) {
    $('#steps').innerHTML = items.map((t, i) => `<li data-i="${i}">${NR.story.esc(t)}</li>`).join('');
    return (i, state) => { const li = $(`#steps li[data-i="${i}"]`); if (li) li.className = state; };
  }

  let linkRun = 0; // bumps to cancel a pending approval wait
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  $('#signin').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#err').hidden = true;
    $('#go').disabled = true; $('#go').textContent = 'Connecting…';
    store.set('server', $('#server').value.trim()); store.set('addon', $('#addon').value.trim());
    // Open the tab now, inside the click, so pop-up blockers allow it.
    let win = null;
    try { win = window.open('', '_blank'); } catch { win = null; }
    const run = ++linkRun;
    try {
      const srv = await NR.api.discover($('#server').value);
      const link = await NR.api.startLink(srv);
      if (win) { try { win.opener = null; win.location.href = link.url; } catch { win = null; } }
      $('#linkCode').textContent = link.userCode;
      $('#linkOpen').href = link.url;
      $('#linkStatus').textContent = 'Waiting for approval…';
      show('link');
      $('#go').disabled = false; $('#go').textContent = 'Sign in with Nuvio';

      for (;;) {
        await sleep(link.interval * 1000);
        if (run !== linkRun) return;
        if (Date.now() > link.expiresAt) throw new Error('The sign-in code expired. Start again.');
        const st = await NR.api.pollLink(srv, link).catch(() => ({ status: 'pending' }));
        if (run !== linkRun) return;
        if (st.status === 'approved') break;
        if (['expired', 'used', 'cancelled'].includes(st.status)) throw new Error(`The sign-in was ${st.status}. Start again.`);
      }
      $('#linkStatus').textContent = 'Approved. Connecting…';
      session = await NR.api.finishLink(srv, link);
      await afterSignIn();
    } catch (err) {
      if (win) try { win.close(); } catch { /* ignore */ }
      endSession();
      if (run === linkRun) fail(err.message || String(err));
    }
  });

  // Shared by both sign-in paths: pick a profile, then build the recap.
  async function afterSignIn() {
    const profiles = ((await NR.api.profiles(session)) || []).sort((a, b) => a.profile_index - b.profile_index);
    if (profiles.length > 1) {
      $('#profiles').innerHTML = profiles.map((p, i) => `
        <button class="prof" type="button" data-i="${i}">
          <span class="av" style="background:${/^#[0-9a-f]{3,8}$/i.test(p.avatar_color_hex || '') ? p.avatar_color_hex : '#2131d8'}">${NR.story.esc((p.name || '?')[0].toUpperCase())}</span>
          <span>${NR.story.esc(p.name || 'Profile ' + p.profile_index)}</span></button>`).join('');
      $('#profiles').onclick = (ev) => {
        const b = ev.target.closest('.prof');
        if (b) runRecap(profiles[+b.dataset.i], null);
      };
      show('pick');
    } else {
      runRecap(profiles[0] || { profile_index: 1, name: '' }, null);
    }
  }

  // Optional email sign-in. Nothing typed here is stored; the password field is cleared at once.
  $('#pwGo').addEventListener('click', async () => {
    const email = $('#email').value.trim(), password = $('#password').value;
    $('#err').hidden = true;
    if (!email || !password) { fail('Enter your Nuvio email and password.'); return; }
    linkRun++;
    $('#pwGo').disabled = true; $('#pwGo').textContent = 'Signing in…';
    store.set('server', $('#server').value.trim()); store.set('addon', $('#addon').value.trim());
    try {
      const srv = await NR.api.discover($('#server').value);
      session = await NR.api.signIn(srv, email, password);
      $('#password').value = '';
      await afterSignIn();
    } catch (err) {
      endSession();
      fail(err.message || String(err));
    } finally {
      $('#password').value = '';
      $('#pwGo').disabled = false; $('#pwGo').textContent = 'Sign in with email';
    }
  });
  $('#password').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#pwGo').click(); } });
  $('#email').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#password').focus(); } });

  $('#demo').addEventListener('click', () => {
    const raw = NR.demo(+$('#year').value);
    runRecap(raw.profile, raw);
  });
  document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => { linkRun++; endSession(); show('signin'); }; });
  window.addEventListener('pagehide', () => endSession());

  function endSession() {
    if (session) { NR.api.signOut(session); session = null; }
  }

  async function runRecap(profile, demoRaw, trackersOnly) {
    const year = +$('#year').value;
    const who = profile.name || (!demoRaw && extraName()) || 'You';
    show('load');
    $('#meter').style.width = '0%'; $('#loadNote').textContent = '';
    const mark = stepList(['Watch history', 'Resume points', 'Library', 'Posters and genres', 'Crunching the numbers']);
    try {
      let raw = demoRaw;
      if (trackersOnly) {
        raw = { watched: [], progress: [], library: [] };
        [0, 1, 2].forEach((i) => mark(i, 'ok'));
      } else if (!raw) {
        const pid = profile.profile_index;
        try {
          mark(0, 'on');
          const watched = await NR.api.watched(session, pid); mark(0, 'ok'); mark(1, 'on');
          const progress = await NR.api.progress(session, pid).catch(() => []); mark(1, 'ok'); mark(2, 'on');
          const library = await NR.api.library(session, pid).catch(() => []); mark(2, 'ok');
          raw = { watched, progress, library };
        } finally {
          endSession(); // everything needed is in memory now
        }
      } else { [0, 1, 2].forEach((i) => mark(i, 'ok')); }

      if (!demoRaw) raw.extra = extraEvents();
      const ctx = NR.stats.collect(year, raw);
      if (!ctx.events.length) {
        $('#emptyMsg').textContent = `No finished movies or episodes from ${year} were found for ${who}. Nuvio only syncs history when you're signed in, so anything watched signed out isn't there.${cfg.trakt || cfg.simkl ? ' If you track with Trakt or Simkl, connect it above.' : ''}`;
        show('empty');
        return;
      }
      mark(3, 'on');
      const metas = await NR.meta.getMany(ctx.need, $('#addon').value, (d, n) => {
        $('#meter').style.width = (d / n) * 100 + '%';
        $('#loadNote').textContent = `${d} of ${n} titles`;
      });
      mark(3, 'ok'); mark(4, 'on');
      const stats = NR.stats.compute(ctx, metas, raw);
      mark(4, 'ok');
      openStory(stats, who);
    } catch (err) {
      fail(err.message || String(err));
    }
  }

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function openStory(stats, who) {
    $('#player').hidden = false;
    document.body.style.overflow = 'hidden';
    const root = $('#story');
    NR.story.play(root, stats, who, {
      onFinal: (stage) => NR.share.draw(stage.querySelector('#shareCanvas'), stats, who),
      onAction: async (act) => {
        if (act === 'download') {
          if (!NR.share.download(root.querySelector('#shareCanvas'), stats.year)) toast('This browser blocked the image. Long-press it to save instead.');
        } else if (act === 'copy') {
          try { await navigator.clipboard.writeText(NR.share.text(stats, who)); toast('Summary copied'); }
          catch { toast('Copy was blocked by the browser'); }
        } else if (act === 'exit') closeStory();
      },
      onExit: closeStory,
    });
  }
  function closeStory() {
    const root = $('#story');
    if (root._stop) root._stop();
    $('#player').hidden = true;
    document.body.style.overflow = '';
    show('signin');
  }
}

/* Critter Derby — seeded race page.
   Outcome and timeline are computed from the URL seed up front;
   animation only plays that timeline back, so frame rate, tab
   throttling, and viewport size cannot change the finishing order. */
(function () {
  'use strict';

  const STORAGE_KEY = 'geodo-critter-derby-wins';
  const COUNTED_KEY = 'geodo-critter-derby-counted';
  const SEED_RE = /^[A-Za-z0-9_-]{1,64}$/;
  const LANE_ORDER = ['linkedin', 'email', 'agentmail', 'twitter', 'reddit', 'sms'];
  const PLACE = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

  const memoryWins = emptyWins();
  const memoryCounted = [];
  let storageOk = true;

  function emptyWins() {
    const wins = {};
    LANE_ORDER.forEach((k) => { wins[k] = 0; });
    return wins;
  }

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    const arr = list.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function isValidSeed(seed) {
    return typeof seed === 'string' && SEED_RE.test(seed);
  }

  function generateSeed() {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(10);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += alphabet[bytes[i] % alphabet.length];
    return out;
  }

  function readSeedFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('seed')) return { seed: null, status: 'missing' };
    const raw = params.get('seed');
    if (!isValidSeed(raw)) return { seed: null, status: 'malformed' };
    return { seed: raw, status: 'ok' };
  }

  function writeSeedToUrl(seed, mode) {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', seed);
    const next = url.pathname + url.search + url.hash;
    if (mode === 'push') history.pushState({ seed: seed }, '', next);
    else history.replaceState({ seed: seed }, '', next);
  }

  function smoothstep(u) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    return u * u * (3 - 2 * u);
  }

  function progressAt(frames, t) {
    if (t <= frames[0].t) return frames[0].p;
    const last = frames[frames.length - 1];
    if (t >= last.t) return last.p;
    for (let i = 1; i < frames.length; i++) {
      if (t <= frames[i].t) {
        const a = frames[i - 1];
        const b = frames[i];
        const span = b.t - a.t;
        const u = span <= 0 ? 1 : (t - a.t) / span;
        return a.p + (b.p - a.p) * smoothstep(u);
      }
    }
    return last.p;
  }

  function leaderAt(race, t) {
    let bestKey = race.finishOrder[0];
    let bestP = -1;
    LANE_ORDER.forEach((key) => {
      const p = progressAt(race.tracks[key], t);
      if (p > bestP + 1e-12) {
        bestP = p;
        bestKey = key;
      }
    });
    return bestKey;
  }

  function buildRace(seed) {
    const rng = mulberry32(hashSeed(String(seed)));
    const finishOrder = shuffle(LANE_ORDER, rng);
    const lastFinish = 11200 + rng() * 3600;
    const firstFinish = lastFinish - (900 + rng() * 1400);
    const finishTimes = {};
    finishOrder.forEach((key, i) => {
      const slot = finishOrder.length === 1 ? 0 : i / (finishOrder.length - 1);
      finishTimes[key] = firstFinish + (lastFinish - firstFinish) * slot;
    });

    const checkpointCount = 9;
    const packEnd = firstFinish * 0.82;
    const tracks = {};
    LANE_ORDER.forEach((key) => {
      tracks[key] = [{ t: 0, p: 0 }];
    });

    for (let c = 1; c <= checkpointCount; c++) {
      const t = (c / checkpointCount) * packEnd;
      const ranks = shuffle(LANE_ORDER, rng);
      const base = 0.08 + (c / checkpointCount) * 0.74;
      ranks.forEach((key, rank) => {
        const spread = (2.5 - rank) * 0.018 + (rng() - 0.5) * 0.012;
        let p = base + spread;
        const prev = tracks[key][tracks[key].length - 1].p;
        if (p < prev + 0.012) p = prev + 0.012;
        if (p > 0.9) p = 0.9;
        tracks[key].push({ t: t, p: p });
      });
    }

    LANE_ORDER.forEach((key) => {
      const frames = tracks[key];
      const prev = frames[frames.length - 1];
      if (prev.p > 0.92) prev.p = 0.92;
      frames.push({ t: finishTimes[key], p: 1 });
    });

    let leadChanges = 0;
    let prevLeader = leaderAt({ finishOrder: finishOrder, tracks: tracks }, packEnd * 0.2);
    for (let s = 2; s <= 8; s++) {
      const leader = leaderAt({ finishOrder: finishOrder, tracks: tracks }, packEnd * (s / 10));
      if (leader !== prevLeader) leadChanges += 1;
      prevLeader = leader;
    }

    if (leadChanges < 2) {
      const spoiler = finishOrder[1 + Math.floor(rng() * (finishOrder.length - 1))];
      const midT = packEnd * 0.45;
      LANE_ORDER.forEach((key) => {
        const frames = tracks[key];
        for (let i = 0; i < frames.length; i++) {
          if (Math.abs(frames[i].t - midT) < 1 || (i > 0 && frames[i - 1].t < midT && frames[i].t > midT)) {
            const target = key === spoiler ? 0.62 : 0.38 + rng() * 0.08;
            if (i > 0 && frames[i].t !== midT) {
              frames.splice(i, 0, { t: midT, p: Math.max(frames[i - 1].p + 0.01, Math.min(target, 0.88)) });
            } else if (frames[i].t === midT || Math.abs(frames[i].t - midT) < 1) {
              frames[i].p = Math.max((frames[i - 1] ? frames[i - 1].p : 0) + 0.01, Math.min(target, 0.88));
            }
            break;
          }
        }
        for (let i = 1; i < frames.length; i++) {
          if (frames[i].p <= frames[i - 1].p) frames[i].p = Math.min(0.99, frames[i - 1].p + 0.01);
        }
        frames[frames.length - 1].p = 1;
      });
    }

    return {
      seed: String(seed),
      finishOrder: finishOrder,
      finishTimes: finishTimes,
      durationMs: lastFinish,
      tracks: tracks
    };
  }

  function loadWins() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      storageOk = true;
      if (!raw) return emptyWins();
      const parsed = JSON.parse(raw);
      const wins = emptyWins();
      LANE_ORDER.forEach((k) => {
        const n = parsed && parsed[k];
        wins[k] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
      });
      return wins;
    } catch (err) {
      storageOk = false;
      return Object.assign(emptyWins(), memoryWins);
    }
  }

  function saveWins(wins) {
    LANE_ORDER.forEach((k) => { memoryWins[k] = wins[k]; });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wins));
      storageOk = true;
    } catch (err) {
      storageOk = false;
    }
  }

  function loadCounted() {
    try {
      const raw = localStorage.getItem(COUNTED_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isValidSeed).slice(-200);
    } catch (err) {
      storageOk = false;
      return memoryCounted.slice();
    }
  }

  function saveCounted(list) {
    memoryCounted.length = 0;
    list.forEach((s) => memoryCounted.push(s));
    try {
      localStorage.setItem(COUNTED_KEY, JSON.stringify(list.slice(-200)));
      storageOk = true;
    } catch (err) {
      storageOk = false;
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  ready(function () {
    const G = window.GeodoCritters;
    if (!G || !G.CRITTERS || !G.critterSVG) {
      const live = document.getElementById('live');
      if (live) live.textContent = 'Critter Derby could not load the critters.';
      return;
    }

    const CRITTERS = G.CRITTERS;
    const critterSVG = G.critterSVG;

    const els = {
      picker: document.getElementById('picker'),
      start: document.getElementById('start'),
      again: document.getElementById('again'),
      replay: document.getElementById('replay'),
      copy: document.getElementById('copy'),
      reset: document.getElementById('reset'),
      seedValue: document.getElementById('seed-value'),
      seedNote: document.getElementById('seed-note'),
      track: document.getElementById('track'),
      countdown: document.getElementById('countdown'),
      podium: document.getElementById('podium'),
      podiumList: document.getElementById('podium-list'),
      pickResult: document.getElementById('pick-result'),
      tally: document.getElementById('tally'),
      tallyNote: document.getElementById('tally-note'),
      live: document.getElementById('live'),
      copyStatus: document.getElementById('copy-status'),
      hint: document.getElementById('pick-hint')
    };

    const state = {
      seed: '',
      race: null,
      favorite: null,
      phase: 'pick',
      raf: 0,
      raceStartedAt: 0,
      countdownTimer: 0,
      runners: {},
      countedThisPage: {}
    };

    function critterName(key) {
      const c = CRITTERS[key];
      return c ? c.mascot : key;
    }

    function shortName(key) {
      const c = CRITTERS[key];
      if (!c) return key;
      return c.mascot.split(' ')[0];
    }

    function announce(msg) {
      els.live.textContent = '';
      els.live.textContent = msg;
    }

    function setSeedNote(text) {
      els.seedNote.textContent = text || '';
    }

    function renderSeed() {
      els.seedValue.textContent = state.seed;
    }

    function applySeed(seed, note) {
      state.seed = seed;
      state.race = buildRace(seed);
      renderSeed();
      setSeedNote(note || '');
    }

    function resolveInitialSeed() {
      const parsed = readSeedFromUrl();
      if (parsed.status === 'ok') {
        applySeed(parsed.seed, '');
        return;
      }
      const fresh = generateSeed();
      writeSeedToUrl(fresh, 'replace');
      if (parsed.status === 'malformed') {
        applySeed(fresh, 'That seed was not valid, so a new race seed was created.');
      } else {
        applySeed(fresh, '');
      }
    }

    function mountPicker() {
      LANE_ORDER.forEach((key) => {
        const c = CRITTERS[key];
        const id = 'fav-' + key;
        const label = document.createElement('label');
        label.className = 'derby-pick';
        label.setAttribute('for', id);

        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'favorite';
        input.id = id;
        input.value = key;

        const accent = document.createElement('span');
        accent.className = 'derby-pick-accent';
        accent.style.background = c.color;
        accent.setAttribute('aria-hidden', 'true');

        const art = document.createElement('span');
        art.className = 'derby-pick-art';
        art.innerHTML = '<span class="critter bust c-' + c.animal + ' gait-' + c.gait + ' idle">' + critterSVG(c.animal) + '</span>';

        const text = document.createElement('span');
        text.className = 'derby-pick-text';
        const strong = document.createElement('b');
        strong.textContent = c.mascot;
        const sub = document.createElement('span');
        sub.textContent = c.name;
        text.appendChild(strong);
        text.appendChild(sub);

        label.appendChild(input);
        label.appendChild(accent);
        label.appendChild(art);
        label.appendChild(text);
        els.picker.appendChild(label);

        input.addEventListener('change', function () {
          if (!input.checked) return;
          state.favorite = key;
          setControlsForPhase();
          els.hint.textContent = 'Favorite: ' + c.mascot + '. Start the race when you are ready.';
        });
      });
    }

    function mountTrack() {
      LANE_ORDER.forEach((key, idx) => {
        const c = CRITTERS[key];
        const lane = document.createElement('div');
        lane.className = 'derby-lane';
        lane.dataset.key = key;

        const meta = document.createElement('div');
        meta.className = 'derby-lane-meta';
        const num = document.createElement('span');
        num.className = 'derby-lane-num';
        num.textContent = String(idx + 1);
        const accent = document.createElement('span');
        accent.className = 'derby-lane-accent';
        accent.style.background = c.color;
        accent.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'derby-lane-name';
        name.textContent = shortName(key);
        meta.appendChild(num);
        meta.appendChild(accent);
        meta.appendChild(name);

        const track = document.createElement('div');
        track.className = 'derby-lane-track';
        const runner = document.createElement('div');
        runner.className = 'derby-runner';
        runner.setAttribute('aria-hidden', 'true');
        const hop = document.createElement('div');
        hop.className = 'critter-hop' + (c.gait === 'hop' ? ' hopping' : '');
        const critter = document.createElement('div');
        critter.className = 'critter c-' + c.animal + ' gait-' + c.gait;
        critter.innerHTML = critterSVG(c.animal);
        hop.appendChild(critter);
        runner.appendChild(hop);
        const finish = document.createElement('div');
        finish.className = 'derby-finish';
        finish.setAttribute('aria-hidden', 'true');
        track.appendChild(runner);
        track.appendChild(finish);

        lane.appendChild(meta);
        lane.appendChild(track);
        els.track.appendChild(lane);

        state.runners[key] = { lane: lane, track: track, runner: runner, critter: critter, hop: hop };
      });
    }

    function setMoving(on) {
      LANE_ORDER.forEach((key) => {
        const r = state.runners[key];
        r.critter.classList.toggle('moving', on);
        if (CRITTERS[key].gait === 'hop') r.hop.classList.toggle('hopping', on);
      });
    }

    function placeRunners(elapsed) {
      LANE_ORDER.forEach((key) => {
        const r = state.runners[key];
        const p = progressAt(state.race.tracks[key], elapsed);
        const finishPad = 12;
        const max = Math.max(0, r.track.clientWidth - r.runner.offsetWidth - finishPad);
        r.runner.style.transform = 'translateX(' + (p * max) + 'px)';
        r.lane.classList.toggle('is-pick', state.favorite === key);
      });
    }

    function resetTrackVisual() {
      setMoving(false);
      placeRunners(0);
      els.countdown.hidden = true;
      els.countdown.textContent = '';
      els.podium.hidden = true;
      els.track.classList.remove('is-racing', 'is-done');
    }

    function renderTally() {
      const wins = loadWins();
      els.tally.textContent = '';
      LANE_ORDER.forEach((key) => {
        const c = CRITTERS[key];
        const row = document.createElement('div');
        row.className = 'derby-tally-row';
        const accent = document.createElement('span');
        accent.className = 'derby-lane-accent';
        accent.style.background = c.color;
        accent.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.className = 'derby-tally-name';
        name.textContent = shortName(key);
        const count = document.createElement('span');
        count.className = 'derby-tally-count';
        count.textContent = String(wins[key]);
        row.appendChild(accent);
        row.appendChild(name);
        row.appendChild(count);
        els.tally.appendChild(row);
      });
      els.tallyNote.textContent = storageOk
        ? 'Win counts stay in this browser. Replaying a seed does not add another win.'
        : 'Browser storage is unavailable, so wins are kept only for this visit.';
    }

    function recordWin(winnerKey) {
      if (state.countedThisPage[state.seed]) return;
      const counted = loadCounted();
      if (counted.indexOf(state.seed) !== -1) {
        state.countedThisPage[state.seed] = true;
        return;
      }
      const wins = loadWins();
      wins[winnerKey] = (wins[winnerKey] || 0) + 1;
      counted.push(state.seed);
      saveWins(wins);
      saveCounted(counted);
      state.countedThisPage[state.seed] = true;
      renderTally();
    }

    function renderPodium() {
      const order = state.race.finishOrder;
      els.podiumList.textContent = '';
      for (let i = 0; i < 3; i++) {
        const key = order[i];
        const c = CRITTERS[key];
        const item = document.createElement('li');
        item.className = 'derby-podium-item place-' + (i + 1);
        const place = document.createElement('span');
        place.className = 'derby-podium-place';
        place.textContent = PLACE[i];
        const art = document.createElement('span');
        art.className = 'derby-podium-art';
        art.innerHTML = '<span class="critter bust c-' + c.animal + ' gait-' + c.gait + ' idle">' + critterSVG(c.animal) + '</span>';
        const name = document.createElement('b');
        name.textContent = c.mascot;
        const channel = document.createElement('span');
        channel.textContent = c.name;
        item.appendChild(place);
        item.appendChild(art);
        item.appendChild(name);
        item.appendChild(channel);
        els.podiumList.appendChild(item);
      }

      const winner = order[0];
      let pickMsg;
      if (!state.favorite) {
        pickMsg = critterName(winner) + ' wins.';
      } else if (state.favorite === winner) {
        pickMsg = 'Your pick, ' + critterName(state.favorite) + ', won the derby.';
      } else {
        const place = order.indexOf(state.favorite) + 1;
        pickMsg = 'Your pick, ' + critterName(state.favorite) + ', finished ' + PLACE[place - 1] + '. ' + critterName(winner) + ' won.';
      }
      els.pickResult.textContent = pickMsg;
      els.podium.hidden = false;

      const summary = PLACE[0] + ' ' + critterName(order[0]) + ', ' +
        PLACE[1] + ' ' + critterName(order[1]) + ', ' +
        PLACE[2] + ' ' + critterName(order[2]) + '. ' + pickMsg +
        ' This race is just for fun and is not campaign performance data.';
      announce(summary);
    }

    function setControlsForPhase() {
      const picking = state.phase === 'pick' || state.phase === 'done';
      els.start.disabled = !state.favorite || state.phase === 'countdown' || state.phase === 'racing';
      els.start.hidden = state.phase === 'countdown' || state.phase === 'racing';
      els.again.disabled = state.phase !== 'done';
      els.replay.disabled = state.phase !== 'done';
      els.picker.querySelectorAll('input').forEach((input) => {
        input.disabled = !picking;
      });
    }

    function stopTimers() {
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
      if (state.countdownTimer) clearTimeout(state.countdownTimer);
      state.countdownTimer = 0;
    }

    function finishRace() {
      stopTimers();
      state.phase = 'done';
      setMoving(false);
      placeRunners(state.race.durationMs);
      els.track.classList.remove('is-racing');
      els.track.classList.add('is-done');
      els.countdown.hidden = true;
      recordWin(state.race.finishOrder[0]);
      renderPodium();
      setControlsForPhase();
      els.again.focus();
    }

    function tick(now) {
      const elapsed = now - state.raceStartedAt;
      placeRunners(elapsed);
      if (elapsed >= state.race.durationMs) {
        finishRace();
        return;
      }
      state.raf = requestAnimationFrame(tick);
    }

    function beginRaceMotion() {
      state.phase = 'racing';
      els.countdown.hidden = true;
      els.track.classList.add('is-racing');
      setMoving(!prefersReducedMotion());
      setControlsForPhase();
      announce('The critters are racing.');
      state.raceStartedAt = performance.now();
      state.raf = requestAnimationFrame(tick);
    }

    function runCountdown(step) {
      const labels = ['3', '2', '1', 'Go'];
      if (step >= labels.length) {
        beginRaceMotion();
        return;
      }
      els.countdown.hidden = false;
      els.countdown.textContent = labels[step];
      announce(labels[step] === 'Go' ? 'Go!' : labels[step]);
      state.countdownTimer = window.setTimeout(function () {
        runCountdown(step + 1);
      }, 700);
    }

    function startRace(opts) {
      if (!state.favorite) {
        els.hint.textContent = 'Pick a favorite before starting the race.';
        announce('Pick a favorite before starting the race.');
        const first = els.picker.querySelector('input');
        if (first) first.focus();
        return;
      }
      stopTimers();
      state.race = buildRace(state.seed);
      resetTrackVisual();
      els.podium.hidden = true;
      els.copyStatus.textContent = '';

      if (prefersReducedMotion()) {
        state.phase = 'racing';
        setControlsForPhase();
        announce('Reduced motion is on, so the result is shown without the race animation.');
        finishRace();
        return;
      }

      state.phase = 'countdown';
      setControlsForPhase();
      if (opts && opts.announceStart) announce('Race starting.');
      runCountdown(0);
    }

    function goToSeed(seed, historyMode) {
      stopTimers();
      writeSeedToUrl(seed, historyMode);
      applySeed(seed, '');
      state.phase = 'pick';
      resetTrackVisual();
      setControlsForPhase();
    }

    els.start.addEventListener('click', function () { startRace({ announceStart: true }); });
    els.replay.addEventListener('click', function () { startRace({ announceStart: true }); });
    els.again.addEventListener('click', function () {
      const next = generateSeed();
      goToSeed(next, 'push');
      startRace({ announceStart: true });
    });
    els.copy.addEventListener('click', function () {
      const url = window.location.href;
      const done = function (ok) {
        els.copyStatus.textContent = ok ? 'Link copied.' : 'Copy failed. Select the address bar to copy the link.';
        announce(els.copyStatus.textContent);
      };
      const fallbackCopy = function () {
        const field = document.createElement('textarea');
        field.value = url;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.left = '-9999px';
        document.body.appendChild(field);
        field.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        field.remove();
        done(ok);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }, fallbackCopy);
      } else {
        fallbackCopy();
      }
    });
    els.reset.addEventListener('click', function () {
      saveWins(emptyWins());
      saveCounted([]);
      state.countedThisPage = {};
      renderTally();
      announce('Win tally reset.');
    });

    window.addEventListener('resize', function () {
      if (!state.race) return;
      if (state.phase === 'racing') return;
      if (state.phase === 'done') placeRunners(state.race.durationMs);
      else placeRunners(0);
    });

    window.addEventListener('popstate', function () {
      const parsed = readSeedFromUrl();
      if (parsed.status === 'ok') {
        stopTimers();
        applySeed(parsed.seed, '');
        state.phase = 'pick';
        resetTrackVisual();
        setControlsForPhase();
      }
    });

    mountPicker();
    mountTrack();
    resolveInitialSeed();
    resetTrackVisual();
    renderTally();
    setControlsForPhase();
    els.hint.textContent = 'Pick a favorite, then start the race.';
  });

  window.GeodoDerby = {
    buildRace: buildRace,
    isValidSeed: isValidSeed,
    hashSeed: hashSeed,
    progressAt: progressAt
  };
})();

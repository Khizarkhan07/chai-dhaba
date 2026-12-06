'use strict';
/* Chai Dhaba Online client. Renders the server's view and sends intentions. */
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ART = {
    ludo_star: '🎲', ro_plant: '🚰', digital_payment: '💳', charging_station: '🔌', family_area: '👨‍👩‍👧', cars_clean: '🚗',
    fairy_lights: '✨', clean_toilet: '🚽', allow_udhar: '📒', student_discount: '🎓', omelette: '🍳', pan_cabin: '🏪',
    anda_ghotala: '🥘', chana_salan: '🍛', french_fries: '🍟', free_wifi: '📶', chicken_cheese_paratha: '🫓', kahwa: '🍵',
    influencer: '🤳', anday_wala_burger: '🍔', malish_wala: '💆', ek_cut: '☕', tv_cricket: '📺', billboard: '🪧', lacha_paratha: '🥯',
    gas_cylinder: '🛢️', chef_slips: '🤕', pay_bills: '🧾', wrong_order: '🍳', broken_eggs: '🥚', baal_nikla: '🤢',
    chef_joins_rivals: '👨‍🍳', snatching: '💰', police_bhata: '👮', rats: '🐀', unauthorized: '🚫', phadda: '👊', hartaal: '🔒',
    child_protection: '🛡️', no_parking: '🅿️', kachra: '🗑️', disconnected: '✂️', waiter_resign: '📝', charsi: '🚬',
    bad_review: '⭐', food_poisoning: '☠️',
    bribe: '💵', choki_daar: '💂', generator_on: '⚙️', yahoudi_card: '🎩', new_staff: '🧑‍🍳',
    on_leave: '🪑', network_error: '📵', attacked: '🙏', load_shedding: '💡', milk_contamination: '🥛', lockdown: '🚧',
    staff_raise: '✊', road_construction: '🏗️', resignation: '📜', juma: '🕌',
  };
  const TAG_ICON = { electric: '⚡', government: '🏛', staff: '👥', recipe: '🫖', star: '★', kid: '🎒' };
  const TAG_NAME = { electric: 'Electricity', government: 'Government', staff: 'Staff', recipe: 'Recipe', star: 'Facility upgrade', kid: 'Children at Work' };
  const EFFECT_NAME = { network_error: 'Network error: ⚡ cards have no effect', staff_raise: 'Waiters cost 3×', road_construction: 'Max 2 customers each', resignation: 'No new recipe cards', juma: 'Juma: no fighting or stealing', milk_contamination: 'No milk recipes' };

  let CARDS = {};
  let ws, token = localStorage.getItem('cd_token'), myId = null, myName = localStorage.getItem('cd_name') || '';
  let room = null, game = null;
  let modal = null; // { kind, ... } client-side modal state
  let reconnectDelay = 500;

  // ------------------------------------------------------------ network
  function connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);
    ws.onopen = () => {
      reconnectDelay = 500;
      $('#conn').classList.remove('show');
      ws.send(JSON.stringify({ t: 'hello', token, name: myName }));
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === 'welcome') {
        token = m.token; myId = m.playerId; if (m.name) myName = m.name;
        localStorage.setItem('cd_token', token);
        render();
      } else if (m.t === 'room') {
        room = m.room; game = m.game;
        if (room) history.replaceState(null, '', `/room/${room.code}`);
        else if (location.pathname !== '/') history.replaceState(null, '', '/');
        syncModal();
        reveal.check(game);
        render();
        alerts.check(game);
      } else if (m.t === 'error') toast(m.msg);
    };
    ws.onclose = () => {
      $('#conn').textContent = 'Reconnecting…';
      $('#conn').classList.add('show');
      setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, 8000);
    };
  }
  function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); else toast('Not connected yet.'); }
  function act(action) {
    send({ t: 'action', actionId: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()), version: game.version, action });
  }
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
  }

  // ------------------------------------------------------------ cards
  function cardHTML(c, { size = '', extra = '', stamp = '', attrs = '' } = {}) {
    const d = CARDS[c.id]; if (!d) return '';
    const tags = (d.tags || []).map(t => `<span class="tag-i ${t}" title="${TAG_NAME[t]}" aria-label="${TAG_NAME[t]}"><span>${TAG_ICON[t]}</span></span>`).join('');
    const label = `${d.name} ${d.sub || ''}. ${d.type}. ${d.cost != null ? (d.payOnce ? 'Pay once ' : 'Required coins ') + d.cost + '. ' : ''}${d.text}`;
    const tagWrap = tags ? `<span class="tags">${tags}</span>` : '';
    if (d.type === 'attraction') {
      return `<button class="card bg-${d.color} ${size} ${extra}" ${attrs} aria-label="${esc(label)}">
        <span class="corner">✚</span><span class="kind">Attraction Card</span>
        <span class="art">${ART[d.id] || ''}${tagWrap}</span>
        <span class="cost">${d.payOnce ? '(Pay Once) Coins' : 'Required Coins'}: ${String(d.cost).padStart(2, '0')}</span>
        <span class="title ${d.name.length > 10 ? 'long' : ''}">${esc(d.name)}</span><span class="sub">${esc(d.sub)}</span>
        <span class="text ${d.text.length > 90 ? 'wordy' : ''}">${esc(d.text)}</span>${stamp ? `<span class="stamp">${esc(stamp)}</span>` : ''}</button>`;
    }
    const bg = d.type === 'event' ? 'event' : d.type === 'counter' ? 'counter' : (d.color === 'blue' ? 'action' : d.color);
    const kind = d.type === 'event' ? 'Event Occured' : d.type === 'counter' ? 'Counter Event' : 'Action Card';
    const corner = d.type === 'action' ? '✖' : d.type === 'counter' ? '🛡' : 'E';
    return `<button class="card top-title bg-${bg} ${size} ${extra}" ${attrs} aria-label="${esc(label)}">
      <span class="corner">${corner}</span><span class="kind">${kind}</span>
      <span class="title ${d.name.length > 10 ? 'long' : ''}">${esc(d.name)}</span><span class="sub">${esc(d.sub)}</span>
      <span class="art">${ART[d.id] || ''}${tagWrap}</span>
      <span class="text ${d.text.length > 90 ? 'wordy' : ''}">${esc(d.text)}</span>${stamp ? `<span class="stamp">${esc(stamp)}</span>` : ''}</button>`;
  }

  // ------------------------------------------------------------ helpers
  const P = (id) => game.players.find(p => p.id === id);
  const nameOf = (id) => (P(id) || {}).name || '?';
  const isMyTurn = () => game && game.current === myId && !game.pending && game.status === 'playing';
  const me = () => P(myId);
  const alivePlayers = () => game.players.filter(p => !p.eliminated);
  const opponents = () => alivePlayers().filter(p => p.id !== myId);
  const hasTag = (c, t) => (CARDS[c.id].tags || []).includes(t);

  // ------------------------------------------------------------ animation
  // The table is re-rendered from each server view, so animations come from
  // comparing the previous view (and where things were on screen) with the new one.
  const anim = (() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let prev = null; // { version, current, round, pool, initialPool, players: { pid: {coins, customers, waiters, handCount} } }
    const EASE = 'cubic-bezier(.2,.8,.25,1)';
    const BOUNCE = 'cubic-bezier(.3,1.5,.5,1)';

    function snapshot(g) {
      const players = {};
      for (const p of g.players) players[p.id] = { coins: p.coins, customers: p.customers, waiters: p.waiters, handCount: p.handCount };
      return { version: g.version, current: g.current, round: g.round, pool: g.pool, initialPool: g.initialPool, status: g.status, players };
    }
    function capture(app) {
      if (!app.querySelector('.game')) return null;
      const rects = new Map();
      app.querySelectorAll('[data-uid]').forEach(el => rects.set(el.dataset.uid, el.getBoundingClientRect()));
      const ev = app.querySelector('[data-ev]');
      const newest = app.querySelector('.log li');
      const log = app.querySelector('.log');
      return { rects, ev: ev ? ev.dataset.ev : null, newest: newest ? newest.textContent : null, logScroll: log ? log.scrollTop : 0, scrollY };
    }
    const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

    function flipFrom(el, from, opts = {}) {
      const to = el.getBoundingClientRect();
      const dx = from.left - to.left, dy = from.top - to.top;
      const sx = from.width / to.width, sy = from.height / to.height;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(sx - 1) < .02) return;
      el.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})${opts.rot ? ` rotate(${opts.rot}deg)` : ''}`, transformOrigin: 'top left', zIndex: 20 },
        { transform: 'none', transformOrigin: 'top left', zIndex: 20 },
      ], { duration: opts.duration || 420, easing: EASE, delay: opts.delay || 0, fill: 'backwards' });
    }
    function drawIn(el, deckRect, delay) {
      // card flies from the deck, face down, then flips face up as it lands
      const to = el.getBoundingClientRect();
      const dx = deckRect.left - to.left, dy = deckRect.top - to.top;
      const s = deckRect.width / to.width;
      el.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotateY(180deg)`, filter: 'brightness(.4)', zIndex: 20 },
        { transform: `translate(${dx * .35}px, ${dy * .35 - 40}px) scale(${(s + 1) / 2}) rotateY(90deg)`, filter: 'brightness(.6)', offset: .55, zIndex: 20 },
        { transform: 'none', filter: 'none', zIndex: 20 },
      ], { duration: 650, easing: EASE, delay, fill: 'backwards' });
      el.classList.add('just-drawn');
      setTimeout(() => el.classList.remove('just-drawn'), 1800 + delay);
    }
    function pop(el, delay = 0) {
      el.animate([
        { transform: 'scale(.3) rotate(-8deg)', opacity: 0 },
        { transform: 'scale(1.12) rotate(2deg)', opacity: 1, offset: .6 },
        { transform: 'none', opacity: 1 },
      ], { duration: 480, easing: BOUNCE, delay, fill: 'backwards' });
    }
    function ghostFly(fromRect, toRect, delay, cls = 'ghost-back') {
      const g = document.createElement('div');
      g.className = cls;
      g.style.left = fromRect.left + 'px'; g.style.top = fromRect.top + 'px';
      g.style.width = fromRect.width + 'px'; g.style.height = fromRect.height + 'px';
      document.body.appendChild(g);
      const a = center(fromRect), b = center(toRect);
      const s = Math.max(.18, Math.min(1, toRect.height / fromRect.height));
      const k = g.animate([
        { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 0 },
        { opacity: 1, offset: .15 },
        { transform: `translate(${(b.x - a.x) / 2}px, ${(b.y - a.y) / 2 - 60}px) scale(${(1 + s) / 2}) rotate(-10deg)`, opacity: 1, offset: .55 },
        { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(${s}) rotate(0)`, opacity: 0 },
      ], { duration: 700, easing: EASE, delay, fill: 'both' });
      k.onfinish = () => g.remove();
    }
    function floatText(el, text, good) {
      const r = el.getBoundingClientRect();
      const f = document.createElement('div');
      f.className = 'floater ' + (good ? 'up' : 'down');
      f.textContent = text;
      f.style.left = (r.left + r.width / 2) + 'px'; f.style.top = (r.top + scrollY) + 'px';
      document.body.appendChild(f);
      f.animate([
        { transform: 'translate(-50%, 0) scale(.6)', opacity: 0 },
        { transform: 'translate(-50%, -14px) scale(1.15)', opacity: 1, offset: .2 },
        { transform: 'translate(-50%, -44px) scale(1)', opacity: 0 },
      ], { duration: 1300, easing: 'ease-out', fill: 'both' }).onfinish = () => f.remove();
      el.animate([
        { transform: 'scale(1)', color: '#fff' },
        { transform: 'scale(1.5)', color: good ? '#8ff0a4' : '#ff8a80', offset: .3 },
        { transform: 'scale(1)', color: '#fff' },
      ], { duration: 700, easing: 'ease-out' });
    }
    function banner(title, sub) {
      const wait = reveal.remaining();
      if (wait) return setTimeout(() => banner(title, sub), wait);
      const b = document.createElement('div');
      b.className = 'banner';
      b.innerHTML = `<div>${esc(title)}</div>${sub ? `<small>${esc(sub)}</small>` : ''}`;
      document.body.appendChild(b);
      b.animate([
        { transform: 'translate(-50%, -50%) scale(.4) rotate(-6deg)', opacity: 0 },
        { transform: 'translate(-50%, -50%) scale(1.08) rotate(-2deg)', opacity: 1, offset: .18 },
        { transform: 'translate(-50%, -50%) scale(1) rotate(-2deg)', opacity: 1, offset: .75 },
        { transform: 'translate(-50%, -60%) scale(.95) rotate(-2deg)', opacity: 0 },
      ], { duration: 1600, easing: EASE, fill: 'both' }).onfinish = () => b.remove();
    }

    function play(app, before) {
      const now = snapshot(game);
      const old = prev;
      prev = now;
      if (before) { // keep the log and page where the reader left them
        const log = app.querySelector('.log'); if (log) log.scrollTop = before.logScroll;
      }
      if (!before || !old || reduced.matches || now.version <= old.version || now.version - old.version > 20) return;

      const deck = app.querySelector('[data-pile="deck"] .back');
      const deckRect = deck ? deck.getBoundingClientRect() : null;
      const panel = (pid) => app.querySelector(`[data-pid="${pid}"]`);

      // cards: moved ones slide from where they were; new ones arrive
      let drawn = 0;
      app.querySelectorAll('[data-uid]').forEach(el => {
        const uid = el.dataset.uid;
        const from = before.rects.get(uid);
        const inHand = !!el.closest('.hand');
        if (from) return flipFrom(el, from, { rot: inHand ? 0 : -6 });
        if (inHand && deckRect) return drawIn(el, deckRect, 120 * drawn++);
        if (el.closest('[data-pile="discard"]')) {
          const src = panel(old.current);
          if (src && old.current !== myId) return flipFrom(el, src.getBoundingClientRect(), { rot: 20, duration: 520 });
        }
        pop(el);
      });

      // other players drawing: face-down cards fly from the deck to them
      for (const p of game.players) {
        if (p.id === myId || !old.players[p.id] || !deckRect) continue;
        const n = Math.min(5, p.handCount - old.players[p.id].handCount);
        const target = panel(p.id) && panel(p.id).querySelector('[data-handcount]');
        if (n > 0 && target) for (let i = 0; i < n; i++) ghostFly(deckRect, target.getBoundingClientRect(), i * 110);
      }

      // coins, customers and waiters going up or down
      for (const p of game.players) {
        const o = old.players[p.id]; if (!o) continue;
        const box = panel(p.id); if (!box) continue;
        for (const k of ['coins', 'customers', 'waiters']) {
          const d = p[k] - o[k];
          const el = box.querySelector(`[data-stat="${k}"]`);
          if (d && el) floatText(el, (d > 0 ? '+' : '') + d + (k === 'coins' ? ' 🪙' : k === 'customers' ? ' 👥' : ' 🧑‍🍳'), d > 0);
        }
      }

      // customer pool drains
      if (game.pool !== old.pool) {
        const bar = app.querySelector('.pool-meter i');
        if (bar) bar.animate([{ width: Math.round(100 * old.pool / old.initialPool) + '%' }, { width: bar.style.width }], { duration: 700, easing: EASE });
      }

      // a new event is turned over
      const ev = app.querySelector('[data-ev]');
      if (ev && ev.dataset.ev !== before.ev) {
        ev.animate([
          { transform: 'perspective(600px) rotateY(180deg) scale(1.6)', filter: 'brightness(.3)', zIndex: 20 },
          { transform: 'perspective(600px) rotateY(90deg) scale(1.8)', filter: 'brightness(.5)', offset: .45, zIndex: 20 },
          { transform: 'perspective(600px) rotateY(0) scale(1.15)', filter: 'none', offset: .8, zIndex: 20 },
          { transform: 'none', zIndex: 20 },
        ], { duration: 950, easing: EASE });
        ev.classList.add('just-drawn');
        setTimeout(() => ev.classList.remove('just-drawn'), 2200);
      }

      // new lines in the log
      const items = [...app.querySelectorAll('.log li')];
      let fresh = 0;
      for (const li of items) { if (li.textContent === before.newest || fresh >= 8) break; fresh++; }
      if (before.newest) items.slice(0, fresh).forEach((li, i) => {
        li.classList.add('fresh');
        li.animate([{ transform: 'translateX(24px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 350, delay: (fresh - 1 - i) * 70, easing: EASE, fill: 'backwards' });
      });

      // round and turn announcements
      if (game.status === 'playing') {
        const newRound = game.round !== old.round;
        const myTurn = game.current === myId && old.current !== myId;
        if (myTurn) banner('Your turn!', newRound ? `Round ${game.round}` : '');
        else if (newRound) banner(`Round ${game.round}`, `${nameOf(game.current)} goes first`);
      } else if (game.status === 'finished' && old.status !== 'finished') banner('Game over!', '');
    }
    return { capture, play, reset: () => { prev = null; } };
  })();

  // ------------------------------------------------------------ sound alerts
  // Synthesised with Web Audio, so there are no sound files to load. A sound
  // plays once each time a new decision lands on this player.
  const alerts = (() => {
    let ctx = null, lastKey = null, flashTimer = null;
    let muted = localStorage.getItem('cd_muted') === '1';
    const baseTitle = document.title;
    function audio() {
      if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    // browsers only allow sound after the person has interacted with the page
    ['pointerdown', 'keydown'].forEach(e => addEventListener(e, () => audio(), { once: true, capture: true }));

    function notes(seq, type = 'triangle') {
      const a = audio(); if (!a || muted) return;
      let t = a.currentTime + 0.02;
      for (const [freq, len, vol = 0.22] of seq) {
        const o = a.createOscillator(), g = a.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + len);
        o.connect(g).connect(a.destination);
        o.start(t); o.stop(t + len + 0.05);
        t += len * 0.6;
      }
    }
    const SOUNDS = {
      turn: () => notes([[659, .25], [880, .4]]),                       // your turn: bright two-note chime
      urgent: () => notes([[880, .16], [880, .16], [1175, .35]], 'square'), // counter, choice, fight: three quick beeps
      bell: () => notes([[523, .3], [659, .3], [784, .6]]),             // game over
    };
    const tick = (n) => n ? notes([[440, .12, .18]], 'square') : notes([[880, .35, .2], [1320, .5, .16]]);

    function need(g) {
      if (!g || !myId) return null;
      if (g.status === 'finished') return { key: 'end', sound: 'bell', label: 'Game over' };
      if (g.status !== 'playing') return null;
      const pd = g.pending;
      if (pd) {
        if (pd.type === 'upkeep' && pd.playerId === myId) return { key: `turn:${g.round}`, sound: 'turn', label: 'Your turn' };
        if (pd.type === 'counter' && pd.mine) return { key: `counter:${g.round}:${g.currentEvent && g.currentEvent.uid}`, sound: 'urgent', label: 'Counter the event?' };
        if (pd.type === 'choice' && pd.playerId === myId) return { key: `choice:${g.version}`, sound: 'urgent', label: 'Your choice' };
        if (pd.type === 'phadda' && pd.turnOf === myId) return { key: `phadda:${pd.a}:${pd.b}:${pd.rounds}`, sound: 'urgent', label: 'Phadda!' };
        return null;
      }
      if (g.current === myId) return { key: `turn:${g.round}`, sound: 'turn', label: 'Your turn' };
      return null;
    }
    function flashTitle(label) {
      clearInterval(flashTimer);
      if (!document.hidden) return;
      let on = false;
      flashTimer = setInterval(() => { on = !on; document.title = on ? `🔔 ${label}!` : baseTitle; }, 1000);
    }
    addEventListener('visibilitychange', () => { if (!document.hidden) { clearInterval(flashTimer); document.title = baseTitle; } });

    function check(g) {
      const n = need(g);
      const key = n ? n.key : null;
      // a choice gets a fresh version-based key on every update, so only alert when moving into it
      const same = key === lastKey || (n && lastKey && key.startsWith('choice:') && lastKey.startsWith('choice:'));
      if (n && !same) { SOUNDS[n.sound](); flashTitle(n.label); }
      if (!n) { clearInterval(flashTimer); document.title = baseTitle; }
      lastKey = key;
    }
    return {
      check,
      tick,
      get muted() { return muted; },
      toggle() { muted = !muted; localStorage.setItem('cd_muted', muted ? '1' : '0'); if (!muted) SOUNDS.turn(); },
    };
  })();

  // ------------------------------------------------------------ event reveal
  // A newly revealed global Event gets a 3-2-1 countdown, then the card is
  // shown over the table for 2 seconds. Click anywhere to skip.
  const reveal = (() => {
    let seen = undefined, timers = [], el = null, endsAt = 0;
    const STEP = 700, SHOW = 2000;
    function clear() { timers.forEach(clearTimeout); timers = []; endsAt = 0; if (el) { el.remove(); el = null; } }
    function show(card) {
      clear();
      endsAt = Date.now() + 3 * STEP + SHOW + 300;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el = document.createElement('div');
      el.className = 'reveal';
      el.setAttribute('role', 'alert');
      el.innerHTML = `<div class="reveal-label">Global event</div><div class="reveal-stage"></div><div class="reveal-skip">Click to skip</div>`;
      el.onclick = clear;
      document.body.appendChild(el);
      const stage = el.querySelector('.reveal-stage');
      [3, 2, 1].forEach((n, i) => timers.push(setTimeout(() => {
        stage.innerHTML = `<div class="reveal-num">${n}</div>`;
        alerts.tick(n);
        if (!reduced) stage.firstChild.animate([
          { transform: 'scale(1.9)', opacity: .3 }, { transform: 'scale(1)', opacity: 1, offset: .25 },
          { transform: 'scale(1)', opacity: 1, offset: .8 }, { transform: 'scale(.85)', opacity: 0 },
        ], { duration: STEP, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'both' });
      }, i * STEP)));
      timers.push(setTimeout(() => {
        const d = CARDS[card.id];
        stage.innerHTML = `${cardHTML(card, { size: 'lg', extra: 'reveal-card', attrs: 'tabindex="-1"' })}<p class="reveal-text">${esc(d.name)}${d.sub ? ' — ' + esc(d.sub) : ''}</p>`;
        alerts.tick(0);
        if (!reduced) stage.querySelector('.card').animate([
          { transform: 'perspective(800px) rotateY(180deg) scale(.6)', filter: 'brightness(.3)' },
          { transform: 'perspective(800px) rotateY(90deg) scale(.9)', filter: 'brightness(.5)', offset: .4 },
          { transform: 'perspective(800px) rotateY(0) scale(1.06)', filter: 'none', offset: .75 },
          { transform: 'none' },
        ], { duration: 650, easing: 'cubic-bezier(.2,.8,.25,1)' });
      }, 3 * STEP));
      timers.push(setTimeout(() => {
        if (!el) return;
        const e = el;
        if (reduced) return clear();
        e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }).onfinish = () => { if (el === e) clear(); };
      }, 3 * STEP + SHOW));
    }
    function check(g) {
      if (!g) { seen = undefined; return; }
      // an event that nobody can counter resolves at once and is only visible as lastEvent
      const ev = g.currentEvent || g.lastEvent;
      const uid = ev ? ev.uid : null;
      // first view after joining or reloading: don't replay an old event
      if (seen === undefined) { seen = uid; return; }
      if (uid && uid !== seen) show(ev);
      seen = uid;
    }
    return { check, remaining: () => Math.max(0, endsAt - Date.now()) };
  })();

  // ------------------------------------------------------------ render
  function render() {
    const app = $('#app');
    if (!myId) { app.innerHTML = '<p style="text-align:center;margin-top:20vh">Connecting to the dhaba…</p>'; return; }
    if (!room) return renderLanding(app);
    if (!game) return renderLobby(app);
    renderGame(app);
    renderModal();
  }

  function renderLanding(app) {
    const codeFromUrl = (location.pathname.match(/^\/room\/([A-Z0-9]+)/i) || [])[1] || '';
    const fan = ['kahwa', 'tv_cricket', 'phadda', 'load_shedding'];
    app.innerHTML = `
      <section class="landing">
        <div>
          <h1>Chai<br>Dhaba</h1>
          <p class="tag">Run the busiest roadside dhaba on the highway. Win customers, survive load shedding, and sabotage your rivals.</p>
          <div class="fan" aria-hidden="true">${fan.map((id, i) => cardHTML({ id }, { attrs: `tabindex="-1" style="transform: translateX(${i * 92}px) rotate(${(i - 1.5) * 7}deg)"` })).join('')}</div>
        </div>
        <form class="panel" id="land-form">
          <div class="field"><label for="name">Your name</label>
            <input id="name" maxlength="20" autocomplete="nickname" value="${esc(myName)}" placeholder="e.g. Gul Khan" required></div>
          <button class="primary" type="button" id="create">Create a private room</button>
          <p class="or">or join friends</p>
          <div class="field"><label for="code">Room code</label>
            <div class="row"><input id="code" maxlength="6" value="${esc(codeFromUrl)}" placeholder="6-letter code" style="text-transform:uppercase;flex:1">
            <button type="submit" id="join">Join room</button></div></div>
          <p class="hint">3 to 5 players. No account needed.</p>
        </form>
      </section>`;
    const setName = () => {
      const n = $('#name').value.trim();
      if (n.length < 2) { toast('Enter a name of at least 2 characters.'); return false; }
      myName = n; localStorage.setItem('cd_name', n);
      send({ t: 'setName', name: n });
      return true;
    };
    $('#create').onclick = () => { if (setName()) send({ t: 'create' }); };
    $('#land-form').onsubmit = (e) => {
      e.preventDefault();
      const code = $('#code').value.trim().toUpperCase();
      if (!code) return toast('Enter the room code your friend shared.');
      if (setName()) send({ t: 'join', code });
    };
  }

  function renderLobby(app) {
    const host = room.hostId === myId;
    const n = room.players.length;
    const link = `${location.origin}/room/${room.code}`;
    const seats = room.players.map(p => `<li><span class="dot ${p.connected ? 'on' : ''}" title="${p.connected ? 'Online' : 'Offline'}"></span>
        <strong>${esc(p.name)}</strong>${p.id === room.hostId ? '<span class="badge">Host</span>' : ''}${p.id === myId ? ' <span class="small">(you)</span>' : ''}
        ${host && p.id !== myId ? `<button class="danger" style="margin-left:auto" data-kick="${p.id}">Remove</button>` : ''}</li>`).join('')
      + Array.from({ length: 5 - n }, (_, i) => `<li class="empty">Empty seat${i + n < 3 ? ' (needed to start)' : ''}</li>`).join('');
    app.innerHTML = `
      <section class="lobby panel">
        <h2>Room code</h2>
        <div class="row"><span class="code">${room.code}</span><button id="copy">Copy invite link</button></div>
        <p class="hint">${esc(link)}</p>
        <ul class="seats">${seats}</ul>
        <div class="row">
          ${host ? `<button class="primary" id="start" ${n < 3 ? 'disabled' : ''}>Start the game</button>` : '<span class="hint">Waiting for the host to start…</span>'}
          <button id="leave">Leave room</button>
          ${n < 3 ? `<span class="hint">${3 - n} more player${3 - n === 1 ? '' : 's'} needed.</span>` : ''}
        </div>
      </section>`;
    $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(link); toast('Invite link copied.'); } catch { toast(link); } };
    $('#leave').onclick = () => { send({ t: 'leave' }); history.replaceState(null, '', '/'); };
    if (host) $('#start').onclick = () => send({ t: 'start' });
    app.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => send({ t: 'kick', playerId: b.dataset.kick }));
  }

  function statsHTML(p) {
    const cap = p.capacity === p.totalCapacity ? `${p.capacity}` : `${p.capacity} now, ${p.totalCapacity} later`;
    return `<span>👥 <b data-stat="customers">${p.customers}</b> customers</span><span>🪙 <b data-stat="coins">${p.coins}</b> coins</span>
      <span>🧑‍🍳 <b data-stat="waiters">${p.waiters}</b> waiter${p.waiters === 1 ? '' : 's'} (seats ${cap})${p.waitersOnLeave ? `, ${p.waitersOnLeave} on leave` : ''}</span>`;
  }
  function statusChips(p) {
    const chips = [];
    if (p.skipTurns) chips.push('Loses next turn');
    if (p.noCustomersUntil >= game.round) chips.push('No Parking');
    if (p.eggBanUntil >= game.round) chips.push('No egg recipes');
    if (p.resetUsed) chips.push('Reset used');
    return chips.map(c => `<span class="effect">${c}</span>`).join(' ');
  }

  function renderGame(app) {
    const before = anim.capture(app);
    const phases = [['pay', 'Upkeep, then customers'], ['draw', 'Draw'], ['play', 'Play a card'], ['hire', 'Hire waiters']];
    const effects = Object.entries(game.effects).map(([k, e]) => `<span class="effect" title="${e.exempt.length ? 'Countered by ' + e.exempt.map(nameOf).join(', ') : ''}">${EFFECT_NAME[k] || k}</span>`).join('');
    const poolPct = Math.round(100 * game.pool / game.initialPool);
    const mine = me();
    const opps = game.players.filter(p => p.id !== myId);
    app.innerHTML = `
      <div class="game">
        <header class="topbar">
          <h1>Chai Dhaba</h1>
          <span>Round <b>${game.round}</b></span>
          <div class="phases" aria-label="Turn phases">${phases.map(([k, l]) => `<span class="${game.phase === k ? 'on' : ''}">${l}</span>`).join('')}</div>
          <div class="effects">${game.finalRound ? '<span class="effect final">Final round</span>' : ''}${effects}</div>
          ${game.status === 'playing' ? `<span class="bar-actions">${room.hostId === myId ? '<button class="bar-btn danger" data-do="askEnd">End game</button>' : ''}<button class="bar-btn" data-do="askLeave">Leave game</button></span>` : ''}
          <button class="sound-btn" data-do="mute" aria-pressed="${!alerts.muted}" title="${alerts.muted ? 'Sound alerts are off' : 'Sound alerts are on'}">${alerts.muted ? '🔇 Sound off' : '🔔 Sound on'}</button>
          <div class="pool" data-pool title="Customers left in the central pool"><span>Customer pool <b>${game.pool}</b>/${game.initialPool}</span><span class="pool-meter"><i style="width:${poolPct}%"></i></span></div>
        </header>
        <section class="opps" aria-label="Other players">${opps.map(p => oppHTML(p)).join('')}</section>
        <section class="center">
          <div class="pile" data-pile="deck"><div class="back mixed">Mixed deck</div>${game.deckCount} cards</div>
          <div class="pile" data-pile="discard">${game.topDiscard ? cardHTML(game.topDiscard, { size: 'sm', attrs: `data-uid="${game.topDiscard.uid}" data-view="discard"` }) : '<div class="back empty">Discard</div>'}<div>Discard (${game.discardCount})</div></div>
          <div class="pile" data-pile="event">${(game.currentEvent || game.lastEvent) ? cardHTML(game.currentEvent || game.lastEvent, { size: 'sm', attrs: `data-ev="${(game.currentEvent || game.lastEvent).uid}" data-view="event"` }) : '<div class="back event">Event deck</div>'}<div>${game.currentEvent ? 'Event now' : game.lastEvent ? 'Last event' : 'Events'} · ${game.eventDeckCount} left</div></div>
          <div class="prompt">${promptHTML()}</div>
        </section>
        <aside class="log" aria-label="Game log"><h2>What happened</h2><ol>${[...game.log].reverse().map(l => `<li><span class="r">R${l.r}</span>${esc(l.msg)}</li>`).join('')}</ol></aside>
        ${mine ? `<section class="mine ${game.current === myId ? 'turn' : ''}" data-pid="${myId}" aria-label="Your dhaba">
          <div class="mine-head"><h2>${esc(mine.name)}${mine.eliminated ? ' (bankrupt)' : ''}</h2><div class="stats">${statsHTML(mine)}</div>${statusChips(mine)}</div>
          <div class="zone-label">Your active attractions</div>
          <div class="actives">${mine.active.length ? mine.active.map(a => cardHTML(a, { size: 'sm', attrs: `data-uid="${a.uid}" data-view="${myId}|${a.uid}"`, stamp: activeStamp(a) })).join('') : '<span class="small" style="color:#cfe0db">None yet. Play an Attraction card to bring in customers.</span>'}</div>
          <div class="zone-label">Your hand (${game.me.hand.length})</div>
          <div class="hand">${game.me.hand.map(c => cardHTML(c, { extra: playable(c) ? '' : 'dim', attrs: `data-uid="${c.uid}"` })).join('')}</div>
        </section>` : ''}
      </div>
      ${game.status === 'finished' ? '' : ''}`;
    app.querySelectorAll('.hand .card').forEach(b => b.onclick = () => openCard(b.dataset.uid));
    app.querySelectorAll('[data-view]').forEach(b => b.onclick = () => viewCard(b.dataset.view));
    bindPrompt();
    anim.play(app, before);
  }
  function activeStamp(a) {
    const d = CARDS[a.id];
    if (a.playedRound === game.round) return 'Customers next turn';
    if (d.payOnce) return 'Paid';
    return `Upkeep ${a.upkeep}${a.chefRival ? ' (×2)' : ''}`;
  }
  function oppHTML(p) {
    const conn = room.players.find(x => x.id === p.id);
    return `<article class="pp ${game.current === p.id ? 'turn' : ''} ${p.eliminated ? 'out' : ''}" data-pid="${p.id}">
      <div class="pp-head"><span class="dot ${conn && conn.connected ? 'on' : ''}"></span>${esc(p.name)}${p.left ? ' (left)' : p.eliminated ? ' (bankrupt)' : ''}<span class="small" data-handcount style="margin-left:auto;color:#cfe0db">🂠 ${p.handCount}</span></div>
      <div class="stats">${statsHTML(p)}</div>
      <div class="minis">${p.active.map(a => `<button class="mini bg-${CARDS[a.id].color}" data-uid="${a.uid}" data-view="${p.id}|${a.uid}" style="background:var(--bg)" aria-label="View ${esc(CARDS[a.id].name)}">${ART[a.id] || ''} ${esc(CARDS[a.id].name)}</button>`).join('')}</div>
      <div style="margin-top:6px">${statusChips(p)}</div></article>`;
  }

  function playable(c) {
    if (!isMyTurn() || game.phase !== 'play') return false;
    const d = CARDS[c.id];
    if (d.type === 'counter') return false;
    if (d.type === 'attraction') return me().coins >= d.cost;
    return true;
  }

  function promptHTML() {
    if (game.status === 'finished') return resultsHTML();
    const pd = game.pending;
    const cur = nameOf(game.current);
    if (pd) {
      if (pd.type === 'upkeep') return pd.playerId === myId
        ? `<h2>Pay your upkeep</h2><p>Keep your attractions running or let them go.</p><button class="primary" data-do="upkeep">Choose upkeep</button>`
        : `<h2>${esc(cur)} is paying upkeep</h2>`;
      if (pd.type === 'counter') {
        const ev = CARDS[game.currentEvent.id];
        return pd.mine ? `<h2>${esc(ev.name)} ${esc(ev.sub)}!</h2><p>${esc(ev.text)}</p><p>You hold a Counter Event card that can block this.</p><button class="primary" data-do="counter">Respond</button>`
          : `<h2>${esc(ev.name)} ${esc(ev.sub)}</h2><p>${esc(ev.text)}</p><p>Waiting for ${pd.waiting.map(nameOf).map(esc).join(', ')} to decide whether to counter.</p>`;
      }
      if (pd.type === 'choice') return pd.playerId === myId
        ? `<h2>You have a choice to make</h2><button class="primary" data-do="choice">Decide</button>`
        : `<h2>Waiting for ${esc(nameOf(pd.playerId))}</h2><p>They are choosing how to respond.</p>`;
      if (pd.type === 'phadda') return pd.turnOf === myId
        ? `<h2>You're in a fight!</h2><button class="primary" data-do="phadda">Fight or settle</button>`
        : `<h2>Phadda! ${esc(nameOf(pd.a))} vs ${esc(nameOf(pd.b))}</h2><p>Waiting for ${esc(nameOf(pd.turnOf))}.</p>`;
    }
    if (me() && me().eliminated) return `<h2>You went bankrupt</h2><p>You can keep watching the game.</p>`;
    if (game.current !== myId) return `<h2>${esc(cur)}'s turn</h2><p>Watch the log to see what they do.</p>`;
    if (game.phase === 'play') return `<h2>Play a card</h2><p>Tap a card in your hand to play it. You may play one card.</p>
      <div class="row"><button data-do="pass">Play no card</button>
      <button data-do="reset" ${me().resetUsed ? 'disabled' : ''} title="Once per game">Reset hand${me().resetUsed ? ' (used)' : ''}</button></div>`;
    if (game.phase === 'hire') {
      const cost = game.me.hireCost;
      const canHire = cost != null && game.waiterSupply > 0 && me().coins >= cost;
      return `<h2>Hire waiters</h2><p>Each waiter seats 5 more customers from next round. ${game.waiterSupply} left in the supply.</p>
        <div class="row"><button data-do="hire" ${canHire ? '' : 'disabled'}>${cost == null ? 'Max waiters hired' : `Hire waiter for ${cost} coins`}</button>
        <button class="primary" data-do="end">End turn</button></div>`;
    }
    return `<h2>…</h2>`;
  }
  function resultsHTML() {
    const r = game.result;
    return `<div class="results"><h2>${r.winners.length ? (r.winners.includes(myId) ? 'You win! 🏆' : `${esc(r.winners.map(nameOf).join(' & '))} wins! 🏆`) : 'Game over'}</h2>
      <p>${esc(r.reason)}${r.tiebreak ? ' ' + esc(r.tiebreak) : ''}</p>
      <table><tr><th>Dhaba</th><th>Customers</th><th>Coins</th></tr>
      ${r.standings.map(s => `<tr class="${r.winners.includes(s.id) ? 'win' : ''}"><td>${esc(s.name)}${s.left ? ' (left)' : s.eliminated ? ' (bankrupt)' : ''}</td><td>${s.customers}</td><td>${s.coins}</td></tr>`).join('')}</table>
      ${room.hostId === myId ? '<button class="primary" data-do="again">Back to lobby</button>' : ''}
      <button data-do="home">New room</button></div>`;
  }
  function bindPrompt() {
    document.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
      const d = b.dataset.do;
      if (d === 'mute') { alerts.toggle(); return render(); }
      if (d === 'askLeave') return openModal({ kind: 'leave' });
      if (d === 'askEnd') return openModal({ kind: 'endGame' });
      if (d === 'pass') act({ type: 'pass' });
      if (d === 'reset') openModal({ kind: 'reset' });
      if (d === 'hire') act({ type: 'hire' });
      if (d === 'end') act({ type: 'endTurn' });
      if (d === 'upkeep') openModal({ kind: 'upkeep', choices: {} });
      if (d === 'counter') openModal({ kind: 'counter' });
      if (d === 'choice') openModal({ kind: 'choice' });
      if (d === 'phadda') openModal({ kind: 'phadda' });
      if (d === 'again') send({ t: 'newGame' });
      if (d === 'home') { send({ t: 'leave' }); history.replaceState(null, '', '/'); room = null; game = null; render(); }
    });
  }

  // ------------------------------------------------------------ modals
  function openModal(m) { modal = m; renderModal(); }
  function closeModal() { modal = null; $('#modal').hidden = true; }
  // Auto-open prompts that need my answer; close stale ones.
  function syncModal() {
    if (!game) { closeModal(); return; }
    const pd = game.pending;
    const need = pd && ((pd.type === 'upkeep' && pd.playerId === myId) ? 'upkeep'
      : (pd.type === 'counter' && pd.mine) ? 'counter'
      : (pd.type === 'choice' && pd.playerId === myId) ? 'choice'
      : (pd.type === 'phadda' && pd.turnOf === myId) ? 'phadda' : null);
    if (need) { if (!modal || modal.kind !== need) modal = { kind: need, choices: {} }; return; }
    if (modal && ['upkeep', 'counter', 'choice', 'phadda'].includes(modal.kind)) closeModal();
    if (modal && modal.kind === 'play' && (!isMyTurn() || game.phase !== 'play' || !game.me.hand.some(c => c.uid === modal.uid))) closeModal();
    if (modal && modal.kind === 'reset' && (!isMyTurn() || game.phase !== 'play')) closeModal();
    if (modal && ['leave', 'endGame'].includes(modal.kind) && game.status !== 'playing') closeModal();
  }

  function openCard(uid) {
    const c = game.me.hand.find(x => x.uid === uid);
    if (!c) return;
    openModal({ kind: 'play', uid, target: null, targets: [], cards: [], picks: {}, view: !playable(c) });
  }

  // Look at any face-up card on the table in full size.
  function viewCard(ref) {
    let card = null, owner = null;
    if (ref === 'discard') card = game.topDiscard;
    else if (ref === 'event') card = game.currentEvent || game.lastEvent;
    else {
      const [pid, uid] = ref.split('|');
      owner = P(pid);
      card = owner && owner.active.find(a => a.uid === uid);
    }
    if (card) openModal({ kind: 'view', card, owner: owner && owner.id, ref });
  }
  function modalView() {
    const c = modal.card, d = CARDS[c.id];
    const owner = modal.owner ? P(modal.owner) : null;
    const whose = owner ? (owner.id === myId ? 'Your' : `${esc(owner.name)}'s`) : '';
    const heading = owner ? `${whose} ${esc(d.name)}`
      : modal.ref === 'discard' ? 'Top of the discard pile'
      : game.currentEvent ? 'Event now' : 'Last event';
    let note = '';
    if (owner && d.type === 'attraction') {
      note = c.playedRound === game.round ? 'Played this round. Its customers arrive at the start of the owner\'s next turn.'
        : d.payOnce ? 'Paid once. No upkeep.'
        : `Upkeep: ${c.upkeep} coins at the start of each of the owner's turns${c.chefRival ? ' (doubled by Chef Joins Rivals)' : ''}.`;
    }
    return `<h2>${heading}</h2>
      <div class="view-card">${cardHTML(c, { size: 'lg', attrs: 'tabindex="-1"' })}</div>
      ${note ? `<p class="small view-note">${note}</p>` : ''}
      <div class="actions-row"><button class="primary" data-m="cancel">Close</button></div>`;
  }

  function renderModal() {
    const box = $('#modal-box');
    if (!modal || !game) { $('#modal').hidden = true; return; }
    $('#modal').hidden = false;
    const fn = { play: modalPlay, upkeep: modalUpkeep, counter: modalCounter, choice: modalChoice, phadda: modalPhadda, reset: modalReset, view: modalView, leave: modalLeave, endGame: modalEndGame }[modal.kind];
    box.innerHTML = fn();
    box.querySelectorAll('[data-m]').forEach(b => b.onclick = () => onModal(b.dataset.m, b.dataset.v, b));
    const first = box.querySelector('.primary:not(:disabled), button');
    if (first && !box.contains(document.activeElement)) first.focus();
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && ['play', 'reset', 'view', 'leave', 'endGame'].includes(modal.kind)) closeModal();
  });
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && modal && ['play', 'reset', 'view', 'leave', 'endGame'].includes(modal.kind)) closeModal(); });

  function modalLeave() {
    const out = me() && me().eliminated;
    return `<h2>Leave this game?</h2>
      <p>${out ? 'You are already out of this game. Leaving takes you back to the start screen.'
        : 'You will be out of the game for good. Your customers are discarded and your cards go to the discard pile. The others keep playing without you.'}</p>
      <div class="actions-row"><button data-m="cancel">Stay</button><button class="primary danger" data-m="doLeave">Leave game</button></div>`;
  }
  function modalEndGame() {
    return `<h2>End the game for everyone?</h2>
      <p>The game stops now and everyone sees the final results. The dhaba with the most customers wins, with coins breaking ties.</p>
      <div class="actions-row"><button data-m="cancel">Keep playing</button><button class="primary danger" data-m="doEnd">End game</button></div>`;
  }
  function modalReset() {
    return `<h2>Reset your hand?</h2><p>Discard your whole hand and draw 5 new cards. You can only do this once per game, and you can't play a card this turn.</p>
      <div class="actions-row"><button data-m="cancel">Keep my hand</button><button class="primary" data-m="doReset">Reset hand</button></div>`;
  }

  function playerBtn(p, sel, note = '') {
    return `<button class="choice ${sel ? 'sel' : ''}" data-m="pick" data-v="${p.id}"><span><strong>${esc(p.name)}</strong> <span class="small">${note}</span></span><span class="small">👥 ${p.customers} · 🪙 ${p.coins}</span></button>`;
  }
  function activeBtn(owner, a, sel, m = 'card') {
    const d = CARDS[a.id];
    return `<button class="choice ${sel ? 'sel' : ''}" data-m="${m}" data-v="${owner}|${a.uid}"><span>${ART[a.id] || ''} <strong>${esc(d.name)} ${esc(d.sub)}</strong></span><span class="small">${(d.tags || []).map(t => TAG_ICON[t]).join(' ')}</span></button>`;
  }

  function targetUI(d) {
    const opp = opponents();
    const t = modal.target ? P(modal.target) : null;
    const recipes = (p) => p.active.filter(a => hasTag(a, 'recipe'));
    switch (d.target) {
      case 'opponent': {
        let list = opp, note = () => '';
        if (d.id === 'wrong_order') { list = opp.filter(p => p.recipeGains > 0); note = (p) => `${p.recipeGains} from recipes recently`; }
        let html = `<p><strong>Choose an opponent</strong></p><div class="choices">${list.map(p => playerBtn(p, modal.target === p.id, note(p))).join('') || '<p class="small">No valid opponent.</p>'}</div>`;
        if (d.id === 'child_protection' && t) {
          const kids = t.active.filter(a => hasTag(a, 'kid'));
          if (kids.length > 1) html += `<p><strong>Which Children at Work card?</strong></p><div class="choices">${kids.map(a => activeBtn(t.id, a, modal.cards[0] === a.uid)).join('')}</div>`;
        }
        return html;
      }
      case 'opponentRecipe':
        return `<p><strong>Choose an opponent with an active recipe card</strong></p><div class="choices">${opp.filter(p => recipes(p).length).map(p => playerBtn(p, modal.target === p.id)).join('') || '<p class="small">Nobody has an active recipe card.</p>'}</div>`;
      case 'opponentRecipeCard':
      case 'opponentRecipeCards2': {
        const max = d.target === 'opponentRecipeCard' ? 1 : 2;
        let html = `<p><strong>Choose an opponent</strong></p><div class="choices">${opp.filter(p => recipes(p).length).map(p => playerBtn(p, modal.target === p.id)).join('') || '<p class="small">Nobody has an active recipe card.</p>'}</div>`;
        if (t) html += `<p><strong>Choose ${max === 1 ? 'a recipe card' : `up to ${Math.min(2, recipes(t).length)} recipe cards`} to dismiss</strong></p><div class="choices">${recipes(t).map(a => activeBtn(t.id, a, modal.cards.includes(a.uid))).join('')}</div>`;
        return html;
      }
      case 'twoPlayers':
        return `<p><strong>Choose two players to start a fight</strong> (you can pick yourself)</p><div class="choices">${alivePlayers().map(p => playerBtn(p, modal.targets.includes(p.id), p.id === myId ? '(you)' : '')).join('')}</div>`;
      case 'twoOpponentsCard': {
        let html = `<p><strong>Choose two opponents</strong>, then one active card of each</p><div class="choices">${opp.map(p => playerBtn(p, modal.targets.includes(p.id), p.active.length ? '' : 'no active cards')).join('')}</div>`;
        for (const id of modal.targets) {
          const p = P(id);
          if (p.active.length) html += `<p><strong>${esc(p.name)} loses:</strong></p><div class="choices">${p.active.map(a => activeBtn(id, a, modal.picks[id] === a.uid, 'pickcard')).join('')}</div>`;
        }
        return html;
      }
      case 'opponentWaiter':
        return `<p><strong>Choose an opponent</strong> whose last waiter serves fewer than 4 customers</p><div class="choices">${opp.filter(p => p.resignable).map(p => playerBtn(p, modal.target === p.id, `${p.waiters} waiter${p.waiters === 1 ? '' : 's'}`)).join('') || '<p class="small">No opponent qualifies.</p>'}</div>`;
    }
    return '';
  }

  function playReady(d) {
    if (d.type === 'attraction') return true;
    const t = modal.target ? P(modal.target) : null;
    switch (d.target) {
      case 'opponent':
        if (!t) return false;
        if (d.id === 'child_protection' && t.active.filter(a => hasTag(a, 'kid')).length > 1) return modal.cards.length === 1;
        return true;
      case 'opponentRecipe': case 'opponentWaiter': return !!t;
      case 'opponentRecipeCard': return !!t && modal.cards.length === 1;
      case 'opponentRecipeCards2': return !!t && modal.cards.length === Math.min(2, t.active.filter(a => hasTag(a, 'recipe')).length);
      case 'twoPlayers': return modal.targets.length === 2;
      case 'twoOpponentsCard': return modal.targets.length === 2 && modal.targets.every(id => !P(id).active.length || modal.picks[id]);
    }
    return false;
  }

  function modalPlay() {
    const c = game.me.hand.find(x => x.uid === modal.uid);
    const d = CARDS[c.id];
    let body = '';
    if (modal.view || !playable(c)) {
      const why = d.type === 'counter' ? 'Counter Event cards are played when a matching Event is revealed at the end of a round.'
        : !isMyTurn() ? 'You can play cards on your turn, in the Play phase.'
        : game.phase !== 'play' ? 'You have already played this turn.'
        : d.type === 'attraction' && me().coins < d.cost ? `You need ${d.cost} coins.` : '';
      body = `<p>${esc(why)}</p><div class="actions-row"><button data-m="cancel">Close</button></div>`;
    } else if (d.type === 'attraction') {
      body = `<p>Pay <strong>${d.cost} coins</strong>${d.payOnce ? ' once' : ' now and as upkeep at the start of each of your turns'}. Its customers arrive at the start of your next turn.</p>
        <p class="small">${d.stealEach ? 'Steals 1 customer from each player now.' : `You'll get up to ${d.customers} customer${d.customers === 1 ? '' : 's'} (you have ${me().capacity - me().customers} free seat${me().capacity - me().customers === 1 ? '' : 's'}).`}</p>
        <div class="actions-row"><button data-m="cancel">Cancel</button><button class="primary" data-m="play">Play ${esc(d.name)}</button></div>`;
    } else {
      body = `${targetUI(d)}<div class="actions-row"><button data-m="cancel">Cancel</button><button class="primary" data-m="play" ${playReady(d) ? '' : 'disabled'}>Play ${esc(d.name)}</button></div>`;
    }
    return `<div class="modal-grid">${cardHTML(c, { size: 'lg', attrs: 'tabindex="-1"' })}<div><h2>${esc(d.name)} ${esc(d.sub)}</h2>${body}</div></div>`;
  }

  function modalUpkeep() {
    const list = me().active.filter(a => !CARDS[a.id].payOnce);
    const total = list.reduce((s, a) => s + ((modal.choices[a.uid] || 'pay') === 'pay' ? a.upkeep : 0), 0);
    return `<h2>Pay upkeep</h2><p>Pay each attraction's coins to keep it and bring in its customers again, or discard it. Customers you already have stay. You have <strong>${me().coins} coins</strong>.</p>
      ${list.map(a => {
        const d = CARDS[a.id]; const ch = modal.choices[a.uid] || 'pay';
        const locked = a.chefRival && !a.paidDouble;
        return `<div class="upkeep-row">${cardHTML(a, { size: 'sm', attrs: 'tabindex="-1"' })}<div style="flex:1"><strong>${esc(d.name)} ${esc(d.sub)}</strong><br>
          <span class="small">Upkeep ${a.upkeep} coins${a.chefRival ? ' (doubled: chef joined rivals)' : ''} · up to ${d.customers} customers</span>${locked ? '<br><span class="small">Must pay the double upkeep before it can be discarded.</span>' : ''}</div>
          <span class="seg"><button class="${ch === 'pay' ? 'sel' : ''}" data-m="up" data-v="${a.uid}|pay">Pay</button><button class="${ch === 'discard' ? 'sel' : ''}" data-m="up" data-v="${a.uid}|discard" ${locked ? 'disabled' : ''}>Discard</button></span></div>`;
      }).join('')}
      <p>Total: <strong>${total} coins</strong>${total > me().coins ? ' — more than you have: cards you cannot pay for will be discarded.' : ''}</p>
      <div class="actions-row"><button class="primary" data-m="upkeepGo">Confirm upkeep</button></div>`;
  }

  function modalCounter() {
    const ev = game.currentEvent;
    const d = CARDS[ev.id];
    const counters = game.me.hand.filter(c => {
      const cd = CARDS[c.id];
      return cd.type === 'counter' && (cd.counters === d.id || (d.tags || []).includes(cd.counters));
    });
    return `<div class="modal-grid">${cardHTML(ev, { size: 'lg', attrs: 'tabindex="-1"' })}<div><h2>Event: ${esc(d.name)} ${esc(d.sub)}</h2>
      <p>${esc(d.text)}</p><p>Play a Counter Event to protect your dhaba. You'll draw 2 cards afterwards (up to 6).</p>
      <div class="hand">${counters.map(c => cardHTML(c, { size: 'sm', attrs: `data-m="counterPlay" data-v="${c.uid}"` })).join('')}</div>
      <div class="actions-row"><button data-m="counterSkip">Don't counter</button></div></div></div>`;
  }

  function modalChoice() {
    const pd = game.pending;
    const title = { load_shedding: 'Load shedding!', chef_slips: 'Your chef slipped in the kitchen', kachra: 'Kachra in front of your dhaba', pay_bills: 'Electricity bill due' }[pd.kind] || 'Choose';
    const from = pd.from ? `<p>${esc(nameOf(pd.from))} played this on you.</p>` : '';
    return `<h2>${title}</h2>${from}<p>You have <strong>${me().coins} coins</strong>.</p>
      <div class="choices">${pd.options.map(o => `<button class="choice" data-m="choose" data-v="${o.key}" ${o.cost && me().coins < o.cost ? 'disabled' : ''}>${esc(o.label)}</button>`).join('')}</div>`;
  }

  function modalPhadda() {
    const pd = game.pending;
    const other = nameOf(pd.a === myId ? pd.b : pd.a);
    return `<h2>Phadda! You vs ${esc(other)}</h2>
      <p>Keep fighting: you and ${esc(other)} each pay 2 coins (if you both continue). Or end it now by giving ${esc(other)} 2 random cards from your hand.</p>
      ${pd.rounds ? `<p class="small">The fight has gone ${pd.rounds} round${pd.rounds === 1 ? '' : 's'}.</p>` : ''}
      <div class="choices">
        <button class="choice" data-m="fight" data-v="continue" ${me().coins < 2 ? 'disabled' : ''}>Keep fighting (2 coins)</button>
        <button class="choice" data-m="fight" data-v="yield">End it: give 2 random cards</button></div>`;
  }

  function onModal(m, v, el) {
    if (m === 'cancel') return closeModal();
    if (m === 'doReset') { closeModal(); return act({ type: 'reset' }); }
    if (m === 'doLeave') { closeModal(); send({ t: 'leave' }); return; }
    if (m === 'doEnd') { closeModal(); send({ t: 'endGame' }); return; }
    if (m === 'up') { const [uid, ch] = v.split('|'); modal.choices[uid] = ch; return renderModal(); }
    if (m === 'upkeepGo') { act({ type: 'upkeep', choices: modal.choices }); return; }
    if (m === 'counterPlay') { act({ type: 'counter', uid: v }); return; }
    if (m === 'counterSkip') { act({ type: 'counter', uid: null }); return; }
    if (m === 'choose') { act({ type: 'choose', option: v }); return; }
    if (m === 'fight') { act({ type: 'phadda', option: v }); return; }
    if (!modal || modal.kind !== 'play') return;
    const c = game.me.hand.find(x => x.uid === modal.uid);
    const d = CARDS[c.id];
    if (m === 'pick') {
      if (d.target === 'twoPlayers' || d.target === 'twoOpponentsCard') {
        const i = modal.targets.indexOf(v);
        if (i >= 0) { modal.targets.splice(i, 1); delete modal.picks[v]; }
        else { if (modal.targets.length === 2) { const old = modal.targets.shift(); delete modal.picks[old]; } modal.targets.push(v); }
      } else { if (modal.target !== v) modal.cards = []; modal.target = v; }
      return renderModal();
    }
    if (m === 'card') {
      const uid = v.split('|')[1];
      const max = d.target === 'opponentRecipeCards2' ? 2 : 1;
      const i = modal.cards.indexOf(uid);
      if (i >= 0) modal.cards.splice(i, 1);
      else { if (modal.cards.length >= max) modal.cards.shift(); modal.cards.push(uid); }
      return renderModal();
    }
    if (m === 'pickcard') { const [owner, uid] = v.split('|'); modal.picks[owner] = uid; return renderModal(); }
    if (m === 'play') {
      const a = { type: 'play', uid: c.uid };
      if (modal.target) a.target = modal.target;
      if (modal.cards.length) a.cards = modal.cards;
      if (d.target === 'twoPlayers') a.targets = modal.targets;
      if (d.target === 'twoOpponentsCard') a.picks = modal.targets.map(id => ({ target: id, card: modal.picks[id] || null }));
      closeModal();
      act(a);
    }
    void el;
  }

  // ------------------------------------------------------------ boot
  fetch('/cards.json').then(r => r.json()).then(c => { CARDS = c; connect(); render(); });
})();

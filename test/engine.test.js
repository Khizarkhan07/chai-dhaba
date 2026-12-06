'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, act, viewFor, GameError, RULES, leaveGame, endByHost } = require('../server/engine');
const { MIXED_DECK, EVENT_DECK, CARDS } = require('../server/cards');

const P = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const noShuffle = () => 0; // deterministic: shuffle leaves order mostly fixed, first player = p0

function give(st, pid, id) {
  const inst = { uid: `t${Math.random().toString(36).slice(2)}`, id };
  st.players[pid].hand.push(inst);
  return inst;
}
function cur(st) { return st.order[(st.first + st.turnPos) % st.order.length]; }
function finishTurn(st) {
  const pid = cur(st);
  if (st.pending && st.pending.type === 'upkeep') act(st, pid, { type: 'upkeep', choices: {} });
  if (st.phase === 'play') act(st, pid, { type: 'pass' });
  act(st, pid, { type: 'endTurn' });
  declineCounters(st);
}
function declineCounters(st) {
  while (st.pending && st.pending.type === 'counter') {
    const w = st.pending.waiting.find(x => !st.pending.responded.includes(x));
    act(st, w, { type: 'counter', uid: null });
  }
}
function finishTurn_noDecline(st, pid) {
  if (st.phase === 'play') act(st, pid, { type: 'pass' });
  act(st, pid, { type: 'endTurn' });
}
function invariants(st) {
  let held = 0;
  for (const p of Object.values(st.players)) {
    assert.ok(p.coins >= 0, 'coins never negative');
    held += p.customers;
  }
  assert.ok(st.pool >= 0);
  assert.equal(held + st.pool + st.discardedCustomers, st.initialPool, 'customers reconcile');
}

test('card counts match the physical deck', () => {
  const types = MIXED_DECK.map(id => CARDS[id].type);
  assert.equal(types.filter(t => t === 'attraction').length, 28);
  assert.equal(types.filter(t => t === 'action').length, 24);
  assert.equal(types.filter(t => t === 'counter').length, 9);
  assert.equal(EVENT_DECK.length, 11);
});

test('player count limits', () => {
  assert.throws(() => createGame(P(2)), GameError);
  assert.throws(() => createGame(P(6)), GameError);
});

test('setup: pools, coins, hands, waiters', () => {
  for (const n of [3, 4, 5]) {
    const st = createGame(P(n), { rng: noShuffle });
    assert.equal(st.pool, n * 10);
    assert.equal(st.waiterSupply, 15 - n);
    for (const p of Object.values(st.players)) {
      assert.equal(p.coins, 20);
      assert.equal(p.waiters.length, 1);
      assert.equal(p.customers, 0);
    }
    // first player already drew to 6
    assert.equal(st.players[cur(st)].hand.length, 6);
    assert.equal(st.phase, 'play');
  }
});

test('non-active player cannot act', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const other = st.order.find(id => id !== cur(st));
  assert.throws(() => act(st, other, { type: 'pass' }), /not your turn/);
});

test('attraction: pay cost now; next turn pay upkeep, then customers arrive', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const me = cur(st);
  const c = give(st, me, 'tv_cricket'); // 6 coins, 7 customers
  act(st, me, { type: 'play', uid: c.uid });
  const p = st.players[me];
  assert.equal(p.coins, 14);
  assert.equal(p.customers, 0, 'no customers on the turn it is played');
  assert.equal(st.pool, 30);
  invariants(st);
  act(st, me, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(st.round, 2);
  assert.equal(st.pending.type, 'upkeep');
  assert.equal(p.customers, 0, 'customers wait until upkeep is paid');
  const coinsBefore = p.coins;
  act(st, me, { type: 'upkeep', choices: {} });
  assert.equal(p.coins, coinsBefore - 6, 'upkeep charged');
  assert.equal(p.customers, 5, 'then customers arrive, capped at one waiter = 5');
  assert.equal(st.pool, 25);
  invariants(st);
});

test('pay-once cards: no upkeep, customers from the next turn; Free WiFi steals once', () => {
  const st = createGame(P(3), { rng: noShuffle, eventDeck: ['staff_raise'] });
  const me = cur(st);
  const p = st.players[me];
  const bb = give(st, me, 'billboard'); // pay once 3, 2 customers every round
  act(st, me, { type: 'play', uid: bb.uid });
  assert.equal(p.customers, 0);
  act(st, me, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(st.round, 2);
  assert.equal(p.customers, 2, 'billboard produced at the start of the next turn, no upkeep prompt');
  assert.equal(st.pending, null);
  // others get customers so there is something to steal
  for (const id of st.order) if (id !== me) { st.players[id].customers = 2; st.pool -= 2; }
  const wifi = give(st, me, 'free_wifi');
  p.coins = 20;
  act(st, me, { type: 'play', uid: wifi.uid });
  assert.equal(p.customers, 2, 'no steal on the turn it is played');
  act(st, me, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(p.customers, 5, 'billboard +2, wifi stole 1 from each of 2 players; one waiter seats only 5');
  for (const id of st.order) if (id !== me) assert.equal(st.players[id].customers, 1, 'each rival lost 1');
  invariants(st);
  act(st, me, { type: 'pass' }); act(st, me, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(p.customers, 5, 'wifi does not steal again; billboard capped by 5 seats');
});

test('waiter hiring costs and next-round activation', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const me = cur(st);
  act(st, me, { type: 'pass' });
  act(st, me, { type: 'hire' });
  const p = st.players[me];
  assert.equal(p.coins, 15);
  assert.equal(p.waiters.length, 2);
  const v = viewFor(st, me);
  assert.equal(v.players.find(x => x.id === me).capacity, 5, 'new waiter not active this round');
  act(st, me, { type: 'hire' });
  assert.equal(p.coins, 5);
  assert.throws(() => act(st, me, { type: 'hire' }), /costs 15/);
  assert.equal(st.waiterSupply, 10);
});

test('hand reset once per game, no card play', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const me = cur(st);
  act(st, me, { type: 'reset' });
  assert.equal(st.players[me].hand.length, 5);
  assert.equal(st.phase, 'hire');
  assert.throws(() => act(st, me, { type: 'play', uid: st.players[me].hand[0].uid }));
  st.phase = 'play';
  assert.throws(() => act(st, me, { type: 'reset' }), /already used/);
});

test('counter cards cannot be played as a normal card', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const me = cur(st);
  const c = give(st, me, 'bribe');
  assert.throws(() => act(st, me, { type: 'play', uid: c.uid }), /Counter Event/);
});

test('lost customers do not return to the pool', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const [a, b] = [cur(st), st.order.find(id => id !== cur(st))];
  st.players[b].customers = 4; st.pool -= 4;
  const c = give(st, a, 'charsi');
  act(st, a, { type: 'play', uid: c.uid, target: b });
  assert.equal(st.players[b].customers, 1);
  assert.equal(st.pool, 26);
  assert.equal(st.discardedCustomers, 3);
  invariants(st);
});

test('steal respects thief capacity; excess leaves', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const a = cur(st); const b = st.order.find(id => id !== a);
  st.players[a].customers = 4; st.players[b].customers = 5; st.pool -= 9;
  const c = give(st, a, 'bad_review');
  act(st, a, { type: 'play', uid: c.uid, target: b });
  assert.equal(st.players[a].customers, 5);
  assert.equal(st.players[b].customers, 2);
  assert.equal(st.discardedCustomers, 2);
  invariants(st);
});

test('penalty bankruptcy discards customers and cards', () => {
  const st = createGame(P(4), { rng: noShuffle });
  const a = cur(st); const b = st.order.find(id => id !== a);
  st.players[b].coins = 2; st.players[b].customers = 3; st.pool -= 3;
  const c = give(st, a, 'police_bhata');
  act(st, a, { type: 'play', uid: c.uid, target: b });
  const pb = st.players[b];
  assert.equal(pb.eliminated, true);
  assert.equal(pb.coins, 0);
  assert.equal(pb.customers, 0);
  assert.equal(st.pool, 37, 'customers do not go back to the pool');
  assert.equal(pb.hand.length, 0);
  invariants(st);
});

test('choice cards: kachra waits for target', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const a = cur(st); const b = st.order.find(id => id !== a);
  const c = give(st, a, 'kachra');
  act(st, a, { type: 'play', uid: c.uid, target: b });
  assert.equal(st.pending.type, 'choice');
  assert.throws(() => act(st, a, { type: 'endTurn' }));
  act(st, b, { type: 'choose', option: 'pay' });
  assert.equal(st.players[b].coins, 17);
  assert.equal(st.phase, 'hire');
});

test('phadda fight: continue then yield gives 2 random cards', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const [a, b, c] = [cur(st), ...st.order.filter(id => id !== cur(st))];
  const card = give(st, a, 'phadda');
  act(st, a, { type: 'play', uid: card.uid, targets: [b, c] });
  act(st, b, { type: 'phadda', option: 'continue' });
  act(st, c, { type: 'phadda', option: 'continue' });
  assert.equal(st.players[b].coins, 18);
  assert.equal(st.players[c].coins, 18);
  const before = st.players[c].hand.length;
  act(st, b, { type: 'phadda', option: 'yield' });
  assert.equal(st.players[c].hand.length, before + 2);
  assert.equal(st.phase, 'hire');
});

test('round end: income then event with counter window', () => {
  const st = createGame(P(3), { rng: noShuffle, eventDeck: ['lockdown'] });
  const ids = st.order;
  const a = cur(st);
  const att = give(st, a, 'ludo_star');
  act(st, a, { type: 'play', uid: att.uid });
  st.players[a].customers = 4; st.pool -= 4; // customers already seated from earlier turns
  act(st, a, { type: 'endTurn' });
  const b = cur(st);
  give(st, b, 'bribe');
  const att2 = give(st, b, 'ludo_star');
  act(st, b, { type: 'play', uid: att2.uid });
  act(st, b, { type: 'endTurn' });
  const c3 = cur(st);
  for (const id of st.order) if (id !== b) st.players[id].hand = st.players[id].hand.filter(c => c.id !== 'bribe');
  finishTurn_noDecline(st, c3);
  assert.equal(st.pending.type, 'counter');
  assert.equal(st.players[a].coins, 18 + 4, 'income = customers');
  const bribe = st.players[b].hand.find(c => c.id === 'bribe');
  act(st, b, { type: 'counter', uid: bribe.uid });
  assert.equal(st.players[a].active.length, 0, 'lockdown removed keep cards');
  assert.equal(st.players[b].active.length, 1, 'bribe protected');
  assert.equal(st.round, 2);
  void ids;
});

test('final round triggered when pool empties, winner by customers then coins', () => {
  const st = createGame(P(3), { rng: noShuffle, eventDeck: ['juma'] });
  st.pool = 3; st.initialPool = 30; st.discardedCustomers = 27;
  const a = cur(st);
  const c = give(st, a, 'malish_wala');
  act(st, a, { type: 'play', uid: c.uid });
  assert.equal(st.finalRound, false, 'customers come next turn');
  act(st, a, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(cur(st), a);
  act(st, a, { type: 'upkeep', choices: {} });
  assert.equal(st.pool, 0);
  assert.equal(st.finalRound, true);
  act(st, a, { type: 'pass' }); act(st, a, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(st.status, 'finished');
  assert.deepEqual(st.result.winners, [a]);
  assert.throws(() => act(st, a, { type: 'pass' }), /over/);
});

test('hidden info: view never contains other hands or deck', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const a = st.order[0], b = st.order[1];
  const v = viewFor(st, a);
  const s = JSON.stringify(v);
  for (const c of st.players[b].hand) assert.ok(!s.includes(`"${c.uid}"`));
  for (const c of st.deck) assert.ok(!s.includes(`"${c.uid}"`));
  assert.equal(v.players.find(p => p.id === b).handCount, st.players[b].hand.length);
});

test('random game simulation keeps invariants', () => {
  for (let g = 0; g < 30; g++) {
    const st = createGame(P(3 + (g % 3)));
    let steps = 0;
    while (st.status === 'playing' && steps++ < 4000) {
      randomStep(st);
      invariants(st);
    }
    assert.equal(st.status, 'finished', 'game ends');
  }
});

function randomStep(st) {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pd = st.pending;
  if (pd) {
    if (pd.type === 'upkeep') return act(st, pd.playerId, { type: 'upkeep', choices: {} });
    if (pd.type === 'counter') {
      const pid = pd.waiting.find(x => !pd.responded.includes(x));
      const p = st.players[pid];
      const ev = CARDS[st.currentEvent.id];
      const c = p.hand.find(c => CARDS[c.id].type === 'counter' && (CARDS[c.id].counters === ev.id || ev.tags.includes(CARDS[c.id].counters)));
      return act(st, pid, { type: 'counter', uid: Math.random() < 0.5 && c ? c.uid : null });
    }
    if (pd.type === 'choice') {
      const p = st.players[pd.playerId];
      const ok = pd.options.filter(o => !o.cost || p.coins >= o.cost);
      return act(st, pd.playerId, { type: 'choose', option: pick(ok).key });
    }
    if (pd.type === 'phadda') {
      const p = st.players[pd.turnOf];
      return act(st, pd.turnOf, { type: 'phadda', option: p.coins >= 2 && Math.random() < 0.5 ? 'continue' : 'yield' });
    }
  }
  const pid = cur(st);
  const p = st.players[pid];
  if (st.phase === 'play') {
    for (const c of [...p.hand].sort(() => Math.random() - 0.5)) {
      const opp = st.order.filter(id => id !== pid && !st.players[id].eliminated);
      const t = pick(opp);
      const tp = st.players[t];
      const recipes = tp.active.filter(x => CARDS[x.inst.id].tags.includes('recipe')).map(x => x.inst.uid);
      const a = { type: 'play', uid: c.uid, target: t, targets: [pid, t], cards: recipes.slice(0, 2),
        picks: opp.slice(0, 2).map(o => ({ target: o, card: st.players[o].active[0] && st.players[o].active[0].inst.uid })) };
      try { return act(st, pid, a); } catch (e) { if (!(e instanceof GameError)) throw e; }
    }
    return act(st, pid, { type: 'pass' });
  }
  if (st.phase === 'hire') {
    if (Math.random() < 0.3) { try { act(st, pid, { type: 'hire' }); } catch (e) { if (!(e instanceof GameError)) throw e; } }
    return act(st, pid, { type: 'endTurn' });
  }
  throw new Error(`stuck in phase ${st.phase}`);
}

// ---------------------------------------------------------------- leaving and ending
test('leaving on your own turn: out like bankruptcy, turn passes on', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const a = cur(st);
  st.players[a].customers = 3; st.pool -= 3;
  const handSize = st.players[a].hand.length;
  const discardBefore = st.discard.length;
  leaveGame(st, a);
  const p = st.players[a];
  assert.equal(p.eliminated, true); assert.equal(p.left, true);
  assert.equal(p.customers, 0); assert.equal(st.discardedCustomers, 3, 'customers do not go back to the pool');
  assert.equal(st.discard.length, discardBefore + handSize);
  assert.notEqual(cur(st), a, 'next player is up');
  assert.equal(st.status, 'playing');
  invariants(st);
  assert.throws(() => act(st, a, { type: 'pass' }), /out of the game/);
});

test('leaving while paying upkeep, or while others wait on you, never stalls the game', () => {
  const st = createGame(P(3), { rng: noShuffle, eventDeck: ['staff_raise'] });
  const a = cur(st);
  act(st, a, { type: 'play', uid: give(st, a, 'ludo_star').uid });
  act(st, a, { type: 'endTurn' });
  finishTurn(st); finishTurn(st);
  assert.equal(st.pending.type, 'upkeep');
  leaveGame(st, a);
  assert.equal(st.pending, null);
  assert.equal(st.phase, 'play', 'the next player has drawn and can play');
  assert.notEqual(cur(st), a);
  invariants(st);
});

test('leaving during an event counter window lets the event resolve', () => {
  const st = createGame(P(3), { rng: noShuffle, eventDeck: ['lockdown'] });
  const [x, y] = st.order;
  give(st, y, 'bribe');
  finishTurn_noDecline(st, cur(st));
  finishTurn_noDecline(st, cur(st));
  finishTurn_noDecline(st, cur(st));
  assert.equal(st.pending.type, 'counter');
  assert.ok(st.pending.waiting.includes(y));
  leaveGame(st, y);
  if (st.pending && st.pending.type === 'counter') declineCounters(st);
  assert.equal(st.round, 2, 'event resolved and the next round started');
  void x;
  invariants(st);
});

test('leaving mid-fight ends the fight and play continues', () => {
  const st = createGame(P(3), { rng: noShuffle });
  const a = cur(st);
  const [, b, c] = st.order;
  act(st, a, { type: 'play', uid: give(st, a, 'phadda').uid, targets: [b, c] });
  assert.equal(st.pending.type, 'phadda');
  leaveGame(st, st.pending.turnOf);
  assert.equal(st.pending, null);
  assert.equal(st.phase, 'hire', 'the player who started the fight finishes their turn');
  invariants(st);
});

test('when only one dhaba is left the game ends; host can end a game early', () => {
  const st = createGame(P(3), { rng: noShuffle });
  leaveGame(st, st.order[1]);
  leaveGame(st, st.order[2]);
  assert.equal(st.status, 'finished');
  assert.deepEqual(st.result.winners, [st.order[0]]);
  assert.ok(st.result.standings.find(s => s.id === st.order[1]).left);

  const st2 = createGame(P(4), { rng: noShuffle });
  st2.players[st2.order[2]].customers = 4; st2.pool -= 4;
  endByHost(st2, 'P0');
  assert.equal(st2.status, 'finished');
  assert.match(st2.result.reason, /P0 \(host\) ended the game early/);
  assert.deepEqual(st2.result.winners, [st2.order[2]]);
});

test('random games with players leaving at random moments keep invariants', () => {
  for (let g = 0; g < 30; g++) {
    const st = createGame(P(3 + (g % 3)));
    let steps = 0;
    while (st.status === 'playing' && steps++ < 4000) {
      if (Math.random() < 0.004) {
        const alive = st.order.filter(id => !st.players[id].eliminated);
        leaveGame(st, alive[Math.floor(Math.random() * alive.length)]);
      } else randomStep(st);
      invariants(st);
    }
    assert.equal(st.status, 'finished', 'game reached an end');
  }
});

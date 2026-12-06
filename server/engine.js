'use strict';
// Authoritative Chai Dhaba rules engine. Pure state machine:
//   createGame(players, opts) -> state
//   act(state, playerId, action) -> mutates state or throws GameError
//   viewFor(state, playerId) -> what that player is allowed to see
const crypto = require('crypto');
const { CARDS, MIXED_DECK, EVENT_DECK } = require('./cards');

const RULES = {
  START_COINS: 20,
  START_HAND: 5,
  HAND_MAX: 6,
  CAP_PER_WAITER: 5,
  MAX_WAITERS: 4,
  WAITER_SUPPLY: 15,
  CUSTOMERS_PER_PLAYER: 10, // 30 / 40 / 50 for 3 / 4 / 5 players
  HIRE_COST: { 1: 0, 2: 5, 3: 10, 4: 15 }, // #1 is the free starting waiter (also if re-hired after Waiter Resign)
  COUNTER_DRAW: 2,
  MIN_PLAYERS: 3,
  MAX_PLAYERS: 5,
};

class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };
const def = (inst) => CARDS[inst.id];
const has = (inst, tag) => (def(inst).tags || []).includes(tag);
const ceilHalf = (n) => Math.ceil(n / 2);

function defaultRng(n) { return crypto.randomInt(n); }
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------------------------------------------------------------- setup
function createGame(players, opts = {}) {
  const rng = opts.rng || defaultRng;
  if (players.length < RULES.MIN_PLAYERS) fail(`Need at least ${RULES.MIN_PLAYERS} players.`);
  if (players.length > RULES.MAX_PLAYERS) fail(`At most ${RULES.MAX_PLAYERS} players.`);
  let uid = 0;
  const mk = (id) => ({ uid: `c${++uid}`, id });
  const st = {
    version: 0,
    status: 'playing',
    round: 1,
    order: players.map(p => p.id),
    first: rng(players.length),
    turnPos: 0,
    phase: 'pay',
    players: {},
    pool: players.length * RULES.CUSTOMERS_PER_PLAYER,
    initialPool: players.length * RULES.CUSTOMERS_PER_PLAYER,
    discardedCustomers: 0,
    waiterSupply: RULES.WAITER_SUPPLY - players.length,
    deck: shuffle((opts.deck || MIXED_DECK).map(mk), rng),
    discard: [],
    eventDeck: shuffle((opts.eventDeck || EVENT_DECK).map(mk), rng),
    eventDiscard: [],
    effects: {},
    currentEvent: null,
    pending: null,
    queue: [],
    cont: null,
    turn: { played: false, reset: false },
    finalRound: false,
    result: null,
    log: [],
    uidCounter: uid,
  };
  st._rng = rng;
  players.forEach((p, i) => {
    st.players[p.id] = {
      id: p.id, name: p.name, seat: i,
      coins: RULES.START_COINS, customers: 0,
      waiters: [{ hired: 0, leaveUntil: 0 }],
      hand: [], active: [],
      resetUsed: false, eliminated: false, skipTurns: 0,
      noCustomersUntil: 0, eggBanUntil: 0,
      gainsByRound: {}, recipeGainsByRound: {},
    };
  });
  for (const id of st.order) draw(st, st.players[id], RULES.START_HAND);
  log(st, `Game started with ${players.length} players. Customer pool: ${st.pool}. ${st.players[currentId(st)].name} goes first.`);
  beginTurn(st);
  return st;
}

// ---------------------------------------------------------------- helpers
function log(st, msg) {
  st.log.push({ r: st.round, msg });
  if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
}
function currentId(st) { return st.order[(st.first + st.turnPos) % st.order.length]; }
function alive(st) { return st.order.map(id => st.players[id]).filter(p => !p.eliminated); }

function drawOne(st) {
  if (st.deck.length === 0) {
    if (st.discard.length === 0) return null;
    st.deck = shuffle(st.discard, st._rng || defaultRng);
    st.discard = [];
    log(st, 'Mixed deck ran out: discard pile reshuffled into a new deck.');
  }
  return st.deck.pop();
}
function draw(st, p, n) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const c = drawOne(st);
    if (!c) break;
    p.hand.push(c); got++;
  }
  return got;
}
function drawEvent(st) {
  if (st.eventDeck.length === 0) {
    st.eventDeck = shuffle(st.eventDiscard, st._rng || defaultRng);
    st.eventDiscard = [];
    log(st, 'Event deck ran out: event discards reshuffled.');
  }
  return st.eventDeck.pop();
}

function effectOn(st, name, pid) {
  const e = st.effects[name];
  return !!e && e.round === st.round && !e.exempt.includes(pid);
}
function activeWaiters(st, p) {
  return p.waiters.filter(w => w.hired < st.round && !(w.leaveUntil >= st.round)).length;
}
function activeCapacity(st, p) { return activeWaiters(st, p) * RULES.CAP_PER_WAITER; }
function totalCapacity(p) { return p.waiters.length * RULES.CAP_PER_WAITER; }

// Adds customers to a player, respecting No Parking, Road Under-Construction,
// active waiter capacity and (when fromPool) the central pool.
// Returns the number actually gained.
function addCustomers(st, p, n, { fromPool = true, recipe = false } = {}) {
  if (n <= 0 || p.eliminated) return 0;
  if (p.noCustomersUntil >= st.round) { log(st, `${p.name} can get no customers (No Parking).`); return 0; }
  let allowed = Math.min(n, Math.max(0, activeCapacity(st, p) - p.customers));
  if (effectOn(st, 'road_construction', p.id)) {
    allowed = Math.min(allowed, Math.max(0, 2 - (p.gainsByRound[st.round] || 0)));
  }
  if (fromPool) allowed = Math.min(allowed, st.pool);
  if (allowed <= 0) return 0;
  if (fromPool) st.pool -= allowed;
  p.customers += allowed;
  p.gainsByRound[st.round] = (p.gainsByRound[st.round] || 0) + allowed;
  if (recipe) p.recipeGainsByRound[st.round] = (p.recipeGainsByRound[st.round] || 0) + allowed;
  if (fromPool && st.pool === 0 && !st.finalRound) {
    st.finalRound = true;
    log(st, 'The customer pool is empty! This is the final round.');
  }
  return allowed;
}
function gainFromPool(st, p, n, recipe) {
  const g = addCustomers(st, p, n, { recipe });
  const lost = n - g;
  log(st, `${p.name} gains ${g} customer${g === 1 ? '' : 's'}${lost > 0 ? ` (${lost} could not be seated)` : ''}.`);
  return g;
}
function loseCustomers(st, p, n) {
  const l = Math.min(n, p.customers);
  p.customers -= l;
  st.discardedCustomers += l;
  return l;
}
function steal(st, thief, victim, n) {
  const taken = Math.min(n, victim.customers);
  victim.customers -= taken;
  const got = addCustomers(st, thief, taken, { fromPool: false });
  st.discardedCustomers += taken - got;
  log(st, `${thief.name} steals ${taken} customer${taken === 1 ? '' : 's'} from ${victim.name}${taken - got > 0 ? ` (${taken - got} could not be seated and left)` : ''}.`);
  return got;
}
// A forced payment. If it cannot be paid the player goes bankrupt.
function penalty(st, p, n, why) {
  if (p.coins >= n) {
    p.coins -= n;
    log(st, `${p.name} pays ${n} coins (${why}).`);
    return true;
  }
  bankrupt(st, p, why);
  return false;
}
function bankrupt(st, p, why) {
  p.eliminated = true;
  st.discardedCustomers += p.customers;
  p.customers = 0;
  p.coins = 0;
  st.discard.push(...p.hand, ...p.active.map(a => a.inst));
  p.hand = []; p.active = [];
  st.waiterSupply += p.waiters.length;
  p.waiters = [];
  log(st, `💸 ${p.name} cannot pay (${why}) and goes BANKRUPT! Their customers are discarded and their cards go to the discard pile.`);
}
function discardActive(st, p, uid, why) {
  const i = p.active.findIndex(a => a.inst.uid === uid);
  if (i < 0) return null;
  const [a] = p.active.splice(i, 1);
  st.discard.push(a.inst);
  log(st, `${p.name}'s ${def(a.inst).name} is discarded${why ? ` (${why})` : ''}.`);
  return a;
}
function upkeepCost(st, a) {
  const d = def(a.inst);
  let cost = d.cost;
  if (d.halfUpkeep && a.playedRound !== undefined) cost = ceilHalf(cost);
  if (a.chefRival && has(a.inst, 'recipe')) cost *= 2;
  return cost;
}
function attractionProduces(st, p, a) {
  if (has(a.inst, 'electric') && effectOn(st, 'network_error', p.id)) return false;
  if (def(a.inst).egg && p.eggBanUntil >= st.round) return false;
  return true;
}

// ---------------------------------------------------------------- turn flow
function checkGameOver(st) {
  if (st.status !== 'playing') return true;
  if (alive(st).length <= 1) { finishGame(st, 'Only one dhaba left standing.'); return true; }
  return false;
}

function beginTurn(st) {
  if (checkGameOver(st)) return;
  const p = st.players[currentId(st)];
  if (p.eliminated) return nextTurn(st);
  st.turn = { played: false, reset: false };
  if (p.skipTurns > 0) {
    p.skipTurns--;
    log(st, `⏭ ${p.name} loses this turn.`);
    return nextTurn(st);
  }
  st.phase = 'pay';
  log(st, `— ${p.name}'s turn (round ${st.round}) —`);
  // Turn order: pay upkeep, then get customers, then draw.
  const needUpkeep = p.active.filter(a => !def(a.inst).payOnce);
  if (needUpkeep.length) {
    st.pending = { type: 'upkeep', playerId: p.id };
  } else {
    collectCustomers(st, p);
    if (st.status !== 'playing') return;
    doDraw(st);
  }
}

// Attractions bring customers at the start of the owner's turn after they are
// played, never on the turn they are played. Upkeep attractions only produce
// if they survived this turn's upkeep (they are still on the table).
function collectCustomers(st, p) {
  for (const a of p.active) {
    const d = def(a.inst);
    if (a.playedRound >= st.round) continue;
    const fresh = !a.collected;
    if (d.payOnce && !d.everyRound && !fresh) continue; // one-time cards produce once
    a.collected = true;
    if (!attractionProduces(st, p, a)) { log(st, `${p.name}'s ${d.name} has no effect this round.`); continue; }
    if (d.stealEach) {
      if (effectOn(st, 'juma', p.id)) { log(st, `Juma Hai Aaj: ${d.name} can't steal this round.`); a.collected = false; continue; }
      log(st, `${d.name}:`);
      for (const o of alive(st)) if (o.id !== p.id) steal(st, p, o, d.stealEach);
    } else if (d.customers) {
      log(st, `${d.name}:`);
      gainFromPool(st, p, d.customers, has(a.inst, 'recipe'));
    }
  }
}

function doDraw(st) {
  const p = st.players[currentId(st)];
  st.phase = 'draw';
  const need = RULES.HAND_MAX - p.hand.length;
  if (need > 0) {
    const got = draw(st, p, need);
    log(st, `${p.name} draws ${got} card${got === 1 ? '' : 's'}.`);
  }
  st.phase = 'play';
}

function toHire(st) { st.phase = 'hire'; }

function nextTurn(st) {
  if (st.status !== 'playing') return;
  st.pending = null;
  st.turnPos++;
  if (st.turnPos >= st.order.length) return endRound(st);
  beginTurn(st);
}

function endRound(st) {
  st.phase = 'roundEnd';
  // Income first, then the event.
  for (const p of alive(st)) {
    if (p.customers > 0) p.coins += p.customers;
  }
  log(st, `🪙 Round ${st.round} income paid: each dhaba earns 1 coin per customer.`);
  const ev = drawEvent(st);
  st.currentEvent = ev;
  const d = def(ev);
  log(st, `📣 EVENT: ${d.name} ${d.sub} — ${d.text}`);
  const eligible = alive(st).filter(p => p.hand.some(c => counterMatches(c, ev))).map(p => p.id);
  if (eligible.length) {
    st.pending = { type: 'counter', waiting: eligible, responded: [], exempt: [] };
  } else {
    applyEvent(st, []);
  }
}

function counterMatches(inst, ev) {
  const d = def(inst);
  if (d.type !== 'counter') return false;
  const e = def(ev);
  return d.counters === e.id || (e.tags || []).includes(d.counters);
}

function setEffect(st, name, exempt) {
  st.effects[name] = { round: st.round + 1, exempt: [...exempt] };
}

function applyEvent(st, exempt) {
  const ev = st.currentEvent;
  const e = def(ev);
  st.pending = null;
  const hit = alive(st).filter(p => !exempt.includes(p.id));
  st.queue = [];
  switch (e.id) {
    case 'on_leave':
      for (const p of hit) {
        const w = p.waiters.filter(w => w.hired === st.round);
        w.forEach(x => { x.leaveUntil = st.round + 2; });
        if (w.length) log(st, `${p.name}'s new waiter${w.length > 1 ? 's go' : ' goes'} on leave for two rounds.`);
      }
      break;
    case 'network_error':
    case 'staff_raise':
    case 'road_construction':
    case 'resignation':
    case 'juma':
      setEffect(st, e.id, exempt);
      break;
    case 'attacked':
      for (const p of hit) penalty(st, p, 4, 'Bhikari gang');
      break;
    case 'load_shedding':
      for (const p of hit) {
        st.queue.push({ type: 'choice', kind: 'load_shedding', playerId: p.id,
          options: [{ key: 'pay', label: 'Pay 05 Coins for the generator', cost: 5 }, { key: 'lose', label: 'Lose a turn' }] });
      }
      break;
    case 'milk_contamination':
      setEffect(st, 'milk_contamination', exempt);
      for (const p of hit) for (const a of [...p.active]) if (def(a.inst).milk) discardActive(st, p, a.inst.uid, 'milk contamination');
      break;
    case 'lockdown':
      for (const p of hit) for (const a of [...p.active]) discardActive(st, p, a.inst.uid, 'lockdown');
      break;
  }
  st.eventDiscard.push(ev);
  st.cont = 'nextRound';
  runQueue(st);
}

function runQueue(st) {
  while (st.queue.length) {
    const next = st.queue.shift();
    const p = st.players[next.playerId];
    if (p && !p.eliminated) { st.pending = next; return; }
  }
  st.pending = null;
  const c = st.cont;
  st.cont = null;
  if (checkGameOver(st)) return;
  if (c === 'hire') {
    if (st.players[currentId(st)].eliminated) return nextTurn(st);
    toHire(st);
  } else if (c === 'nextRound') startNextRound(st);
}

function startNextRound(st) {
  if (checkGameOver(st)) return;
  if (st.finalRound) return finishGame(st, 'The customer pool is empty and the final round is complete.');
  st.round++;
  st.turnPos = 0;
  st.currentEvent = null;
  log(st, `━━ Round ${st.round} begins ━━`);
  beginTurn(st);
}

function finishGame(st, reason) {
  st.status = 'finished';
  st.phase = 'finished';
  st.pending = null;
  const ranked = alive(st).sort((a, b) => b.customers - a.customers || b.coins - a.coins);
  const top = ranked[0];
  const winners = top ? ranked.filter(p => p.customers === top.customers && p.coins === top.coins).map(p => p.id) : [];
  const tieOnCustomers = top ? ranked.filter(p => p.customers === top.customers).length > 1 : false;
  st.result = {
    reason,
    winners,
    tiebreak: tieOnCustomers ? (winners.length > 1 ? 'Tied on customers and coins: shared win.' : 'Tied on customers; most coins wins.') : null,
    standings: st.order.map(id => st.players[id])
      .sort((a, b) => (a.eliminated - b.eliminated) || b.customers - a.customers || b.coins - a.coins)
      .map(p => ({ id: p.id, name: p.name, customers: p.customers, coins: p.coins, eliminated: p.eliminated, left: !!p.left })),
  };
  log(st, `🏆 Game over: ${reason} Winner: ${winners.map(id => st.players[id].name).join(' & ') || 'nobody'}.`);
}

// ---------------------------------------------------------------- leaving
// A player who leaves is out of the game like a bankrupt player: customers
// discarded (not returned to the pool), cards to the discard pile, waiters
// back to the supply. Any decision that was waiting on them is dropped.
function leaveGame(st, pid) {
  if (st.status !== 'playing') return;
  const p = st.players[pid];
  if (!p || p.eliminated) return;
  const wasCurrent = currentId(st) === pid;
  p.eliminated = true; p.left = true;
  st.discardedCustomers += p.customers;
  p.customers = 0; p.coins = 0;
  st.discard.push(...p.hand, ...p.active.map(a => a.inst));
  p.hand = []; p.active = [];
  st.waiterSupply += p.waiters.length;
  p.waiters = [];
  log(st, `🚪 ${p.name} left the game. Their customers are discarded and their cards go to the discard pile.`);
  if (checkGameOver(st)) return;

  const pend = st.pending;
  if (pend) {
    if (pend.type === 'counter') {
      if (pend.waiting.includes(pid) && !pend.responded.includes(pid)) pend.responded.push(pid);
      if (pend.responded.length >= pend.waiting.length) applyEvent(st, pend.exempt);
      return;
    }
    if (pend.type === 'upkeep' && pend.playerId === pid) return nextTurn(st);
    if ((pend.type === 'choice' && pend.playerId === pid) || (pend.type === 'phadda' && (pend.a === pid || pend.b === pid))) {
      if (pend.type === 'phadda') log(st, `The fight ends because ${p.name} left.`);
      return runQueue(st);
    }
    return; // someone else is deciding; the turn moves on once they finish
  }
  if (wasCurrent) nextTurn(st);
}

function endByHost(st, hostName) {
  if (st.status !== 'playing') return;
  finishGame(st, `${hostName} (host) ended the game early.`);
}

// ---------------------------------------------------------------- actions
function act(st, pid, a) {
  if (st.status !== 'playing') fail('The game is over.');
  const p = st.players[pid];
  if (!p) fail('You are not in this game.');
  if (p.eliminated) fail('You are bankrupt and out of the game.');
  if (!a || typeof a.type !== 'string') fail('Bad action.');

  const pend = st.pending;
  if (pend) {
    switch (pend.type) {
      case 'upkeep':
        if (a.type !== 'upkeep' || pend.playerId !== pid) fail('Waiting for upkeep payments.');
        return doUpkeep(st, p, a.choices || {});
      case 'counter':
        if (a.type !== 'counter') fail('Waiting for counter-event responses.');
        if (!pend.waiting.includes(pid) || pend.responded.includes(pid)) fail('You have no counter response to give.');
        return doCounter(st, p, a.uid || null);
      case 'choice':
        if (a.type !== 'choose' || pend.playerId !== pid) fail(`Waiting for ${st.players[pend.playerId].name} to choose.`);
        return doChoice(st, p, a.option);
      case 'phadda':
        if (a.type !== 'phadda' || pend.turnOf !== pid) fail(`Waiting for ${st.players[pend.turnOf].name} in the fight.`);
        return doPhadda(st, p, a.option);
    }
  }
  if (currentId(st) !== pid) fail("It's not your turn.");
  switch (a.type) {
    case 'play':
      if (st.phase !== 'play') fail('You can only play a card in the Play phase.');
      return playCard(st, p, a);
    case 'pass':
      if (st.phase !== 'play') fail('Not in the Play phase.');
      log(st, `${p.name} plays no card.`);
      return toHire(st);
    case 'reset':
      if (st.phase !== 'play') fail('Hand reset is only available in the Play phase.');
      if (p.resetUsed) fail('You have already used your hand reset this game.');
      st.discard.push(...p.hand);
      p.hand = [];
      draw(st, p, RULES.START_HAND);
      p.resetUsed = true;
      st.turn.reset = true;
      log(st, `🔄 ${p.name} uses their once-per-game hand reset (no card play this turn).`);
      return toHire(st);
    case 'hire':
      if (st.phase !== 'hire') fail('You can only hire waiters in the Hire phase.');
      return hireWaiter(st, p);
    case 'endTurn':
      if (st.phase !== 'hire') fail('Finish playing first.');
      return nextTurn(st);
    default:
      fail('Unknown action.');
  }
}

function doUpkeep(st, p, choices) {
  const list = p.active.filter(a => !def(a.inst).payOnce);
  for (const a of list) {
    const ch = choices[a.inst.uid] || 'pay';
    if (ch === 'discard' && a.chefRival && !a.paidDouble) fail(`${def(a.inst).name} can't be discarded until its double upkeep has been paid.`);
  }
  for (const a of list) {
    const d = def(a.inst);
    const ch = choices[a.inst.uid] || 'pay';
    if (ch === 'discard') { discardActive(st, p, a.inst.uid, 'not maintained'); continue; }
    const cost = upkeepCost(st, a);
    if (p.coins < cost) { discardActive(st, p, a.inst.uid, `couldn't pay ${cost} coins upkeep`); continue; }
    p.coins -= cost;
    if (a.chefRival) a.paidDouble = true;
    log(st, `${p.name} pays ${cost} coins upkeep for ${d.name}.`);
  }
  st.pending = null;
  collectCustomers(st, p);
  if (st.status !== 'playing') return;
  doDraw(st);
}

function doCounter(st, p, uid) {
  const pend = st.pending;
  if (uid) {
    const i = p.hand.findIndex(c => c.uid === uid);
    if (i < 0) fail('That card is not in your hand.');
    if (!counterMatches(p.hand[i], st.currentEvent)) fail("That card can't counter this event.");
    const [c] = p.hand.splice(i, 1);
    st.discard.push(c);
    pend.exempt.push(p.id);
    const room = Math.max(0, RULES.HAND_MAX - p.hand.length);
    const got = draw(st, p, Math.min(RULES.COUNTER_DRAW, room));
    log(st, `🛡 ${p.name} plays ${def(c).name} and is protected from ${def(st.currentEvent).name}. They draw ${got} card${got === 1 ? '' : 's'}.`);
  }
  pend.responded.push(p.id);
  if (pend.responded.length >= pend.waiting.length) applyEvent(st, pend.exempt);
}

function doChoice(st, p, key) {
  const pend = st.pending;
  const opt = pend.options.find(o => o.key === key);
  if (!opt) fail('Pick one of the options.');
  if (opt.cost && p.coins < opt.cost) fail("You don't have enough coins for that.");
  const ctx = pend.ctx || {};
  switch (pend.kind) {
    case 'load_shedding':
      if (key === 'pay') { p.coins -= 5; log(st, `${p.name} pays 5 coins to run the generator.`); }
      else { p.skipTurns++; log(st, `${p.name} will lose their next turn (load shedding).`); }
      break;
    case 'chef_slips':
      if (key === 'pay') { p.coins -= 4; log(st, `${p.name} pays 4 coins for the chef's treatment.`); }
      else { p.skipTurns++; log(st, `${p.name} will lose their next turn (chef slipped).`); }
      break;
    case 'kachra':
      if (key === 'pay') { p.coins -= 3; log(st, `${p.name} spends 3 coins to clean the trash.`); }
      else { const l = loseCustomers(st, p, 1); log(st, `${p.name} loses ${l} customer to the kachra.`); }
      break;
    case 'pay_bills':
      if (key === 'pay') { p.coins -= 5; log(st, `${p.name} pays the 5 coin electricity bill.`); }
      else for (const a of [...p.active]) if (has(a.inst, 'electric')) discardActive(st, p, a.inst.uid, 'bill unpaid');
      break;
    default:
      void ctx;
  }
  runQueue(st);
}

function doPhadda(st, p, option) {
  const f = st.pending;
  const other = st.players[f.turnOf === f.a ? f.b : f.a];
  if (option === 'yield') {
    const give = [];
    for (let i = 0; i < 2 && p.hand.length; i++) {
      const j = (st._rng || defaultRng)(p.hand.length);
      give.push(p.hand.splice(j, 1)[0]);
    }
    other.hand.push(...give);
    log(st, `🤝 ${p.name} ends the fight and gives ${other.name} ${give.length} random card${give.length === 1 ? '' : 's'}.`);
    return runQueue(st);
  }
  if (option !== 'continue') fail('Choose to continue or end the fight.');
  if (p.coins < 2) fail('You need 2 coins to keep fighting.');
  if (f.turnOf === f.a) { f.turnOf = f.b; return; }
  const A = st.players[f.a], B = st.players[f.b];
  A.coins -= 2; B.coins -= 2; f.rounds++;
  log(st, `👊 ${A.name} and ${B.name} each pay 2 coins and keep fighting.`);
  f.turnOf = f.a;
}

function hireWaiter(st, p) {
  const n = p.waiters.length + 1;
  if (n > RULES.MAX_WAITERS) fail(`You already have the maximum of ${RULES.MAX_WAITERS} waiters.`);
  if (st.waiterSupply <= 0) fail('No waiters left in the supply.');
  let cost = RULES.HIRE_COST[n];
  if (effectOn(st, 'staff_raise', p.id)) cost *= 3;
  if (p.coins < cost) fail(`Hiring waiter #${n} costs ${cost} coins.`);
  p.coins -= cost;
  st.waiterSupply--;
  p.waiters.push({ hired: st.round, leaveUntil: 0 });
  log(st, `🧑‍🍳 ${p.name} hires waiter #${n} for ${cost} coins (serves customers from next round).`);
}

function takeFromHand(p, uid) {
  const i = p.hand.findIndex(c => c.uid === uid);
  if (i < 0) fail('That card is not in your hand.');
  return i;
}
function opponentOf(st, p, tid) {
  const t = st.players[tid];
  if (!t || t.eliminated || t.id === p.id) fail('Choose an opponent who is still in the game.');
  return t;
}

function playCard(st, p, a) {
  const i = takeFromHand(p, a.uid);
  const inst = p.hand[i];
  const d = def(inst);
  if (d.type === 'counter') fail('Counter Event cards can only be played when a matching Event is revealed.');

  if (d.type === 'attraction') {
    if (has(inst, 'recipe') && effectOn(st, 'resignation', p.id)) fail('The chef resigned: no new recipe cards can be played this round.');
    if (d.milk && effectOn(st, 'milk_contamination', p.id)) fail('Milk contamination: recipe cards with milk cannot be played this round.');
    if (d.egg && p.eggBanUntil >= st.round) fail('Broken eggs: you cannot use recipe cards with egg yet.');
    if (d.stealEach && effectOn(st, 'juma', p.id)) fail('Juma Hai Aaj: no stealing this round.');
    if (p.coins < d.cost) fail(`${d.name} needs ${d.cost} coins.`);
    p.hand.splice(i, 1);
    p.coins -= d.cost;
    const entry = { inst, playedRound: st.round };
    p.active.push(entry);
    log(st, `${p.name} opens ${d.name} ${d.sub} for ${d.cost} coins. Customers come next turn.`);
    st.turn.played = true;
    return toHire(st);
  }

  // ---- action cards: validate fully before changing anything
  if ((d.steal || d.fight) && effectOn(st, 'juma', p.id)) fail('Juma Hai Aaj: no fighting or stealing this round.');
  const plan = validateAction(st, p, d, a);
  p.hand.splice(i, 1);
  st.discard.push(inst);
  st.turn.played = true;
  log(st, `${p.name} plays ${d.name}${d.sub ? ' ' + d.sub : ''}${plan.targetName ? ` on ${plan.targetName}` : ''}.`);
  if (has(inst, 'electric') && effectOn(st, 'network_error', p.id)) {
    log(st, `Network error: ${d.name} has no effect.`);
    return toHire(st);
  }
  st.cont = 'hire';
  st.queue = [];
  resolveAction(st, p, d, plan);
  if (st.status !== 'playing') return;
  if (!st.pending) runQueue(st);
}

function validateAction(st, p, d, a) {
  const plan = {};
  switch (d.target) {
    case 'opponent':
      plan.t = opponentOf(st, p, a.target);
      break;
    case 'opponentRecipe':
      plan.t = opponentOf(st, p, a.target);
      if (!plan.t.active.some(x => has(x.inst, 'recipe'))) fail(`${plan.t.name} has no active recipe card.`);
      break;
    case 'opponentRecipeCard': {
      plan.t = opponentOf(st, p, a.target);
      const c = plan.t.active.find(x => x.inst.uid === (a.cards || [])[0]);
      if (!c || !has(c.inst, 'recipe')) fail('Choose one of their active recipe cards.');
      plan.cards = [c.inst.uid];
      break;
    }
    case 'opponentRecipeCards2': {
      plan.t = opponentOf(st, p, a.target);
      const ids = [...new Set(a.cards || [])];
      const recipes = plan.t.active.filter(x => has(x.inst, 'recipe'));
      if (!recipes.length) fail(`${plan.t.name} has no active recipe card.`);
      const need = Math.min(2, recipes.length);
      if (ids.length !== need || !ids.every(u => recipes.some(x => x.inst.uid === u))) fail(`Choose ${need} of their active recipe cards.`);
      plan.cards = ids;
      break;
    }
    case 'twoPlayers': {
      const ids = a.targets || [];
      if (ids.length !== 2 || ids[0] === ids[1]) fail('Choose two different players.');
      plan.pair = ids.map(id => {
        const t = st.players[id];
        if (!t || t.eliminated) fail('Both players must still be in the game.');
        return t;
      });
      plan.targetName = plan.pair.map(x => x.name).join(' & ');
      break;
    }
    case 'twoOpponentsCard': {
      const picks = a.picks || [];
      if (picks.length !== 2 || picks[0].target === picks[1].target) fail('Choose two different players.');
      plan.picks = picks.map(pk => {
        const t = opponentOf(st, p, pk.target);
        if (t.active.length === 0) return { t, uid: null };
        if (!t.active.some(x => x.inst.uid === pk.card)) fail(`Choose one of ${t.name}'s active cards.`);
        return { t, uid: pk.card };
      });
      plan.targetName = plan.picks.map(x => x.t.name).join(' & ');
      break;
    }
    case 'opponentWaiter': {
      plan.t = opponentOf(st, p, a.target);
      if (!waiterResignable(plan.t)) fail(`${plan.t.name} has no waiter serving fewer than 4 customers.`);
      break;
    }
    default:
      fail('This card cannot be played.');
  }
  if (plan.t && !plan.targetName) plan.targetName = plan.t.name;
  if (d.id === 'child_protection') {
    const kids = plan.t.active.filter(x => has(x.inst, 'kid'));
    if (kids.length > 1) {
      const pick = kids.find(x => x.inst.uid === (a.cards || [])[0]);
      if (!pick) fail('Choose which Children at Work card to discard.');
      plan.cards = [pick.inst.uid];
    } else plan.cards = kids.map(x => x.inst.uid);
  }
  if (d.id === 'wrong_order') {
    const t = plan.t;
    const g = (t.recipeGainsByRound[st.round] || 0) + (t.recipeGainsByRound[st.round - 1] || 0);
    if (g <= 0) fail(`${t.name} gained no customers through recipe cards this or last round.`);
  }
  return plan;
}

// The waiter serving the "last" seats: customers beyond the other waiters' seats.
function lastWaiterLoad(t) {
  return Math.max(0, t.customers - (t.waiters.length - 1) * RULES.CAP_PER_WAITER);
}
function waiterResignable(t) { return t.waiters.length > 0 && lastWaiterLoad(t) < 4; }

function resolveAction(st, p, d, plan) {
  const t = plan.t;
  switch (d.id) {
    case 'gas_cylinder': { const l = loseCustomers(st, t, 2); log(st, `${t.name} loses ${l} customers.`); break; }
    case 'charsi': { const l = loseCustomers(st, t, 3); log(st, `${t.name} loses ${l} customers.`); break; }
    case 'food_poisoning': {
      const l = loseCustomers(st, t, 1); log(st, `${t.name} loses ${l} customer.`);
      penalty(st, t, 1, 'food poisoning');
      break;
    }
    case 'snatching': {
      if (penalty(st, t, 4, 'snatching')) { const l = loseCustomers(st, t, 2); log(st, `${t.name} loses ${l} customers.`); }
      break;
    }
    case 'police_bhata': penalty(st, t, 4, 'police bhata'); break;
    case 'bad_review': steal(st, p, t, 3); break;
    case 'baal_nikla': steal(st, p, t, 1); break;
    case 'no_parking':
      t.noCustomersUntil = Math.max(t.noCustomersUntil, st.round + 1);
      log(st, `${t.name} can get no customers this round or next.`);
      break;
    case 'chef_slips':
      st.queue.push({ type: 'choice', kind: 'chef_slips', playerId: t.id, from: p.id,
        options: [{ key: 'pay', label: 'Pay 04 Coins for the treatment', cost: 4 }, { key: 'lose', label: 'Lose a turn' }] });
      break;
    case 'kachra':
      st.queue.push({ type: 'choice', kind: 'kachra', playerId: t.id, from: p.id,
        options: [{ key: 'pay', label: 'Spend 03 Coins to clean', cost: 3 }, { key: 'lose', label: 'Lose 01 customer' }] });
      break;
    case 'pay_bills':
      if (!t.active.some(x => has(x.inst, 'electric'))) {
        st.queue.push({ type: 'choice', kind: 'pay_bills', playerId: t.id, from: p.id,
          options: [{ key: 'pay', label: 'Pay 05 Coins', cost: 5 }, { key: 'discard', label: 'Discard every active ⚡ card (you have none)' }] });
      } else {
        st.queue.push({ type: 'choice', kind: 'pay_bills', playerId: t.id, from: p.id,
          options: [{ key: 'pay', label: 'Pay 05 Coins', cost: 5 }, { key: 'discard', label: 'Discard every active ⚡ card' }] });
      }
      break;
    case 'disconnected':
      for (const x of [...t.active]) if (has(x.inst, 'electric')) discardActive(st, t, x.inst.uid, 'disconnected');
      break;
    case 'wrong_order': {
      const g = (t.recipeGainsByRound[st.round] || 0) + (t.recipeGainsByRound[st.round - 1] || 0);
      const l = loseCustomers(st, t, ceilHalf(g));
      log(st, `${t.name} loses ${l} customers (half of ${g} gained through recipes).`);
      break;
    }
    case 'broken_eggs':
      discardActive(st, t, plan.cards[0], 'broken eggs');
      t.eggBanUntil = Math.max(t.eggBanUntil, st.round + 2);
      log(st, `${t.name} cannot use egg recipe cards until round ${st.round + 3}.`);
      break;
    case 'rats':
      for (const u of plan.cards) discardActive(st, t, u, 'rats');
      break;
    case 'chef_joins_rivals':
      for (const x of t.active) if (has(x.inst, 'recipe')) { x.chefRival = true; x.paidDouble = false; }
      log(st, `${t.name}'s active recipe cards now cost double upkeep.`);
      break;
    case 'unauthorized': {
      const fine = t.customers;
      if (fine === 0) { log(st, `${t.name} has no customers sitting: no fine.`); break; }
      if (penalty(st, t, fine, 'unauthorized sitting area fine')) {
        const reward = ceilHalf(fine);
        p.coins += reward;
        log(st, `${p.name} gets ${reward} coins for reporting.`);
      }
      break;
    }
    case 'child_protection':
      if (penalty(st, t, 3, 'Child Protection Authority fine')) for (const u of plan.cards) discardActive(st, t, u, 'Child Protection Authority');
      break;
    case 'hartaal':
      for (const pk of plan.picks) if (pk.uid) discardActive(st, pk.t, pk.uid, 'hartaal');
      break;
    case 'waiter_resign': {
      t.waiters.pop();
      st.waiterSupply++;
      const over = Math.max(0, t.customers - totalCapacity(t));
      if (over) loseCustomers(st, t, over);
      log(st, `${t.name}'s waiter resigns mid service${over ? ` and ${over} customer${over === 1 ? '' : 's'} leave` : ''}.`);
      break;
    }
    case 'phadda': {
      const [A, B] = plan.pair;
      st.pending = { type: 'phadda', a: A.id, b: B.id, turnOf: A.id, rounds: 0 };
      log(st, `💥 A fight breaks out between ${A.name} and ${B.name}!`);
      break;
    }
  }
  if (st.pending && st.pending.type === 'phadda') return;
  if (st.queue.length) runQueueKeepCont(st);
}
function runQueueKeepCont(st) {
  const next = st.queue.shift();
  st.pending = next;
}

// ---------------------------------------------------------------- views
function cardView(inst) { return { uid: inst.uid, id: inst.id }; }

function viewFor(st, pid) {
  const me = st.players[pid];
  const pub = st.order.map(id => {
    const p = st.players[id];
    return {
      id: p.id, name: p.name, seat: p.seat,
      coins: p.coins, customers: p.customers,
      waiters: p.waiters.length, activeWaiters: activeWaiters(st, p),
      capacity: activeCapacity(st, p), totalCapacity: totalCapacity(p),
      waitersOnLeave: p.waiters.filter(w => w.leaveUntil >= st.round).length,
      handCount: p.hand.length,
      active: p.active.map(a => ({ ...cardView(a.inst), playedRound: a.playedRound, chefRival: !!a.chefRival, paidDouble: !!a.paidDouble, upkeep: def(a.inst).payOnce ? 0 : upkeepCost(st, a) })),
      resetUsed: p.resetUsed, eliminated: p.eliminated, left: !!p.left, skipTurns: p.skipTurns,
      noCustomersUntil: p.noCustomersUntil, eggBanUntil: p.eggBanUntil,
      recipeGains: (p.recipeGainsByRound[st.round] || 0) + (p.recipeGainsByRound[st.round - 1] || 0),
      resignable: waiterResignable(p),
    };
  });
  let pending = null;
  if (st.pending) {
    const pd = st.pending;
    pending = { type: pd.type };
    if (pd.type === 'upkeep' || pd.type === 'choice') { pending.playerId = pd.playerId; pending.kind = pd.kind; pending.options = pd.options; pending.from = pd.from; }
    if (pd.type === 'counter') { pending.waiting = pd.waiting.filter(x => !pd.responded.includes(x)); pending.mine = pending.waiting.includes(pid); }
    if (pd.type === 'phadda') { pending.a = pd.a; pending.b = pd.b; pending.turnOf = pd.turnOf; pending.rounds = pd.rounds; }
  }
  const effects = {};
  for (const [k, e] of Object.entries(st.effects)) if (e.round === st.round) effects[k] = { exempt: e.exempt };
  const staffRaise = me ? effectOn(st, 'staff_raise', pid) : false;
  const nextWaiter = me ? me.waiters.length + 1 : 0;
  return {
    version: st.version,
    status: st.status, round: st.round, phase: st.phase,
    current: currentId(st), order: st.order,
    pool: st.pool, initialPool: st.initialPool, discardedCustomers: st.discardedCustomers,
    waiterSupply: st.waiterSupply,
    deckCount: st.deck.length, discardCount: st.discard.length, eventDeckCount: st.eventDeck.length,
    topDiscard: st.discard.length ? cardView(st.discard[st.discard.length - 1]) : null,
    currentEvent: st.currentEvent ? cardView(st.currentEvent) : null,
    lastEvent: st.eventDiscard.length ? cardView(st.eventDiscard[st.eventDiscard.length - 1]) : null,
    effects, finalRound: st.finalRound,
    pending, turn: st.turn,
    players: pub,
    me: me ? {
      id: me.id, hand: me.hand.map(cardView),
      hireCost: nextWaiter <= RULES.MAX_WAITERS ? RULES.HIRE_COST[nextWaiter] * (staffRaise ? 3 : 1) : null,
    } : null,
    log: st.log.slice(-120),
    result: st.result,
  };
}

module.exports = { RULES, GameError, createGame, act, viewFor, leaveGame, endByHost, _internal: { addCustomers, activeCapacity, currentId, endRound, applyEvent } };

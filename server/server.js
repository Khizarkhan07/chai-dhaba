'use strict';
// Chai Dhaba Online server: static files + WebSocket rooms. The server is the
// only authority on game state; clients send intentions and receive views.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const engine = require('./engine');
const { CARDS } = require('./cards');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, '..', 'public');
const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');
const RATE_LIMIT = Number(process.env.RATE_LIMIT) || 60; // messages per 10s per socket
const ROOM_TTL_MS = Number(process.env.ROOM_TTL_HOURS || 12) * 3600 * 1000;

// ---------------------------------------------------------------- state
const sessions = new Map(); // token -> { playerId, name }
const rooms = new Map();    // code  -> room
const sockets = new Map();  // playerId -> Set<ws>

function loadData() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const [k, v] of d.sessions || []) sessions.set(k, v);
    for (const r of d.rooms || []) { r.seenActions = new Set(r.seenActions || []); rooms.set(r.code, r); }
    console.log(`Restored ${rooms.size} rooms.`);
  } catch { /* first run */ }
}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const data = {
      sessions: [...sessions],
      rooms: [...rooms.values()].map(r => ({ ...r, seenActions: [...r.seenActions].slice(-500) })),
    };
    fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(data));
    fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
  }, 300);
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  let c;
  do { c = Array.from({ length: 6 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join(''); } while (rooms.has(c));
  return c;
}
function cleanName(n) {
  return String(n || '').replace(/[\u0000-\u001f<>"'`]/g, '').trim().slice(0, 20);
}

// ---------------------------------------------------------------- http
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/cards.json') {
    res.writeHead(200, { 'Content-Type': MIME['.json'] });
    return res.end(JSON.stringify(CARDS));
  }
  let p = url.pathname === '/' || url.pathname.startsWith('/room/') ? '/index.html' : url.pathname;
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});

// ---------------------------------------------------------------- ws
const wss = new WebSocketServer({ server });

function send(ws, msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function roomOf(pid) { for (const r of rooms.values()) if (r.players.some(p => p.id === pid)) return r; return null; }
function isConnected(pid) { const s = sockets.get(pid); return !!s && [...s].some(w => w.readyState === 1); }

function roomPublic(r) {
  return {
    code: r.code, hostId: r.hostId, status: r.status,
    players: r.players.map(p => ({ id: p.id, name: p.name, connected: isConnected(p.id) })),
  };
}
function broadcast(r) {
  for (const p of r.players) {
    const msg = { t: 'room', room: roomPublic(r), game: r.game ? engine.viewFor(r.game, p.id) : null };
    for (const ws of sockets.get(p.id) || []) send(ws, msg);
  }
}
function sendRoom(ws, pid) {
  const r = roomOf(pid);
  send(ws, { t: 'room', room: r ? roomPublic(r) : null, game: r && r.game ? engine.viewFor(r.game, pid) : null });
}

// simple per-socket rate limit
function limited(ws) {
  const now = Date.now();
  ws._hits = (ws._hits || []).filter(t => now - t < 10000);
  ws._hits.push(now);
  return ws._hits.length > RATE_LIMIT;
}

wss.on('connection', (ws) => {
  let me = null; // { token, playerId }
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (limited(ws)) return send(ws, { t: 'error', msg: 'Slow down a little.' });
    try { handle(m); } catch (e) {
      if (e instanceof engine.GameError) send(ws, { t: 'error', msg: e.message, actionId: m.actionId });
      else { console.error(e); send(ws, { t: 'error', msg: 'Server error.' }); }
    }
  });
  ws.on('close', () => {
    if (!me) return;
    const set = sockets.get(me.playerId);
    if (set) set.delete(ws);
    const r = roomOf(me.playerId);
    if (r) broadcast(r);
  });

  function handle(m) {
    if (m.t === 'hello') {
      let s = m.token && sessions.get(m.token);
      let token = m.token;
      if (!s) {
        token = crypto.randomBytes(24).toString('base64url');
        s = { playerId: 'u_' + crypto.randomBytes(9).toString('base64url'), name: '' };
        sessions.set(token, s);
      }
      if (m.name) s.name = cleanName(m.name) || s.name;
      me = { token, playerId: s.playerId };
      if (!sockets.has(s.playerId)) sockets.set(s.playerId, new Set());
      sockets.get(s.playerId).add(ws);
      save();
      send(ws, { t: 'welcome', token, playerId: s.playerId, name: s.name });
      const r = roomOf(s.playerId);
      if (r) broadcast(r); else sendRoom(ws, s.playerId);
      return;
    }
    if (!me) return send(ws, { t: 'error', msg: 'Say hello first.' });
    const s = sessions.get(me.token);
    const pid = me.playerId;

    switch (m.t) {
      case 'setName': {
        const n = cleanName(m.name);
        if (n.length < 2) throw new engine.GameError('Name must be 2–20 characters.');
        s.name = n;
        const r = roomOf(pid);
        if (r && r.status === 'waiting') { r.players.find(p => p.id === pid).name = n; broadcast(r); }
        send(ws, { t: 'welcome', token: me.token, playerId: pid, name: n });
        save();
        return;
      }
      case 'create': {
        if (!s.name || s.name.length < 2) throw new engine.GameError('Enter your name first.');
        const existing = roomOf(pid);
        if (existing && existing.status === 'playing') throw new engine.GameError('You are already in a game.');
        if (existing) leaveRoom(existing, pid);
        const r = { code: newCode(), hostId: pid, status: 'waiting', players: [{ id: pid, name: s.name }], game: null, seenActions: new Set(), lastActivity: Date.now() };
        rooms.set(r.code, r);
        broadcast(r); save();
        return;
      }
      case 'join': {
        if (!s.name || s.name.length < 2) throw new engine.GameError('Enter your name first.');
        const r = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!r) throw new engine.GameError('No room with that code.');
        if (r.players.some(p => p.id === pid)) { broadcast(r); return; }
        if (r.status !== 'waiting') throw new engine.GameError('That game has already started.');
        if (r.players.length >= engine.RULES.MAX_PLAYERS) throw new engine.GameError('That room is full (5 players).');
        const existing = roomOf(pid);
        if (existing) {
          if (existing.status === 'playing') throw new engine.GameError('You are already in a game.');
          leaveRoom(existing, pid);
        }
        r.players.push({ id: pid, name: s.name });
        r.lastActivity = Date.now();
        broadcast(r); save();
        return;
      }
      case 'leave': {
        const r = roomOf(pid);
        if (!r) return;
        if (r.status === 'playing' && r.game) {
          const next = structuredClone(r.game);
          engine.leaveGame(next, pid);
          next.version = r.game.version + 1;
          r.game = next;
          if (r.game.status === 'finished') r.status = 'finished';
          r.lastActivity = Date.now();
        }
        leaveRoom(r, pid);
        for (const w of sockets.get(pid) || []) sendRoom(w, pid);
        save();
        return;
      }
      case 'endGame': {
        const r = roomOf(pid);
        if (!r || r.hostId !== pid) throw new engine.GameError('Only the host can end the game.');
        if (r.status !== 'playing' || !r.game) throw new engine.GameError('There is no game in progress.');
        const next = structuredClone(r.game);
        engine.endByHost(next, (r.players.find(p => p.id === pid) || {}).name || 'The host');
        next.version = r.game.version + 1;
        r.game = next; r.status = 'finished'; r.lastActivity = Date.now();
        broadcast(r); save();
        return;
      }
      case 'kick': {
        const r = roomOf(pid);
        if (!r || r.hostId !== pid || r.status !== 'waiting') throw new engine.GameError('Only the host can remove players before the game starts.');
        if (m.playerId === pid) return;
        leaveRoom(r, m.playerId);
        for (const w of sockets.get(m.playerId) || []) { sendRoom(w, m.playerId); send(w, { t: 'error', msg: 'The host removed you from the room.' }); }
        save();
        return;
      }
      case 'start': {
        const r = roomOf(pid);
        if (!r || r.hostId !== pid) throw new engine.GameError('Only the host can start.');
        if (r.status !== 'waiting') throw new engine.GameError('Already started.');
        const g = engine.createGame(r.players.map(p => ({ id: p.id, name: p.name })));
        delete g._rng;
        r.game = g; r.status = 'playing'; r.lastActivity = Date.now();
        broadcast(r); save();
        return;
      }
      case 'action': {
        const r = roomOf(pid);
        if (!r || !r.game) throw new engine.GameError('You are not in a game.');
        if (m.actionId && r.seenActions.has(m.actionId)) return sendRoom(ws, pid); // duplicate
        if (typeof m.version === 'number' && m.version !== r.game.version) {
          sendRoom(ws, pid);
          throw new engine.GameError('The game moved on; your screen has been refreshed.');
        }
        const next = structuredClone(r.game);
        engine.act(next, pid, m.action || {});
        next.version = r.game.version + 1;
        r.game = next;
        if (m.actionId) r.seenActions.add(m.actionId);
        if (r.game.status === 'finished') r.status = 'finished';
        r.lastActivity = Date.now();
        broadcast(r); save();
        return;
      }
      case 'newGame': {
        const r = roomOf(pid);
        if (!r || r.hostId !== pid || r.status !== 'finished') throw new engine.GameError('Only the host can reset a finished room.');
        r.status = 'waiting'; r.game = null; r.seenActions = new Set();
        broadcast(r); save();
        return;
      }
    }
  }
});

function leaveRoom(r, pid) {
  r.players = r.players.filter(p => p.id !== pid);
  if (!r.players.length) { rooms.delete(r.code); return; }
  if (r.hostId === pid) r.hostId = r.players[0].id;
  broadcast(r);
}

setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) if (now - (r.lastActivity || 0) > ROOM_TTL_MS) rooms.delete(code);
  save();
}, 15 * 60 * 1000).unref();

loadData();
server.listen(PORT, () => console.log(`Chai Dhaba Online running at http://localhost:${PORT}`));

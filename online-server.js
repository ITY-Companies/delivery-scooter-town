'use strict';
// ---- Stack & Dash: online rooms ("servers") for playing with friends ----
// A small WebSocket relay on /online, attached to the same HTTP server that serves the game (server.js).
// Everyone still plays their own game (own physics, orders, money); a room just shares where everybody is, so friends
// see each other riding around the same town, plus quick emotes. No free-text chat, so nothing needs moderating.
//
// Client → server (JSON):
//   { t: 'hello', name, look }            who you are (name 1-16 chars, look = helmet / suit / paint for your rider)
//   { t: 'list' }                          public servers
//   { t: 'create', name, pub, map }        make a server (you join it); map = the map index it plays on
//   { t: 'join', code }                    join by 4-letter code
//   { t: 'leave' }
//   { t: 's', s: [...] }                   your position, ~10 times a second (numbers + the ride key, checked below)
//   { t: 'emote', e }                      one of EMOTES
// Server → client:
//   welcome {id} · list {rooms} · joined {code, name, map, pub, host, you, players} · pjoin {p} · pleave {id}
//   host {id} · s {id, s} · emote {id, e} · error {msg}

const { WebSocketServer } = require('ws');

const MAX_ROOMS = 200, MAX_PLAYERS = 8, MAX_MSGS_PER_SEC = 40;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';                   // no 0/O, 1/I/L mix-ups when reading a code out
const EMOTES = ['👋', '😂', '🔥', '🎉', '📦', '💨', '😱', '👍'];
const RIDES = new Set(['scooter', 'bike', 'moto', 'dirt', 'truck', 'buggy', 'pickup']);

const rooms = new Map();                                                 // code -> room
let nextId = 1;

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>`\\]/g, '').trim().slice(0, max);
const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
function cleanLook(l) {
  l = l && typeof l === 'object' ? l : {};
  const col = v => (Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : null);
  const key = v => (typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v) ? v : null);
  return { h: col(l.h), sh: col(l.sh), p: col(l.p), hat: key(l.hat), sk: key(l.sk) };
}
function newCode() {
  for (;;) {
    let c = ''; for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
}
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
const pub = c => ({ id: c.id, name: c.name, look: c.look });
function broadcast(room, msg, except) {
  const data = JSON.stringify(msg);
  for (const c of room.players.values()) if (c !== except && c.ws.readyState === 1) c.ws.send(data);
}
function roomList() {
  return [...rooms.values()].filter(r => r.pub && r.players.size < MAX_PLAYERS)
    .sort((a, b) => b.players.size - a.players.size).slice(0, 40)
    .map(r => ({ code: r.code, name: r.name, n: r.players.size, max: MAX_PLAYERS, map: r.map }));
}
function enter(c, room) {
  leave(c);
  c.room = room; room.players.set(c.id, c);
  send(c.ws, { t: 'joined', code: room.code, name: room.name, map: room.map, pub: room.pub, host: room.host, you: c.id,
    players: [...room.players.values()].filter(o => o !== c).map(pub) });
  broadcast(room, { t: 'pjoin', p: pub(c) }, c);
}
function leave(c) {
  const room = c.room; if (!room) return;
  room.players.delete(c.id); c.room = null;
  if (!room.players.size) { rooms.delete(room.code); return; }
  broadcast(room, { t: 'pleave', id: c.id });
  if (room.host === c.id) { room.host = room.players.keys().next().value; broadcast(room, { t: 'host', id: room.host }); }
}

function attachOnline(server) {
  const wss = new WebSocketServer({ server, path: '/online', maxPayload: 4096 });
  wss.on('connection', ws => {
    const c = { id: nextId++, ws, name: 'Rider', look: cleanLook(), room: null, bucket: MAX_MSGS_PER_SEC, at: Date.now() };
    send(ws, { t: 'welcome', id: c.id });
    ws.on('pong', () => { ws.waitingPong = false; });
    ws.on('message', (data, isBinary) => {
      // simple rate limit: a bucket that refills MAX_MSGS_PER_SEC a second
      const now = Date.now(); c.bucket = Math.min(MAX_MSGS_PER_SEC, c.bucket + (now - c.at) / 1000 * MAX_MSGS_PER_SEC); c.at = now;
      if (c.bucket < 1) return; c.bucket--;
      if (isBinary) return;
      let m; try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m !== 'object') return;
      switch (m.t) {
        case 's': {                                                      // position update: relay to the room
          if (!c.room || !Array.isArray(m.s) || m.s.length > 16) return;
          const s = m.s.map((v, i) => (i === 0 ? (RIDES.has(v) ? v : 'scooter') : num(v, 5000)));
          broadcast(c.room, { t: 's', id: c.id, s }, c);
          break;
        }
        case 'hello':
          c.name = clean(m.name, 16) || 'Rider'; c.look = cleanLook(m.look);
          if (c.room) broadcast(c.room, { t: 'pjoin', p: pub(c) }, c);  // (renamed / restyled while in a room)
          break;
        case 'list': send(ws, { t: 'list', rooms: roomList() }); break;
        case 'create': {
          if (rooms.size >= MAX_ROOMS) { send(ws, { t: 'error', msg: 'All servers are full right now. Try again in a minute.' }); return; }
          const room = { code: newCode(), name: clean(m.name, 24) || `${c.name}'s server`, pub: !!m.pub,
            map: Number.isInteger(m.map) && m.map >= 0 && m.map < 8 ? m.map : 0, host: c.id, players: new Map() };
          rooms.set(room.code, room); enter(c, room);
          break;
        }
        case 'join': {
          const room = rooms.get(clean(m.code, 4).toUpperCase());
          if (!room) { send(ws, { t: 'error', msg: 'No server with that code. Check the 4 letters and try again.' }); return; }
          if (room === c.room) return;
          if (room.players.size >= MAX_PLAYERS) { send(ws, { t: 'error', msg: `That server is full (${MAX_PLAYERS} players).` }); return; }
          enter(c, room);
          break;
        }
        case 'leave': leave(c); break;
        case 'emote':
          if (c.room && EMOTES.includes(m.e)) broadcast(c.room, { t: 'emote', id: c.id, e: m.e }, c);
          break;
      }
    });
    ws.on('close', () => leave(c));
    ws.on('error', () => leave(c));
  });
  // drop players whose connection died without closing (phone locked, Wi-Fi gone)
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.waitingPong) { ws.terminate(); continue; }                 // no answer to the last ping: gone (closing leaves the room)
      ws.waitingPong = true; ws.ping();
    }
  }, 30000);
  wss.on('close', () => clearInterval(beat));
  return wss;
}

module.exports = { attachOnline, EMOTES };

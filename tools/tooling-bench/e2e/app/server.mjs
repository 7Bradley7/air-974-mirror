// Tiny console/controller relay used to prove the e2e tooling (not the real server).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 4173);
const rooms = new Map(); // code -> { console: ws, players: Map<name, ws> }
const pages = { '/': 'console.html', '/console': 'console.html', '/controller': 'controller.html' };

const server = http.createServer(async (req, res) => {
  const file = pages[new URL(req.url, 'http://x').pathname];
  if (!file) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(await readFile(new URL(file, import.meta.url)));
});

const wss = new WebSocketServer({ server });
const send = (ws, msg) => ws && ws.readyState === 1 && ws.send(JSON.stringify(msg));

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === 'create') {
      const code = Math.random().toString(36).slice(2, 8).toUpperCase();
      rooms.set(code, { console: ws, players: new Map() });
      ws.room = code;
      send(ws, { type: 'created', code });
    } else if (msg.type === 'join') {
      const room = rooms.get(msg.code);
      if (!room) return send(ws, { type: 'error', reason: 'unknown-room' });
      room.players.set(msg.name, ws);
      ws.room = msg.code; ws.name = msg.name;
      send(ws, { type: 'joined' });
      send(room.console, { type: 'player-joined', name: msg.name, count: room.players.size });
    } else if (msg.type === 'input') {
      const room = rooms.get(ws.room);
      send(room?.console, { type: 'input', name: ws.name, button: msg.button });
    } else if (msg.type === 'vibrate') {
      const room = rooms.get(ws.room);
      send(room?.players.get(msg.name), { type: 'vibrate' });
    }
  });
});

server.listen(PORT, () => console.log(`e2e app on http://localhost:${PORT}`));

// Room relay server — Node.js + TypeScript (ws). Same protocol in every language.
import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';

type Msg =
  | { type: 'create' }
  | { type: 'join'; code: string; name: string }
  | { type: 'input'; button: string }
  | { type: 'vibrate'; name: string };

interface Room {
  console: WebSocket;
  players: Map<string, WebSocket>;
}
interface Client {
  room?: string;
  name?: string;
}

const MAX_PLAYERS = 8;
const rooms = new Map<string, Room>();
const clients = new WeakMap<WebSocket, Client>();

const send = (ws: WebSocket | undefined, msg: object) => {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
};

const newCode = (): string => {
  let code: string;
  do code = Math.random().toString(36).slice(2, 8).toUpperCase();
  while (rooms.has(code));
  return code;
};

function handle(ws: WebSocket, msg: Msg): void {
  const client = clients.get(ws)!;
  switch (msg.type) {
    case 'create': {
      const code = newCode();
      rooms.set(code, { console: ws, players: new Map() });
      client.room = code;
      send(ws, { type: 'created', code });
      break;
    }
    case 'join': {
      const room = rooms.get(msg.code);
      if (!room) return send(ws, { type: 'error', reason: 'unknown-room' });
      if (room.players.size >= MAX_PLAYERS) return send(ws, { type: 'error', reason: 'room-full' });
      room.players.set(msg.name, ws);
      client.room = msg.code;
      client.name = msg.name;
      send(ws, { type: 'joined' });
      send(room.console, { type: 'player-joined', name: msg.name, count: room.players.size });
      break;
    }
    case 'input': {
      const room = client.room ? rooms.get(client.room) : undefined;
      send(room?.console, { type: 'input', name: client.name, button: msg.button });
      break;
    }
    case 'vibrate': {
      const room = client.room ? rooms.get(client.room) : undefined;
      send(room?.players.get(msg.name), { type: 'vibrate' });
      break;
    }
  }
}

function leave(ws: WebSocket): void {
  const { room: code, name } = clients.get(ws) ?? {};
  const room = code ? rooms.get(code) : undefined;
  if (!room) return;
  if (room.console === ws) rooms.delete(code!);
  else if (name) room.players.delete(name);
}

const server = createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404).end(req.url === '/health' ? 'ok' : '');
});
const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  clients.set(ws, {});
  ws.on('message', (raw) => {
    try {
      handle(ws, JSON.parse(raw.toString()) as Msg);
    } catch {
      send(ws, { type: 'error', reason: 'bad-message' });
    }
  });
  ws.on('close', () => leave(ws));
});

const port = Number(process.env.PORT ?? 3000);
server.listen(port, () => console.log(`node listening on :${port}`));

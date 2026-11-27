// Room relay server — Bun native WebSocket API. Same protocol in every language.
import type { ServerWebSocket } from 'bun';

type Msg =
  | { type: 'create' }
  | { type: 'join'; code: string; name: string }
  | { type: 'input'; button: string }
  | { type: 'vibrate'; name: string };

interface Client {
  room?: string;
  name?: string;
}
type WS = ServerWebSocket<Client>;
interface Room {
  console: WS;
  players: Map<string, WS>;
}

const MAX_PLAYERS = 8;
const rooms = new Map<string, Room>();

const send = (ws: WS | undefined, msg: object) => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
};

const newCode = (): string => {
  let code: string;
  do code = Math.random().toString(36).slice(2, 8).toUpperCase();
  while (rooms.has(code));
  return code;
};

function handle(ws: WS, msg: Msg): void {
  const client = ws.data;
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

function leave(ws: WS): void {
  const { room: code, name } = ws.data;
  const room = code ? rooms.get(code) : undefined;
  if (!room) return;
  if (room.console === ws) rooms.delete(code!);
  else if (name) room.players.delete(name);
}

const port = Number(process.env.PORT ?? 3000);
Bun.serve<Client>({
  port,
  fetch(req, server) {
    if (server.upgrade(req, { data: {} })) return;
    return new URL(req.url).pathname === '/health' ? new Response('ok') : new Response('', { status: 404 });
  },
  websocket: {
    message(ws, raw) {
      try {
        handle(ws, JSON.parse(String(raw)) as Msg);
      } catch {
        send(ws, { type: 'error', reason: 'bad-message' });
      }
    },
    close: leave,
  },
});
console.log(`bun listening on :${port}`);

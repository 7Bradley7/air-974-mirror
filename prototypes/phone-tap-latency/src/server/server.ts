import { readFile } from "node:fs/promises";
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { type ClientMessage, parseClientMessage, WS_PATH } from "../shared/protocol.js";
import { type Peer, RoomManager } from "./rooms.js";

export interface ServerOptions {
  port: number;
  host?: string;
  publicDir: string;
  log?: (line: string) => void;
}

export interface RunningServer {
  port: number;
  rooms: RoomManager;
  close(): Promise<void>;
}

type Session =
  | { role: "none" }
  | { role: "console"; code: string }
  | { role: "player"; code: string; playerId: string };

const MAX_PAYLOAD_BYTES = 1024;

// Starts the HTTP server (pages, /health) and the WebSocket server on /ws.
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const log = options.log ?? (() => {});
  const rooms = new RoomManager();

  const http = createHttpServer((req, res) => {
    handleHttp(req, res, options.publicDir).catch(() => {
      res.writeHead(500).end("Internal error");
    });
  });

  const wss = new WebSocketServer({ server: http, path: WS_PATH, maxPayload: MAX_PAYLOAD_BYTES });

  wss.on("connection", (socket) => {
    let session: Session = { role: "none" };
    const peer: Peer = {
      // Sends a message to this socket if it is still open.
      send(message) {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      },
    };

    socket.on("message", (data, isBinary) => {
      const message = isBinary ? null : parseClientMessage(data.toString());
      if (!message) {
        peer.send({ type: "error", code: "BAD_MESSAGE", message: "Invalid message" });
        return;
      }
      session = handleMessage(rooms, session, message, peer, log);
    });

    socket.on("close", () => {
      handleDisconnect(rooms, session, log);
    });
  });

  await new Promise<void>((resolve) =>
    http.listen(options.port, options.host ?? "0.0.0.0", resolve),
  );
  const { port } = http.address() as AddressInfo;

  return {
    port,
    rooms,
    close: () =>
      new Promise<void>((resolve) => {
        for (const client of wss.clients) client.terminate();
        wss.close();
        http.close(() => resolve());
      }),
  };
}

// Routes one client message after checking the sender's role; returns the new session.
function handleMessage(
  rooms: RoomManager,
  session: Session,
  message: ClientMessage,
  peer: Peer,
  log: (line: string) => void,
): Session {
  const notAllowed = (): Session => {
    peer.send({ type: "error", code: "NOT_ALLOWED", message: `'${message.type}' not allowed now` });
    return session;
  };

  switch (message.type) {
    case "create": {
      if (session.role !== "none") return notAllowed();
      const room = rooms.create(peer);
      peer.send({ type: "created", code: room.code });
      log(`room ${room.code} created (${rooms.roomCount} open)`);
      return { role: "console", code: room.code };
    }

    case "join": {
      if (session.role !== "none") return notAllowed();
      const result = rooms.join(message.code, message.name, peer);
      if (!result.ok) {
        const text = result.error === "ROOM_FULL" ? "Room is full" : "No room with this code";
        peer.send({ type: "error", code: result.error, message: text });
        return session;
      }
      const { room, player } = result;
      peer.send({ type: "joined", code: room.code, playerId: player.id });
      room.console.send({ type: "playerJoined", playerId: player.id, name: player.name });
      log(`room ${room.code}: ${player.name} joined (${room.players.size} players)`);
      return { role: "player", code: room.code, playerId: player.id };
    }

    case "input": {
      if (session.role !== "player") return notAllowed();
      rooms.get(session.code)?.console.send({
        type: "input",
        playerId: session.playerId,
        seq: message.seq,
        button: message.button,
        lastRttMs: message.lastRttMs,
      });
      return session;
    }

    case "ping":
      peer.send({ type: "pong", id: message.id });
      return session;

    case "ack": {
      if (session.role !== "console") return notAllowed();
      rooms
        .get(session.code)
        ?.players.get(message.playerId)
        ?.peer.send({ type: "ack", seq: message.seq });
      return session;
    }
  }
}

// Cleans up when a socket closes: closes the room or removes the player.
function handleDisconnect(rooms: RoomManager, session: Session, log: (line: string) => void): void {
  if (session.role === "console") {
    const room = rooms.close(session.code);
    for (const player of room?.players.values() ?? []) {
      player.peer.send({ type: "roomClosed", reason: "The console left" });
    }
    log(`room ${session.code} closed (${rooms.roomCount} open)`);
  } else if (session.role === "player") {
    if (rooms.leave(session.code, session.playerId)) {
      rooms.get(session.code)?.console.send({ type: "playerLeft", playerId: session.playerId });
      log(`room ${session.code}: player left`);
    }
  }
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

const ROUTES: Record<string, string> = {
  "/": "console.html",
  "/controller": "controller.html",
};

// Serves /health, /api/lan-urls and the static files of public/.
async function handleHttp(
  req: IncomingMessage,
  res: ServerResponse,
  publicDir: string,
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" }).end('{"status":"ok"}');
    return;
  }

  if (url.pathname === "/api/lan-urls") {
    const port = (req.socket.address() as AddressInfo).port;
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(lanUrls(port)));
    return;
  }

  const relative = ROUTES[url.pathname] ?? url.pathname.slice(1);
  const file = normalize(join(publicDir, relative));
  if (!file.startsWith(normalize(publicDir) + sep)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const body = await readFile(file);
    res
      .writeHead(200, {
        "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      })
      .end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}

// Lists this machine's LAN addresses, so phones know where to connect.
export function lanUrls(port: number): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net !== undefined && net.family === "IPv4" && !net.internal)
    .map((net) => `http://${net?.address}:${port}`);
}

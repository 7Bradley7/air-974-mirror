import { performance } from "node:perf_hooks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { type RunningServer, startServer } from "../src/server/server.js";
import { type ClientMessage, MAX_PLAYERS, type ServerMessage } from "../src/shared/protocol.js";

// Test client that stores received messages so a test can await one by type.
class Client {
  readonly socket: WebSocket;
  private readonly inbox: ServerMessage[] = [];
  private waiter: (() => void) | null = null;

  constructor(port: number) {
    this.socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.socket.on("message", (data) => {
      this.inbox.push(JSON.parse(data.toString()) as ServerMessage);
      this.waiter?.();
    });
  }

  // Resolves when the socket is connected.
  open(): Promise<void> {
    return new Promise((resolve) => this.socket.once("open", () => resolve()));
  }

  // Sends a typed message, or raw text to simulate a malicious client.
  send(message: ClientMessage | string): void {
    this.socket.send(typeof message === "string" ? message : JSON.stringify(message));
  }

  // Number of unread messages of this type.
  count(type: ServerMessage["type"]): number {
    return this.inbox.filter((m) => m.type === type).length;
  }

  // Waits for the next message of this type and removes it from the inbox.
  async next<T extends ServerMessage["type"]>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    for (;;) {
      const index = this.inbox.findIndex((m) => m.type === type);
      if (index >= 0) {
        return this.inbox.splice(index, 1)[0] as Extract<ServerMessage, { type: T }>;
      }
      await new Promise<void>((resolve) => {
        this.waiter = resolve;
      });
    }
  }
}

let server: RunningServer;
const clients: Client[] = [];

// Opens a client on the test server.
async function connect(): Promise<Client> {
  const client = new Client(server.port);
  clients.push(client);
  await client.open();
  return client;
}

// Opens a console and creates a room.
async function createRoom(): Promise<{ console: Client; code: string }> {
  const console = await connect();
  console.send({ type: "create" });
  const { code } = await console.next("created");
  return { console, code };
}

// Opens a phone and joins the room.
async function joinRoom(code: string, name = "Ju"): Promise<{ phone: Client; playerId: string }> {
  const phone = await connect();
  phone.send({ type: "join", code, name });
  const { playerId } = await phone.next("joined");
  return { phone, playerId };
}

beforeEach(async () => {
  server = await startServer({ port: 0, host: "127.0.0.1", publicDir: "public" });
});

afterEach(async () => {
  for (const client of clients.splice(0)) client.socket.terminate();
  await server.close();
});

describe("realtime server", () => {
  it("relays a press to the console and the console's ack back to the phone", async () => {
    const { console, code } = await createRoom();
    const { phone, playerId } = await joinRoom(code);
    expect(await console.next("playerJoined")).toEqual({
      type: "playerJoined",
      playerId,
      name: "Ju",
    });

    phone.send({ type: "input", seq: 1, button: "A", lastRttMs: null });
    expect(await console.next("input")).toEqual({
      type: "input",
      playerId,
      seq: 1,
      button: "A",
      lastRttMs: null,
    });

    console.send({ type: "ack", playerId, seq: 1 });
    expect(await phone.next("ack")).toEqual({ type: "ack", seq: 1 });
  });

  it("routes each phone's input to its own room only", async () => {
    const roomA = await createRoom();
    const roomB = await createRoom();
    const { phone } = await joinRoom(roomA.code);
    await joinRoom(roomB.code);

    phone.send({ type: "input", seq: 7, button: "B", lastRttMs: null });
    expect((await roomA.console.next("input")).seq).toBe(7);
    roomB.console.send({ type: "create" });
    await roomB.console.next("error");
    expect(roomB.console.count("input")).toBe(0);
  });

  it("measures a round trip well under 100 ms on loopback", async () => {
    const { console, code } = await createRoom();
    const { phone } = await joinRoom(code);
    console.socket.on("message", (data) => {
      const message = JSON.parse(data.toString()) as ServerMessage;
      if (message.type === "input") {
        console.send({ type: "ack", playerId: message.playerId, seq: message.seq });
      }
    });

    const rtts: number[] = [];
    for (let seq = 1; seq <= 50; seq++) {
      const start = performance.now();
      phone.send({ type: "input", seq, button: "A", lastRttMs: null });
      await phone.next("ack");
      rtts.push(performance.now() - start);
    }
    rtts.sort((a, b) => a - b);
    expect(rtts[Math.ceil(0.95 * rtts.length) - 1]).toBeLessThan(100);
  });

  it("answers a keep-alive ping with a pong, to the sender only", async () => {
    const { console, code } = await createRoom();
    const { phone } = await joinRoom(code);
    phone.send({ type: "ping", id: 42 });
    expect(await phone.next("pong")).toEqual({ type: "pong", id: 42 });
    console.send({ type: "create" });
    await console.next("error");
    expect(console.count("pong")).toBe(0);
  });

  it("refuses an unknown room and a full room", async () => {
    const lost = await connect();
    lost.send({ type: "join", code: "ZZZZ", name: "Ju" });
    expect((await lost.next("error")).code).toBe("ROOM_NOT_FOUND");

    const { code } = await createRoom();
    for (let i = 0; i < MAX_PLAYERS; i++) await joinRoom(code, `p${i}`);
    const late = await connect();
    late.send({ type: "join", code, name: "late" });
    expect((await late.next("error")).code).toBe("ROOM_FULL");
  });

  it("rejects invalid messages and actions from the wrong role", async () => {
    const { console, code } = await createRoom();
    const { phone } = await joinRoom(code);

    phone.send("{not json");
    expect((await phone.next("error")).code).toBe("BAD_MESSAGE");

    phone.send({ type: "ack", playerId: "x", seq: 1 });
    expect((await phone.next("error")).code).toBe("NOT_ALLOWED");

    console.send({ type: "input", seq: 1, button: "A", lastRttMs: null });
    expect((await console.next("error")).code).toBe("NOT_ALLOWED");
  });

  it("rejects an input with an unknown button", async () => {
    const { code } = await createRoom();
    const { phone } = await joinRoom(code);
    phone.send(JSON.stringify({ type: "input", seq: 1, button: "Z", lastRttMs: null }));
    expect((await phone.next("error")).code).toBe("BAD_MESSAGE");
  });

  it("tells the console when a phone leaves, and the phones when the console leaves", async () => {
    const { console, code } = await createRoom();
    const first = await joinRoom(code, "first");
    const second = await joinRoom(code, "second");

    first.phone.socket.close();
    expect(await console.next("playerLeft")).toEqual({
      type: "playerLeft",
      playerId: first.playerId,
    });

    console.socket.close();
    expect((await second.phone.next("roomClosed")).type).toBe("roomClosed");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(server.rooms.roomCount).toBe(0);
  });

  it("serves the pages and the health check", async () => {
    const base = `http://127.0.0.1:${server.port}`;
    expect((await fetch(`${base}/health`)).status).toBe(200);
    expect(await (await fetch(`${base}/`)).text()).toContain("console.js");
    expect(await (await fetch(`${base}/controller`)).text()).toContain("controller.js");
    expect((await fetch(`${base}/..%2Fpackage.json`)).status).not.toBe(200);
  });
});

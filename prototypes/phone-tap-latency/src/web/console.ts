import { formatMs, LATENCY_TARGET_MS } from "../shared/latency.js";
import type { Button, ServerMessage } from "../shared/protocol.js";
import { Connection, element } from "./connection.js";

interface PlayerTile {
  root: HTMLElement;
  presses: HTMLElement;
  rtt: HTMLElement;
  count: number;
}

const tiles = new Map<string, PlayerTile>();
const statusEl = element("status");
const codeEl = element("room-code");
const joinUrlEl = element<HTMLAnchorElement>("join-url");
const playersEl = element("players");
const emptyEl = element("empty");

const connection = new Connection({
  onOpen: () => {
    statusEl.textContent = "Connected, creating a room…";
    connection.send({ type: "create" });
  },
  onClose: () => {
    statusEl.textContent = "Disconnected from the server. Reload the page to create a new room.";
  },
  onMessage: handle,
});

// Reacts to each message from the server.
function handle(message: ServerMessage): void {
  switch (message.type) {
    case "created":
      codeEl.textContent = message.code;
      statusEl.textContent = "Waiting for players";
      void showJoinUrl(message.code);
      break;
    case "playerJoined":
      addTile(message.playerId, message.name);
      break;
    case "playerLeft":
      tiles.get(message.playerId)?.root.remove();
      tiles.delete(message.playerId);
      emptyEl.hidden = tiles.size > 0;
      break;
    case "input":
      react(message.playerId, message.button, message.lastRttMs);
      ackAfterPaint(message.playerId, message.seq);
      break;
    case "error":
      statusEl.textContent = `Error: ${message.message}`;
      break;
    default:
      break;
  }
}

// Flashes the player's tile and shows the latency the phone reported.
function react(playerId: string, button: Button, lastRttMs: number | null): void {
  const tile = tiles.get(playerId);
  if (!tile) return;
  tile.count++;
  tile.presses.textContent = String(tile.count);
  tile.root.dataset.button = button;
  tile.root.classList.remove("flash");
  void tile.root.offsetWidth;
  tile.root.classList.add("flash");

  if (lastRttMs !== null) {
    tile.rtt.textContent = formatMs(lastRttMs);
    tile.rtt.classList.toggle("over-target", lastRttMs >= LATENCY_TARGET_MS);
  }
}

// Acks once the reaction is painted, so the phone's round trip includes rendering.
function ackAfterPaint(playerId: string, seq: number): void {
  const ack = () => connection.send({ type: "ack", playerId, seq });
  if (document.visibilityState !== "visible") {
    ack();
    return;
  }
  requestAnimationFrame(() => {
    setTimeout(ack, 0);
  });
}

// Creates a player's tile (textContent only: names come from phones).
function addTile(playerId: string, name: string): void {
  const root = document.createElement("li");
  root.className = "player";
  const nameEl = document.createElement("span");
  nameEl.className = "name";
  nameEl.textContent = name;
  const presses = document.createElement("span");
  presses.className = "presses";
  presses.textContent = "0";
  const rtt = document.createElement("span");
  rtt.className = "rtt";
  rtt.textContent = "–";
  rtt.title = "Last round trip measured by this phone (dev mode)";
  root.append(nameEl, presses, rtt);
  playersEl.append(root);
  tiles.set(playerId, { root, presses, rtt, count: 0 });
  emptyEl.hidden = true;
}

// Shows the URL to open on a phone, using the LAN address instead of localhost.
async function showJoinUrl(code: string): Promise<void> {
  let origin = location.origin;
  if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
    try {
      const urls = (await (await fetch("/api/lan-urls")).json()) as string[];
      origin = urls[0] ?? origin;
    } catch {}
  }
  const url = `${origin}/controller?code=${code}`;
  joinUrlEl.href = url;
  joinUrlEl.textContent = url;
}

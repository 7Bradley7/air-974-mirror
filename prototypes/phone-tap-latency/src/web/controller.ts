import { formatMs, LATENCY_TARGET_MS, LatencyWindow } from "../shared/latency.js";
import { BUTTONS, type Button, MAX_NAME_LENGTH, type ServerMessage } from "../shared/protocol.js";
import { Connection, element } from "./connection.js";

const joinForm = element<HTMLFormElement>("join-form");
const codeInput = element<HTMLInputElement>("code");
const nameInput = element<HTMLInputElement>("name");
const pad = element("pad");
const statusEl = element("status");
const lastEl = element("lat-last");
const medianEl = element("lat-median");
const p95El = element("lat-p95");
const countEl = element("lat-count");
const lostEl = element("lat-lost");
const networkEl = element("lat-network");
const keepAliveEl = element("keepalive");

codeInput.value = new URLSearchParams(location.search).get("code") ?? "";
nameInput.maxLength = MAX_NAME_LENGTH;

const pending = new Map<number, number>();
const latency = new LatencyWindow(100);
let lost = 0;
let seq = 0;
let connection: Connection | null = null;

const KEEP_ALIVE_MS = 100;
const keepAliveEnabled = new URLSearchParams(location.search).get("keepalive") !== "0";
const pings = new Map<number, number>();
const network = new LatencyWindow(100);
let pingId = 0;
keepAliveEl.textContent = keepAliveEnabled ? "on" : "off";

// Every 100 ms: count lost presses and ping to keep the phone's Wi-Fi awake.
setInterval(() => {
  dropStalePending(performance.now());
  if (!keepAliveEnabled || !connection || pad.hidden || document.visibilityState !== "visible") {
    return;
  }
  pingId++;
  pings.set(pingId, performance.now());
  connection.send({ type: "ping", id: pingId });
  if (pings.size > 50) pings.clear();
}, KEEP_ALIVE_MS);

// Records the network-only round trip (phone to server).
function onPong(id: number): void {
  const sentAt = pings.get(id);
  if (sentAt === undefined) return;
  pings.delete(id);
  network.add(performance.now() - sentAt);
  networkEl.textContent = formatMs(network.p95);
}

joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (connection) return;
  statusEl.textContent = "Connecting…";
  connection = new Connection({
    onOpen: () =>
      connection?.send({ type: "join", code: codeInput.value, name: nameInput.value || "Player" }),
    onClose: () => {
      statusEl.textContent = "Disconnected. Reload the page to join again.";
      pad.hidden = true;
    },
    onMessage: handle,
  });
});

// Reacts to each message from the server.
function handle(message: ServerMessage): void {
  switch (message.type) {
    case "joined":
      statusEl.textContent = `Room ${message.code}`;
      joinForm.hidden = true;
      pad.hidden = false;
      break;
    case "ack":
      onAck(message.seq);
      break;
    case "pong":
      onPong(message.id);
      break;
    case "roomClosed":
      statusEl.textContent = `Room closed: ${message.reason}`;
      pad.hidden = true;
      break;
    case "error":
      statusEl.textContent = message.message;
      break;
    default:
      break;
  }
}

for (const button of BUTTONS) {
  const el = element<HTMLButtonElement>(`btn-${button}`);
  el.addEventListener("pointerdown", (event) => press(button, event));
  el.addEventListener("contextmenu", (event) => event.preventDefault());
}

// Sends a press, keeping the touch time (event.timeStamp) on the phone.
function press(button: Button, event: PointerEvent): void {
  event.preventDefault();
  if (!connection) return;
  const now = performance.now();
  const pressedAt = event.timeStamp > 0 && event.timeStamp <= now ? event.timeStamp : now;

  seq++;
  pending.set(seq, pressedAt);
  connection.send({ type: "input", seq, button, lastRttMs: latency.last });
  navigator.vibrate?.(10);
  dropStalePending(now);
}

// Computes the round trip of an acknowledged press.
function onAck(ackSeq: number): void {
  const pressedAt = pending.get(ackSeq);
  if (pressedAt === undefined) return;
  pending.delete(ackSeq);
  latency.add(performance.now() - pressedAt);
  renderLatency();
}

// Counts presses with no ack after 5 s as lost.
function dropStalePending(now: number): void {
  for (const [key, pressedAt] of pending) {
    if (now - pressedAt > 5_000) {
      pending.delete(key);
      lost++;
      lostEl.textContent = String(lost);
      lostEl.classList.add("over-target");
    }
  }
}

// Updates the latency figures on screen.
function renderLatency(): void {
  lastEl.textContent = formatMs(latency.last);
  medianEl.textContent = formatMs(latency.median);
  p95El.textContent = formatMs(latency.p95);
  countEl.textContent = String(latency.count);
  const p95 = latency.p95 ?? 0;
  p95El.classList.toggle("over-target", p95 >= LATENCY_TARGET_MS);
}

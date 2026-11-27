import { performance } from "node:perf_hooks";
import { WebSocket } from "ws";
import { formatMs, LatencyWindow } from "../shared/latency.js";
import { type ClientMessage, type ServerMessage, WS_PATH } from "../shared/protocol.js";

const [code, rateArg, secondsArg] = process.argv.slice(2);
if (!code) {
  console.error("Usage: npm run bot -- <ROOM_CODE> [pressesPerSecond=10] [seconds=10]");
  process.exit(1);
}
const rate = Number(rateArg ?? 10);
const seconds = Number(secondsArg ?? 10);
const url = process.env.SERVER_URL ?? `ws://localhost:3000${WS_PATH}`;

const latency = new LatencyWindow(100_000);
const pending = new Map<number, number>();
let seq = 0;
let sent = 0;

const socket = new WebSocket(url);
const send = (message: ClientMessage) => socket.send(JSON.stringify(message));

socket.on("open", () => send({ type: "join", code, name: "bot" }));
socket.on("error", (error) => {
  console.error(`Cannot reach ${url}: ${error.message}`);
  process.exit(1);
});

socket.on("message", (data) => {
  const message = JSON.parse(data.toString()) as ServerMessage;
  if (message.type === "error" || message.type === "roomClosed") {
    console.error(`Server: ${message.type === "error" ? message.message : message.reason}`);
    process.exit(1);
  }
  if (message.type === "joined") start();
  if (message.type === "ack") {
    const pressedAt = pending.get(message.seq);
    if (pressedAt !== undefined) {
      pending.delete(message.seq);
      latency.add(performance.now() - pressedAt);
    }
  }
});

// Sends presses at the chosen rate, then prints the latency summary.
function start(): void {
  console.log(`Joined ${code} on ${url}: ${rate} presses/s for ${seconds} s`);
  const timer = setInterval(() => {
    seq++;
    pending.set(seq, performance.now());
    send({ type: "input", seq, button: seq % 2 ? "A" : "B", lastRttMs: latency.last });
    sent++;
  }, 1000 / rate);

  setTimeout(() => {
    clearInterval(timer);
    setTimeout(() => {
      console.log(
        `sent ${sent} · acked ${latency.count} · lost ${sent - latency.count} · median ${formatMs(latency.median)} · ` +
          `p95 ${formatMs(latency.p95)} · p99 ${formatMs(latency.percentile(99))} · ` +
          `max ${formatMs(latency.percentile(100))}`,
      );
      socket.close();
    }, 1000);
  }, seconds * 1000);
}

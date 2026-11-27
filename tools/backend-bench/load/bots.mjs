// Load bots: each room = 1 bot console + N bot phones speaking the real protocol.
// Latency = phone sends input -> server -> console -> server -> phone receives "vibrate".
// Usage: node load/bots.mjs <ws-url> --rooms=50 --players=8 --rate=10 --seconds=30
import WebSocket from 'ws';

const [, , url = 'ws://localhost:4173', ...rest] = process.argv;
const opt = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, Number(v)]));
const { rooms = 50, players = 8, rate = 10, seconds = 30 } = opt;

const open = () => new Promise((res, rej) => { const ws = new WebSocket(url); ws.once('open', () => res(ws)); ws.once('error', rej); });
const once = (ws, type) => new Promise((res) => { const h = (d) => { const m = JSON.parse(d); if (m.type === type) { ws.off('message', h); res(m); } }; ws.on('message', h); });
const pct = (a, p) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p / 100 * a.length))] : NaN;

const latencies = []; let errors = 0; const sockets = [];
const t0 = performance.now();
for (let r = 0; r < rooms; r += 1) {
  const screen = await open(); sockets.push(screen);
  screen.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'input') screen.send(JSON.stringify({ type: 'vibrate', name: m.name })); });
  screen.send(JSON.stringify({ type: 'create' }));
  const { code } = await once(screen, 'created');
  for (let p = 0; p < players; p += 1) {
    const phone = await open().catch(() => { errors += 1; return null; });
    if (!phone) continue;
    sockets.push(phone);
    phone.send(JSON.stringify({ type: 'join', code, name: `bot${p}` }));
    await once(phone, 'joined');
    phone.pending = [];
    phone.on('message', (d) => { if (JSON.parse(d).type === 'vibrate') { const s = phone.pending.shift(); if (s) latencies.push(performance.now() - s); } });
    phone.on('close', () => { errors += 1; });
  }
}
const setupMs = performance.now() - t0;
const phones = sockets.filter((s) => s.pending);
const timers = phones.map((ph) => setInterval(() => { ph.pending.push(performance.now()); ph.send(JSON.stringify({ type: 'input', button: 'A' })); }, 1000 / rate));
await new Promise((r) => setTimeout(r, seconds * 1000));
timers.forEach(clearInterval);
await new Promise((r) => setTimeout(r, 500));
const lost = phones.reduce((n, p) => n + p.pending.length, 0);
sockets.forEach((s) => s.removeAllListeners('close').close());
console.log(`rooms=${rooms} players/room=${players} sockets=${sockets.length} rate=${rate}/s/player duration=${seconds}s setup=${(setupMs / 1000).toFixed(1)}s`);
console.log(`round trips=${latencies.length} median=${pct(latencies, 50).toFixed(1)}ms p95=${pct(latencies, 95).toFixed(1)}ms p99=${pct(latencies, 99).toFixed(1)}ms unanswered=${lost} errors=${errors}`);
process.exit(0);

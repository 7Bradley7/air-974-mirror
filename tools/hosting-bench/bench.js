// Hosting benchmark measurement script.
// Usage: node bench.js <test> <url> [options]
//   rtt   : 1000 round trips, prints median / p95 / max
//   cold  : wake-up time (run after >= 20 min without any traffic)
//   soak  : keeps one connection open for 30 min, 1 message every 2 s
//   load  : 50 concurrent clients, 1 message / 100 ms each for 60 s
//   all   : rtt then load (not cold or soak, which take time)
// <url> = the service address, e.g. https://hosting-bench.onrender.com
import WebSocket from 'ws';

const [, , test, rawUrl, ...rest] = process.argv;
const opts = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')));

if (!test || !rawUrl) {
  console.log('Usage: node bench.js <rtt|cold|soak|load|all> <url> [--count=1000] [--minutes=30] [--clients=50] [--seconds=60]');
  process.exit(1);
}

const httpUrl = rawUrl.replace(/\/$/, '');
const wsUrl = httpUrl.replace(/^http/, 'ws');

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const fmt = (n) => `${n.toFixed(1)} ms`;
const now = () => performance.now();

const open = (url) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url);
  ws.once('open', () => resolve(ws));
  ws.once('error', reject);
});

// Sends a message and waits for its echo.
const echo = (ws, payload) => new Promise((resolve, reject) => {
  const t0 = now();
  const onMsg = (data) => {
    if (data.toString() === payload) {
      ws.off('message', onMsg);
      resolve(now() - t0);
    }
  };
  ws.on('message', onMsg);
  ws.send(payload, (err) => err && reject(err));
});

async function rtt() {
  const count = Number(opts.count || 1000);
  console.log(`\n== RTT: ${count} round trips to ${wsUrl}`);
  const ws = await open(wsUrl);
  const samples = [];
  for (let i = 0; i < count; i += 1) samples.push(await echo(ws, `ping-${i}`));
  ws.close();
  const median = pct(samples, 50);
  console.log(`median ${fmt(median)} · p95 ${fmt(pct(samples, 95))} · max ${fmt(Math.max(...samples))}`);
  console.log(median < 60 ? 'OK (threshold < 60 ms median)' : 'KO (threshold < 60 ms median)');
  return { median, p95: pct(samples, 95) };
}

async function cold() {
  console.log(`\n== Cold start: first request to ${httpUrl}/health`);
  const t0 = now();
  const res = await fetch(`${httpUrl}/health`);
  const httpMs = now() - t0;
  const body = await res.json().catch(() => ({}));
  const t1 = now();
  const ws = await open(wsUrl);
  const wsMs = now() - t1;
  ws.close();
  console.log(`HTTP /health: ${(httpMs / 1000).toFixed(1)} s (server uptime ${body.uptimeSeconds ?? '?'} s)`);
  console.log(`WebSocket open right after: ${fmt(wsMs)}`);
  console.log(httpMs < 60_000 ? 'OK (threshold < 60 s)' : 'KO (threshold < 60 s)');
  if ((body.uptimeSeconds ?? 0) > 60) console.log('Warning: uptime > 60 s, the server was not asleep. Retry after 20 min without traffic.');
}

async function soak() {
  const minutes = Number(opts.minutes || 30);
  console.log(`\n== Long-lived connection: ${minutes} min, 1 message / 2 s`);
  const ws = await open(wsUrl);
  let disconnected = false;
  ws.on('close', (code) => { disconnected = true; console.log(`Disconnected! code ${code}`); });
  const end = Date.now() + minutes * 60_000;
  let sent = 0;
  while (Date.now() < end && !disconnected) {
    await echo(ws, `soak-${sent}`);
    sent += 1;
    if (sent % 150 === 0) console.log(`  ${Math.round(sent * 2 / 60)} min ok`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (!disconnected) ws.close();
  console.log(disconnected ? `KO: dropped after ${sent} messages` : `OK: ${sent} messages with no drop`);
}

async function load() {
  const clients = Number(opts.clients || 50);
  const seconds = Number(opts.seconds || 60);
  console.log(`\n== Load: ${clients} clients, 1 msg / 100 ms each, ${seconds} s`);
  let errors = 0;
  const samples = [];
  const sockets = await Promise.all(Array.from({ length: clients }, () => open(wsUrl).catch(() => { errors += 1; return null; })));
  const alive = sockets.filter(Boolean);
  alive.forEach((ws) => ws.on('close', () => { errors += 1; }));
  const end = Date.now() + seconds * 1000;
  await Promise.all(alive.map(async (ws, id) => {
    let i = 0;
    while (Date.now() < end) {
      try { samples.push(await echo(ws, `c${id}-${i}`)); } catch { errors += 1; break; }
      i += 1;
      await new Promise((r) => setTimeout(r, 100));
    }
  }));
  alive.forEach((ws) => ws.removeAllListeners('close').close());
  console.log(`${alive.length}/${clients} connected · ${samples.length} messages · median ${fmt(pct(samples, 50))} · p95 ${fmt(pct(samples, 95))}`);
  console.log(errors === 0 ? 'OK (no errors)' : `KO (${errors} errors)`);
}

const tests = { rtt, cold, soak, load, all: async () => { await rtt(); await load(); } };
if (!tests[test]) { console.error(`Unknown test: ${test}`); process.exit(1); }
tests[test]().then(() => process.exit(0)).catch((e) => { console.error('Error:', e.message); process.exit(1); });

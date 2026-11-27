// Minimal test server: HTTP /health + WebSocket echo.
// It sends every received message back as is, which lets us measure the round trip.
import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT || 3000;
const startedAt = Date.now();
let totalConnections = 0;

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: 'ok',
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      openConnections: wss.clients.size,
      totalConnections,
    }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('hosting-bench: WebSocket echo server. GET /health for status.\n');
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  totalConnections += 1;
  ws.on('message', (data) => ws.send(data));
});

// Server-side ping every 25 s: stops proxies from closing a silent connection.
setInterval(() => {
  for (const ws of wss.clients) ws.ping();
}, 25_000).unref();

server.listen(PORT, () => {
  console.log(`hosting-bench listening on :${PORT}`);
});

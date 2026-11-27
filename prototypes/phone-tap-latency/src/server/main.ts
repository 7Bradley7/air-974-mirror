import { fileURLToPath } from "node:url";
import { lanUrls, startServer } from "./server.js";

const port = Number(process.env.PORT ?? 3000);
const publicDir = fileURLToPath(new URL("../../public", import.meta.url));

const server = await startServer({
  port,
  publicDir,
  log: (line) => console.log(`[server] ${line}`),
});

console.log(`[server] listening on port ${server.port}`);
console.log(`[server] console on this computer: http://localhost:${server.port}/`);
for (const url of lanUrls(server.port)) {
  console.log(`[server] from a phone on the same Wi-Fi: ${url}/controller`);
}

// Closes the server cleanly on Ctrl+C or when Render stops the container.
const shutdown = () => {
  console.log("[server] shutting down");
  server.close().then(
    () => process.exit(0),
    () => process.exit(1),
  );
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

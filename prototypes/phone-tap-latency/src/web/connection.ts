import { type ClientMessage, type ServerMessage, WS_PATH } from "../shared/protocol.js";

// WebSocket URL of the server: same host as the page, or ?server= override.
export function serverUrl(): string {
  const override = new URLSearchParams(location.search).get("server");
  if (override) return override;
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}${WS_PATH}`;
}

// Typed wrapper around the browser's native WebSocket (seed of the SDK client).
export class Connection {
  private readonly socket: WebSocket;

  constructor(handlers: {
    onOpen: () => void;
    onMessage: (message: ServerMessage) => void;
    onClose: () => void;
  }) {
    this.socket = new WebSocket(serverUrl());
    this.socket.addEventListener("open", handlers.onOpen);
    this.socket.addEventListener("close", handlers.onClose);
    this.socket.addEventListener("message", (event) => {
      handlers.onMessage(JSON.parse(String(event.data)) as ServerMessage);
    });
  }

  // Sends a message if the socket is open.
  send(message: ClientMessage): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}

// Gets an element by id, or throws if the HTML is missing it.
export function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

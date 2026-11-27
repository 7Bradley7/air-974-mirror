export const MAX_PLAYERS = 8;
export const ROOM_CODE_LENGTH = 4;
export const MAX_NAME_LENGTH = 16;
export const WS_PATH = "/ws";

export const BUTTONS = ["A", "B", "C"] as const;
export type Button = (typeof BUTTONS)[number];

export type ClientMessage =
  | { type: "create" }
  | { type: "join"; code: string; name: string }
  | { type: "input"; seq: number; button: Button; lastRttMs: number | null }
  | { type: "ack"; playerId: string; seq: number }
  | { type: "ping"; id: number };

export type ErrorCode = "BAD_MESSAGE" | "ROOM_NOT_FOUND" | "ROOM_FULL" | "NOT_ALLOWED";

export type ServerMessage =
  | { type: "created"; code: string }
  | { type: "joined"; code: string; playerId: string }
  | { type: "playerJoined"; playerId: string; name: string }
  | { type: "playerLeft"; playerId: string }
  | { type: "input"; playerId: string; seq: number; button: Button; lastRttMs: number | null }
  | { type: "ack"; seq: number }
  | { type: "pong"; id: number }
  | { type: "roomClosed"; reason: string }
  | { type: "error"; code: ErrorCode; message: string };

const MAX_SEQ = 2 ** 31 - 1;
const MAX_REPORTED_RTT_MS = 60_000;

// Checks that a value is a valid sequence number (integer, positive).
function isSeq(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_SEQ;
}

// Checks that a value is one of the known buttons.
function isButton(value: unknown): value is Button {
  return typeof value === "string" && (BUTTONS as readonly string[]).includes(value);
}

// Checks the latency a phone reports: null or a sane number of ms.
function isReportedRtt(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= MAX_REPORTED_RTT_MS)
  );
}

// Validates an untrusted client message and rebuilds it clean; null if invalid.
export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const msg = data as Record<string, unknown>;

  switch (msg.type) {
    case "create":
      return { type: "create" };

    case "join": {
      if (typeof msg.code !== "string" || typeof msg.name !== "string") return null;
      const code = msg.code.trim().toUpperCase();
      const name = msg.name.trim();
      if (code.length !== ROOM_CODE_LENGTH) return null;
      if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null;
      return { type: "join", code, name };
    }

    case "input":
      if (!isSeq(msg.seq) || !isButton(msg.button) || !isReportedRtt(msg.lastRttMs)) return null;
      return { type: "input", seq: msg.seq, button: msg.button, lastRttMs: msg.lastRttMs };

    case "ack":
      if (typeof msg.playerId !== "string" || msg.playerId.length > 64 || !isSeq(msg.seq)) {
        return null;
      }
      return { type: "ack", playerId: msg.playerId, seq: msg.seq };

    case "ping":
      if (!isSeq(msg.id)) return null;
      return { type: "ping", id: msg.id };

    default:
      return null;
  }
}

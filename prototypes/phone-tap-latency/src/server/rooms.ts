import { randomUUID } from "node:crypto";
import {
  type ErrorCode,
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  type ServerMessage,
} from "../shared/protocol.js";

// Anything we can send a message to (a socket, or a stub in tests).
export interface Peer {
  send(message: ServerMessage): void;
}

export interface Player {
  readonly id: string;
  readonly name: string;
  readonly peer: Peer;
}

export interface Room {
  readonly code: string;
  readonly console: Peer;
  readonly players: Map<string, Player>;
}

export type JoinResult =
  | { ok: true; room: Room; player: Player }
  | { ok: false; error: Extract<ErrorCode, "ROOM_NOT_FOUND" | "ROOM_FULL"> };

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";

// In-memory registry of rooms and their players.
export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly random: () => number = Math.random) {}

  // Number of open rooms.
  get roomCount(): number {
    return this.rooms.size;
  }

  // Finds a room by its code.
  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  // Opens a room owned by this console.
  create(consolePeer: Peer): Room {
    const room: Room = { code: this.newCode(), console: consolePeer, players: new Map() };
    this.rooms.set(room.code, room);
    return room;
  }

  // Adds a player, unless the room is unknown or full.
  join(code: string, name: string, peer: Peer): JoinResult {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: "ROOM_NOT_FOUND" };
    if (room.players.size >= MAX_PLAYERS) return { ok: false, error: "ROOM_FULL" };
    const player: Player = { id: randomUUID(), name, peer };
    room.players.set(player.id, player);
    return { ok: true, room, player };
  }

  // Removes a player from a room.
  leave(code: string, playerId: string): boolean {
    return this.rooms.get(code)?.players.delete(playerId) ?? false;
  }

  // Deletes a room and returns it.
  close(code: string): Room | undefined {
    const room = this.rooms.get(code);
    this.rooms.delete(code);
    return room;
  }

  // Draws a free 4-letter code (no I or O, easy to read on a TV).
  private newCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }
}

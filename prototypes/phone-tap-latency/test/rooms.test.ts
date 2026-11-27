import { describe, expect, it } from "vitest";
import { type Peer, RoomManager } from "../src/server/rooms.js";
import { MAX_PLAYERS } from "../src/shared/protocol.js";

// Peer that ignores messages: room rules need no network.
const peer = (): Peer => ({ send: () => {} });

describe("RoomManager", () => {
  it("creates rooms with a 4-letter code without I or O", () => {
    const rooms = new RoomManager();
    for (let i = 0; i < 200; i++) expect(rooms.create(peer()).code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(rooms.roomCount).toBe(200);
  });

  it("retries when a code is already taken", () => {
    const draws = [0, 0, 0, 0, 0, 0, 0, 0, 0.05, 0.05, 0.05, 0.05];
    const rooms = new RoomManager(() => draws.shift() ?? 0.5);
    expect(rooms.create(peer()).code).toBe("AAAA");
    expect(rooms.create(peer()).code).toBe("BBBB");
  });

  it("lets up to 8 players join, then refuses", () => {
    const rooms = new RoomManager();
    const { code } = rooms.create(peer());
    for (let i = 0; i < MAX_PLAYERS; i++) expect(rooms.join(code, `p${i}`, peer()).ok).toBe(true);
    expect(rooms.join(code, "late", peer())).toEqual({ ok: false, error: "ROOM_FULL" });
  });

  it("refuses an unknown code", () => {
    expect(new RoomManager().join("ZZZZ", "Ju", peer())).toEqual({
      ok: false,
      error: "ROOM_NOT_FOUND",
    });
  });

  it("frees a seat when a player leaves and forgets a closed room", () => {
    const rooms = new RoomManager();
    const { code } = rooms.create(peer());
    const joined = rooms.join(code, "Ju", peer());
    if (!joined.ok) throw new Error("join failed");
    expect(rooms.leave(code, joined.player.id)).toBe(true);
    expect(rooms.get(code)?.players.size).toBe(0);
    rooms.close(code);
    expect(rooms.get(code)).toBeUndefined();
  });
});

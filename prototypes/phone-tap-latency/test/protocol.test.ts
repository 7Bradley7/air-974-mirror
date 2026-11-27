import { describe, expect, it } from "vitest";
import { parseClientMessage } from "../src/shared/protocol.js";

describe("parseClientMessage", () => {
  it("accepts each valid message type", () => {
    expect(parseClientMessage('{"type":"create"}')).toEqual({ type: "create" });
    expect(parseClientMessage('{"type":"join","code":"abcd","name":" Ju "}')).toEqual({
      type: "join",
      code: "ABCD",
      name: "Ju",
    });
    expect(parseClientMessage('{"type":"input","seq":1,"button":"A","lastRttMs":12.5}')).toEqual({
      type: "input",
      seq: 1,
      button: "A",
      lastRttMs: 12.5,
    });
    expect(parseClientMessage('{"type":"ack","playerId":"p1","seq":3}')).toEqual({
      type: "ack",
      playerId: "p1",
      seq: 3,
    });
  });

  it("accepts a keep-alive ping", () => {
    expect(parseClientMessage('{"type":"ping","id":4}')).toEqual({ type: "ping", id: 4 });
  });

  it("drops unknown extra fields", () => {
    expect(parseClientMessage('{"type":"create","admin":true}')).toEqual({ type: "create" });
  });

  it.each([
    ["not JSON", "{oops"],
    ["not an object", "42"],
    ["an array", "[]"],
    ["unknown type", '{"type":"hack"}'],
    ["code too short", '{"type":"join","code":"AB","name":"Ju"}'],
    ["empty name", '{"type":"join","code":"ABCD","name":"   "}'],
    ["name too long", `{"type":"join","code":"ABCD","name":"${"x".repeat(17)}"}`],
    ["unknown button", '{"type":"input","seq":1,"button":"Z","lastRttMs":null}'],
    ["negative seq", '{"type":"input","seq":-1,"button":"A","lastRttMs":null}'],
    ["float seq", '{"type":"input","seq":1.5,"button":"A","lastRttMs":null}'],
    ["missing lastRttMs", '{"type":"input","seq":1,"button":"A"}'],
    ["absurd lastRttMs", '{"type":"input","seq":1,"button":"A","lastRttMs":1e9}'],
    ["ack without playerId", '{"type":"ack","seq":1}'],
    ["ping without id", '{"type":"ping"}'],
  ])("rejects %s", (_label, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });
});

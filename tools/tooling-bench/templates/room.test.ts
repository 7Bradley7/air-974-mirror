import { generateRoomCode, Room, RoomError, type RoomEvent } from '../src/room';

function makeRoom(maxPlayers = 8, graceMs = 30_000) {
  let t = 1_000;
  const clock = {
    advance: (ms: number) => {
      t += ms;
    },
    now: () => t,
  };
  const room = new Room('ABCDEF', { maxPlayers, reconnectGraceMs: graceMs }, clock.now);
  const events: RoomEvent[] = [];
  room.on((e) => events.push(e));
  return { room, clock, events };
}

describe('room lifecycle __N__', () => {
  it('creates an empty room without host', () => {
    const { room } = makeRoom();
    expect(room.size).toBe(0);
    expect(room.hostId).toBeNull();
  });

  it('makes the first player host', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    clock.advance(1);
    room.join('b', 'Bob');
    expect(room.hostId).toBe('a');
  });

  it('rejects a ninth player', () => {
    const { room } = makeRoom();
    for (let i = 0; i < 8; i += 1) room.join(`p${i}`, `P${i}`);
    expect(() => room.join('p8', 'P8')).toThrow(RoomError);
  });

  it('rejects duplicate names case-insensitively', () => {
    const { room } = makeRoom();
    room.join('a', 'Alice');
    expect(() => room.join('b', 'alice')).toThrow(/already taken/);
  });

  it('rejects empty and too long names', () => {
    const { room } = makeRoom();
    expect(() => room.join('a', '   ')).toThrow(/1 to 16/);
    expect(() => room.join('a', 'x'.repeat(17))).toThrow(/1 to 16/);
  });

  it('transfers host when the host leaves', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    clock.advance(1);
    room.join('b', 'Bob');
    room.leave('a');
    expect(room.hostId).toBe('b');
  });

  it('transfers host when the host disconnects', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    clock.advance(1);
    room.join('b', 'Bob');
    room.disconnect('a');
    expect(room.hostId).toBe('b');
  });

  it('keeps a disconnected player within the grace period', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    room.disconnect('a');
    clock.advance(10_000);
    expect(room.reconnect('a').connected).toBe(true);
  });

  it('expires reconnection after the grace period', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    room.disconnect('a');
    clock.advance(31_000);
    expect(() => room.reconnect('a')).toThrow(/expired/);
    expect(room.size).toBe(0);
  });

  it('restores a host when everyone was disconnected', () => {
    const { room } = makeRoom();
    room.join('a', 'Alice');
    room.disconnect('a');
    expect(room.hostId).toBeNull();
    room.reconnect('a');
    expect(room.hostId).toBe('a');
  });

  it('lets only the host kick', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    clock.advance(1);
    room.join('b', 'Bob');
    expect(() => room.kick('b', 'a')).toThrow(/Only the host/);
    room.kick('a', 'b');
    expect(room.size).toBe(1);
  });

  it('sweeps expired players', () => {
    const { room, clock } = makeRoom();
    room.join('a', 'Alice');
    clock.advance(1);
    room.join('b', 'Bob');
    room.disconnect('b');
    clock.advance(40_000);
    expect(room.sweep()).toEqual(['b']);
  });

  it('emits events in order', () => {
    const { room, events } = makeRoom();
    room.join('a', 'Alice');
    room.leave('a');
    expect(events.map((e) => e.type)).toEqual(['joined', 'host-changed', 'left', 'host-changed']);
  });

  it('lists players by join time', () => {
    const { room, clock } = makeRoom();
    room.join('b', 'Bob');
    clock.advance(5);
    room.join('a', 'Alice');
    expect(room.list().map((p) => p.id)).toEqual(['b', 'a']);
  });

  it('throws on unknown player', () => {
    const { room } = makeRoom();
    expect(() => room.leave('ghost')).toThrow(RoomError);
    expect(() => room.disconnect('ghost')).toThrow(RoomError);
  });

  it('generates codes without ambiguous characters', () => {
    let seed = 0;
    const random = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    for (let i = 0; i < 200; i += 1) {
      const code = generateRoomCode(random);
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('accepts %i players', (n) => {
    const { room } = makeRoom();
    for (let i = 0; i < n; i += 1) room.join(`p${i}`, `P${i}`);
    expect(room.size).toBe(n);
  });
});

// Room lifecycle used as a realistic code sample for the tooling benchmark.
export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  connected: boolean;
  joinedAt: number;
}

export interface RoomOptions {
  maxPlayers: number;
  reconnectGraceMs: number;
}

export type RoomEvent =
  | { type: 'joined'; player: Player }
  | { type: 'left'; playerId: PlayerId }
  | { type: 'disconnected'; playerId: PlayerId }
  | { type: 'reconnected'; playerId: PlayerId }
  | { type: 'host-changed'; hostId: PlayerId | null };

export class RoomError extends Error {
  constructor(
    public readonly code:
      | 'ROOM_FULL'
      | 'NAME_TAKEN'
      | 'UNKNOWN_PLAYER'
      | 'NOT_HOST'
      | 'INVALID_NAME',
    message: string,
  ) {
    super(message);
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(random: () => number = Math.random, length = 6): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  }
  return code;
}

export class Room {
  private readonly players = new Map<PlayerId, Player>();
  private readonly disconnectedAt = new Map<PlayerId, number>();
  private host: PlayerId | null = null;
  private readonly listeners: Array<(event: RoomEvent) => void> = [];

  constructor(
    public readonly code: string,
    private readonly options: RoomOptions = { maxPlayers: 8, reconnectGraceMs: 30_000 },
    private readonly now: () => number = Date.now,
  ) {}

  on(listener: (event: RoomEvent) => void): void {
    this.listeners.push(listener);
  }

  get hostId(): PlayerId | null {
    return this.host;
  }

  get size(): number {
    return this.players.size;
  }

  list(): Player[] {
    return [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  }

  join(id: PlayerId, rawName: string): Player {
    const name = rawName.trim();
    if (name.length < 1 || name.length > 16) {
      throw new RoomError('INVALID_NAME', 'Name must be 1 to 16 characters');
    }
    if (this.players.size >= this.options.maxPlayers) {
      throw new RoomError('ROOM_FULL', `Room ${this.code} is full`);
    }
    for (const p of this.players.values()) {
      if (p.name.toLowerCase() === name.toLowerCase()) {
        throw new RoomError('NAME_TAKEN', `${name} is already taken`);
      }
    }
    const player: Player = { id, name, connected: true, joinedAt: this.now() };
    this.players.set(id, player);
    this.emit({ type: 'joined', player });
    if (this.host === null) this.setHost(id);
    return player;
  }

  leave(id: PlayerId): void {
    if (!this.players.delete(id)) throw new RoomError('UNKNOWN_PLAYER', `Unknown player ${id}`);
    this.disconnectedAt.delete(id);
    this.emit({ type: 'left', playerId: id });
    if (this.host === id) this.electHost();
  }

  disconnect(id: PlayerId): void {
    const player = this.require(id);
    player.connected = false;
    this.disconnectedAt.set(id, this.now());
    this.emit({ type: 'disconnected', playerId: id });
    if (this.host === id) this.electHost();
  }

  reconnect(id: PlayerId): Player {
    const player = this.require(id);
    const since = this.disconnectedAt.get(id);
    if (since !== undefined && this.now() - since > this.options.reconnectGraceMs) {
      this.leave(id);
      throw new RoomError('UNKNOWN_PLAYER', `Reconnect window expired for ${id}`);
    }
    player.connected = true;
    this.disconnectedAt.delete(id);
    this.emit({ type: 'reconnected', playerId: id });
    if (this.host === null) this.setHost(id);
    return player;
  }

  kick(requesterId: PlayerId, targetId: PlayerId): void {
    if (requesterId !== this.host) throw new RoomError('NOT_HOST', 'Only the host can kick');
    this.leave(targetId);
  }

  sweep(): PlayerId[] {
    const expired: PlayerId[] = [];
    for (const [id, since] of this.disconnectedAt) {
      if (this.now() - since > this.options.reconnectGraceMs) expired.push(id);
    }
    for (const id of expired) this.leave(id);
    return expired;
  }

  private electHost(): void {
    const next = this.list().find((p) => p.connected);
    this.setHost(next ? next.id : null);
  }

  private setHost(id: PlayerId | null): void {
    this.host = id;
    this.emit({ type: 'host-changed', hostId: id });
  }

  private require(id: PlayerId): Player {
    const player = this.players.get(id);
    if (!player) throw new RoomError('UNKNOWN_PLAYER', `Unknown player ${id}`);
    return player;
  }

  private emit(event: RoomEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}

"""Room relay server — Python asyncio (websockets). Same protocol in every language."""
import asyncio
import json
import os
import random
import string
from dataclasses import dataclass, field
from http import HTTPStatus

from websockets.asyncio.server import ServerConnection, serve

MAX_PLAYERS = 8


@dataclass
class Room:
    console: ServerConnection
    players: dict[str, ServerConnection] = field(default_factory=dict)


@dataclass
class Client:
    room: str | None = None
    name: str | None = None


rooms: dict[str, Room] = {}


def send(ws: ServerConnection | None, msg: dict) -> None:
    if ws is not None:
        asyncio.ensure_future(ws.send(json.dumps(msg)))


def new_code() -> str:
    while True:
        code = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
        if code not in rooms:
            return code


def handle(ws: ServerConnection, client: Client, msg: dict) -> None:
    kind = msg.get("type")
    if kind == "create":
        code = new_code()
        rooms[code] = Room(console=ws)
        client.room = code
        send(ws, {"type": "created", "code": code})
    elif kind == "join":
        room = rooms.get(msg.get("code"))
        if room is None:
            return send(ws, {"type": "error", "reason": "unknown-room"})
        if len(room.players) >= MAX_PLAYERS:
            return send(ws, {"type": "error", "reason": "room-full"})
        room.players[msg["name"]] = ws
        client.room, client.name = msg["code"], msg["name"]
        send(ws, {"type": "joined"})
        send(room.console, {"type": "player-joined", "name": msg["name"], "count": len(room.players)})
    elif kind == "input":
        room = rooms.get(client.room)
        if room:
            send(room.console, {"type": "input", "name": client.name, "button": msg.get("button")})
    elif kind == "vibrate":
        room = rooms.get(client.room)
        if room:
            send(room.players.get(msg.get("name")), {"type": "vibrate"})


def leave(ws: ServerConnection, client: Client) -> None:
    room = rooms.get(client.room)
    if room is None:
        return
    if room.console is ws:
        del rooms[client.room]
    elif client.name:
        room.players.pop(client.name, None)


async def connection(ws: ServerConnection) -> None:
    client = Client()
    try:
        async for raw in ws:
            try:
                handle(ws, client, json.loads(raw))
            except (ValueError, KeyError):
                send(ws, {"type": "error", "reason": "bad-message"})
    finally:
        leave(ws, client)


def health(conn, request):
    if request.path == "/health":
        return conn.respond(HTTPStatus.OK, "ok\n")
    return None


async def main() -> None:
    port = int(os.environ.get("PORT", "3000"))
    async with serve(connection, "0.0.0.0", port, process_request=health, max_size=4096):
        print(f"python listening on :{port}", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())

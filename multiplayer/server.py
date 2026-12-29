"""Transient shared driving presence. Serve the actual HTML via the existing TLS proxy."""
from __future__ import annotations

import argparse
import asyncio
from collections import defaultdict
from contextlib import suppress
from dataclasses import dataclass, field
import json
import math
import re
import secrets
import time
import unicodedata
from urllib.parse import urlsplit

from aiohttp import WSMsgType, web

VERSION, HZ, CAPACITY = 1, 10, 32
WORLDS = {"highway", "city"}
VEHICLES = {"bmw", "sedan", "wagon", "van", "civic", "foot", "scooter", "hoverboard", "wheelchair"}
COLOR = re.compile(r"^#[a-fA-F0-9]{6}$")
JOIN_TIMEOUT, STATE_TTL, INACTIVITY_TIMEOUT = 8., 12., 45.
# Explicit budget: 10Hz normally, short input bursts allowed.
RATE, BURST = 22., 36.
MAX_FRAME = 1024


def nick_of(value):
    if not isinstance(value, str):
        raise ValueError("invalid_nick")
    n = unicodedata.normalize("NFKC", value).strip()
    if not 1 <= len(n) <= 20 or not any(c.isalnum() for c in n):
        raise ValueError("invalid_nick")
    if not all(c.isalnum() or unicodedata.category(c).startswith("M") or c in " ._-" for c in n):
        raise ValueError("invalid_nick")
    return n


def number(o, key, limit, digits):
    v = o.get(key)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or abs(v) > limit or not math.isfinite(v):
        raise ValueError("invalid_state")
    return round(v, digits)


def state_of(o):
    world, veh = o.get("world"), o.get("vehicle")
    if not isinstance(world, str) or world not in WORLDS or not isinstance(veh, str) or veh not in VEHICLES:
        raise ValueError("invalid_state")
    result = dict(world=world, vehicle=veh,
                  x=number(o,"x",1e8,3), y=number(o,"y",1e5,3), z=number(o,"z",1e8,3),
                  yaw=round(math.remainder(number(o,"yaw",1e8,6), 2*math.pi),5),
                  speed=number(o,"speed",600.,2))
    if "color" in o:
        if not isinstance(o["color"], str) or not COLOR.fullmatch(o["color"]):
            raise ValueError("invalid_state")
        result["color"] = o["color"].lower()
    return result


def json_text(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",",":"), allow_nan=False)


@dataclass(eq=False)
class Peer:
    ws: web.WebSocketResponse
    id: str = field(default_factory=lambda:secrets.token_hex(8))
    nick: str = ""
    slot: int = -1
    state: dict | None = None
    seen: float = field(default_factory=time.monotonic)
    pose_at: float = 0.
    bucket_at: float = field(default_factory=time.monotonic)
    tokens: float = BURST
    # Coalesce ticks rather than accumulating messages for a slow connection.
    queue: asyncio.Queue = field(default_factory=lambda:asyncio.Queue(maxsize=1))

    def accept(self, now):
        self.tokens = min(BURST, self.tokens + max(0, now-self.bucket_at) * RATE)
        self.bucket_at = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True


class World:
    def __init__(self, origins, capacity=CAPACITY):
        self.origins, self.capacity = frozenset(origins), capacity
        self.peers: set[Peer] = set()

    def name(self, requested):
        taken = {p.nick.casefold() for p in self.peers if p.nick}
        if requested.casefold() not in taken:
            return requested
        for number in range(2, self.capacity+2):
            suffix = f" #{number}"
            test = requested[:20-len(suffix)].rstrip() + suffix
            if test.casefold() not in taken:
                return test
        raise ValueError("server_full")

    def publish(self, now, epoch):
        rooms = defaultdict(list)
        for p in self.peers:
            if p.state and now-p.pose_at <= STATE_TTL and p.nick and not p.ws.closed:
                rooms[p.state["world"]].append((p.id, dict(p.state, id=p.id, nick=p.nick)))
        for p in self.peers:
            if not p.state or not p.nick or p.ws.closed:
                continue
            peers = [item for pid,item in rooms[p.state["world"]] if pid!=p.id]
            packet = json_text({"type":"snapshot","t":epoch,"players":peers})
            if p.queue.full():
                p.queue.get_nowait()
            p.queue.put_nowait(packet)


STATE = web.AppKey("world",World)


async def reject(p, code):
    if not p.ws.closed:
        with suppress(ConnectionError, TimeoutError):
            async with asyncio.timeout(1):
                await p.ws.send_str(json_text({"type":"error","code":code}))
        await p.ws.close(code=1013 if code=="server_full" else 1008, message=code.encode("ascii"))


async def writer(p):
    try:
        while not p.ws.closed:
            packet = await p.queue.get()
            await asyncio.wait_for(p.ws.send_str(packet),timeout=2)
    except (TimeoutError,ConnectionError,RuntimeError):
        await p.ws.close(code=1001,message=b"connection_lost")


async def socket(request):
    env = request.app[STATE]
    if request.headers.get("Origin") not in env.origins:
        raise web.HTTPForbidden(text="Origin not allowed")
    ws = web.WebSocketResponse(heartbeat=18, compress=False, max_msg_size=MAX_FRAME, timeout=2)
    if not ws.can_prepare(request).ok:
        raise web.HTTPBadRequest(text="WebSocket upgrade required")
    # Reserve before the first await: parallel handshakes cannot exceed the cap.
    if len(env.peers) >= env.capacity:
        raise web.HTTPServiceUnavailable(text="Server full",headers={"Retry-After":"5"})
    p = Peer(ws)
    occupied = {other.slot for other in env.peers}
    p.slot = next(i for i in range(env.capacity) if i not in occupied)
    env.peers.add(p)
    task = None
    try:
        await ws.prepare(request)
        task = asyncio.create_task(writer(p))
        while not ws.closed:
            deadline = p.seen + (INACTIVITY_TIMEOUT if p.nick else JOIN_TIMEOUT)
            try:
                msg = await ws.receive(timeout=max(.05,deadline-time.monotonic()))
            except (TimeoutError, asyncio.TimeoutError):
                await reject(p,"inactive" if p.nick else "join_timeout")
                break
            if msg.type in (WSMsgType.ERROR,WSMsgType.CLOSE,WSMsgType.CLOSED,WSMsgType.CLOSING):
                break
            if msg.type != WSMsgType.TEXT:
                await reject(p,"text_required")
                break
            now = time.monotonic()
            try:
                if not p.accept(now):
                    raise ValueError("rate_limited")
                try:
                    o = json.loads(msg.data)
                except (ValueError,RecursionError):
                    raise ValueError("invalid_message") from None
                if not isinstance(o,dict):
                    raise ValueError("invalid_message")
                typ = o.get("type")
                if not p.nick:
                    if typ != "join" or type(o.get("v")) is not int or o["v"] != VERSION:
                        raise ValueError("join_required")
                    p.nick = env.name(nick_of(o.get("nick")))
                    await ws.send_str(json_text({"type":"welcome","v":VERSION,"id":p.id,"nick":p.nick,"hz":HZ,"slot":p.slot}))
                elif typ == "state":
                    pose = state_of(o)
                    p.state, p.pose_at = pose, now
                elif typ == "idle":
                    p.state = None
                else:
                    raise ValueError("unknown_type")
                p.seen = now
            except ValueError as exc:
                await reject(p,str(exc))
                break
    finally:
        env.peers.discard(p)
        if task:
            task.cancel()
            await asyncio.gather(task,return_exceptions=True)
    return ws


async def health(request):
    return web.json_response({"service":"eldarhanka-multiplayer","ok":True,"protocol":VERSION})


async def shutdown(app):
    await asyncio.gather(*(p.ws.close(code=1001,message=b"server_restarting") for p in tuple(app[STATE].peers)),return_exceptions=True)


async def tick_context(app):
    async def ticker():
        while True:
            await asyncio.sleep(1/HZ)
            app[STATE].publish(time.monotonic(),int(time.time()*1000))
    task = asyncio.create_task(ticker())
    yield
    task.cancel()
    await asyncio.gather(task,return_exceptions=True)


def valid_origin(s):
    try:
        u = urlsplit(s)
        if (not u.hostname or u.username or u.password or u.path or u.query or u.fragment
            or s != f"{u.scheme}://{u.netloc}" or "*" in s
            or u.scheme not in ("http","https")
            or (u.scheme=="http" and u.hostname not in ("127.0.0.1","localhost","::1"))):
            raise ValueError
        u.port # validate port
    except ValueError:
        raise argparse.ArgumentTypeError("expected an exact HTTPS origin, or HTTP loopback") from None
    return s


def create_app(origins, capacity=CAPACITY):
    origins = [valid_origin(o) for o in origins]
    if not origins:
        raise ValueError("An explicit allowed Origin is required")
    app = web.Application(client_max_size=MAX_FRAME)
    app[STATE] = World(origins,capacity)
    app.router.add_get("/ws/drive",socket)
    app.router.add_get("/healthz",health)
    app.cleanup_ctx.append(tick_context)
    app.on_shutdown.append(shutdown)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8095)
    parser.add_argument("--origin", action="append", type=valid_origin, required=True,
                        help="exact browser origin without trailing slash; may be repeated")
    args = parser.parse_args()
    web.run_app(create_app(args.origin),host="127.0.0.1",port=args.port,access_log=None,print=None,
                shutdown_timeout=3,keepalive_timeout=15)

import argparse
import asyncio
import json
import math
from pathlib import Path
import sys
import time
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server as s
from aiohttp import WSMsgType, WSServerHandshakeError
from aiohttp.test_utils import TestClient, TestServer

O = "https://eldar.example"
POSE = {"type":"state","world":"city","vehicle":"bmw","x":-515.1,"y":1,"z":-917.3,"yaw":.12,"speed":17,"color":"#6FAAFF"}


class Core(unittest.TestCase):
    def test_defaults_and_colors(self):
        state = s.state_of(dict(POSE, yaw=2*math.pi+.4))
        self.assertEqual(state["color"],"#6faaff")
        self.assertAlmostEqual(state["yaw"],.4,places=4)
        no_color = {k:v for k,v in POSE.items() if k!="color"}
        self.assertNotIn("color",s.state_of(no_color))

    def test_vehicle_states(self):
        for vehicle in ["bmw","sedan","wagon","van","civic","foot","scooter","hoverboard","wheelchair"]:
            self.assertEqual(s.state_of(dict(POSE,vehicle=vehicle))["vehicle"],vehicle)

    def test_only_known_state_fields_are_shared(self):
        result = s.state_of(dict(POSE,id="not-my-id",nick="not-my-name",coins=99,html="ignored"))
        self.assertNotIn("coins",result)
        self.assertNotIn("id",result)
        self.assertNotIn("nick",result)
        self.assertNotIn("html",result)

    def test_invalid_states(self):
        for key,val in [("world","garage"),("vehicle","absent"),("yaw",float("nan")),("speed",float("inf")),
                        ("x",True),("x",None),("y",200000),("color","blue")]:
            with self.subTest(key=key,val=val),self.assertRaisesRegex(ValueError,"invalid_state"):
                s.state_of(dict(POSE,**{key:val}))

    def test_names_normalized(self):
        self.assertEqual(s.nick_of("  Кирилл 01  "),"Кирилл 01")
        self.assertEqual(s.nick_of("ＦＯＯ"),"FOO")
        for name in ("","---","a"*21,"abc\nZ","<i>","X\u202eY"):
            with self.subTest(name=name),self.assertRaisesRegex(ValueError,"invalid_nick"):
                s.nick_of(name)

    def test_bucket_recovers_with_time(self):
        p=s.Peer(None,bucket_at=0)
        self.assertTrue(all(p.accept(0) for _ in range(int(s.BURST))))
        self.assertFalse(p.accept(0))
        self.assertTrue(p.accept(1))
        self.assertLess(p.tokens,s.BURST)

    def test_exact_origins(self):
        for uri in (O,"http://localhost:5173","http://127.0.0.1:4190","http://[::1]:4200"):
            self.assertEqual(s.valid_origin(uri),uri)
        for uri in ("*","http://public.example","https://site.example/a","https://user@example.org","null"):
            with self.subTest(uri=uri),self.assertRaises(argparse.ArgumentTypeError):
                s.valid_origin(uri)


class Live(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.app=s.create_app([O],capacity=4)
        self.client=TestClient(TestServer(self.app))
        await self.client.start_server()
        self.connections=[]

    async def asyncTearDown(self):
        for ws in self.connections:
            await ws.close()
        await self.client.close()

    async def connect(self):
        ws=await self.client.ws_connect("/ws/drive",origin=O)
        self.connections.append(ws)
        return ws

    async def join(self,nick):
        ws=await self.connect()
        await ws.send_json({"type":"join","v":1,"nick":nick})
        welcome=await ws.receive_json(timeout=1)
        self.assertEqual(welcome["type"],"welcome")
        self.assertEqual(welcome["v"],1)
        self.assertEqual(welcome["hz"],10)
        return ws,welcome

    async def snapshot(self,ws,fn=lambda p:True):
        async with asyncio.timeout(2):
            while True:
                snapshot=await ws.receive_json()
                self.assertEqual(snapshot["type"],"snapshot")
                self.assertGreater(snapshot["t"],0)
                if fn(snapshot["players"]):
                    return snapshot["players"]

    async def test_real_drivers_visibility_move_change_world_and_disconnect(self):
        a,wa=await self.join("Кирилл")
        b,wb=await self.join("Лина")
        self.assertNotEqual(wa["id"],wb["id"])
        self.assertEqual((wa["slot"],wb["slot"]),(0,1))
        await a.send_json(POSE)
        self.assertEqual(await self.snapshot(a),[])  # joined peer is still in lobby
        await b.send_json(dict(POSE,vehicle="civic",x=-487.))
        seen_a=await self.snapshot(a,lambda p:len(p)==1)
        seen_b=await self.snapshot(b,lambda p:len(p)==1)
        self.assertEqual([(p["id"],p["nick"],p["vehicle"],p["color"],p["x"]) for p in seen_a],
                         [(wb["id"],"Лина","civic","#6faaff",-487.)])
        self.assertEqual(seen_b[0]["id"],wa["id"])
        await b.send_json(dict(POSE,x=-477.,vehicle="foot"))
        moved=await self.snapshot(a,lambda p:p and p[0]["x"]==-477.)
        self.assertEqual(moved[0]["vehicle"],"foot")
        await b.send_json(dict(POSE,world="highway"))
        self.assertEqual(await self.snapshot(a,lambda p:not p),[])
        self.assertEqual(await self.snapshot(b,lambda p:not p),[])
        await a.send_json(dict(POSE,world="highway"))
        self.assertEqual((await self.snapshot(b,lambda p:len(p)==1))[0]["id"],wa["id"])
        await a.close()
        self.assertEqual(await self.snapshot(b,lambda p:not p),[])
        fresh,wf=await self.join("Кирилл")
        self.assertEqual(wf["nick"],"Кирилл")
        self.assertEqual(wf["slot"],0)
        self.assertNotEqual(wf["id"],wa["id"])
        await fresh.send_json(dict(POSE,world="highway",x=55))
        self.assertEqual((await self.snapshot(b,lambda p:len(p)==1))[0]["id"],wf["id"])

    async def test_idle_and_stale_no_ghost(self):
        a,_=await self.join("A"); b,_=await self.join("B")
        await a.send_json(POSE); await b.send_json(POSE)
        await self.snapshot(a,lambda p:len(p)==1)
        await b.send_json({"type":"idle"})
        self.assertEqual(await self.snapshot(a,lambda p:not p),[])
        await b.send_json(POSE)
        await self.snapshot(a,lambda p:len(p)==1)
        member=next(p for p in self.app[s.STATE].peers if p.nick=="B")
        member.pose_at=time.monotonic()-s.STATE_TTL-1
        self.assertEqual(await self.snapshot(a,lambda p:not p),[])
        await b.send_json(POSE)
        self.assertEqual((await self.snapshot(a,lambda p:len(p)==1))[0]["nick"],"B")

    async def test_name_collision_and_self_exclusion(self):
        a,wa=await self.join("Ник")
        b,wb=await self.join("ник")
        self.assertEqual(wb["nick"],"ник #2")
        await a.send_json(dict(POSE,id=wb["id"],nick="ложный"))
        await b.send_json(POSE)
        seen=await self.snapshot(b,lambda p:len(p)==1)
        self.assertEqual((seen[0]["id"],seen[0]["nick"]),(wa["id"],"Ник"))

    async def test_health_and_endpoint_scope(self):
        self.assertEqual(await (await self.client.get("/healthz")).json(),
                         {"service":"eldarhanka-multiplayer","ok":True,"protocol":1})
        self.assertEqual((await self.client.get("/")).status,404)
        self.assertEqual((await self.client.get("/ws/drive",headers={"Origin":O})).status,400)
        for origin in (None,"https://other.example"):
            with self.assertRaises(WSServerHandshakeError) as err:
                await self.client.ws_connect("/ws/drive",origin=origin)
            self.assertEqual(err.exception.status,403)

    async def test_policy_and_protocol_version(self):
        ws=await self.connect()
        await ws.send_json({"type":"join","v":2,"nick":"test"})
        self.assertEqual(await ws.receive_json(timeout=1),{"type":"error","code":"join_required"})
        self.assertEqual((await ws.receive(timeout=1)).type,WSMsgType.CLOSE)
        self.assertEqual(ws.close_code,1008)
        ws=await self.connect()
        await ws.send_json({"type":"join","v":1,"nick":" "})
        self.assertEqual((await ws.receive_json(timeout=1))["code"],"invalid_nick")

    async def test_capacity_and_slot_reuse(self):
        members=[await self.join(f"P{i}") for i in range(4)]
        self.assertEqual([welcome["slot"] for _,welcome in members],list(range(4)))
        with self.assertRaises(WSServerHandshakeError) as err:
            await self.connect()
        self.assertEqual(err.exception.status,503)
        await members[2][0].close()
        _,w=await self.join("new")
        self.assertEqual(w["slot"],2)

if __name__=="__main__":
    unittest.main()

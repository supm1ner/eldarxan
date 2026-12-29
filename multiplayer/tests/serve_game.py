"""Serve the actual standalone build and actual multiplayer server on loopback for QA."""
import argparse
from pathlib import Path
import sys
from aiohttp import web
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/"multiplayer"))
from server import create_app
if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("--port",type=int,default=18625)
    port=ap.parse_args().port
    html=root/"dist/ELDARHANKA.html"
    if not html.is_file(): ap.error("Build the game first: npm run offline")
    app=create_app([f"http://127.0.0.1:{port}"])
    async def game(_):
        return web.FileResponse(html,headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-cache"})
    app.router.add_get("/",game);app.router.add_get("/ELDARHANKA.html",game)
    web.run_app(app,host="127.0.0.1",port=port,access_log=None)

import asyncio, json, time
import httpx, websockets

async def main():
    t = time.time()
    async with httpx.AsyncClient(timeout=110) as c:
        with open("sample_lecture.pdf", "rb") as f:
            r = await c.post("http://127.0.0.1:8000/api/upload-pdf", files={"file": ("sample_lecture.pdf", f, "application/pdf")})
    print(f"UPLOAD {r.status_code} in {time.time()-t:.1f}s")
    deck = r.json()
    if r.status_code != 200:
        print(deck); return
    print("model:", deck["extraction_model"], "| sections:", len(deck["sections"]), "| qs:", len(deck["questions"]))

    url = f"ws://127.0.0.1:8000/ws/study-session?deck_id={deck['deck_id']}&vibe=chill&mode=study"
    said, audio = [], 0
    async with websockets.connect(url) as ws:
        ready = json.loads(await ws.recv())
        print("READY:", ready.get("type"), ready.get("model"), ready.get("voice"), ready.get("message", ""))
        if ready.get("type") != "ready":
            return
        await ws.send(json.dumps({"type": "start"}))
        while True:
            m = await asyncio.wait_for(ws.recv(), timeout=25)
            if isinstance(m, bytes):
                audio += len(m); continue
            ev = json.loads(m)
            if ev["type"] == "ai_transcript": said.append(ev["text"])
            elif ev["type"] in ("turn_complete", "error"):
                if ev["type"] == "error": print("ERR", ev)
                break
    print("AUDIO BYTES:", audio)
    print("VEKO:", "".join(said))

asyncio.run(main())

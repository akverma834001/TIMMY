from pathlib import Path
import os
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from .core import respond
from .voice import Voice

app = FastAPI(title="Timmy", docs_url=None, redoc_url=None)
voice = Voice()
WEB = Path(__file__).resolve().parent.parent / "web"

@app.middleware("http")
async def local_only(request: Request, call_next):
    # Reject cross-origin browser requests and DNS rebinding.
    host = request.url.hostname
    if host not in ("localhost", "127.0.0.1", "::1"):
        return __import__("fastapi").responses.JSONResponse({"detail": "Local access only"}, status_code=403)
    origin = request.headers.get("origin")
    if origin and origin not in (f"http://{request.headers.get('host')}",):
        return __import__("fastapi").responses.JSONResponse({"detail": "Origin rejected"}, status_code=403)
    return await call_next(request)

class Message(BaseModel):
    role: str
    content: str = Field(max_length=4000)

class Chat(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[Message] = Field(default_factory=list, max_length=30)
    mode: str = "offline"

@app.get("/")
def index():
    return FileResponse(WEB / "index.html")

@app.get("/style.css")
def style():
    return FileResponse(WEB / "style.css", media_type="text/css")

@app.get("/app.js")
def script():
    return FileResponse(WEB / "app.js", media_type="text/javascript")

@app.get("/api/status")
def status():
    return {"online_configured": bool(os.environ.get("OPENAI_API_KEY")),
            "local_model": os.environ.get("TIMMY_LOCAL_MODEL", "llama3.2"),
            "voice": voice.status()["state"]}

@app.post("/api/chat")
def chat(data: Chat):
    if data.mode not in ("offline", "local", "online"):
        raise HTTPException(422, "Invalid mode")
    try:
        return {"reply": respond(data.message, [m.model_dump() for m in data.history], data.mode)}
    except OSError:
        raise HTTPException(500, "Could not access local storage")

@app.post("/api/voice/start")
def start_voice():
    voice.start()
    return voice.status()

@app.post("/api/voice/stop")
def stop_voice():
    voice.stop()
    return voice.status()

@app.get("/api/voice/status")
def voice_status():
    return voice.status()

if __name__ == "__main__":
    import uvicorn
    import threading
    import webbrowser
    port = int(os.environ.get("TIMMY_PORT", "8765"))
    if os.environ.get("TIMMY_NO_BROWSER") != "1":
        timer = threading.Timer(2, lambda: webbrowser.open(f"http://127.0.0.1:{port}"))
        timer.daemon = True
        timer.start()
    uvicorn.run("timmy.server:app", host="127.0.0.1", port=int(os.environ.get("TIMMY_PORT", "8765")))

class ImageQuery(BaseModel):
    image: str = Field(min_length=16, max_length=8_000_000)
    prompt: str = Field(default="Describe this image.", max_length=2000)
    mode: str = "local"

@app.post("/api/vision")
def vision(data: ImageQuery):
    import base64
    import binascii
    from .core import describe_image
    try:
        raw = base64.b64decode(data.image, validate=True)
        if not raw.startswith(b"\xff\xd8\xff"):
            raise ValueError("Expected JPEG")
    except (ValueError, binascii.Error):
        raise HTTPException(422, "Expected a base64 JPEG")
    if data.mode not in ("local", "online"):
        raise HTTPException(422, "Select a vision model first")
    return {"reply": describe_image(data.image, data.prompt, data.mode)}

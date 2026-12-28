"""Local command routing and optional model connections."""
import datetime as dt
import json
import os
import platform
import re
import shutil
import subprocess
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

DATA = Path(os.environ.get("TIMMY_DATA", str(Path.home() / ".timmy")))
DATA.mkdir(parents=True, exist_ok=True)

def notes():
    path = DATA / "notes.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))

def save_note(text):
    items = notes()
    items.append({"text": text, "created": dt.datetime.now().isoformat(timespec="minutes")})
    tmp = DATA / "notes.tmp"
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(DATA / "notes.json")

def http_json(url, payload=None, headers=None):
    body = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.load(response)

def model_reply(message, history, mode):
    messages = [{"role": "system", "content": "You are Timmy, a concise helpful personal assistant. You cannot execute actions. Explain when you lack access."}]
    messages += [{"role": m["role"], "content": m["content"][:4000]} for m in history[-12:] if m.get("role") in ("user", "assistant") and isinstance(m.get("content"), str)]
    messages.append({"role": "user", "content": message})
    try:
        if mode == "local":
            result = http_json("http://127.0.0.1:11434/api/chat", {
                "model": os.environ.get("TIMMY_LOCAL_MODEL", "llama3.2"),
                "messages": messages, "stream": False})
            return result["message"]["content"]
        if mode == "online":
            key = os.environ.get("OPENAI_API_KEY")
            if not key:
                return "Online AI is not configured. Set OPENAI_API_KEY before starting Timmy."
            result = http_json("https://api.openai.com/v1/chat/completions", {
                "model": os.environ.get("TIMMY_ONLINE_MODEL", "gpt-4o-mini"),
                "messages": messages}, {"Authorization": "Bearer " + key})
            return result["choices"][0]["message"]["content"]
    except (OSError, ValueError, KeyError, IndexError) as exc:
        return "The selected AI service could not be reached or returned an error. Check its configuration and try again."
    return "Offline commands are ready. Try 'what time is it', 'system status', 'note buy groceries', or 'open calculator'. For general chat, select Local AI after installing Ollama."

def launch_app(name):
    system = platform.system()
    apps = {
        "calculator": {"Windows": ["calc.exe"], "Darwin": ["open", "-a", "Calculator"], "Linux": ["gnome-calculator"]},
        "notepad": {"Windows": ["notepad.exe"], "Darwin": ["open", "-a", "TextEdit"], "Linux": ["gedit"]},
    }
    cmd = apps.get(name, {}).get(system)
    if not cmd or not shutil.which(cmd[0]):
        return f"{name.title()} is unavailable on this system."
    try:
        subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return f"Opened {name}."
    except OSError:
        return f"Could not open {name}."

def respond(message, history, mode):
    text = message.strip()
    lower = text.lower().rstrip("?.!")
    if lower in ("help", "commands", "what can you do"):
        return "Commands: time, date, system status, note <your text>, show notes, open calculator, open notepad, open browser, search web for <query>."
    if lower in ("time", "what time is it", "current time"):
        return dt.datetime.now().strftime("It is %I:%M %p.")
    if lower in ("date", "today's date", "what is the date", "what is today's date"):
        return dt.datetime.now().strftime("Today is %A, %d %B %Y.")
    if lower in ("system status", "system info"):
        return f"System: {platform.system()} {platform.release()}. Machine: {platform.machine()}. Logical CPU cores: {os.cpu_count()}."
    if lower.startswith("note ") or lower.startswith("save note "):
        value = text.split(" ", 1)[1] if lower.startswith("note ") else text.split(" ", 2)[2]
        if not value.strip():
            return "Please provide a note."
        save_note(value)
        return "Note saved on this device."
    if lower in ("show notes", "list notes"):
        items = notes()
        return "\n".join(f"{i+1}. {n['text']}" for i, n in enumerate(items)) or "No saved notes yet."
    if lower in ("open calculator", "open notepad"):
        return launch_app(lower.removeprefix("open "))
    if lower == "open browser":
        webbrowser.open("https://www.google.com")
        return "Requested your default browser to open."
    if lower.startswith("search web for "):
        from urllib.parse import quote_plus
        query = text[len("search web for "):].strip()
        if query:
            webbrowser.open("https://www.google.com/search?q=" + quote_plus(query))
            return "Opened the search in your default browser. Internet is required."
    return model_reply(text, history, mode)

def describe_image(image, prompt, mode):
    if mode == "local":
        try:
            result = http_json("http://127.0.0.1:11434/api/chat", {
                "model": os.environ.get("TIMMY_VISION_MODEL", "llava"),
                "messages": [{"role": "user", "content": prompt, "images": [image]}],
                "stream": False})
            return result["message"]["content"]
        except (OSError, ValueError, KeyError):
            return "Local vision model unavailable. Check Ollama and TIMMY_VISION_MODEL."
    if mode == "online":
        key = os.environ.get("OPENAI_API_KEY")
        if not key:
            return "Set OPENAI_API_KEY to use online vision."
        try:
            result = http_json("https://api.openai.com/v1/chat/completions", {
                "model": os.environ.get("TIMMY_ONLINE_MODEL", "gpt-4o-mini"),
                "messages": [{"role": "user", "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + image}}]}]},
                {"Authorization": "Bearer " + key})
            return result["choices"][0]["message"]["content"]
        except (OSError, ValueError, KeyError, IndexError):
            return "Online vision could not be reached."
    return "Select Local AI or Online AI to analyze an image."

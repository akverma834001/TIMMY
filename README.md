# Timmy

A local-first personal assistant with a desktop browser console, push-to-talk speech recognition, optional local and cloud language models, and permission-based screen and camera snapshots.

## Hosted browser demo

The Vercel version serves the same console design with browser-local time, date, help and notes. It never connects to a desktop service or requests camera or microphone permissions. Notes in the demo stay in that browser. To use desktop actions, voice, Ollama or online AI, follow the local setup below. The existing Python assistant remains unchanged.

## Start

Install Python 3.11 or 3.12. From the extracted `timmy` folder:

```bash
python -m venv .venv
```

Activate it in Windows PowerShell with `.venv\Scripts\Activate.ps1` or on macOS/Linux with `source .venv/bin/activate`. Then run

```bash
python -m pip install -r requirements.txt
python -m timmy.server
```

Your browser should open at http://127.0.0.1:8765. If it does not, enter that address manually. Windows users can subsequently double-click `start.bat` after installing dependencies. On macOS/Linux use `./start.sh`. Keep the terminal open while using Timmy. Set `TIMMY_PORT` to change the port and `TIMMY_NO_BROWSER=1` to disable opening the browser.

## Offline commands

Type or speak `time`, `date`, `system status`, `note buy coffee`, `show notes`, `open calculator`, `open notepad`, or `help`. App availability depends on your operating system and installed programs. Opening a browser or web search requires internet for the website. Notes are stored in `~/.timmy/notes.json`; set `TIMMY_DATA` to change the directory.

## Voice input

Install optional dependencies

```bash
python -m pip install -r requirements-voice.txt
```

Download the English small model from https://alphacephei.com/vosk/models.html and extract it to `models/vosk-model-small-en-us-0.15` inside the project. Alternatively set `TIMMY_VOSK_MODEL` to its absolute folder path. Your system may need PortAudio for sounddevice. Grant microphone permission to the Python process if prompted. Click Start listening, speak, then click Stop listening. Recognition runs on the computer. This initial version uses push-to-talk and has no always-on wake word.

The Speak replies option uses an English voice marked local by the browser. Availability depends on the browser and installed system voices. Text remains available if no local voice exists.

## Offline AI chat

Install Ollama from https://ollama.com and download a model while online. For example

```bash
ollama pull llama3.2
```

Ensure the local Ollama server is running, then select Local AI. Set `TIMMY_LOCAL_MODEL` to use another installed text model. Once downloaded, a local model can run without internet. Speed and memory requirements depend on your hardware.

For screen and camera analysis, install a vision-capable model, for example `ollama pull llava`. Set `TIMMY_VISION_MODEL` if using another vision model. Select Local AI, enter an optional question, then choose Share screen or Camera. Each request captures one snapshot with browser permission and stops the stream after capture. Timmy does not continuously monitor the screen.

## Online AI

Set `OPENAI_API_KEY` in the environment before starting Timmy. For example in PowerShell

```powershell
$env:OPENAI_API_KEY = "your-key"
python -m timmy.server
```

Select Online AI. Requests and explicitly shared images go to OpenAI and may incur charges. `TIMMY_ONLINE_MODEL` overrides the default `gpt-4o-mini`. Keep your key private. It is read by the backend and is never sent to the browser.

## Architecture and boundaries

FastAPI serves the console and local endpoints. Vosk handles optional microphone transcription. Ollama handles local inference and the OpenAI API handles optional online inference. Commands use a fixed allowlist. The model cannot execute arbitrary shell commands, send messages, or access files. Extend the allowlist in `timmy/core.py` for additional reviewed actions. The service binds to loopback and rejects nonlocal browser origins. It is intended for a trusted single-user computer, and should not be exposed to the internet.

Conversation history is held in the page until cleared or refreshed. Notes persist locally. No cloud credentials or speech models are bundled. Screen capture, physical microphone access, installed models and cloud responses require testing on your own device.

## Tests

```bash
python -m unittest discover -s tests -v
```

Tests cover command routing, notes and model error handling. The optional hardware and external model integrations require separate setup.

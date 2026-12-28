"""Optional local microphone recognition using Vosk."""
import json
import os
import threading
from pathlib import Path

class Voice:
    def __init__(self):
        self.lock = threading.Lock()
        self.stop_event = threading.Event()
        self.thread = None
        self.result = ""
        self.error = ""
        self.state = "idle"

    def start(self):
        with self.lock:
            if self.thread and self.thread.is_alive():
                return
            self.result, self.error = "", ""
            self.stop_event.clear()
            self.state = "starting"
            self.thread = threading.Thread(target=self._listen, daemon=True)
            self.thread.start()

    def stop(self):
        self.stop_event.set()

    def _listen(self):
        try:
            import sounddevice as sd
            from vosk import Model, KaldiRecognizer, SetLogLevel
            path = Path(os.environ.get("TIMMY_VOSK_MODEL", "models/vosk-model-small-en-us-0.15"))
            if not path.is_dir():
                raise RuntimeError("Vosk model missing. See README for setup.")
            SetLogLevel(-1)
            model = Model(str(path))
            recognizer = KaldiRecognizer(model, 16000)
            with sd.RawInputStream(samplerate=16000, blocksize=4000, dtype="int16", channels=1) as stream:
                self.state = "listening"
                parts = []
                while not self.stop_event.is_set():
                    data, _ = stream.read(4000)
                    if recognizer.AcceptWaveform(bytes(data)):
                        part = json.loads(recognizer.Result()).get("text", "")
                        if part:
                            parts.append(part)
                final = json.loads(recognizer.FinalResult()).get("text", "")
                self.result = " ".join(parts + ([final] if final else []))
        except ImportError:
            self.error = "Install optional voice dependencies from requirements-voice.txt."
        except Exception as exc:
            self.error = str(exc)
        finally:
            self.state = "done"

    def status(self):
        return {"state": self.state, "result": self.result, "error": self.error}

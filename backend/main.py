import json
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
import io, wave
from fastapi.responses import Response
import tempfile, os
import httpx
from fastapi import FastAPI, UploadFile, File, Form
from pydantic import BaseModel
from faster_whisper import WhisperModel

app = FastAPI(title="PolyVoice AI")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)
model = WhisperModel("medium", device="cpu", compute_type="int8")

LANGS = {
    "en": "English", "hi": "Hindi", "ne": "Nepali", "ta": "Tamil",
    "te": "Telugu", "kn": "Kannada", "ml": "Malayalam", "bn": "Bengali",
    "mr": "Marathi", "fr": "French", "es": "Spanish", "de": "German",
    "ar": "Arabic", "zh": "Chinese", "ja": "Japanese",
}

class ChatRequest(BaseModel):
    text: str
    language: str = "en"
    history: list[dict] = []

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...), language: str = Form("")):
    suffix = os.path.splitext(audio.filename or "")[1] or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await audio.read())
        path = tmp.name
    try:
        opts = dict(beam_size=1, vad_filter=True)
        segments, info = model.transcribe(path, language=language or None, **opts)
        lang, conf = info.language, info.language_probability

        if not language and info.all_language_probs:
            allowed = [(l, p) for l, p in info.all_language_probs if l in LANGS]
            if allowed:
                total = sum(p for _, p in allowed) or 1
                best_lang, best_p = max(allowed, key=lambda x: x[1])
                if best_lang != info.language:
                    segments, info = model.transcribe(path, language=best_lang, **opts)
                lang, conf = best_lang, best_p / total

        text = " ".join(s.text.strip() for s in segments)
    finally:
        os.remove(path)
    return {"language": lang, "confidence": round(conf, 2), "text": text}

@app.post("/chat")
def chat(req: ChatRequest):
    name = LANGS.get(req.language, req.language)
    system = (
        f"You are PolyVoice, a helpful voice assistant. Always reply only in {name}. "
        "Keep answers short (1 to 3 sentences), plain text, no markdown, no emojis."
    )
    messages = [{"role": "system", "content": system}] + req.history + [
        {"role": "user", "content": req.text}
    ]
    r = httpx.post(
        "http://localhost:11434/api/chat",
        json={
            "model": "gemma3:4b",
            "messages": messages,
            "stream": False,
            "options": {"temperature": 0.3},
        },
        timeout=180,
    )
    r.raise_for_status()
    return {"language": req.language, "reply": r.json()["message"]["content"]}

from piper import PiperVoice

VOICES = {
    "en": "en_US-lessac-medium",
    "ne": "ne_NP-chitwan-medium",
    "hi": "hi_IN-pratham-medium",
    "te": "te_IN-maya-medium",
    "ml": "ml_IN-meera-medium",
}
_loaded = {}

class SpeakRequest(BaseModel):
    text: str
    language: str = "en"
NATIVE = {
    "ne": "तपाईं PolyVoice हुनुहुन्छ। नेपाली भाषामा मात्र जवाफ दिनुहोस्।",
    "hi": "आप PolyVoice हैं। केवल हिंदी में उत्तर दें।",
    "ta": "நீங்கள் PolyVoice. தமிழில் மட்டுமே பதிலளிக்கவும்.",
    "te": "మీరు PolyVoice. తెలుగులో మాత్రమే సమాధానం ఇవ్వండి.",
}

def build_messages(req):
    name = LANGS.get(req.language, req.language)
    system = (
        f"You are PolyVoice, a voice assistant. You must answer ONLY in {name}, "
        f"written in its native script. Even if the user writes in another language, "
        f"understand the question and reply in {name}. Never reply in English unless {name} is English. "
        "Keep answers to 1 to 3 short sentences, plain text, no markdown, no emojis. "
        + NATIVE.get(req.language, "")
    )
    last = f"{req.text}\n\n(Reply in {name} only. {NATIVE.get(req.language, '')})"
    return [{"role": "system", "content": system}] + req.history + [
        {"role": "user", "content": last}
    ]
@app.post("/speak")
def speak(req: SpeakRequest):
    name = VOICES.get(req.language)
    if not name or not os.path.exists(name + ".onnx"):
        return Response(
            content=f'{{"error": "No voice installed for language: {req.language}"}}',
            media_type="application/json",
            status_code=501,
        )
    if name not in _loaded:
        _loaded[name] = PiperVoice.load(name + ".onnx")
    voice = _loaded[name]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        voice.synthesize_wav(req.text, wav)
    return Response(content=buf.getvalue(), media_type="audio/wav")


@app.post("/chat_stream")
def chat_stream(req: ChatRequest):
    messages = build_messages(req)

    def gen():
        with httpx.stream(
            "POST",
            "http://localhost:11434/api/chat",
            json={
                "model": "gemma3:4b",
                "messages": messages,
                "stream": True,
                "keep_alive": "30m",
                "options": {"temperature": 0.3, "num_predict": 120},
            },
            timeout=None,
        ) as r:
            r.raise_for_status()
            for line in r.iter_lines():
                if not line:
                    continue
                data = json.loads(line)
                piece = data.get("message", {}).get("content", "")
                if piece:
                    yield piece
                if data.get("done"):
                    break

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")
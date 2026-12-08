import { useEffect, useRef, useState } from "react";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const STORE = "polyvoice-history";
const SPEECH_LEVEL = 0.06; // lower = more sensitive microphone
const SILENCE_MS = 1500; // how long a pause means "I'm done"
const MAX_MS = 30000;

const LANGS = [
  ["en", "English"], ["ne", "Nepali"], ["hi", "Hindi"], ["te", "Telugu"],
  ["ml", "Malayalam"], ["ta", "Tamil"], ["kn", "Kannada"], ["bn", "Bengali"],
  ["mr", "Marathi"], ["fr", "French"], ["es", "Spanish"], ["de", "German"],
  ["ar", "Arabic"], ["zh", "Chinese"], ["ja", "Japanese"],
];
const nameOf = (c) => (LANGS.find((l) => l[0] === c) || [c, c])[1];

const STATUS_TEXT = {
  idle: "Tap the orb and start speaking",
  listening: "Listening… I'll stop when you pause",
  transcribing: "Transcribing your speech…",
  thinking: "Thinking…",
  speaking: "Speaking…",
};

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || [];
  } catch {
    return [];
  }
}
const SCRIPTS = {
  ne: /[\u0900-\u097F]/, hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/,
  bn: /[\u0980-\u09FF]/, ta: /[\u0B80-\u0BFF]/, te: /[\u0C00-\u0C7F]/,
  kn: /[\u0C80-\u0CFF]/, ml: /[\u0D00-\u0D7F]/, ar: /[\u0600-\u06FF]/,
  zh: /[\u4E00-\u9FFF]/, ja: /[\u3040-\u30FF\u4E00-\u9FFF]/,
};
const scriptOk = (text, lang) => !SCRIPTS[lang] || SCRIPTS[lang].test(text);

export default function App() {
  const [inputLang, setInputLang] = useState("");
  const [replyLang, setReplyLang] = useState("");
  const [status, setStatus] = useState("idle");
  const [messages, setMessages] = useState(loadHistory);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(false);
    const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("theme") || "dark"; } catch { return "dark"; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("theme", theme); } catch { /* ignore */ }
  }, [theme]);

  const recorder = useRef(null);
  const chunks = useRef([]);
  const msgs = useRef(messages);
  const player = useRef(null);
  const orb = useRef(null);
  const raf = useRef(0);
  const audioCtx = useRef(null);
  const endRef = useRef(null);

  const runId = useRef(0);
  const queue = useRef([]);
  const playing = useRef(false);
  const streamDone = useRef(true);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify(
          messages.map((m) => ({ id: m.id, role: m.role, content: m.content, lang: m.lang, conf: m.conf }))
        )
      );
    } catch { /* storage unavailable */ }
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch(API + "/health");
        if (alive) setOnline(r.ok);
      } catch {
        if (alive) setOnline(false);
      }
    };
    check();
    const id = setInterval(check, 8000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  function addMessage(m) {
    msgs.current = [...msgs.current, m];
    setMessages(msgs.current);
  }
  function patchMessage(id, patch) {
    msgs.current = msgs.current.map((m) => (m.id === id ? { ...m, ...patch } : m));
    setMessages(msgs.current);
  }
  function clearChat() {
    msgs.current = [];
    setMessages([]);
  }

  async function post(path, options) {
    const r = await fetch(API + path, options);
    if (!r.ok) {
      let detail = "";
      try { detail = JSON.stringify(await r.json()); } catch { /* ignore */ }
      const err = new Error(`${path} failed (${r.status}) ${detail}`);
      err.status = r.status;
      throw err;
    }
    return r;
  }

  async function speak(text, lang) {
    const s = await post("/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language: lang }),
    });
    return URL.createObjectURL(await s.blob());
  }

  // ---- audio queue: plays sentences one after another ----
  function pump() {
    if (playing.current) return;
    const url = queue.current.shift();
    if (!url) {
      if (streamDone.current) setStatus("idle");
      return;
    }
    playing.current = true;
    player.current.src = url;
    player.current.play().catch(() => {
      playing.current = false;
      pump();
    });
  }
  function enqueue(url) {
    queue.current.push(url);
    setStatus("speaking");
    pump();
  }
  function onEnded() {
    playing.current = false;
    pump();
  }
  function interrupt() {
    runId.current += 1;
    queue.current = [];
    playing.current = false;
    streamDone.current = true;
    player.current?.pause();
  }

  async function play(url) {
    interrupt();
    player.current.src = url;
    playing.current = true;
    setStatus("speaking");
    try {
      await player.current.play();
    } catch {
      playing.current = false;
      setStatus("idle");
    }
  }

  // ---- recording with auto-stop on silence ----
  async function start() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        cancelAnimationFrame(raf.current);
        orb.current?.style.setProperty("--level", "0");
        audioCtx.current?.close();
        stream.getTracks().forEach((t) => t.stop());
        handleAudio(new Blob(chunks.current, { type: rec.mimeType }));
      };

      const ctx = new AudioContext();
      audioCtx.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let heard = false;
      let quietSince = 0;
      const startedAt = performance.now();
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length / 255;
        orb.current?.style.setProperty("--level", Math.min(1, avg * 3).toFixed(2));

        const now = performance.now();
        if (avg > SPEECH_LEVEL) {
          heard = true;
          quietSince = 0;
        } else if (heard) {
          if (!quietSince) quietSince = now;
          else if (now - quietSince > SILENCE_MS) return stop();
        }
        if (now - startedAt > MAX_MS) return stop();
        raf.current = requestAnimationFrame(tick);
      };
      tick();

      rec.start();
      recorder.current = rec;
      setStatus("listening");
    } catch {
      setError("Microphone access was blocked or no microphone was found.");
    }
  }

  function stop() {
    if (recorder.current?.state !== "recording") return;
    setStatus("transcribing");
    recorder.current.stop();
  }

  function toggle() {
    if (status === "listening") return stop();
    if (status === "idle" || status === "speaking") {
      interrupt();
      start();
    }
  }

  async function handleAudio(blob) {
    const run = ++runId.current;
    try {
      setStatus("transcribing");
      const form = new FormData();
      form.append("audio", blob, "speech.webm");
      form.append("language", inputLang);
      const t = await (await post("/transcribe", { method: "POST", body: form })).json();
      if (!t.text.trim()) {
        setError("I could not hear any speech. Please try again.");
        setStatus("idle");
        return;
      }

      const target = replyLang || t.language;
      const history = msgs.current
        .filter((m) => m.lang === target)
        .slice(-4)
        .map((m) => ({ role: m.role, content: m.content }));
      addMessage({ id: crypto.randomUUID(), role: "user", content: t.text, lang: t.language, conf: t.confidence });

      setStatus("thinking");
      const res = await post("/chat_stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: t.text, language: target, history }),
      });

      const id = crypto.randomUUID();
      addMessage({ id, role: "assistant", content: "", lang: target });

      streamDone.current = false;
      let voiceMissing = false;
      const flush = async (sentence) => {
        const s = sentence.trim();
        if (!s || voiceMissing || run !== runId.current) return;
        if (!scriptOk(s, target)) {
          voiceMissing = true;
          setError(`The model replied in the wrong language, so I did not speak it. Try again or ask in ${nameOf(target)}.`);
          return;
        }
        try {
          const url = await speak(s, target);
          if (run === runId.current) enqueue(url);
        } catch (e) {
          if (e.status === 501) {
            voiceMissing = true;
            setError(`No voice is installed for ${nameOf(target)}. The reply is shown as text only.`);
          } else {
            throw e;
          }
        }
      };

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      let pending = "";
      while (true) {
        if (run !== runId.current) {
          reader.cancel();
          return;
        }
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        full += chunk;
        pending += chunk;
        patchMessage(id, { content: full });

        let m;
        while ((m = pending.match(/^[\s\S]*?[.!?।。؟\n]+/))) {
          pending = pending.slice(m[0].length);
          await flush(m[0]);
        }
      }
      await flush(pending);
      if (run === runId.current) {
        streamDone.current = true;
        pump();
      }
    } catch (e) {
      streamDone.current = true;
      setError(e.message);
      setStatus("idle");
    }
  }

  async function replay(m) {
    setError("");
    try {
      let url = m.audioUrl;
      if (!url) {
        setStatus("speaking");
        url = await speak(m.content, m.lang);
        patchMessage(m.id, { audioUrl: url });
      }
      await play(url);
    } catch (e) {
      setStatus("idle");
      setError(e.status === 501 ? `No voice is installed for ${nameOf(m.lang)}.` : e.message);
    }
  }

  const busy = status === "transcribing" || status === "thinking";

  const goTalk = () => document.getElementById("assistant")?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="wrap">
      <header>
        <a className="brand" href="#">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="g" x1="0" y1="0" x2="28" y2="28">
                <stop stopColor="#14b8a6" /><stop offset="1" stopColor="#2d6cf5" />
              </linearGradient>
            </defs>
            <circle cx="14" cy="14" r="13" stroke="url(#g)" strokeWidth="2.5" />
            <path d="M6 14h3l2.5-6 4 12 2.5-6H22" stroke="url(#g)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          PolyVoice AI
        </a>
        <div className="nav-r">
          <div className={"pill " + (online ? "on" : "off")}>
            <i /> {online ? "Backend online" : "Backend offline"}
          </div>
          <button className="icon-btn" aria-label="Toggle theme" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="eyebrow">Multilingual Voice AI</div>
          <h1>Speak in your language. Hear the answer in it.</h1>
          <p className="sub">
            Talk to PolyVoice in Nepali, Hindi or English and get a spoken reply in the same language.
            Everything runs on open-source models on your own machine.
          </p>
          <button className="cta" onClick={goTalk}>Start talking →</button>
          <div className="langs">
            <span>नेपाली</span>·<span>हिन्दी</span>·<span>English</span>
          </div>
          <p className="note">More languages are added only after hearing, reply and voice are tested.</p>
        </section>

        <hr />

        <section id="assistant" className="assistant">
          <div className="card stage">
            <div
              ref={orb}
              className={"orb " + status}
              onClick={toggle}
              role="button"
              tabIndex={0}
              aria-label="Record"
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle()}
              style={{ pointerEvents: busy ? "none" : "auto" }}
            >
              <span className="ring r1" />
              <span className="ring r2" />
              <span className="core">
                {status === "listening" ? (
                  <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="3" /></svg>
                ) : (
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="3" width="6" height="12" rx="3" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                )}
              </span>
            </div>
            <p className="status">{STATUS_TEXT[status]}</p>

            <div className="controls">
              <label>
                I speak
                <select value={inputLang} onChange={(e) => setInputLang(e.target.value)}>
                  <option value="">Auto-detect</option>
                  {LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </select>
              </label>
              <label>
                Reply in
                <select value={replyLang} onChange={(e) => setReplyLang(e.target.value)}>
                  <option value="">Same as I speak</option>
                  {LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </select>
              </label>
            </div>

            {error && <div className="toast" onClick={() => setError("")}>{error}</div>}
          </div>

          <div className="card log">
            <div className="logHead">
              <h2>Conversation</h2>
              <button className="ghost" onClick={clearChat} disabled={!messages.length}>Clear</button>
            </div>
            <div className="msgs">
              {messages.length === 0 && (
                <div className="empty">Your conversation will appear here.</div>
              )}
              {messages.map((m, i) => (
                <div key={m.id ?? i} className={"msg " + m.role}>
                  <div className="meta">
                    <span className="badge">{nameOf(m.lang)}</span>
                    {m.role === "user" && m.conf != null && <span className="conf">{Math.round(m.conf * 100)}% sure</span>}
                    {m.role === "assistant" && <button className="ghost small" onClick={() => replay(m)}>▶ Play</button>}
                  </div>
                  <p>{m.content}</p>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          </div>
        </section>

        <hr />

        <section className="features">
          <div className="f">
            <h3>Same-language replies</h3>
            <p>The reply comes back in the language you spoke, or the one you choose.</p>
          </div>
          <div className="f">
            <h3>Runs on local models</h3>
            <p>Whisper, Gemma and Piper run on your own machine, with no AI API keys.</p>
          </div>
          <div className="f">
            <h3>Conversation history</h3>
            <p>Switch between voice replays and text while the conversation stays saved.</p>
          </div>
        </section>
      </main>

      <audio ref={player} onEnded={onEnded} hidden />
    </div>
  );
}
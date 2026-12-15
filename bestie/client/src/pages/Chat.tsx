import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ChatMessage, LanguageMode, PersonaCard } from '../../../shared/types';
import { fetchGreeting, submitTurn } from '../api';
import Recorder from '../components/Recorder';

async function fileToDataUrl(file: File, max = 1024): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.82);
}

export default function Chat({ persona, onBack }: { persona: PersonaCard; onBack: () => void }) {
  const [mode, setMode] = useState<LanguageMode>('hinglish');
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [greetingText, setGreetingText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [lastAudioSrc, setLastAudioSrc] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  function playAudio(base64: string, mime: string) {
    try {
      audioRef.current?.pause();
    } catch {
      /* ignore */
    }
    const src = `data:${mime};base64,${base64}`;
    setLastAudioSrc(src);
    const audio = new Audio(src);
    audioRef.current = audio;
    audio
      .play()
      .then(() => setNeedsTap(false))
      .catch(() => setNeedsTap(true));
  }

  function replay() {
    if (!audioRef.current) return;
    setNeedsTap(false);
    audioRef.current.play().catch(() => setNeedsTap(true));
  }

  async function loadGreeting(modeToUse: LanguageMode) {
    try {
      setError(null);
      const g = await fetchGreeting(persona.id, modeToUse);
      setGreetingText(g.text);
      playAudio(g.audioBase64, g.audioMime);
    } catch (e: any) {
      setError(e?.message || 'Could not load greeting');
    }
  }

  useEffect(() => {
    setHistory([]);
    setGreetingText(null);
    setError(null);
    loadGreeting('hinglish');
    return () => {
      try {
        audioRef.current?.pause();
      } catch {
        /* ignore */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history, greetingText, busy]);

  async function sendTurn(opts: { audio?: Blob; text?: string; imageDataUrl?: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await submitTurn({ persona: persona.id, mode, history, ...opts });
      const userMsg: ChatMessage = {
        role: 'user',
        content: res.transcript || opts.text || '',
        ...(opts.imageDataUrl ? { imageDataUrl: opts.imageDataUrl } : {}),
      };
      const assistantMsg: ChatMessage = { role: 'assistant', content: res.reply };
      setHistory((prev) => [...prev, userMsg, assistantMsg]);
      playAudio(res.audioBase64, res.audioMime);
    } catch (e: any) {
      setError(e?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  async function onPickImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imageDataUrl = await fileToDataUrl(file);
      await sendTurn({ imageDataUrl, text: 'Check out this picture!' });
    } catch (err: any) {
      setError(err?.message || 'Could not load the image');
    }
  }

  function startNewChat() {
    try {
      audioRef.current?.pause();
    } catch {
      /* ignore */
    }
    setHistory([]);
    setGreetingText(null);
    setError(null);
    setNeedsTap(false);
    loadGreeting(mode);
  }

  return (
    <main className="page chat" style={{ ['--accent' as string]: persona.accentColor }}>
      <header className="chat-header">
        <button className="back" onClick={onBack} aria-label="Back">
          ←
        </button>
        <img src={persona.avatar} alt={persona.name} className="chat-avatar" />
        <div className="chat-who">
          <strong>{persona.name}</strong>
          <span>{persona.role}</span>
        </div>
        <div className="mode-toggle" role="group" aria-label="Language">
          <button className={mode === 'hinglish' ? 'active' : ''} onClick={() => setMode('hinglish')}>
            Hinglish
          </button>
          <button className={mode === 'english' ? 'active' : ''} onClick={() => setMode('english')}>
            English
          </button>
        </div>
        <button className="newchat" onClick={startNewChat}>
          New chat
        </button>
      </header>

      <section className="messages">
        {greetingText && (
          <div className="bubble assistant">
            <p>{greetingText}</p>
          </div>
        )}
        {history.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.imageDataUrl && <img src={m.imageDataUrl} alt="uploaded" className="bubble-image" />}
            {m.content && <p>{m.content}</p>}
          </div>
        ))}
        {busy && (
          <div className="bubble assistant typing">
            <p>…</p>
          </div>
        )}
        <div ref={endRef} />
      </section>

      {needsTap && lastAudioSrc && (
        <button className="tap-play" onClick={replay}>
          Tap to hear {persona.name}
        </button>
      )}
      {error && <p className="error">{error}</p>}

      <footer className="composer">
        <Recorder disabled={busy} onAudio={(blob) => sendTurn({ audio: blob })} />
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickImage} />
        <button className="btn secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
          Share image
        </button>
      </footer>
      <p className="disclaimer">AI companion — not a real person. Chat resets on refresh.</p>
    </main>
  );
}

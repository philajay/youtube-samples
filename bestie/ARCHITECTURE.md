# Bestie — Architecture

A voice-first **AI companion**. On the home screen the user picks a persona
(a girlfriend, a boyfriend, or a best friend), lands in a chat page where the
agent speaks first, and then holds a spoken conversation (in **Hinglish** or
English). The user can also upload photos, which become part of the ongoing,
vision-aware conversation.

This document describes how the app is built and how a turn flows end-to-end.

---

## 1. Goals & scope

- Natural, low-friction **spoken** companionship with distinct personas.
- First-class **Hinglish** (Hindi + English code-mix) input and output.
- **Vision**: uploaded images persist in the conversation and can be discussed.
- Short replies tuned for text-to-speech.
- Single OpenRouter API key for STT, chat/vision, and TTS.

Out of scope: accounts/persistence across refresh, multi-device sync.

---

## 2. Tech stack

| Layer | Technology |
|---|---|
| Client | Vite + React 18 + TypeScript |
| Server | Express 4 + TypeScript (run with `tsx`) |
| Audio conversion | `ffmpeg` (webm/opus → 16 kHz mono PCM WAV) |
| STT | OpenRouter → `mistralai/voxtral-small-24b-2507` |
| Chat / Vision | OpenRouter → `deepseek/deepseek-v4.1-flash-1214` (`text+image→text`) |
| TTS | OpenRouter → `elevenlabs/eleven-flash-v2.5` (Indian-accent voices) |

---

## 3. Directory layout

```
bestie/
  package.json            scripts: dev, build, start, typecheck
  vite.config.ts          client root + /api proxy
  tsconfig.json
  ARCHITECTURE.md         this document
  shared/types.ts
  client/
    index.html
    public/avatars/*.svg   placeholder persona avatars
    src/
      main.tsx  App.tsx  api.ts  styles.css
      pages/Home.tsx        persona picker
      pages/Chat.tsx        conversation UI + turn orchestration
      components/Recorder.tsx  MediaRecorder wrapper
  server/
    src/
      index.ts            Express app, static, SPA fallback
      routes/api.ts       /personas, /greeting, /turn
      lib/openrouter.ts   chat completion (reasoning toggle)
      lib/stt.ts          Hinglish-aware transcription
      lib/chat.ts         persona prompt + vision messages
      lib/tts.ts          OpenRouter speech synthesis
      data/personas.ts    the 3 persona definitions
```

---

## 4. System overview

```
                     +-----------------------------------+
                     |              Browser              |
                     |  React (Vite)                     |
                     |  Home -> Chat                     |
                     |  MediaRecorder | canvas downscale |
                     |  <audio> playback | history[]     |
                     +----------------+------------------+
                                      | HTTP (JSON / multipart)
                     +----------------v------------------+
                     |          Express server           |
                     |  /api/personas /greeting /turn    |
                     |  static client/dist               |
                     +----+-------------+-----------+----+
                          |             |           |
                    ffmpeg|     chat/vision|        |TTS
                   (wav)  v             v           v
                    +-----------+  +------------+  +--------------+
                    | Voxtral   |  | DeepSeek   |  | ElevenLabs   |
                    | STT       |  | vision LLM |  | TTS          |
                    +-----------+  +------------+  +--------------+
                          \____________  |  ____________/
                                       OpenRouter
```

Every turn is **stateless on the server**: the client owns the conversation
history and sends it back with each request.

---

## 5. Personas (`server/src/data/personas.ts`)

```ts
type Persona = {
  id: string;            // girlfriend | boyfriend | bestfriend
  name: string;          // Priya | Arjun | Kabir
  role: string;
  tagline: string;
  avatar: string;        // /avatars/<name>.svg
  accentColor: string;   // UI accent
  ttsModel: string;      // elevenlabs/eleven-flash-v2.5
  voice: string;         // ElevenLabs Indian library voice ID
  greeting: { hinglish: string; english: string };
  personality: string;   // persona system prompt fragment
};
```

| Persona | Role | Voice (ElevenLabs) |
|---|---|---|
| Priya | Girlfriend | Nimmo `zELrJnEGQSGWhiTNcUKq` |
| Arjun | Boyfriend | Bhavesh `dloMvYEKtYloiwx06kR4` |
| Kabir | Best Friend | Bunty `ibbx9zDYGvLgtYzRbqqG` |

The full system prompt is assembled per turn from:
`personality` + mode rules (Hinglish/English) + shared rules (short, plain text,
no emojis/markdown, stay in character, safe).

---

## 6. Data model (`shared/types.ts`)

```ts
type LanguageMode = 'hinglish' | 'english';

type PersonaCard = {
  id: string; name: string; role: string;
  tagline: string; avatar: string; accentColor: string;
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  imageDataUrl?: string;   // user messages may carry one image
};

type TurnResponse = {
  transcript: string;      // what the user said (or the caption)
  reply: string;
  audioBase64: string;     // mp3
  audioMime: string;
};

type GreetingResponse = { text: string; audioBase64: string; audioMime: string };
```

---

## 7. Server

### 7.1 App bootstrap (`server/src/index.ts`)

- Loads the **repo-root `.env`** via a file-relative path (runs from anywhere).
- `cors`, JSON body (1 MB), mounts `apiRouter` under `/api`.
- Serves `client/dist` + SPA fallback when built.
- Listens on `BESTIE_PORT` (default `3100`).

### 7.2 Routes (`routes/api.ts`)

| Method | Path | Input | Output |
|---|---|---|---|
| GET | `/api/personas` | — | `PersonaCard[]` |
| GET | `/api/greeting` | `?persona=&mode=` | `GreetingResponse` |
| POST | `/api/turn` | multipart | `TurnResponse` |

**`/api/greeting`**: returns the persona's greeting text + synthesized audio.
Audio is cached in an in-memory `Map` keyed by `persona:greetingText`, so repeats
cost nothing.

**`/api/turn`** (multipart fields):
- `persona` (required), `mode` (`hinglish` | `english`)
- `history` (JSON string of prior `ChatMessage[]`)
- `text` (optional caption/typed text)
- `imageDataUrl` (optional `data:image/...` base64)
- `audio` (optional recorded clip)

`multer` memory storage: 25 MB file, 12 MB field. Errors: `400` nothing to
respond to, `404` unknown persona, `500` upstream failure.

### 7.3 Turn pipeline

```
audio? ──ffmpeg──> wav 16k mono ──Voxtral STT──> transcript
                                                     │
history[] + transcript/caption + optional image ─────┤
                                                     v
                                   DeepSeek vision chat (persona prompt)
                                                     │  reply text
                                                     v
                                   ElevenLabs TTS (persona voice) ──> mp3
                                                     │
                                   { transcript, reply, audioBase64, audioMime }
```

Steps in `routes/api.ts`:
1. Resolve persona; sanitize `history` (roles, string content, valid image URLs).
2. If `audio` present → `toWav()` (ffmpeg) → `transcribe()` → override `userText`.
3. Require text OR image.
4. `generateReply()` → reply text.
5. `synthesize()` → mp3 bytes → base64.
6. Respond.

### 7.4 STT (`lib/stt.ts`)

Voxtral via OpenRouter chat completions with an `input_audio` part (base64 WAV).
The prompt forces **Roman-script** transcription of code-mixed speech
("kya haal hai yaar"), never Devanagari.

### 7.5 Chat / vision (`lib/chat.ts`)

- System prompt = `persona.personality` + mode rules + shared rules.
- History is trimmed to the last 12 messages.
- The current user message becomes:
  - a plain string, or
  - an OpenAI-style content array `[text, {type:'image_url', image_url:{url:dataUrl}}]`.
- Historical user messages that carried an image are re-sent with their image, so
  the model keeps seeing it on later turns.
- Call params: `temperature 0.8`, `max_tokens 800`, **`reasoning: { enabled: false }`**
  (minimum reasoning → lower latency, content still returned).

### 7.6 TTS (`lib/tts.ts`)

`POST /api/v1/audio/speech` with `{ model: persona.ttsModel, input: reply,
voice: persona.voice, response_format: 'mp3' }`. Handles both raw-audio and JSON
(base64) responses. No word timings needed here.

---

## 8. Hinglish handling (all three layers)

| Layer | Handling |
|---|---|
| STT | Prompt rewrites Hindi in Roman script; no translation. |
| LLM | Mode rule: reply in natural Hinglish mixing Hindi/English in Roman script ("Arre yaar, kya scene hai?"). English mode replies in English. Understands either input. |
| TTS | ElevenLabs Indian-library voices read Roman-script Hinglish naturally. |

---

## 9. Image handling (vision)

1. **Client**: file selected → `createImageBitmap` → draw to canvas (max 1024px,
   JPEG q0.82) → `data:image/jpeg;base64,...`.
2. Sent once in `/api/turn` as `imageDataUrl`, with caption "Check out this picture!".
3. Added to client `history` on that user message.
4. On later turns the whole history (including the image) is re-sent, so the model
   still "sees" the image. This works because chat APIs are stateless.
5. Cost note: image tokens are billed each turn it remains in the history; history
   trimming (last 12 messages) bounds this.

---

## 10. Client

### 10.1 Routing
`App.tsx` fetches `/api/personas`; holds `selected` persona. `Home` when none,
`Chat` otherwise.

### 10.2 Home (`pages/Home.tsx`)
Persona cards: avatar, name, role, tagline, accent color. Click → Chat.

### 10.3 Chat (`pages/Chat.tsx`)
State: `mode`, `history[]`, `greetingText`, `busy`, `error`, `needsTap`,
`lastAudioSrc`.

- **On mount / new chat**: `GET /api/greeting` → try to autoplay; if the browser
  blocks autoplay, show a "Tap to hear {name}" button.
- **Talk**: `Recorder` (MediaRecorder) → `POST /api/turn` with audio → append
  user/assistant messages → play reply audio.
- **Share image**: canvas-downscale → `POST /api/turn` with `imageDataUrl`.
- **Mode toggle**: Hinglish / English for subsequent turns.
- **New chat**: clears history, re-fetches greeting.
- Renders bubbles (assistant left, user right, with image thumbnail), a typing
  indicator, and an "AI companion" disclaimer.

### 10.4 Recorder (`components/Recorder.tsx`)
`getUserMedia` → `MediaRecorder`; on stop, emits a `Blob`. Mic errors surfaced
inline.

### 10.5 API client (`client/src/api.ts`)
`fetchPersonas()`, `fetchGreeting(persona, mode)`, `submitTurn(params)`.

---

## 11. Configuration (repo-root `.env`)

```
OPENROUTER_API_KEY=            # required (shared with other apps)
CHAT_MODEL=deepseek/deepseek-v4.1-flash-1214
STT_MODEL=mistralai/voxtral-small-24b-2507
# BESTIE_PORT=3100
```

Persona TTS model + voice live in `server/src/data/personas.ts` (not env), so each
character keeps a stable voice.

---

## 12. Build & run

```bash
# from bestie/
npm install
npm run dev      # server :3100 + Vite :5180 (proxy /api)
npm run build    # client/dist
npm start        # API + built client on :3100
npm run typecheck
```

Ports in dev: server `3100`, client `5180`.

---

## 13. Design decisions & trade-offs

| Decision | Rationale |
|---|---|
| Stateless server; client owns history | Simple, no DB; supports images by resending history |
| Hinglish at every layer (STT/LLM/TTS) | The target audience speaks code-mixed |
| Persona config in code | Stable voice + personality; easy to add personas |
| ElevenLabs Indian library voices | Best naturalness for Hinglish via one OpenRouter key |
| `reasoning: { enabled: false }` | Reasoning off → faster voice turns, content intact |
| Short replies enforced by prompt | TTS pacing; conversational feel |
| Client-side image downscale | Keeps payload/token cost small without server image tooling |
| Greeting audio cached in memory | Cheap, fast re-entry; resets on restart |

---

## 14. Error handling & edge cases

- No text and no image → `400`.
- ffmpeg missing → `500` "Audio conversion failed (is ffmpeg installed?)".
- Unknown persona → `404`.
- Character-count/JSON issues from the model → surfaced as `500` with message.
- Autoplay blocked → `needsTap` prompt to play manually.
- Very long conversations → history trimmed to last 12 messages.

---

## 15. Security, privacy & safety

- `OPENROUTER_API_KEY` only in the gitignored root `.env`.
- Audio transiently written to `.tmp/` and deleted after conversion.
- History is session-only; nothing persisted server-side.
- Prompts keep replies safe (no explicit content), forbid revealing "AI model",
  and the UI shows an "AI companion — not a real person" disclaimer.
- Reasoning tokens are disabled on every chat call.

---

## 16. Limitations / future work

- Conversation does not survive a page refresh (session-only).
- One image per user message; no multi-image threads.
- No streaming audio (full reply synthesized before playback) → could add SSE TTS.
- Personas/avatars are static config + placeholder SVGs.
- No moderation layer beyond prompt instructions (could add a content filter).

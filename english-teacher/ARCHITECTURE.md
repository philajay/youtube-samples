# English Teacher — Architecture

A single-pass **picture-narration** English tutor. The learner picks a picture,
records 2–3 spoken sentences, gets grammar + vocabulary feedback derived from a
syntactic comparison against reference sentences, then hears/sees a pre-seeded
model narration with word-synced text.

This document describes how the app is built and how data flows through it.

---

## 1. Goals & scope

- Practice **speaking** (grammar + vocabulary), not pronunciation.
- No image grounding — content is free; we compare **structures**.
- Deterministic replay: model narration audio + word timings are seeded once.
- Single OpenRouter API key for STT, evaluation, and TTS.

Out of scope: live conversation, accounts/persistence, accent scoring.

---

## 2. Tech stack

| Layer | Technology |
|---|---|
| Client | Vite + React 18 + TypeScript |
| Server | Express 4 + TypeScript (run with `tsx`) |
| Audio conversion | `ffmpeg` (webm/opus → 16 kHz mono PCM WAV) |
| STT | OpenRouter → `mistralai/voxtral-small-24b-2507` |
| Evaluation | OpenRouter → `deepseek/deepseek-v4.1-flash-1017` |
| TTS (seed) | OpenRouter → `elevenlabs/eleven-flash-v2.5` (word timestamps) |
| Build | Vite (client), single Node process serves API + built client |

---

## 3. Directory layout

```
english-teacher/
  package.json            scripts: dev, build, start, seed, typecheck
  vite.config.ts          client root + /api,/images,/narrations proxy
  tsconfig.json
  shared/types.ts         types shared by client and server
  client/
    index.html
    src/
      main.tsx  App.tsx  api.ts  styles.css
      pages/Home.tsx      picture grid
      pages/Scene.tsx     image + recorder + feedback + replay
      components/Recorder.tsx   MediaRecorder wrapper
      components/Feedback.tsx   scores, alignment, fixes
      components/WordReel.tsx   audio-synced word highlight
  server/
    src/
      index.ts            Express app, static, SPA fallback
      routes/scenes.ts    GET /api/scenes, /api/scenes/:slug
      routes/attempt.ts   POST /api/attempt (multipart audio)
      lib/openrouter.ts   chat completion + JSON extraction
      lib/stt.ts          Voxtral transcription
      lib/evaluate.ts     rubric / structural evaluation
      lib/scenes.ts       scene + narration loading
      data/scenes.json    the 10 scene definitions
  public/
    images/<slug>.jpg     scene pictures
    narrations/<slug>.mp3 + <slug>.words.json   seeded TTS + timings
  scripts/
    seed-narrations.ts    offline TTS + word-timing generator
    fetch-scene-images.mjs  optional image-search helper (Playwright)
  ARCHITECTURE.md         this document
  docs/
    product-scope.md
```

---

## 4. System overview

```
                    +-------------------------------+
                    |            Browser            |
                    |  React (Vite)                 |
                    |  Home -> Scene                |
                    |  MediaRecorder (webm/opus)    |
                    |  <audio> word highlight       |
                    +---------------+---------------+
                                    | HTTP (JSON / multipart)
                    +---------------v---------------+
                    |        Express server         |
                    |  /api/scenes, /api/attempt    |
                    |  static /images, /narrations  |
                    |  serves client/dist (prod)    |
                    +---------------+---------------+
                          |         |          |
                ffmpeg    |         |          | static files
              (wav conv)  |         |          |
                          v         v          v
                    +-----------+ +-----------+ +----------------+
                    |  Voxtral  | | DeepSeek  | | seeded mp3 +   |
                    |  STT      | | eval      | | words.json     |
                    +-----------+ +-----------+ +----------------+
                         \___________/
                              |
                        OpenRouter (chat/completions)
```

TTS (ElevenLabs) is **not** called at request time — it is used only by the offline
seed script.

---

## 5. Data model (`shared/types.ts`)

```ts
type ReferenceSentence = { text: string; structure: string };

type Scene = {
  id: string;
  slug: string;
  imageRef: string;          // /images/<slug>.jpg
  prompt: string;            // "Describe the picture in 2-3 sentences."
  targetGrammar: string[];   // internal only, never shown to learner
  placeholder: boolean;      // watermarked/temporary image
  reference: ReferenceSentence[]; // 2-3 syntactic anchors
};

type Word = { w: string; start: number; end: number };   // seconds
type Narration = { slug: string; modelText: string; audioUrl: string; words: Word[] };

type AlignmentItem = { learner: string; structure: string; structureOk: boolean; grammar: string };

type Feedback = {
  alignment: AlignmentItem[];
  structuresCovered: string[];
  sentenceCount: number;
  grammar: { score: number; errors: { span: string; fix: string; type: string }[] };
  vocabulary: { score: number; suggestions: string[] };
  notes: string[];
  encouragement: string;
};

type AttemptResponse = { transcript: string; feedback: Feedback };
type SceneDetail = { scene: Scene; narration: Narration | null };
```

`server/src/data/scenes.json` holds the 10 scenes (see §10).

---

## 6. Server

### 6.1 App bootstrap (`server/src/index.ts`)

- Loads the **repo-root `.env`** via a file-relative path, so it runs from anywhere.
- Serves `/images` and `/narrations` from `public/`.
- Mounts `scenesRouter` and `attemptRouter` under `/api`.
- If `client/dist` exists, serves it with an SPA fallback (everything except
  `/api`, `/images`, `/narrations`).
- Listens on `PORT` (default `3000`).

### 6.2 Routes

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/api/scenes` | — | `SceneCard[]` |
| GET | `/api/scenes/:slug` | — | `SceneDetail` or `404` |
| POST | `/api/attempt` | multipart: `slug`, `audio` | `AttemptResponse` |

`/api/attempt` error paths: `400` missing slug/audio, `404` unknown scene,
`422` empty transcript, `500` upstream/conversion failure.

### 6.3 Attempt pipeline (`routes/attempt.ts`)

1. `multer` memory storage (25 MB limit) receives the recording.
2. `ffmpeg -i in -ac 1 -ar 16000 -c:a pcm_s16le out.wav` in a local `.tmp/` dir.
3. `transcribe(wavBase64, STT_MODEL)` → transcript.
4. `evaluate({ transcript, scene, model: EVAL_MODEL })` → `Feedback`.
5. Respond `{ transcript, feedback }`. Temp files are unlinked in `finally`.

### 6.4 STT (`lib/stt.ts`)

Sends an OpenAI-compatible audio message to OpenRouter chat completions:

```jsonc
{ "role": "user", "content": [
  { "type": "text", "text": "Transcribe ..." },
  { "type": "input_audio", "input_audio": { "data": "<base64 wav>", "format": "wav" } }
]}
```

### 6.5 Evaluation (`lib/evaluate.ts`)

- Prompt includes `prompt`, `targetGrammar`, the tagged `reference` sentences, and
  the transcript.
- The model must:
  - split the transcript into sentences,
  - map each to the closest reference **structure** (`structureOk`),
  - return at most 2 grammar errors and 2 vocabulary suggestions,
  - **ignore whether content matches the picture**.
- `extractJSON()` tolerates code fences / prose.
- Server-side normalization: scores clamped to 1–5; lists truncated; if
  `sentenceCount < 2`, both scores are reduced by 1 (min 1) and a note is added.

### 6.6 Scene + narration loading (`lib/scenes.ts`)

- `scenes.json` is read from disk via `import.meta.url`.
- `getNarration()` returns `null` unless both `<slug>.mp3` and `<slug>.words.json`
  exist; otherwise returns `{ audioUrl, words }`.

---

## 7. Client

### 7.1 Routing

No router library: `App.tsx` holds `slug` state — `Home` when null, `Scene` otherwise.

### 7.2 Home (`pages/Home.tsx`)

Fetches `/api/scenes`; renders a responsive grid of `imageRef` thumbnails with a
"placeholder" badge when flagged. Click → open a scene.

### 7.3 Scene (`pages/Scene.tsx`)

1. Fetches `/api/scenes/:slug`.
2. Shows the image + `prompt`.
3. `Recorder` records via `MediaRecorder` (webm/opus).
4. On submit → `POST /api/attempt` → renders `transcript`, `Feedback`, and, if a
   narration exists, `WordReel`.

### 7.4 Word sync (`components/WordReel.tsx`)

- Uses the `<audio>` element's `currentTime` as the clock (never `setTimeout`).
- A `requestAnimationFrame` loop sets the active word where `t >= word.start`;
  the word stays highlighted until the next word's `start`.
- Resets on pause/ended; robust to seeking.

### 7.5 API client (`client/src/api.ts`)

`fetchScenes()`, `fetchScene(slug)`, `submitAttempt(slug, audioBlob)` — thin
`fetch` wrappers with JSON error surfacing.

---

## 8. Seeding narrations (`scripts/seed-narrations.ts`)

Offline, idempotent (`SLUGS=...` filter, `FORCE=1` to regenerate).

Per scene:
1. `modelText` = reference sentences joined.
2. `POST /api/v1/audio/speech` to OpenRouter:
   `model=elevenlabs/eleven-flash-v2.5`, `voice=NARRATION_VOICE_ID`,
   `response_format=mp3`, `timestamp_granularities=["word"]`.
3. Normalize the response to `Word[]`:
   - native word timings (`{text,start,end}` or parallel arrays or character
     alignment grouped into words),
   - else approximate by distributing `ffprobe` duration across words by length.
4. Write `public/narrations/<slug>.mp3` and `<slug>.words.json`
   `{ slug, modelText, source, words }`.
5. If the configured Indian-English voice errors, retry once with
   `TTS_FALLBACK_VOICE`.

Word-timestamp normalization is deliberately tolerant of provider response shapes.

---

## 9. Configuration (repo-root `.env`)

```
OPENROUTER_API_KEY=            # required
STT_MODEL=mistralai/voxtral-small-24b-2507
EVAL_MODEL=deepseek/deepseek-v4.1-flash-1017
TTS_MODEL=elevenlabs/eleven-flash-v2.5
NARRATION_VOICE_ID=2zRM7PkgwBPiau2jvVXc   # Indian English library voice
TTS_FALLBACK_VOICE=matilda
PORT=3000
```

---

## 10. Scene catalogue

| # | slug | target grammar |
|---|---|---|
| 1 | `kitchen` | there is / there are |
| 2 | `students-steps` | have / has |
| 3 | `metro-platform` | prepositions of place |
| 4 | `boy-phone` | present continuous (singular) |
| 5 | `boys-shop` | present continuous (plural) |
| 6 | `schoolgirls` | articles (a / an / the) |
| 7 | `crowded-bus` | quantifiers *(placeholder image)* |
| 8 | `men-motorcycle` | past simple |
| 9 | `boys-football` | past continuous |
| 10 | `fastfood-counter` | relative clauses *(placeholder image)* |

---

## 11. Build & run

```bash
# from english-teacher/
npm install
npm run seed          # once: generate narrations + word timings
npm run dev           # server :3000 + Vite :5173 (proxy /api, /images, /narrations)
npm run build         # builds client/dist
npm start             # serves API + built client on :3000
npm run typecheck
```

Ports in dev: server `3000`, client `5173`.

---

## 12. Design decisions & trade-offs

| Decision | Rationale |
|---|---|
| Evaluate **transcript** vs reference **structures** | Removes grounding/ambiguity; fair across different valid descriptions |
| Pre-seed TTS instead of live TTS | Deterministic, cheap, low latency; word timings stored once |
| `audio.currentTime` word sync | Robust to pause/seek; no clock drift |
| Single Node process serves API + client | Simple deploy |
| Model IDs in env | Swap providers without code changes |
| Sentence-count penalty | Encourages fuller spoken answers |
| Placeholder flag | Lets watermarked images be swapped without code changes |

---

## 13. Error handling

- Missing/invalid input → `4xx` with `{ error }`.
- ffmpeg missing → `500` "Audio conversion failed (is ffmpeg installed?)".
- Empty transcript → `422` asking to re-record.
- LLM JSON parse failure → surfaced from `extractJSON` as `500`.
- Missing narration files → scene still loads, replay hidden.

---

## 14. Security & privacy

- `OPENROUTER_API_KEY` lives only in the gitignored root `.env`.
- Audio is processed transiently in `.tmp/` and deleted after each request.
- No accounts, no persistent user data in v1.
- Uploaded audio limited (25 MB) and converted before any model call.

---

## 15. Limitations / future work

- Session-only; no progress tracking or history.
- One attempt per scene view (re-record allowed).
- Word timings are word-level (no character-level typewriter effect).
- Scene content is manual JSON; could be admin-editable.
- No pronunciation scoring by design.

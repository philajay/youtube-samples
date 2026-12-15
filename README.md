# Samples — independent apps

Each app lives in its own folder with its own `package.json` and `node_modules`.
They share one OpenRouter key via the repo-root `.env`.

## Apps

| Folder | What it is | Server | Client |
|---|---|---|---|
| `english-teacher/` | Picture-narration English tutor: record 2–3 sentences → STT → grammar/vocab feedback → seeded model narration with word-synced text. | `:3000` | `:5173` |
| `bestie/` | Voice companion: pick a persona (Priya / Arjun / Kabir) → Hinglish voice chat with image sharing (vision). | `:3100` | `:5180` |

## Setup

```bash
cp .env.example .env      # then set OPENROUTER_API_KEY
```

Each app manages its own dependencies — run from inside the app folder:

```bash
# English teacher
cd english-teacher
npm install
npm run seed      # one-time: generate narration audio + word timings
npm run dev

# Bestie
cd bestie
npm install
npm run dev
```

Production build/run for either app:

```bash
npm run build && npm start
```

## Notes

- Secrets live only in the root `.env` (gitignored); `OPENROUTER_API_KEY` covers STT, chat/vision and TTS for both apps.
- Apps load the repo-root `.env` automatically, so you can run them from anywhere.
- Generated/media assets (`node_modules/`, `.tmp/`, `dist/`, `audition/`, `**/public/images/src|raw/`) are gitignored.

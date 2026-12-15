# Scene Narration Tutor — Product Scope (v1.0)

A single-pass English speaking exercise for Indian graduates who are afraid of
speaking. Show a picture → the learner **narrates it in 2–3 sentences** → we score
**grammar and vocabulary** against reference sentences, then replay a seeded model
narration with **word-synced text**.

No image grounding, no live Q&A, no chat. One scene, one attempt, one replay.

---

## Target learner

- Indian graduates, ~21–30, often first-generation English speakers.
- Can read and write English, but **freeze when speaking**.
- Fear of judgement, of wrong grammar; interview & workplace anxiety.
- Learn best from **familiar Indian scenes** and zero shame.

## Locked decisions

1. **Grammar + vocabulary only.** We never judge whether the description matches the picture.
2. **No structure hint shown.** The prompt is just "Describe the picture in 2–3 sentences."
3. **Require 2–3 sentences.** Fewer than 2 → scores are reduced by 1 and a note is shown.
4. **Content is free.** Learner chooses any words; we map sentences to reference *structures*.
5. **Confidence over correctness.** Max 2 grammar fixes and 2 vocabulary suggestions.

---

## Core flow (single pass)

1. Pick a picture (click).
2. Record a narration in 2–3 sentences.
3. STT → transcript.
4. Evaluate: map each sentence to a reference structure; score grammar + vocabulary.
5. Replay the seeded model narration with word-synced text.

---

## Stack

- Client: Vite + React + TypeScript.
- Server: Express + TypeScript (serves built client + API).
- One key: `OPENROUTER_API_KEY`.
  - STT: `mistralai/voxtral-small-24b-2507`
  - Eval: `deepseek/deepseek-v4.1-flash-1017`
  - TTS seed: `elevenlabs/eleven-flash-v2.5` with `timestamp_granularities: ["word"]`
- Audio is converted to 16 kHz mono WAV with `ffmpeg` before STT.

---

## Scene model (`server/src/data/scenes.json`)

```ts
type Scene = {
  id: string;
  slug: string;
  imageRef: string;            // /images/<slug>.jpg
  prompt: string;              // "Describe the picture in 2-3 sentences."
  targetGrammar: string[];     // used internally, not shown to learner
  placeholder: boolean;        // true = temporary image (do not ship)
  reference: { text: string; structure: string }[]; // 2-3 sentences
};
```

The reference sentences are the **syntactic anchors** and the **model narration**
(replayed with TTS). They are not an answer key.

---

## Evaluation contract

Input: `transcript + scene.reference + targetGrammar` → text model returns:

```ts
type Feedback = {
  alignment: { learner: string; structure: string; structureOk: boolean; grammar: string }[];
  structuresCovered: string[];
  sentenceCount: number;
  grammar: { score: 1-5; errors: { span; fix; type }[] };     // max 2
  vocabulary: { score: 1-5; suggestions: string[] };          // max 2
  notes: string[];                                            // sentence-count penalty
  encouragement: string;
};
```

- No grounding: content/image match is ignored.
- If `sentenceCount < 2`: both scores −1 (min 1) and a note is added.
- Structure matching is done by the LLM against the tagged reference structures.

---

## Seeded narrations

`npm run seed` → for each scene, OpenRouter TTS on the joined reference sentences →
`public/narrations/<slug>.mp3` + `<slug>.words.json` (`words: {w,start,end}[]`).
Idempotent; `SLUGS=kitchen` limits to one scene; `FORCE=1` regenerates.

The client drives word highlighting off `audio.currentTime` (never `setTimeout`).

---

## Scenes (v1, 10 pictures)

| # | slug | image | target grammar |
|---|---|---|---|
| 1 | `kitchen` | kitchen | there is / there are |
| 2 | `students-steps` | students on steps | have / has |
| 3 | `metro-platform` | metro platform | prepositions of place |
| 4 | `boy-phone` | boy on a phone | present continuous (singular) |
| 5 | `boys-shop` | two boys at a shop | present continuous (plural) |
| 6 | `schoolgirls` | schoolgirls walking | articles (a / an / the) |
| 7 | `crowded-bus` | crowded bus *(placeholder)* | quantifiers |
| 8 | `men-motorcycle` | men on a motorcycle | past simple |
| 9 | `boys-football` | boys playing football | past continuous |
| 10 | `fastfood-counter` | food counter *(placeholder)* | relative clauses |

Pictures `crowded-bus` and `fastfood-counter` are watermarked placeholders — replace
before shipping.

---

## Out of scope (v1)

- Pronunciation / accent scoring, image grounding.
- Live Q&A, barge-in, voice navigation.
- Accounts, persistence, dashboards, leaderboards.

## Implementation notes

- `.env` holds `OPENROUTER_API_KEY` (never committed).
- `npm run dev` (Vite + server), `npm run build`, `npm start`, `npm run typecheck`.

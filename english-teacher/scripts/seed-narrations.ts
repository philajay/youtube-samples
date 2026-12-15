import dotenv from 'dotenv';
import { readFileSync, existsSync } from 'node:fs';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { Scene, Word } from '../shared/types';

// Shared repo-root .env
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const execFileAsync = promisify(execFile);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NARR_DIR = join(ROOT, 'public', 'narrations');
const TMP = join(ROOT, '.tmp');

const MODEL = process.env.TTS_MODEL || 'elevenlabs/eleven-flash-v2.5';
const VOICE = process.env.NARRATION_VOICE_ID || 'matilda';
const FALLBACK_VOICE = process.env.TTS_FALLBACK_VOICE || 'matilda';
const FORCE = process.env.FORCE === '1';

const scenes: Scene[] = JSON.parse(readFileSync(join(ROOT, 'server', 'src', 'data', 'scenes.json'), 'utf8'));
const ONLY = process.env.SLUGS ? process.env.SLUGS.split(',').map((s) => s.trim()) : null;

// ---------- timings normalization ----------
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

function stripDataUri(s: string): string {
  return s.startsWith('data:') ? s.slice(s.indexOf(',') + 1) : s;
}

function isBase64ish(s: string): boolean {
  return s.length > 2000 && /^[A-Za-z0-9+/=\r\n]+$/.test(s.slice(0, 200));
}

function findAudioBase64(json: any): string | null {
  const known = [
    json?.audio,
    json?.audio_base64,
    json?.data,
    json?.data?.audio,
    json?.choices?.[0]?.message?.audio?.data,
    json?.choices?.[0]?.message?.audio,
  ];
  for (const k of known) if (typeof k === 'string' && k.length > 1000) return stripDataUri(k);

  let best: string | null = null;
  const seen = new Set<unknown>();
  const walk = (v: any) => {
    if (v == null || seen.has(v)) return;
    if (typeof v === 'string') {
      if (isBase64ish(v) && (!best || v.length > best.length)) best = v;
      return;
    }
    if (typeof v === 'object') {
      seen.add(v);
      for (const k in v) walk(v[k]);
    }
  };
  walk(json);
  return best ? stripDataUri(best) : null;
}

function getWordsFromArray(arr: unknown): Word[] | null {
  if (!Array.isArray(arr)) return null;
  const out: Word[] = [];
  for (const it of arr) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    const w = o.word ?? o.w ?? o.text ?? o.token;
    const s = num(o.start ?? o.start_time ?? o.startTime ?? o.begin);
    const e = num(o.end ?? o.end_time ?? o.endTime ?? o.finish);
    if (typeof w === 'string' && Number.isFinite(s) && Number.isFinite(e)) out.push({ w, start: s, end: e });
  }
  return out.length ? out : null;
}

function fromCharAlignment(o: Record<string, unknown>): Word[] | null {
  const chars = (o.characters ?? o.chars) as unknown;
  const starts = (o.character_start_times_seconds ?? o.character_start_times ?? o.start_times) as unknown;
  const ends = (o.character_end_times_seconds ?? o.character_end_times ?? o.end_times) as unknown;
  if (!Array.isArray(chars) || !Array.isArray(starts) || !Array.isArray(ends) || chars.length !== starts.length) return null;

  const out: Word[] = [];
  let cur = '';
  let ws = NaN;
  let we = NaN;
  const flush = () => {
    if (cur.trim()) out.push({ w: cur, start: +ws.toFixed(3), end: +we.toFixed(3) });
    cur = '';
    ws = NaN;
  };
  for (let i = 0; i < chars.length; i++) {
    const ch = String(chars[i]);
    if (/\s/.test(ch)) {
      flush();
      continue;
    }
    if (!cur) ws = num(starts[i]);
    cur += ch;
    we = num(ends[i]);
  }
  flush();
  return out.length ? out : null;
}

function findWords(json: any): Word[] | null {
  const seen = new Set<unknown>();
  const walk = (v: any): Word[] | null => {
    if (v == null || typeof v !== 'object' || seen.has(v)) return null;
    seen.add(v);

    if (Array.isArray(v)) {
      const fromArr = getWordsFromArray(v);
      if (fromArr) return fromArr;
      for (const item of v) {
        const r = walk(item);
        if (r) return r;
      }
      return null;
    }

    // parallel arrays: { words:[], start:[], end:[] }
    const wordsArr = (v as any).words ?? (v as any).tokens;
    if (Array.isArray(wordsArr) && wordsArr.every((x: unknown) => typeof x === 'string')) {
      const starts = (v as any).start ?? (v as any).starts ?? (v as any).start_times ?? (v as any).startTimes;
      const ends = (v as any).end ?? (v as any).ends ?? (v as any).end_times ?? (v as any).endTimes;
      if (Array.isArray(starts) && Array.isArray(ends) && starts.length === wordsArr.length) {
        return wordsArr
          .map((w: string, i: number) => ({ w, start: num(starts[i]), end: num(ends[i]) }))
          .filter((x: Word) => Number.isFinite(x.start) && Number.isFinite(x.end));
      }
    }

    const fromChar = fromCharAlignment(v);
    if (fromChar) return fromChar;

    for (const k in v) {
      const r = walk((v as any)[k]);
      if (r) return r;
    }
    return null;
  };
  return walk(json);
}

async function audioDurationSeconds(buf: Buffer): Promise<number | null> {
  await mkdir(TMP, { recursive: true });
  const p = join(TMP, `dur-${randomUUID()}.mp3`);
  await writeFile(p, buf);
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=nw=1:nk=1',
      p,
    ]);
    const d = Number(stdout.trim());
    return Number.isFinite(d) ? d : null;
  } catch {
    return null;
  } finally {
    unlink(p).catch(() => {});
  }
}

function approximateWords(modelText: string, duration: number): Word[] {
  const tokens = modelText.split(/\s+/).filter(Boolean);
  const totalChars = tokens.reduce((n, t) => n + t.length, 0) || 1;
  let t = 0;
  return tokens.map((tok) => {
    const d = (tok.length / totalChars) * duration;
    const word = { w: tok, start: +t.toFixed(3), end: +(t + d).toFixed(3) };
    t += d;
    return word;
  });
}

// ---------- TTS ----------
async function synthesize(modelText: string, voice: string): Promise<{ audio: Buffer; words: Word[] | null }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set');

  const res = await fetch('https://openrouter.ai/api/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost',
      'X-Title': 'voice-agent-seed',
    },
    body: JSON.stringify({
      model: MODEL,
      input: modelText,
      voice,
      response_format: 'mp3',
      timestamp_granularities: ['word'],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`TTS ${res.status}: ${body.slice(0, 400)}`);
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const json: any = await res.json();
    const b64 = findAudioBase64(json);
    if (!b64) {
      throw new Error(`No audio in TTS JSON. keys: ${Object.keys(json).join(', ')}`);
    }
    return { audio: Buffer.from(b64, 'base64'), words: findWords(json) };
  }

  // Raw audio (no timings).
  const audio = Buffer.from(await res.arrayBuffer());
  return { audio, words: null };
}

async function main() {
  if (!process.env.OPENROUTER_API_KEY) {
    console.error('OPENROUTER_API_KEY is not set. Add it to .env and retry.');
    process.exit(1);
  }
  await mkdir(NARR_DIR, { recursive: true });
  const list = ONLY ? scenes.filter((s) => ONLY.includes(s.slug)) : scenes;
  console.log(`Model: ${MODEL} | voice: ${VOICE} | scenes: ${list.length}\n`);

  let ok = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < list.length; i++) {
    const scene = list[i];
    const modelText = scene.reference.map((r) => r.text).join(' ');
    const wordsPath = join(NARR_DIR, `${scene.slug}.words.json`);
    const audioPath = join(NARR_DIR, `${scene.slug}.mp3`);
    process.stdout.write(`[${i + 1}/${list.length}] ${scene.slug} ... `);

    if (!FORCE && existsSync(wordsPath) && existsSync(audioPath)) {
      try {
        const existing = JSON.parse(await readFile(wordsPath, 'utf8'));
        if (existing?.modelText === modelText) {
          console.log('skip (unchanged)');
          skipped++;
          continue;
        }
      } catch {
        /* regenerate */
      }
    }

    try {
      let result: { audio: Buffer; words: Word[] | null };
      try {
        result = await synthesize(modelText, VOICE);
      } catch (err: any) {
        if (VOICE !== FALLBACK_VOICE) {
          console.log(`voice failed, retrying with ${FALLBACK_VOICE} ... `);
          result = await synthesize(modelText, FALLBACK_VOICE);
        } else {
          throw err;
        }
      }

      await writeFile(audioPath, result.audio);
      let words = result.words;
      let source = 'native';
      if (!words || !words.length) {
        const dur = await audioDurationSeconds(result.audio);
        if (dur) {
          words = approximateWords(modelText, dur);
          source = 'approximated';
        } else {
          words = [];
          source = 'none';
        }
      }

      await writeFile(wordsPath, JSON.stringify({ slug: scene.slug, modelText, source, words }, null, 2));
      console.log(`ok (${source}, ${words.length} words)`);
      ok++;
    } catch (err: any) {
      console.log(`FAILED: ${err?.message || err}`);
      failed++;
    }
  }

  console.log(`\nDone. ok=${ok} skipped=${skipped} failed=${failed}`);
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

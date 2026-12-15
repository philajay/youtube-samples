import { Router } from 'express';
import multer from 'multer';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { getPersona, personaCards } from '../data/personas';
import { transcribe } from '../lib/stt';
import { generateReply } from '../lib/chat';
import { synthesize } from '../lib/tts';
import type { ChatMessage, LanguageMode } from '../../../shared/types';

const execFileAsync = promisify(execFile);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, fieldSize: 12 * 1024 * 1024 },
});

const TMP = fileURLToPath(new URL('../../../.tmp/', import.meta.url));
const greetingCache = new Map<string, { audio: Buffer; mime: string }>();

function extFor(mimetype: string): string {
  if (mimetype.includes('wav')) return 'wav';
  if (mimetype.includes('mp4') || mimetype.includes('m4a')) return 'm4a';
  if (mimetype.includes('ogg')) return 'ogg';
  if (mimetype.includes('mpeg') || mimetype.includes('mp3')) return 'mp3';
  return 'webm';
}

async function toWav(buffer: Buffer, mimetype: string): Promise<Buffer> {
  await mkdir(TMP, { recursive: true });
  const id = randomUUID();
  const inPath = join(TMP, `${id}.${extFor(mimetype)}`);
  const outPath = join(TMP, `${id}.wav`);
  await writeFile(inPath, buffer);
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      inPath,
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'pcm_s16le',
      outPath,
    ]);
    return await readFile(outPath);
  } catch (err: any) {
    throw new Error(`Audio conversion failed (is ffmpeg installed?): ${err?.message || err}`);
  } finally {
    unlink(inPath).catch(() => {});
    unlink(outPath).catch(() => {});
  }
}

function parseMode(v: unknown): LanguageMode {
  return v === 'english' ? 'english' : 'hinglish';
}

function sanitizeHistory(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m: any) => ({
      role: m.role,
      content: m.content,
      ...(typeof m.imageDataUrl === 'string' && m.imageDataUrl.startsWith('data:image/')
        ? { imageDataUrl: m.imageDataUrl }
        : {}),
    }));
}

export const apiRouter = Router();

apiRouter.get('/personas', (_req, res) => {
  res.json(personaCards());
});

apiRouter.get('/greeting', async (req, res) => {
  try {
    const persona = getPersona(String(req.query.persona || ''));
    if (!persona) {
      res.status(404).json({ error: 'Persona not found' });
      return;
    }
    const mode = parseMode(req.query.mode);
    const text = persona.greeting[mode];
    const key = `${persona.id}:${text}`;

    let cached = greetingCache.get(key);
    if (!cached) {
      const { audio, mime } = await synthesize({ text, model: persona.ttsModel, voice: persona.voice });
      cached = { audio, mime };
      greetingCache.set(key, cached);
    }

    res.json({ text, audioBase64: cached.audio.toString('base64'), audioMime: cached.mime });
  } catch (err: any) {
    console.error('[greeting]', err);
    res.status(500).json({ error: err?.message || 'Greeting failed' });
  }
});

apiRouter.post('/turn', upload.single('audio'), async (req, res) => {
  try {
    const persona = getPersona(String(req.body?.persona || ''));
    if (!persona) {
      res.status(404).json({ error: 'Persona not found' });
      return;
    }

    const mode = parseMode(req.body?.mode);
    let history: ChatMessage[] = [];
    try {
      history = sanitizeHistory(JSON.parse(String(req.body?.history || '[]')));
    } catch {
      history = [];
    }

    let userText = String(req.body?.text || '').trim();
    const rawImage = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const imageDataUrl = rawImage.startsWith('data:image/') ? rawImage : undefined;

    if (req.file?.buffer?.length) {
      const wav = await toWav(req.file.buffer, req.file.mimetype);
      const transcript = await transcribe(wav.toString('base64'));
      if (transcript) userText = transcript;
    }

    if (!userText && !imageDataUrl) {
      res.status(400).json({ error: 'Nothing to respond to. Please speak or add an image.' });
      return;
    }

    const reply = await generateReply({ persona, mode, history, userText, imageDataUrl });
    const { audio, mime } = await synthesize({ text: reply, model: persona.ttsModel, voice: persona.voice });

    res.json({
      transcript: userText,
      reply,
      audioBase64: audio.toString('base64'),
      audioMime: mime,
    });
  } catch (err: any) {
    console.error('[turn]', err);
    res.status(500).json({ error: err?.message || 'Something went wrong' });
  }
});

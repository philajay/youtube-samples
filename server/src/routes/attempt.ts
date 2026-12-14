import { Router } from 'express';
import multer from 'multer';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getScene } from '../lib/scenes';
import { transcribe } from '../lib/stt';
import { evaluate } from '../lib/evaluate';

const execFileAsync = promisify(execFile);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const TMP = join(process.cwd(), '.tmp');

function extFor(mimetype: string): string {
  if (mimetype.includes('wav')) return 'wav';
  if (mimetype.includes('mp4') || mimetype.includes('m4a')) return 'm4a';
  if (mimetype.includes('ogg')) return 'ogg';
  if (mimetype.includes('mpeg') || mimetype.includes('mp3')) return 'mp3';
  return 'webm';
}

/** Convert the uploaded recording to 16 kHz mono PCM WAV for the STT model. */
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

export const attemptRouter = Router();

attemptRouter.post('/attempt', upload.single('audio'), async (req, res) => {
  try {
    const slug = String(req.body?.slug ?? '');
    if (!slug) {
      res.status(400).json({ error: 'Missing scene slug' });
      return;
    }
    if (!req.file?.buffer?.length) {
      res.status(400).json({ error: 'No audio received' });
      return;
    }

    const scene = getScene(slug);
    if (!scene) {
      res.status(404).json({ error: 'Scene not found' });
      return;
    }

    const sttModel = process.env.STT_MODEL || 'mistralai/voxtral-small-24b-2507';
    const evalModel = process.env.EVAL_MODEL || 'deepseek/deepseek-v4.1-flash-1017';

    const wav = await toWav(req.file.buffer, req.file.mimetype);
    const transcript = await transcribe(wav.toString('base64'), sttModel);
    if (!transcript) {
      res.status(422).json({ error: 'Could not transcribe the audio. Please record again.' });
      return;
    }

    const feedback = await evaluate({ transcript, scene, model: evalModel });
    res.json({ transcript, feedback });
  } catch (err: any) {
    console.error('[attempt]', err);
    res.status(500).json({ error: err?.message || 'Something went wrong' });
  }
});

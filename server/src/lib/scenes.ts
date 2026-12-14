import { readFileSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import type { Narration, Scene, SceneCard, SceneDetail } from '../../../shared/types';

const dataPath = fileURLToPath(new URL('../data/scenes.json', import.meta.url));
const scenes: Scene[] = JSON.parse(readFileSync(dataPath, 'utf8'));

export function listScenes(): SceneCard[] {
  return scenes.map((s) => ({
    id: s.id,
    slug: s.slug,
    imageRef: s.imageRef,
    prompt: s.prompt,
    targetGrammar: s.targetGrammar,
    placeholder: s.placeholder,
  }));
}

export function getScene(slug: string): Scene | undefined {
  return scenes.find((s) => s.slug === slug);
}

export async function getNarration(scene: Scene): Promise<Narration | null> {
  const dir = join(process.cwd(), 'public', 'narrations');
  const wordsPath = join(dir, `${scene.slug}.words.json`);
  const audioPath = join(dir, `${scene.slug}.mp3`);
  if (!existsSync(wordsPath) || !existsSync(audioPath)) return null;

  const data = JSON.parse(await readFile(wordsPath, 'utf8')) as { words?: Narration['words'] };
  return {
    slug: scene.slug,
    modelText: scene.reference.map((r) => r.text).join(' '),
    audioUrl: `/narrations/${scene.slug}.mp3`,
    words: Array.isArray(data.words) ? data.words : [],
  };
}

export async function getSceneDetail(slug: string): Promise<SceneDetail | null> {
  const scene = getScene(slug);
  if (!scene) return null;
  return { scene, narration: await getNarration(scene) };
}

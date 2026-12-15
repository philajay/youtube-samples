import type { AttemptResponse, SceneCard, SceneDetail } from '../../shared/types';

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchScenes(): Promise<SceneCard[]> {
  return jsonOrThrow<SceneCard[]>(await fetch('/api/scenes'));
}

export async function fetchScene(slug: string): Promise<SceneDetail> {
  return jsonOrThrow<SceneDetail>(await fetch(`/api/scenes/${encodeURIComponent(slug)}`));
}

export async function submitAttempt(slug: string, audio: Blob): Promise<AttemptResponse> {
  const form = new FormData();
  form.append('slug', slug);
  form.append('audio', audio, 'recording.webm');
  return jsonOrThrow<AttemptResponse>(
    await fetch('/api/attempt', { method: 'POST', body: form })
  );
}

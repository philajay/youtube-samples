import type { ChatMessage, GreetingResponse, LanguageMode, PersonaCard, TurnResponse } from '../../shared/types';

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

export async function fetchPersonas(): Promise<PersonaCard[]> {
  return jsonOrThrow<PersonaCard[]>(await fetch('/api/personas'));
}

export async function fetchGreeting(persona: string, mode: LanguageMode): Promise<GreetingResponse> {
  return jsonOrThrow<GreetingResponse>(
    await fetch(`/api/greeting?persona=${encodeURIComponent(persona)}&mode=${mode}`)
  );
}

export async function submitTurn(params: {
  persona: string;
  mode: LanguageMode;
  history: ChatMessage[];
  text?: string;
  imageDataUrl?: string;
  audio?: Blob;
}): Promise<TurnResponse> {
  const form = new FormData();
  form.append('persona', params.persona);
  form.append('mode', params.mode);
  form.append('history', JSON.stringify(params.history));
  if (params.text) form.append('text', params.text);
  if (params.imageDataUrl) form.append('imageDataUrl', params.imageDataUrl);
  if (params.audio) form.append('audio', params.audio, 'recording.webm');

  return jsonOrThrow<TurnResponse>(await fetch('/api/turn', { method: 'POST', body: form }));
}

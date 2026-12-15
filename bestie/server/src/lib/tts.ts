import { apiKey } from './openrouter';

export async function synthesize(params: {
  text: string;
  model: string;
  voice: string;
}): Promise<{ audio: Buffer; mime: string }> {
  const { text, model, voice } = params;
  const res = await fetch('https://openrouter.ai/api/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost',
      'X-Title': 'bestie',
    },
    body: JSON.stringify({
      model,
      input: text,
      voice,
      response_format: 'mp3',
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`OpenRouter TTS ${res.status}: ${body.slice(0, 400)}`);
  }

  const ct = res.headers.get('content-type') || 'audio/mpeg';
  if (ct.includes('application/json')) {
    const json: any = await res.json();
    const b64 = json?.audio ?? json?.audio_base64 ?? json?.data;
    if (typeof b64 === 'string') {
      return { audio: Buffer.from(b64, 'base64'), mime: 'audio/mpeg' };
    }
    throw new Error('Unexpected TTS JSON response');
  }

  return { audio: Buffer.from(await res.arrayBuffer()), mime: 'audio/mpeg' };
}

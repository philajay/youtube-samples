const BASE = 'https://openrouter.ai/api/v1';

export function apiKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set');
  return key;
}

export const CHAT_MODEL = process.env.CHAT_MODEL || 'deepseek/deepseek-v4.1-flash-1214';
export const STT_MODEL = process.env.STT_MODEL || 'mistralai/voxtral-small-24b-2507';

type ChatArgs = {
  model: string;
  messages: unknown[];
  temperature?: number;
  maxTokens?: number;
  reasoning?: Record<string, unknown>;
};

export async function chatCompletion({
  model,
  messages,
  temperature = 0.7,
  maxTokens = 800,
  reasoning,
}: ChatArgs): Promise<string> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost',
      'X-Title': 'bestie',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
      ...(reasoning ? { reasoning } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`OpenRouter chat ${res.status}: ${body.slice(0, 400)}`);
  }

  const json: any = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Empty completion from chat model');
  }
  return content.trim();
}

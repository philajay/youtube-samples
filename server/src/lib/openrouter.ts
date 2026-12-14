const BASE = 'https://openrouter.ai/api/v1';

export function apiKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set');
  return key;
}

type ChatArgs = {
  model: string;
  messages: unknown[];
  temperature?: number;
  maxTokens?: number;
};

/** Low-level OpenRouter chat completion returning the assistant text. */
export async function chatCompletion({ model, messages, temperature = 0, maxTokens }: ChatArgs): Promise<string> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost',
      'X-Title': 'voice-agent',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`OpenRouter ${res.status}: ${body.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error(`Empty completion: ${JSON.stringify(json).slice(0, 500)}`);
  }
  return content;
}

/** Best-effort JSON extraction from an LLM reply (handles ```json fences / prose). */
export function extractJSON<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`No JSON object in model reply: ${text.slice(0, 300)}`);
  }
  return JSON.parse(candidate.slice(start, end + 1)) as T;
}

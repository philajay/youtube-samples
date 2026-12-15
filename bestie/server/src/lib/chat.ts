import { chatCompletion, CHAT_MODEL } from './openrouter';
import type { LanguageMode, ChatMessage } from '../../../shared/types';
import type { Persona } from '../data/personas';

const SHARED_RULES = (name: string) =>
  `You are ${name}, talking with the user by voice. ` +
  'Keep every reply to one or two short sentences because your words are spoken aloud. ' +
  'Use plain text only: no emojis, no markdown, no bullet points, no asterisks, no stage directions. ' +
  'Never say you are an AI or language model. Be warm, safe and respectful; avoid explicit or sexual content.';

const MODE_RULES: Record<LanguageMode, string> = {
  hinglish:
    'Reply in natural Hinglish: mix Hindi and English in Roman script the way young Indian friends actually talk ' +
    '(for example: "Arre yaar, kya scene hai? Aaj bahut busy day tha kya?"). Keep common English words in English. ' +
    'The user may speak or type in Hinglish or English; understand both and always reply in Hinglish.',
  english:
    'Reply in simple, natural conversational English. ' +
    'The user may speak or type in Hinglish or English; understand both and reply in English.',
};

export function buildSystemPrompt(persona: Persona, mode: LanguageMode): string {
  return [persona.personality, MODE_RULES[mode], SHARED_RULES(persona.name)].join(' ');
}

function userContent(text: string, imageDataUrl?: string): unknown {
  if (!imageDataUrl) return text;
  const parts: Array<Record<string, unknown>> = [];
  if (text) parts.push({ type: 'text', text });
  parts.push({ type: 'image_url', image_url: { url: imageDataUrl } });
  return parts;
}

function historyContent(m: ChatMessage): unknown {
  return m.imageDataUrl ? userContent(m.content, m.imageDataUrl) : m.content;
}

export async function generateReply(params: {
  persona: Persona;
  mode: LanguageMode;
  history: ChatMessage[];
  userText: string;
  imageDataUrl?: string;
}): Promise<string> {
  const { persona, mode, history, userText, imageDataUrl } = params;

  const messages: unknown[] = [
    { role: 'system', content: buildSystemPrompt(persona, mode) },
    ...history.slice(-12).map((m) => ({ role: m.role, content: historyContent(m) })),
    { role: 'user', content: userContent(userText, imageDataUrl) },
  ];

  return chatCompletion({
    model: CHAT_MODEL,
    messages,
    temperature: 0.8,
    maxTokens: 800,
    reasoning: { enabled: false },
  });
}

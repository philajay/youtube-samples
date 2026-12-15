import { chatCompletion, STT_MODEL } from './openrouter';

const STT_PROMPT =
  'Transcribe the speech in this audio exactly as spoken. ' +
  'The speaker may mix Hindi and English (Hinglish). ' +
  'Write everything in Latin/Roman script only — never use Devanagari or any other script. ' +
  'For example write "kya haal hai yaar", not "क्या हाल है यार". ' +
  'Do not translate. Return only the transcript text.';

export async function transcribe(wavBase64: string): Promise<string> {
  const content = [
    { type: 'text', text: STT_PROMPT },
    { type: 'input_audio', input_audio: { data: wavBase64, format: 'wav' } },
  ];

  const text = await chatCompletion({
    model: STT_MODEL,
    temperature: 0,
    maxTokens: 300,
    messages: [{ role: 'user', content }],
  });

  return text.trim();
}

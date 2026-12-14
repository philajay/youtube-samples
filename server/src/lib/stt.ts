import { chatCompletion } from './openrouter';

const STT_PROMPT =
  'Transcribe the speech in this audio exactly as spoken. ' +
  'Return only the transcript text with no commentary, labels or quotes.';

/** Transcribe a WAV (base64) recording through an OpenRouter audio model. */
export async function transcribe(wavBase64: string, model: string): Promise<string> {
  const content = [
    { type: 'text', text: STT_PROMPT },
    { type: 'input_audio', input_audio: { data: wavBase64, format: 'wav' } },
  ];

  const text = await chatCompletion({
    model,
    temperature: 0,
    messages: [{ role: 'user', content }],
  });

  return text.trim();
}

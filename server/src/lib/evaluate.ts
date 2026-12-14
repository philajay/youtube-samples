import { chatCompletion, extractJSON } from './openrouter';
import type { AlignmentItem, Feedback, GrammarError, Scene } from '../../../shared/types';

const SYSTEM =
  'You are a patient English speaking coach for Indian graduates who are nervous about speaking. ' +
  'You assess grammar and vocabulary only. You never judge whether the described content matches a picture. ' +
  'You are specific, gentle and concise. Always reply with a single JSON object only.';

type Raw = {
  alignment?: Array<{ learner?: unknown; structure?: unknown; structureOk?: unknown; grammar?: unknown }>;
  structuresCovered?: unknown;
  grammar?: { score?: unknown; errors?: Array<{ span?: unknown; fix?: unknown; type?: unknown }> };
  vocabulary?: { score?: unknown; suggestions?: unknown };
  encouragement?: unknown;
};

function clampScore(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 3;
  return Math.min(5, Math.max(1, v));
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export async function evaluate(params: {
  transcript: string;
  scene: Scene;
  model: string;
}): Promise<Feedback> {
  const { transcript, scene, model } = params;

  const refs = scene.reference
    .map((r, i) => `${i + 1}. "${r.text}"  =>  ${r.structure}`)
    .join('\n');

  const user = [
    `The learner was asked: "${scene.prompt}"`,
    `Target grammar: ${scene.targetGrammar.join('; ')}`,
    '',
    'Reference sentences and the structure each one demonstrates:',
    refs,
    '',
    'Learner transcript:',
    `"""${transcript}"""`,
    '',
    'Do the following:',
    '1. Split the learner transcript into its sentences.',
    '2. For each learner sentence, map it to the closest reference structure above and decide whether the learner realised that structure correctly (structureOk).',
    '3. List at most 2 grammar errors, each as {span, fix, type} (type e.g. subject-verb agreement, articles, tense, word order, preposition).',
    '4. Give a grammar score from 1 to 5.',
    '5. Give a vocabulary score from 1 to 5 (range, appropriateness, repetition) with at most 2 short suggestions.',
    '6. List the reference structure labels the learner actually used under structuresCovered.',
    '7. IMPORTANT: ignore whether the content matches the picture. Only structure, grammar and vocabulary matter.',
    '8. Write one short, warm encouragement line.',
    '',
    'Return ONLY this JSON:',
    '{"alignment":[{"learner":"","structure":"","structureOk":true,"grammar":""}],"structuresCovered":[""],"grammar":{"score":3,"errors":[{"span":"","fix":"","type":""}]},"vocabulary":{"score":3,"suggestions":[""]},"encouragement":""}',
  ].join('\n');

  const reply = await chatCompletion({
    model,
    temperature: 0,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: user },
    ],
  });

  const raw = extractJSON<Raw>(reply);

  const alignment: AlignmentItem[] = Array.isArray(raw.alignment)
    ? raw.alignment.map((a) => ({
        learner: str(a?.learner),
        structure: str(a?.structure),
        structureOk: Boolean(a?.structureOk),
        grammar: str(a?.grammar),
      }))
    : [];

  const structuresCovered = Array.isArray(raw.structuresCovered)
    ? raw.structuresCovered.filter((s): s is string => typeof s === 'string')
    : [];

  const errors: GrammarError[] = Array.isArray(raw.grammar?.errors)
    ? raw.grammar!.errors.slice(0, 2).map((e) => ({
        span: str(e?.span),
        fix: str(e?.fix),
        type: str(e?.type),
      }))
    : [];

  const suggestions = Array.isArray(raw.vocabulary?.suggestions)
    ? raw.vocabulary!.suggestions.filter((s): s is string => typeof s === 'string').slice(0, 2)
    : [];

  const sentenceCount = alignment.length;
  const grammarScore = clampScore(raw.grammar?.score);
  const vocabScore = clampScore(raw.vocabulary?.score);

  const notes: string[] = [];
  let g = grammarScore;
  let v = vocabScore;
  if (sentenceCount < 2) {
    g = Math.max(1, g - 1);
    v = Math.max(1, v - 1);
    notes.push('Try to speak at least 2–3 sentences — you were marked down for a short answer.');
  }

  return {
    alignment,
    structuresCovered,
    sentenceCount,
    grammar: { score: g, errors },
    vocabulary: { score: v, suggestions },
    notes,
    encouragement: str(raw.encouragement, 'Good effort — keep speaking!'),
  };
}

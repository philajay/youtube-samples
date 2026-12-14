export type ReferenceSentence = { text: string; structure: string };

export type Scene = {
  id: string;
  slug: string;
  imageRef: string;
  prompt: string;
  targetGrammar: string[];
  placeholder: boolean;
  reference: ReferenceSentence[];
};

export type SceneCard = Pick<Scene, 'id' | 'slug' | 'imageRef' | 'prompt' | 'targetGrammar' | 'placeholder'>;

export type Word = { w: string; start: number; end: number };

export type Narration = {
  slug: string;
  modelText: string;
  audioUrl: string;
  words: Word[];
};

export type GrammarError = { span: string; fix: string; type: string };

export type AlignmentItem = {
  learner: string;
  structure: string;
  structureOk: boolean;
  grammar: string;
};

export type Feedback = {
  alignment: AlignmentItem[];
  structuresCovered: string[];
  sentenceCount: number;
  grammar: { score: number; errors: GrammarError[] };
  vocabulary: { score: number; suggestions: string[] };
  notes: string[];
  encouragement: string;
};

export type AttemptResponse = { transcript: string; feedback: Feedback };

export type SceneDetail = { scene: Scene; narration: Narration | null };

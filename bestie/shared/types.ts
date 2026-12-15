export type LanguageMode = 'hinglish' | 'english';

export type PersonaCard = {
  id: string;
  name: string;
  role: string;
  tagline: string;
  avatar: string;
  accentColor: string;
};

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  imageDataUrl?: string;
};

export type TurnResponse = {
  transcript: string;
  reply: string;
  audioBase64: string;
  audioMime: string;
};

export type GreetingResponse = {
  text: string;
  audioBase64: string;
  audioMime: string;
};

export interface Gemma4Category {
  name: string;
  items: string[];
  confidence: number;
}

export interface Gemma4Response {
  categories: Gemma4Category[];
  rawCaption: string;
  fullnessPercent?: number;
  analyzedAt: string;
}

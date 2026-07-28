export interface Evaluation {
  summary: string;
  strengths: string[];
  improvements: string[];
}

/** 質問と、その質問に対する回答の文字起こし。 */
export interface QaPair {
  question: string;
  answer: string;
}

/** 面接で出題する固定質問。順番は変更しない。 */
export const QUESTIONS: readonly string[] = [
  "自己紹介をお願いします。",
  "これまで担当した仕事について教えてください。",
  "その仕事で苦労したことを教えてください。",
  "それをどのように解決しましたか。",
  "今後どのような仕事をしたいですか。",
] as const;

export const QUESTION_COUNT = QUESTIONS.length;

export function isLastQuestion(index: number): boolean {
  return index >= QUESTION_COUNT - 1;
}

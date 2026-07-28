/**
 * 面接で出題する固定質問。新卒・学生の就職活動を想定している。
 *
 * 3問目以降は前の質問の内容を受けるため、順番は変更しない。
 */
export const QUESTIONS: readonly string[] = [
  "自己紹介をお願いします。",
  "学生時代に力を入れたことを教えてください。",
  "その経験で苦労したことを教えてください。",
  "それをどのように乗り越えましたか。",
  "将来どのような仕事をしたいですか。",
] as const;

export const QUESTION_COUNT = QUESTIONS.length;

export function isLastQuestion(index: number): boolean {
  return index >= QUESTION_COUNT - 1;
}

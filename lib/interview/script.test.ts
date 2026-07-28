import { describe, expect, it } from "vitest";
import {
  BRIDGE_LINE,
  CLOSING_LINE,
  OPENING_LINE,
  buildQuestionUtterance,
  buildSpeakInstructions,
} from "./script";
import { QUESTIONS, QUESTION_COUNT, isLastQuestion } from "./questions";

describe("質問リスト", () => {
  it("指定された5問を指定の順番で持つ", () => {
    expect(QUESTIONS).toEqual([
      "自己紹介をお願いします。",
      "これまで担当した仕事について教えてください。",
      "その仕事で苦労したことを教えてください。",
      "それをどのように解決しましたか。",
      "今後どのような仕事をしたいですか。",
    ]);
    expect(QUESTION_COUNT).toBe(5);
  });

  it("最終質問を判定できる", () => {
    expect(isLastQuestion(3)).toBe(false);
    expect(isLastQuestion(4)).toBe(true);
  });
});

describe("読み上げ文", () => {
  it("1問目は導入から始まる", () => {
    const utterance = buildQuestionUtterance(0);
    expect(utterance.startsWith(OPENING_LINE)).toBe(true);
    expect(utterance).toContain(QUESTIONS[0]);
  });

  it("2問目以降はつなぎの文から始まる", () => {
    for (let index = 1; index < QUESTION_COUNT; index += 1) {
      const utterance = buildQuestionUtterance(index);
      expect(utterance.startsWith(BRIDGE_LINE)).toBe(true);
      expect(utterance).toContain(QUESTIONS[index]);
    }
  });

  it("範囲外のインデックスでは例外を投げる", () => {
    expect(() => buildQuestionUtterance(QUESTION_COUNT)).toThrow(RangeError);
  });

  it("締めの挨拶は終了ボタンの案内で終わる", () => {
    expect(CLOSING_LINE.endsWith("これで面接を終了します。終了ボタンを押してください。")).toBe(
      true,
    );
  });

  it("読み上げ指示に読み上げ文が含まれる", () => {
    const instructions = buildSpeakInstructions("こんにちは。");
    expect(instructions).toContain("こんにちは。");
    expect(instructions).toContain("一字一句");
  });
});

import { describe, expect, it } from "vitest";
import {
  EVALUATION_SYSTEM_PROMPT,
  buildEvaluationInput,
  hasAnyAnswer,
} from "./prompt";
import { MAX_POINTS, normalizeEvaluation } from "./schema";
import type { QaPair } from "@/lib/interview/types";

const items: QaPair[] = [
  { question: "自己紹介をお願いします。", answer: "山田と申します。" },
  { question: "これまで担当した仕事について教えてください。", answer: "" },
];

describe("EVALUATION_SYSTEM_PROMPT", () => {
  it("評価する4つの観点を含む", () => {
    for (const point of [
      "質問に答えているか",
      "回答の具体性",
      "論理的な分かりやすさ",
      "簡潔さ",
    ]) {
      expect(EVALUATION_SYSTEM_PROMPT).toContain(point);
    }
  });

  it("判定してはいけない項目を禁止している", () => {
    for (const forbidden of ["人格", "病気や障害", "採用の可否", "滑舌"]) {
      expect(EVALUATION_SYSTEM_PROMPT).toContain(forbidden);
    }
  });
});

describe("buildEvaluationInput", () => {
  it("質問と回答を対応付けて並べる", () => {
    const input = buildEvaluationInput(items);
    expect(input).toContain("【質問1】自己紹介をお願いします。");
    expect(input).toContain("【回答1】山田と申します。");
    expect(input).toContain("【質問2】これまで担当した仕事について教えてください。");
  });

  it("空の回答は（回答なし）にする", () => {
    expect(buildEvaluationInput(items)).toContain("【回答2】（回答なし）");
  });
});

describe("hasAnyAnswer", () => {
  it("1件でも回答があれば true", () => {
    expect(hasAnyAnswer(items)).toBe(true);
  });

  it("すべて空なら false", () => {
    expect(
      hasAnyAnswer([
        { question: "Q", answer: "" },
        { question: "Q", answer: "   " },
      ]),
    ).toBe(false);
  });
});

describe("normalizeEvaluation", () => {
  it("よかった点・改善点を最大3件に切り詰める", () => {
    const result = normalizeEvaluation({
      summary: "総評です。",
      strengths: ["a", "b", "c", "d"],
      improvements: ["e", "f", "g", "h"],
    });
    expect(result?.strengths).toHaveLength(MAX_POINTS);
    expect(result?.improvements).toHaveLength(MAX_POINTS);
  });

  it("空文字や文字列以外の要素を除去する", () => {
    const result = normalizeEvaluation({
      summary: "  総評です。 ",
      strengths: ["  よい点 ", "", 42, null],
      improvements: "配列ではない",
    });
    expect(result?.summary).toBe("総評です。");
    expect(result?.strengths).toEqual(["よい点"]);
    expect(result?.improvements).toEqual([]);
  });

  it("総評がなければ null を返す", () => {
    expect(normalizeEvaluation({ summary: "", strengths: [], improvements: [] })).toBeNull();
    expect(normalizeEvaluation(null)).toBeNull();
    expect(normalizeEvaluation("text")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  ANSWER_CHECK_SYSTEM_PROMPT,
  MAX_FOLLOW_UP_LENGTH,
  buildAnswerCheckInput,
  normalizeAnswerCheck,
} from "./prompt";
import { DEFAULT_FOLLOW_UP_LINE } from "@/lib/interview/script";

describe("ANSWER_CHECK_SYSTEM_PROMPT", () => {
  it("不十分と判断する条件を含む", () => {
    for (const condition of ["質問に答えていない", "一言だけ", "話が途中で切れて"]) {
      expect(ANSWER_CHECK_SYSTEM_PROMPT).toContain(condition);
    }
  });

  it("新しい質問を禁止している", () => {
    expect(ANSWER_CHECK_SYSTEM_PROMPT).toContain("新しい質問や深掘りの質問は絶対にしないこと");
  });
});

describe("buildAnswerCheckInput", () => {
  it("質問と回答を並べる", () => {
    const input = buildAnswerCheckInput("自己紹介をお願いします。", "  山田です。  ");
    expect(input).toContain("【質問】自己紹介をお願いします。");
    expect(input).toContain("【回答】山田です。");
  });
});

describe("normalizeAnswerCheck", () => {
  it("十分なら促し文を空にする", () => {
    expect(normalizeAnswerCheck({ sufficient: true, followUp: "余計な文" })).toEqual({
      sufficient: true,
      followUp: "",
    });
  });

  it("不十分なら促し文を返す", () => {
    expect(
      normalizeAnswerCheck({ sufficient: false, followUp: " もう少し詳しくお願いします。 " }),
    ).toEqual({ sufficient: false, followUp: "もう少し詳しくお願いします。" });
  });

  it("促し文が空なら既定文にする", () => {
    expect(normalizeAnswerCheck({ sufficient: false, followUp: "" }).followUp).toBe(
      DEFAULT_FOLLOW_UP_LINE,
    );
  });

  it("促し文が長すぎるときは既定文にする", () => {
    const long = "あ".repeat(MAX_FOLLOW_UP_LENGTH + 1);
    expect(normalizeAnswerCheck({ sufficient: false, followUp: long }).followUp).toBe(
      DEFAULT_FOLLOW_UP_LINE,
    );
  });

  it("解釈できない値は「十分」として扱い、面接を止めない", () => {
    expect(normalizeAnswerCheck(null).sufficient).toBe(true);
    expect(normalizeAnswerCheck("text").sufficient).toBe(true);
    expect(normalizeAnswerCheck({}).sufficient).toBe(true);
    expect(normalizeAnswerCheck({ sufficient: "false" }).sufficient).toBe(true);
  });
});

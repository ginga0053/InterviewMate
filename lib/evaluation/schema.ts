import type { Evaluation } from "@/lib/interview/types";

export const MAX_POINTS = 3;

/** Responses API の Structured Outputs に渡すスキーマ。 */
export const EVALUATION_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: {
      type: "string",
      description: "面接全体の総評。3〜5文程度の日本語。",
    },
    strengths: {
      type: "array",
      description: `よかった点。最大${MAX_POINTS}件。`,
      items: { type: "string" },
    },
    improvements: {
      type: "array",
      description: `改善点。最大${MAX_POINTS}件。`,
      items: { type: "string" },
    },
  },
  required: ["summary", "strengths", "improvements"],
  additionalProperties: false,
} as const;

function normalizePoints(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, MAX_POINTS);
}

/**
 * モデル出力を Evaluation へ整形する。
 * 件数上限や型の担保はサーバー側でも行う。
 */
export function normalizeEvaluation(value: unknown): Evaluation | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const summary =
    typeof record.summary === "string" ? record.summary.trim() : "";
  if (!summary) return null;
  return {
    summary,
    strengths: normalizePoints(record.strengths),
    improvements: normalizePoints(record.improvements),
  };
}

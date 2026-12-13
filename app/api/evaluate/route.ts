import { NextResponse } from "next/server";
import {
  MissingApiKeyError,
  OPENAI_API_BASE,
  extractOutputText,
  getApiKey,
  getEvalModel,
  readOpenAiError,
} from "@/lib/openai/config";
import {
  EVALUATION_SYSTEM_PROMPT,
  buildEvaluationInput,
  hasAnyAnswer,
} from "@/lib/evaluation/prompt";
import {
  EVALUATION_JSON_SCHEMA,
  normalizeEvaluation,
} from "@/lib/evaluation/schema";
import { QUESTIONS } from "@/lib/interview/questions";
import type { Evaluation, QaPair } from "@/lib/interview/types";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 1回答あたりの上限文字数。長すぎる入力を切り詰める。 */
const MAX_ANSWER_LENGTH = 4000;

const NO_ANSWER_EVALUATION: Evaluation = {
  summary:
    "回答の文字起こしが記録されていないため、講評を作成できませんでした。マイクが正しく認識されているか確認し、もう一度お試しください。",
  strengths: [],
  improvements: [],
};

/** クライアントは回答のみを送る。質問文はサーバー側の定義を使う。 */
function parseAnswers(body: unknown): string[] | null {
  if (typeof body !== "object" || body === null) return null;
  const answers = (body as { answers?: unknown }).answers;
  if (!Array.isArray(answers)) return null;
  return QUESTIONS.map((_, index) => {
    const value = answers[index];
    return typeof value === "string" ? value.trim().slice(0, MAX_ANSWER_LENGTH) : "";
  });
}

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, {
    scope: "evaluate",
    limit: 5,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let apiKey: string;
  try {
    apiKey = getApiKey();
  } catch (error) {
    const message =
      error instanceof MissingApiKeyError
        ? error.message
        : "サーバーの設定エラーが発生しました。";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "リクエストの形式が正しくありません。" },
      { status: 400 },
    );
  }

  const answers = parseAnswers(body);
  if (!answers) {
    return NextResponse.json(
      { error: "リクエストに answers（文字列の配列）が必要です。" },
      { status: 400 },
    );
  }

  const items: QaPair[] = QUESTIONS.map((question, index) => ({
    question,
    answer: answers[index] ?? "",
  }));

  if (!hasAnyAnswer(items)) {
    return NextResponse.json(NO_ANSWER_EVALUATION);
  }

  try {
    const response = await fetch(`${OPENAI_API_BASE}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: getEvalModel(),
        input: [
          { role: "system", content: EVALUATION_SYSTEM_PROMPT },
          { role: "user", content: buildEvaluationInput(items) },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "interview_evaluation",
            schema: EVALUATION_JSON_SCHEMA,
            strict: true,
          },
        },
      }),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: await readOpenAiError(response) },
        { status: 502 },
      );
    }

    const payload: unknown = await response.json();
    const text = extractOutputText(payload);
    if (!text) {
      return NextResponse.json(
        { error: "講評の生成結果を読み取れませんでした。" },
        { status: 502 },
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: "講評の生成結果がJSONとして解釈できませんでした。" },
        { status: 502 },
      );
    }

    const evaluation = normalizeEvaluation(parsed);
    if (!evaluation) {
      return NextResponse.json(
        { error: "講評の生成結果が不正な形式でした。" },
        { status: 502 },
      );
    }

    return NextResponse.json(evaluation, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("evaluation request failed", error);
    return NextResponse.json(
      { error: "講評の生成に失敗しました。ネットワーク状態を確認してください。" },
      { status: 502 },
    );
  }
}

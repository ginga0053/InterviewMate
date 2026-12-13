import { NextResponse } from "next/server";
import {
  OPENAI_API_BASE,
  extractOutputText,
  getApiKey,
  getEvalModel,
} from "@/lib/openai/config";
import {
  ANSWER_CHECK_JSON_SCHEMA,
  ANSWER_CHECK_SYSTEM_PROMPT,
  buildAnswerCheckInput,
  normalizeAnswerCheck,
  type AnswerCheck,
} from "@/lib/answer-check/prompt";
import { QUESTIONS } from "@/lib/interview/questions";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ANSWER_LENGTH = 4000;

/**
 * 判定できないときは「十分」として扱う。
 * 面接が進まなくなるより、次の質問へ進むほうが安全なため。
 */
const FALLBACK: AnswerCheck = { sufficient: true, followUp: "" };

interface CheckRequest {
  questionIndex: number;
  answer: string;
}

function parseRequest(body: unknown): CheckRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const { questionIndex, answer } = body as Record<string, unknown>;
  if (
    typeof questionIndex !== "number" ||
    !Number.isInteger(questionIndex) ||
    questionIndex < 0 ||
    questionIndex >= QUESTIONS.length
  ) {
    return null;
  }
  if (typeof answer !== "string") return null;
  return { questionIndex, answer: answer.trim().slice(0, MAX_ANSWER_LENGTH) };
}

async function requestCheck(
  apiKey: string,
  question: string,
  answer: string,
  withReasoning: boolean,
): Promise<Response> {
  const body: Record<string, unknown> = {
    model: getEvalModel(),
    input: [
      { role: "system", content: ANSWER_CHECK_SYSTEM_PROMPT },
      { role: "user", content: buildAnswerCheckInput(question, answer) },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "answer_check",
        schema: ANSWER_CHECK_JSON_SCHEMA,
        strict: true,
      },
    },
  };
  // 応募者を待たせる処理なので推論は挟まない。モデルが未対応なら付けずに再試行する。
  if (withReasoning) body.reasoning = { effort: "none" };

  return fetch(`${OPENAI_API_BASE}/responses`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, {
    scope: "answer-check",
    limit: 20,
    windowMs: 60_000,
  });
  if (limited) return limited;

  let apiKey: string;
  try {
    apiKey = getApiKey();
  } catch {
    return NextResponse.json(FALLBACK);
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

  const parsed = parseRequest(body);
  if (!parsed) {
    return NextResponse.json(
      { error: "questionIndex と answer が必要です。" },
      { status: 400 },
    );
  }

  const question = QUESTIONS[parsed.questionIndex];
  if (!parsed.answer) {
    return NextResponse.json(FALLBACK);
  }

  try {
    let response = await requestCheck(apiKey, question, parsed.answer, true);
    if (response.status === 400) {
      // reasoning 未対応のモデルの可能性があるため、パラメータを外して一度だけ再試行する。
      response = await requestCheck(apiKey, question, parsed.answer, false);
    }

    if (!response.ok) {
      console.error("answer-check failed", response.status, await response.text());
      return NextResponse.json(FALLBACK);
    }

    const payload: unknown = await response.json();
    const text = extractOutputText(payload);
    if (!text) return NextResponse.json(FALLBACK);

    return NextResponse.json(normalizeAnswerCheck(JSON.parse(text)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("answer-check request failed", error);
    return NextResponse.json(FALLBACK);
  }
}

import { NextResponse } from "next/server";
import {
  MissingApiKeyError,
  OPENAI_API_BASE,
  getApiKey,
  getRealtimeModel,
  getRealtimeVoice,
  getTranscribeModel,
  readOpenAiError,
} from "@/lib/openai/config";
import { enforceRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** セッション全体の前提。個々の発話内容は response.create の instructions で指定する。 */
const SESSION_INSTRUCTIONS = [
  "あなたは日本語の模擬面接の面接官です。",
  "面接の進行はアプリケーション側が管理します。",
  "あなたは指示された文章を読み上げるだけで、自分から質問を追加したり、",
  "相槌を打ったり、応募者の回答に対してコメントしたりしてはいけません。",
  "指示がないときは何も話さないでください。",
].join("\n");

interface ClientSecretResponse {
  value?: string;
  expires_at?: number;
}

export async function POST(request: Request) {
  const limited = enforceRateLimit(request, {
    scope: "realtime-token",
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

  const model = getRealtimeModel();

  const sessionConfig = {
    session: {
      type: "realtime",
      model,
      instructions: SESSION_INSTRUCTIONS,
      output_modalities: ["audio"],
      audio: {
        input: {
          transcription: {
            model: getTranscribeModel(),
            language: "ja",
          },
          // アプリ側が進行を管理するため、AIには自動応答させない。
          turn_detection: {
            type: "server_vad",
            threshold: 0.5,
            prefix_padding_ms: 300,
            silence_duration_ms: 800,
            create_response: false,
            interrupt_response: false,
          },
        },
        output: {
          voice: getRealtimeVoice(),
        },
      },
    },
    expires_after: {
      anchor: "created_at",
      seconds: 600,
    },
  };

  try {
    const response = await fetch(`${OPENAI_API_BASE}/realtime/client_secrets`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(sessionConfig),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: await readOpenAiError(response) },
        { status: 502 },
      );
    }

    const data = (await response.json()) as ClientSecretResponse;
    if (!data.value) {
      return NextResponse.json(
        { error: "OpenAIから短期トークンを取得できませんでした。" },
        { status: 502 },
      );
    }

    // 短期トークンのみを返す。通常のAPIキーやセッション詳細は返さない。
    return NextResponse.json(
      { value: data.value, expiresAt: data.expires_at, model },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("client_secrets request failed", error);
    return NextResponse.json(
      { error: "OpenAIへの接続に失敗しました。ネットワーク状態を確認してください。" },
      { status: 502 },
    );
  }
}

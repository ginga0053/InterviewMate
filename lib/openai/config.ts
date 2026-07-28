export const OPENAI_API_BASE = "https://api.openai.com/v1";

export const DEFAULTS = {
  realtimeModel: "gpt-realtime-2.1",
  realtimeVoice: "marin",
  transcribeModel: "gpt-4o-transcribe",
  evalModel: "gpt-5.6-luna",
} as const;

export class MissingApiKeyError extends Error {
  constructor() {
    super(
      "サーバーの設定エラー: OPENAI_API_KEY が設定されていません。.env.local を確認してください。",
    );
    this.name = "MissingApiKeyError";
  }
}

/** サーバー専用。この値をクライアントへ返してはいけない。 */
export function getApiKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new MissingApiKeyError();
  return key;
}

export function getRealtimeModel(): string {
  return process.env.OPENAI_REALTIME_MODEL || DEFAULTS.realtimeModel;
}

export function getRealtimeVoice(): string {
  return process.env.OPENAI_REALTIME_VOICE || DEFAULTS.realtimeVoice;
}

export function getTranscribeModel(): string {
  return process.env.OPENAI_TRANSCRIBE_MODEL || DEFAULTS.transcribeModel;
}

export function getEvalModel(): string {
  return process.env.OPENAI_EVAL_MODEL || DEFAULTS.evalModel;
}

/** Responses API のレスポンスから、出力テキスト（JSON文字列）を取り出す。 */
export function extractOutputText(payload: unknown): string | null {
  const output = (payload as { output?: unknown }).output;
  if (!Array.isArray(output)) return null;
  for (const item of output) {
    if (typeof item !== "object" || item === null) continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (typeof part !== "object" || part === null) continue;
      const type = (part as { type?: unknown }).type;
      const text = (part as { text?: unknown }).text;
      if (type === "output_text" && typeof text === "string") return text;
    }
  }
  return null;
}

/** OpenAIのエラーレスポンスから表示用メッセージを取り出す。 */
export async function readOpenAiError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `OpenAI APIエラー (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: unknown } };
      const message = parsed.error?.message;
      if (typeof message === "string" && message) {
        return `OpenAI APIエラー (HTTP ${response.status}): ${message}`;
      }
    } catch {
      // JSONでなければ本文の先頭を使う
    }
    return `OpenAI APIエラー (HTTP ${response.status}): ${text.slice(0, 300)}`;
  } catch {
    return `OpenAI APIエラー (HTTP ${response.status})`;
  }
}

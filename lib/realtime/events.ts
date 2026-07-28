import type { InterviewEvent } from "@/lib/interview/machine";

/** Realtime API（GA）からデータチャネル経由で届くサーバーイベント。 */
export interface RealtimeServerEvent {
  type: string;
  [key: string]: unknown;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Realtime APIのエラーイベントから表示用メッセージを取り出す。 */
export function extractErrorMessage(event: RealtimeServerEvent): string {
  const error = asRecord(event.error);
  const message = error ? asString(error.message) : null;
  return message ?? "Realtime APIでエラーが発生しました。";
}

/**
 * サーバーイベントを面接の状態遷移イベントへ変換する。
 * 面接の進行に関係しないイベントは null を返す。
 */
export function mapRealtimeEvent(
  event: RealtimeServerEvent,
): InterviewEvent | null {
  switch (event.type) {
    case "error":
      return { type: "ERROR", message: `Realtime APIエラー: ${extractErrorMessage(event)}` };

    case "input_audio_buffer.speech_started":
      return { type: "SPEECH_STARTED" };

    case "input_audio_buffer.speech_stopped":
      return { type: "SPEECH_STOPPED" };

    case "conversation.item.input_audio_transcription.completed": {
      const text = asString(event.transcript);
      return text ? { type: "TRANSCRIPT", text } : null;
    }

    case "response.created":
      return { type: "ASSISTANT_STARTED" };

    case "response.done": {
      const response = asRecord(event.response);
      const status = response ? asString(response.status) : null;
      if (status === "failed") {
        const details = response ? asRecord(response.status_details) : null;
        const error = details ? asRecord(details.error) : null;
        const message = error ? asString(error.message) : null;
        return {
          type: "ERROR",
          message: `AIの応答に失敗しました: ${message ?? "原因不明"}`,
        };
      }
      return { type: "ASSISTANT_DONE" };
    }

    default:
      return null;
  }
}

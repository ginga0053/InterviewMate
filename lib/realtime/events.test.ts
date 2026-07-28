import { describe, expect, it } from "vitest";
import { mapRealtimeEvent } from "./events";

describe("mapRealtimeEvent", () => {
  it("発話の開始と終了をマッピングする", () => {
    expect(mapRealtimeEvent({ type: "input_audio_buffer.speech_started" })).toEqual({
      type: "SPEECH_STARTED",
    });
    expect(mapRealtimeEvent({ type: "input_audio_buffer.speech_stopped" })).toEqual({
      type: "SPEECH_STOPPED",
    });
  });

  it("文字起こしの確定をマッピングする", () => {
    expect(
      mapRealtimeEvent({
        type: "conversation.item.input_audio_transcription.completed",
        transcript: "よろしくお願いします。",
      }),
    ).toEqual({ type: "TRANSCRIPT", text: "よろしくお願いします。" });
  });

  it("文字起こしが空なら何も返さない", () => {
    expect(
      mapRealtimeEvent({
        type: "conversation.item.input_audio_transcription.completed",
        transcript: "",
      }),
    ).toBeNull();
  });

  it("AIの発話開始と終了をマッピングする", () => {
    expect(mapRealtimeEvent({ type: "response.created" })).toEqual({
      type: "ASSISTANT_STARTED",
    });
    expect(
      mapRealtimeEvent({ type: "response.done", response: { status: "completed" } }),
    ).toEqual({ type: "ASSISTANT_DONE" });
  });

  it("失敗した応答はエラーとして扱う", () => {
    const mapped = mapRealtimeEvent({
      type: "response.done",
      response: {
        status: "failed",
        status_details: { error: { message: "rate limit" } },
      },
    });
    expect(mapped?.type).toBe("ERROR");
    expect(mapped).toMatchObject({ message: expect.stringContaining("rate limit") });
  });

  it("errorイベントをエラーへマッピングする", () => {
    const mapped = mapRealtimeEvent({
      type: "error",
      error: { message: "invalid session" },
    });
    expect(mapped?.type).toBe("ERROR");
    expect(mapped).toMatchObject({ message: expect.stringContaining("invalid session") });
  });

  it("関係のないイベントは無視する", () => {
    expect(mapRealtimeEvent({ type: "session.updated" })).toBeNull();
    expect(mapRealtimeEvent({ type: "response.output_audio_transcript.delta" })).toBeNull();
  });
});

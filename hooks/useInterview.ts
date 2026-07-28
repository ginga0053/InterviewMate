"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  canFollowUp,
  createInitialState,
  interviewReducer,
  selectScreen,
  type InterviewState,
  type Screen,
} from "@/lib/interview/machine";
import { QUESTIONS } from "@/lib/interview/questions";
import {
  CLOSING_LINE,
  DEFAULT_FOLLOW_UP_LINE,
  buildQuestionUtterance,
  buildSpeakInstructions,
} from "@/lib/interview/script";
import type { Evaluation } from "@/lib/interview/types";
import type { AnswerCheck } from "@/lib/answer-check/prompt";
import { monitorAudioActivity } from "@/lib/realtime/audio-activity";
import { mapRealtimeEvent } from "@/lib/realtime/events";
import {
  describeMicError,
  requestMicrophone,
  type MicPermissionStatus,
} from "@/lib/realtime/microphone";
import { RealtimeSession } from "@/lib/realtime/session";

/** この時間だけ無言が続いたら、回答が十分かどうかの判定に入る。 */
export const SILENCE_BEFORE_REVIEW_MS = 11000;

/**
 * 締めの挨拶のあと、終了ボタンが押されないまま接続を開けっぱなしにしないための保険。
 * 通常は終了ボタンで閉じる。
 */
const CLOSING_SESSION_TIMEOUT_MS = 300000;

export interface UseInterviewResult {
  state: InterviewState;
  screen: Screen;
  questions: readonly string[];
  currentQuestion: string;
  micStatus: MicPermissionStatus;
  micError: string | null;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  requestMic: () => Promise<void>;
  start: () => Promise<void>;
  advance: () => void;
  endInterview: () => void;
  retryEvaluation: () => void;
  reset: () => void;
}

export function useInterview(): UseInterviewResult {
  const [state, dispatch] = useReducer(interviewReducer, undefined, createInitialState);
  const [micStatus, setMicStatus] = useState<MicPermissionStatus>("idle");
  const [micError, setMicError] = useState<string | null>(null);
  const [evaluationNonce, setEvaluationNonce] = useState(0);

  const sessionRef = useRef<RealtimeSession | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const spokenIndexRef = useRef<number>(-1);
  const closingSpokenRef = useRef(false);
  const stopAudioMonitorRef = useRef<(() => void) | null>(null);

  const teardown = useCallback(() => {
    stopAudioMonitorRef.current?.();
    stopAudioMonitorRef.current = null;
    sessionRef.current?.close();
    sessionRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    dispatch({ type: "ASSISTANT_AUDIO", active: false });
  }, []);

  useEffect(() => teardown, [teardown]);

  const requestMic = useCallback(async () => {
    setMicStatus("requesting");
    setMicError(null);
    try {
      const stream = await requestMicrophone();
      // 許可の確認だけが目的なので、ここでは停止しておく。
      stream.getTracks().forEach((track) => track.stop());
      setMicStatus("granted");
    } catch (error) {
      setMicStatus("denied");
      setMicError(describeMicError(error));
    }
  }, []);

  const start = useCallback(async () => {
    if (sessionRef.current) return;
    spokenIndexRef.current = -1;
    closingSpokenRef.current = false;
    dispatch({ type: "CONNECT_START" });

    let micStream: MediaStream;
    try {
      micStream = await requestMicrophone();
      setMicStatus("granted");
    } catch (error) {
      const message = describeMicError(error);
      setMicStatus("denied");
      setMicError(message);
      dispatch({ type: "ERROR", message });
      return;
    }

    const session = new RealtimeSession({
      onOpen: () => dispatch({ type: "CONNECTED" }),
      onServerEvent: (serverEvent) => {
        const mapped = mapRealtimeEvent(serverEvent);
        if (mapped) dispatch(mapped);
      },
      onError: (message) => dispatch({ type: "ERROR", message }),
      onRemoteStream: (stream) => {
        const element = audioRef.current;
        if (element) {
          element.srcObject = stream;
          void element.play().catch(() => {
            /* 自動再生がブロックされてもUI操作で復帰できる */
          });
        }
        // 実際に音が鳴っている間だけAIの発話表示を出す。
        stopAudioMonitorRef.current?.();
        stopAudioMonitorRef.current = monitorAudioActivity(stream, {
          onChange: (active) => dispatch({ type: "ASSISTANT_AUDIO", active }),
        });
      },
    });
    sessionRef.current = session;

    try {
      await session.connect(micStream);
    } catch (error) {
      micStream.getTracks().forEach((track) => track.stop());
      session.close();
      sessionRef.current = null;
      dispatch({
        type: "ERROR",
        message:
          error instanceof Error ? error.message : "接続中にエラーが発生しました。",
      });
    }
  }, []);

  const advance = useCallback(() => dispatch({ type: "ADVANCE" }), []);

  const endInterview = useCallback(() => {
    teardown();
    dispatch({ type: "END_INTERVIEW" });
  }, [teardown]);

  const reset = useCallback(() => {
    teardown();
    spokenIndexRef.current = -1;
    closingSpokenRef.current = false;
    dispatch({ type: "RESET" });
  }, [teardown]);

  const retryEvaluation = useCallback(() => {
    setEvaluationNonce((value) => value + 1);
    dispatch({ type: "RETRY_EVALUATION" });
  }, []);

  // 質問の読み上げ。1つの質問につき1回だけ発話させる。
  // 促しの言葉のあとに asking へ戻ったときは、質問を読み直さない。
  useEffect(() => {
    if (state.phase !== "asking") return;
    if (spokenIndexRef.current === state.currentIndex) return;
    const session = sessionRef.current;
    if (!session?.isOpen) return;
    spokenIndexRef.current = state.currentIndex;
    session.speak(
      buildSpeakInstructions(buildQuestionUtterance(state.currentIndex)),
    );
  }, [state.phase, state.currentIndex]);

  // 一定時間だまっていたら、回答が十分かの判定に入る。
  useEffect(() => {
    if (state.phase !== "listening") return;
    if (state.isUserSpeaking) return;
    if (!state.answers[state.currentIndex]?.trim()) return;
    const timer = setTimeout(
      () => dispatch({ type: "REVIEW_START" }),
      SILENCE_BEFORE_REVIEW_MS,
    );
    return () => clearTimeout(timer);
  }, [state.phase, state.currentIndex, state.answers, state.isUserSpeaking]);

  // 回答が十分なら次の質問へ、中途半端なら回答を促す。
  useEffect(() => {
    if (state.phase !== "reviewing") return;

    const answer = state.answers[state.currentIndex] ?? "";
    const questionIndex = state.currentIndex;

    // 促しは1問につき1回まで。上限に達していたら判定せず次へ進む。
    if (!canFollowUp(state)) {
      dispatch({ type: "ADVANCE" });
      return;
    }

    let cancelled = false;

    (async () => {
      let check: AnswerCheck = { sufficient: true, followUp: "" };
      try {
        const response = await fetch("/api/answer-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionIndex, answer }),
        });
        if (response.ok) check = (await response.json()) as AnswerCheck;
      } catch {
        // 判定できないときは十分とみなし、面接を止めない。
      }
      if (cancelled) return;

      const session = sessionRef.current;
      if (check.sufficient || !session?.isOpen) {
        dispatch({ type: "ADVANCE" });
        return;
      }
      session.speak(
        buildSpeakInstructions(check.followUp || DEFAULT_FOLLOW_UP_LINE),
      );
      dispatch({ type: "FOLLOW_UP" });
    })();

    return () => {
      cancelled = true;
    };
    // 判定中に回答が伸びても、判定に入った時点の内容で処理する。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);

  // 全問終了: 締めの挨拶を読み上げる。講評画面へは進まず、終了ボタンの操作を待つ。
  //
  // ここで接続を閉じてはいけない。`response.done`（生成完了）は音声の再生完了より
  // かなり早く届くため、そのタイミングで閉じると挨拶が途中で切れる。
  // 接続は終了ボタン（teardown）か、保険のタイムアウトでのみ閉じる。
  useEffect(() => {
    if (state.phase !== "closing") return;
    if (closingSpokenRef.current) return;
    closingSpokenRef.current = true;
    const session = sessionRef.current;
    if (!session?.isOpen) return;

    session.speak(buildSpeakInstructions(CLOSING_LINE));
    // 挨拶を聞いている間、応募者の音声を送り続ける必要はない。
    session.setMicrophoneEnabled(false);

    const timer = setTimeout(() => {
      stopAudioMonitorRef.current?.();
      stopAudioMonitorRef.current = null;
      sessionRef.current?.close();
      sessionRef.current = null;
    }, CLOSING_SESSION_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [state.phase]);

  // 講評の生成。
  useEffect(() => {
    if (state.phase !== "evaluating") return;
    let cancelled = false;
    const answers = state.answers;

    (async () => {
      try {
        const response = await fetch("/api/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers }),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok) {
          const message =
            typeof (payload as { error?: unknown })?.error === "string"
              ? (payload as { error: string }).error
              : "講評の生成に失敗しました。";
          dispatch({ type: "EVALUATION_FAILED", message });
          return;
        }
        dispatch({
          type: "EVALUATION_DONE",
          evaluation: payload as Evaluation,
        });
      } catch {
        if (!cancelled) {
          dispatch({
            type: "EVALUATION_FAILED",
            message: "講評の生成に失敗しました。ネットワーク状態を確認してください。",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // answers はこのフェーズでは変化しない。再試行は evaluationNonce で行う。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, evaluationNonce]);

  return {
    state,
    screen: selectScreen(state),
    questions: QUESTIONS,
    currentQuestion: QUESTIONS[state.currentIndex] ?? "",
    micStatus,
    micError,
    audioRef,
    requestMic,
    start,
    advance,
    endInterview,
    retryEvaluation,
    reset,
  };
}

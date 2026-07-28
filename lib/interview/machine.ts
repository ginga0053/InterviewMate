import { QUESTION_COUNT, isLastQuestion } from "./questions";
import type { Evaluation } from "./types";

export type InterviewPhase =
  | "idle"
  | "connecting"
  | "asking"
  | "listening"
  /** 無言が続いたので、回答が十分かを判定している。 */
  | "reviewing"
  /** 全問終了。締めの挨拶をして、終了ボタンの操作を待っている。 */
  | "closing"
  | "evaluating"
  | "finished"
  | "error";

/** 1つの質問につき、回答を促せる回数の上限。 */
export const MAX_FOLLOW_UPS = 1;

export interface InterviewState {
  phase: InterviewPhase;
  /** 0 始まりの質問インデックス。 */
  currentIndex: number;
  /** 質問数と同じ長さ。インデックスが質問と1対1で対応する。 */
  answers: string[];
  /** 質問ごとに、回答を促した回数。 */
  followUpCounts: number[];
  isUserSpeaking: boolean;
  /** `response.created` 〜 `response.done`。生成中かどうか。 */
  isAssistantSpeaking: boolean;
  /** AIの音声が実際に鳴っているか。生成完了後も再生が続くため、表示にはこちらを使う。 */
  isAssistantAudible: boolean;
  error: string | null;
  evaluation: Evaluation | null;
  evaluationError: string | null;
}

export type InterviewEvent =
  | { type: "CONNECT_START" }
  | { type: "CONNECTED" }
  | { type: "ASSISTANT_STARTED" }
  | { type: "ASSISTANT_DONE" }
  | { type: "ASSISTANT_AUDIO"; active: boolean }
  | { type: "SPEECH_STARTED" }
  | { type: "SPEECH_STOPPED" }
  | { type: "TRANSCRIPT"; text: string }
  | { type: "REVIEW_START" }
  | { type: "FOLLOW_UP" }
  | { type: "ADVANCE" }
  | { type: "END_INTERVIEW" }
  | { type: "RETRY_EVALUATION" }
  | { type: "EVALUATION_DONE"; evaluation: Evaluation }
  | { type: "EVALUATION_FAILED"; message: string }
  | { type: "ERROR"; message: string }
  | { type: "RESET" };

export type Screen = "start" | "interview" | "result";

/** 質問と回答のやりとりが続いているフェーズ。 */
const IN_INTERVIEW: readonly InterviewPhase[] = ["asking", "listening", "reviewing"];

export function createInitialState(): InterviewState {
  return {
    phase: "idle",
    currentIndex: 0,
    answers: Array<string>(QUESTION_COUNT).fill(""),
    followUpCounts: Array<number>(QUESTION_COUNT).fill(0),
    isUserSpeaking: false,
    isAssistantSpeaking: false,
    isAssistantAudible: false,
    error: null,
    evaluation: null,
    evaluationError: null,
  };
}

function appendAnswer(answers: string[], index: number, text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed || index < 0 || index >= answers.length) return answers;
  const next = [...answers];
  const current = next[index];
  next[index] = current ? `${current} ${trimmed}` : trimmed;
  return next;
}

/**
 * 面接の状態遷移。副作用を持たない純粋関数。
 * 認識できないイベントや、フェーズ的に無効なイベントは状態を変えずに無視する。
 */
export function interviewReducer(
  state: InterviewState,
  event: InterviewEvent,
): InterviewState {
  switch (event.type) {
    case "CONNECT_START":
      if (state.phase !== "idle" && state.phase !== "error") return state;
      return { ...createInitialState(), phase: "connecting" };

    case "CONNECTED":
      if (state.phase !== "connecting") return state;
      return { ...state, phase: "asking", currentIndex: 0 };

    case "ASSISTANT_STARTED":
      return { ...state, isAssistantSpeaking: true };

    case "ASSISTANT_DONE": {
      const next = { ...state, isAssistantSpeaking: false };
      // 質問（または促しの言葉）の読み上げが終わったら回答待ちへ。
      return state.phase === "asking" ? { ...next, phase: "listening" } : next;
    }

    case "ASSISTANT_AUDIO":
      if (state.isAssistantAudible === event.active) return state;
      return { ...state, isAssistantAudible: event.active };

    case "SPEECH_STARTED": {
      const next = { ...state, isUserSpeaking: true };
      // 判定中に話し始めたら、回答の続きとして聞き直す。
      return state.phase === "reviewing" ? { ...next, phase: "listening" } : next;
    }

    case "SPEECH_STOPPED":
      return { ...state, isUserSpeaking: false };

    case "TRANSCRIPT": {
      if (!IN_INTERVIEW.includes(state.phase)) return state;
      const answers = appendAnswer(state.answers, state.currentIndex, event.text);
      return answers === state.answers ? state : { ...state, answers };
    }

    case "REVIEW_START":
      // 無言が続いたときだけ、回答が十分かの判定に入る。
      if (state.phase !== "listening" || state.isUserSpeaking) return state;
      if (!state.answers[state.currentIndex]?.trim()) return state;
      return { ...state, phase: "reviewing" };

    case "FOLLOW_UP": {
      if (state.phase !== "reviewing") return state;
      const followUpCounts = [...state.followUpCounts];
      followUpCounts[state.currentIndex] = (followUpCounts[state.currentIndex] ?? 0) + 1;
      // 促しの言葉を読み上げてから、また回答待ちに戻る。
      return { ...state, phase: "asking", followUpCounts };
    }

    case "ADVANCE": {
      if (!IN_INTERVIEW.includes(state.phase)) return state;
      if (isLastQuestion(state.currentIndex)) {
        // 講評へは自動で進まず、締めの挨拶と終了ボタンの操作を挟む。
        return { ...state, phase: "closing", isUserSpeaking: false };
      }
      return {
        ...state,
        phase: "asking",
        currentIndex: state.currentIndex + 1,
        isUserSpeaking: false,
      };
    }

    case "END_INTERVIEW":
      if (!IN_INTERVIEW.includes(state.phase) && state.phase !== "closing") return state;
      return {
        ...state,
        phase: "evaluating",
        isUserSpeaking: false,
        isAssistantSpeaking: false,
        isAssistantAudible: false,
      };

    case "RETRY_EVALUATION":
      if (state.phase !== "finished" || !state.evaluationError) return state;
      return { ...state, phase: "evaluating", evaluationError: null };

    case "EVALUATION_DONE":
      if (state.phase !== "evaluating") return state;
      return {
        ...state,
        phase: "finished",
        evaluation: event.evaluation,
        evaluationError: null,
      };

    case "EVALUATION_FAILED":
      if (state.phase !== "evaluating") return state;
      return {
        ...state,
        phase: "finished",
        evaluation: null,
        evaluationError: event.message,
      };

    case "ERROR":
      if (state.phase === "finished") return state;
      return {
        ...state,
        phase: "error",
        error: event.message,
        isUserSpeaking: false,
        isAssistantSpeaking: false,
        isAssistantAudible: false,
      };

    case "RESET":
      return createInitialState();

    default:
      return state;
  }
}

/** 現在のフェーズから表示すべき画面を決める。 */
export function selectScreen(state: InterviewState): Screen {
  switch (state.phase) {
    case "idle":
      return "start";
    case "finished":
      return "result";
    default:
      return "interview";
  }
}

/**
 * AIが話している最中か（表示用）。
 * 音声の再生は生成完了より遅れて終わるため、実際の音を優先して判定する。
 */
export function isAssistantActive(state: InterviewState): boolean {
  return state.isAssistantAudible || state.isAssistantSpeaking;
}

/** 現在の質問で、まだ回答を促せるか。 */
export function canFollowUp(state: InterviewState): boolean {
  return (state.followUpCounts[state.currentIndex] ?? 0) < MAX_FOLLOW_UPS;
}

/** 講評リクエストに使う、質問と回答の対応リスト。 */
export function selectAnsweredCount(state: InterviewState): number {
  return state.answers.filter((answer) => answer.trim().length > 0).length;
}

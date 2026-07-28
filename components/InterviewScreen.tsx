"use client";

import { QUESTION_COUNT } from "@/lib/interview/questions";
import { isAssistantActive, type InterviewState } from "@/lib/interview/machine";
import { VoiceOrb, type VoiceOrbState } from "./VoiceOrb";

function orbState(state: InterviewState): VoiceOrbState {
  // 生成が終わっても音声はまだ流れているため、鳴っている間はAI発話の表示を続ける。
  if (isAssistantActive(state)) return "ai";

  switch (state.phase) {
    case "connecting":
    case "reviewing":
    case "evaluating":
      return "connecting";
    case "asking":
      return "ai";
    case "listening":
      return state.isUserSpeaking ? "user" : "idle";
    default:
      return "idle";
  }
}

/** 画面には出さず、スクリーンリーダーにだけ状況を伝える。 */
function orbLabel(state: InterviewState): string {
  switch (state.phase) {
    case "connecting":
      return "接続しています";
    case "asking":
      return "面接官が話しています";
    case "listening":
      return state.isUserSpeaking ? "あなたの声を認識しています" : "回答を待っています";
    case "reviewing":
      return "回答を確認しています";
    case "evaluating":
      return "講評を作成しています";
    default:
      return "";
  }
}

interface InterviewScreenProps {
  state: InterviewState;
  question: string;
  onAdvance: () => void;
  onEnd: () => void;
  onReset: () => void;
}

export function InterviewScreen({
  state,
  question,
  onAdvance,
  onEnd,
  onReset,
}: InterviewScreenProps) {
  const questionNumber = state.currentIndex + 1;
  const answer = state.answers[state.currentIndex] ?? "";
  const inInterview =
    state.phase === "asking" ||
    state.phase === "listening" ||
    state.phase === "reviewing";

  if (state.phase === "evaluating") {
    return (
      <section className="card card--center">
        <VoiceOrb state="connecting" label="講評を作成しています" />
        <h2 className="loadingTitle">講評を作成しています</h2>
        <p className="muted">回答を読み込んでいます。少しお待ちください。</p>
      </section>
    );
  }

  // 全問終了。締めの挨拶が終わるのを待ち、終了ボタンの操作で講評へ進む。
  if (state.phase === "closing") {
    return (
      <section className="card card--center">
        <VoiceOrb
          state={isAssistantActive(state) ? "ai" : "idle"}
          label="面接官が締めの挨拶をしています"
        />
        <p className="eyebrow">ALL QUESTIONS DONE</p>
        <h2 className="hero hero--small">
          全{QUESTION_COUNT}問が終わりました
        </h2>
        <p className="lead">
          面接官の挨拶が終わったら、下のボタンを押してください。
          回答をもとに講評を作成します。
        </p>
        <div className="actions actions--center">
          <button type="button" className="button button--primary" onClick={onEnd}>
            面接を終了する
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="card">
      <header className="stageTop">
        <span className="stageStep">
          <strong>{String(questionNumber).padStart(2, "0")}</strong>
          <span className="stageStep__total">/ {String(QUESTION_COUNT).padStart(2, "0")}</span>
        </span>
        <div
          className="steps"
          role="progressbar"
          aria-label="面接の進捗"
          aria-valuemin={1}
          aria-valuemax={QUESTION_COUNT}
          aria-valuenow={questionNumber}
        >
          {Array.from({ length: QUESTION_COUNT }, (_, index) => {
            const modifier =
              index < state.currentIndex
                ? "step--done"
                : index === state.currentIndex
                  ? "step--current"
                  : "";
            return <span key={index} className={`step ${modifier}`} />;
          })}
        </div>
      </header>

      <VoiceOrb state={orbState(state)} label={orbLabel(state)} />

      <h2 className="question">{question}</h2>

      {state.error ? (
        <div className="alert" role="alert">
          <p>{state.error}</p>
          <button type="button" className="button button--ghost" onClick={onReset}>
            開始画面に戻る
          </button>
        </div>
      ) : null}

      <div className="panel">
        <span className="panel__label">文字起こし</span>
        <p className={answer ? "panel__body" : "panel__body panel__body--empty"}>
          {answer || "マイクに向かって話すと、ここに表示されます。"}
        </p>
      </div>

      <div className="actions actions--center">
        <button
          type="button"
          className="button button--primary"
          onClick={onAdvance}
          disabled={!inInterview}
        >
          回答を終えて次へ
        </button>
        <button
          type="button"
          className="button button--danger"
          onClick={onEnd}
          disabled={!inInterview}
        >
          面接を終了する
        </button>
      </div>

      <p className="hint hint--center">
        話し終えてしばらくだまっていると、面接官が次に進むか判断します。
        すぐ進めたいときは「回答を終えて次へ」を押してください。
      </p>
    </section>
  );
}

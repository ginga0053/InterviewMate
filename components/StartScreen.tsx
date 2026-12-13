"use client";

import { QUESTIONS, QUESTION_COUNT } from "@/lib/interview/questions";
import type { MicPermissionStatus } from "@/lib/realtime/microphone";
import { VoiceOrb } from "./VoiceOrb";

const MIC_STATUS_LABEL: Record<MicPermissionStatus, string> = {
  idle: "マイク 未確認",
  requesting: "マイク 確認中",
  granted: "マイク 使用できます",
  denied: "マイク 使用できません",
};

interface StartScreenProps {
  micStatus: MicPermissionStatus;
  micError: string | null;
  onRequestMic: () => void;
  onStart: () => void;
}

export function StartScreen({
  micStatus,
  micError,
  onRequestMic,
  onStart,
}: StartScreenProps) {
  return (
    <section className="card card--center">
      <VoiceOrb state="idle" label="" />

      <p className="eyebrow">AI MOCK INTERVIEW</p>
      <h1 className="hero">
        声で答える、
        <br />
        <span className="hero__accent">{QUESTION_COUNT}問の模擬面接。</span>
      </h1>
      <p className="lead">
        AI面接官が質問を読み上げます。マイクに向かって話すだけで、
        回答は自動で文字起こしされ、最後に講評が届きます。
      </p>

      <ul className="facts">
        <li className="fact">
          <span className="fact__value">{QUESTION_COUNT}</span>
          <span className="fact__label">質問</span>
        </li>
        <li className="fact">
          <span className="fact__value">5-10</span>
          <span className="fact__label">分</span>
        </li>
        <li className="fact">
          <span className="fact__value">0</span>
          <span className="fact__label">アプリ保存</span>
        </li>
      </ul>

      <div className={`pill pill--${micStatus}`}>
        <span className="pill__dot" />
        {MIC_STATUS_LABEL[micStatus]}
      </div>

      {micError ? (
        <div className="alert" role="alert">
          <p>{micError}</p>
        </div>
      ) : null}

      <div className="actions actions--center">
        <button
          type="button"
          className="button button--ghost"
          onClick={onRequestMic}
          disabled={micStatus === "requesting"}
        >
          マイクを許可
        </button>
        <button
          type="button"
          className="button button--primary"
          onClick={onStart}
          disabled={micStatus !== "granted"}
        >
          面接をはじめる
        </button>
      </div>

      <p className="hint hint--center">
        {micStatus === "granted"
          ? "静かな場所とイヤホンの使用をおすすめします。"
          : "はじめに「マイクを許可」を押して、ブラウザの許可ダイアログで許可してください。"}
      </p>

      <p className="hint hint--center">
        開始すると、マイク音声と文字起こしが回答判定・講評生成のためOpenAIへ送信されます。
        このアプリ自身は面接内容を保存しません。
      </p>

      <details className="details">
        <summary>質問の内容を見る</summary>
        <ol className="questionPreview">
          {QUESTIONS.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ol>
      </details>
    </section>
  );
}

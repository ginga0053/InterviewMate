"use client";

import type { Evaluation } from "@/lib/interview/types";

interface ResultScreenProps {
  questions: readonly string[];
  answers: string[];
  evaluation: Evaluation | null;
  evaluationError: string | null;
  onRetryEvaluation: () => void;
  onRestart: () => void;
}

export function ResultScreen({
  questions,
  answers,
  evaluation,
  evaluationError,
  onRetryEvaluation,
  onRestart,
}: ResultScreenProps) {
  return (
    <section className="card">
      <p className="eyebrow">RESULT</p>
      <h1 className="hero hero--small">面接おつかれさまでした</h1>

      {evaluationError ? (
        <div className="alert" role="alert">
          <p>{evaluationError}</p>
          <button type="button" className="button button--ghost" onClick={onRetryEvaluation}>
            講評を再生成する
          </button>
        </div>
      ) : null}

      {evaluation ? (
        <>
          <div className="summary">
            <span className="panel__label">総評</span>
            <p className="summary__body">{evaluation.summary}</p>
          </div>

          <div className="pointGrid">
            <div className="pointCard pointCard--good">
              <h2 className="pointCard__title">よかった点</h2>
              {evaluation.strengths.length > 0 ? (
                <ul className="pointList">
                  {evaluation.strengths.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">該当なし</p>
              )}
            </div>

            <div className="pointCard pointCard--next">
              <h2 className="pointCard__title">改善点</h2>
              {evaluation.improvements.length > 0 ? (
                <ul className="pointList">
                  {evaluation.improvements.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">該当なし</p>
              )}
            </div>
          </div>
        </>
      ) : null}

      <h2 className="sectionTitle">質問と回答</h2>
      <ol className="qaList">
        {questions.map((question, index) => {
          const answer = answers[index]?.trim() ?? "";
          return (
            <li key={question} className="qaItem">
              <span className="qaItem__num">{String(index + 1).padStart(2, "0")}</span>
              <div className="qaItem__body">
                <p className="qaItem__question">{question}</p>
                <p className={answer ? "qaItem__answer" : "qaItem__answer muted"}>
                  {answer || "（回答なし）"}
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="actions actions--center">
        <button type="button" className="button button--primary" onClick={onRestart}>
          もう一度面接する
        </button>
      </div>
    </section>
  );
}

"use client";

import { InterviewScreen } from "@/components/InterviewScreen";
import { ResultScreen } from "@/components/ResultScreen";
import { StartScreen } from "@/components/StartScreen";
import { useInterview } from "@/hooks/useInterview";

export default function Home() {
  const {
    state,
    screen,
    questions,
    currentQuestion,
    micStatus,
    micError,
    audioRef,
    requestMic,
    start,
    advance,
    endInterview,
    retryEvaluation,
    reset,
  } = useInterview();

  return (
    <main className="page">
      {screen === "start" ? (
        <StartScreen
          micStatus={micStatus}
          micError={micError}
          onRequestMic={() => void requestMic()}
          onStart={() => void start()}
        />
      ) : null}

      {screen === "interview" ? (
        <InterviewScreen
          state={state}
          question={currentQuestion}
          onAdvance={advance}
          onEnd={endInterview}
          onReset={reset}
        />
      ) : null}

      {screen === "result" ? (
        <ResultScreen
          questions={questions}
          answers={state.answers}
          evaluation={state.evaluation}
          evaluationError={state.evaluationError}
          onRetryEvaluation={retryEvaluation}
          onRestart={reset}
        />
      ) : null}

      {/* AIの音声出力 */}
      <audio ref={audioRef} autoPlay hidden />
    </main>
  );
}

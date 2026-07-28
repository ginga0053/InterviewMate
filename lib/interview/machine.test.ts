import { describe, expect, it } from "vitest";
import {
  MAX_FOLLOW_UPS,
  canFollowUp,
  isAssistantActive,
  createInitialState,
  interviewReducer,
  selectAnsweredCount,
  selectScreen,
  type InterviewEvent,
  type InterviewState,
} from "./machine";
import { QUESTION_COUNT } from "./questions";

function run(events: InterviewEvent[], from = createInitialState()): InterviewState {
  return events.reduce(interviewReducer, from);
}

const CONNECTED = run([{ type: "CONNECT_START" }, { type: "CONNECTED" }]);

/** 質問の読み上げが終わって回答待ちになった状態。 */
function listening(state: InterviewState): InterviewState {
  return interviewReducer(state, { type: "ASSISTANT_DONE" });
}

describe("初期状態", () => {
  it("質問数と同じ長さの空の回答配列を持つ", () => {
    const state = createInitialState();
    expect(state.phase).toBe("idle");
    expect(state.currentIndex).toBe(0);
    expect(state.answers).toHaveLength(QUESTION_COUNT);
    expect(state.answers.every((answer) => answer === "")).toBe(true);
    expect(selectScreen(state)).toBe("start");
  });
});

describe("接続", () => {
  it("CONNECT_START で connecting になる", () => {
    expect(run([{ type: "CONNECT_START" }]).phase).toBe("connecting");
  });

  it("CONNECTED で最初の質問の読み上げに入る", () => {
    expect(CONNECTED.phase).toBe("asking");
    expect(CONNECTED.currentIndex).toBe(0);
    expect(selectScreen(CONNECTED)).toBe("interview");
  });

  it("connecting 以外では CONNECTED を無視する", () => {
    const state = createInitialState();
    expect(interviewReducer(state, { type: "CONNECTED" })).toBe(state);
  });
});

describe("質問と回答", () => {
  it("読み上げ完了で listening になる", () => {
    const state = listening(CONNECTED);
    expect(state.phase).toBe("listening");
    expect(state.isAssistantSpeaking).toBe(false);
  });

  it("文字起こしを現在の質問の回答へ追記する", () => {
    const state = run(
      [
        { type: "ASSISTANT_DONE" },
        { type: "TRANSCRIPT", text: "山田太郎と申します。" },
        { type: "TRANSCRIPT", text: "よろしくお願いします。" },
      ],
      CONNECTED,
    );
    expect(state.answers[0]).toBe("山田太郎と申します。 よろしくお願いします。");
    expect(state.answers[1]).toBe("");
  });

  it("空の文字起こしは無視する", () => {
    const state = listening(CONNECTED);
    expect(interviewReducer(state, { type: "TRANSCRIPT", text: "   " })).toBe(state);
  });

  it("面接中でなければ文字起こしを受け付けない", () => {
    const state = createInitialState();
    expect(interviewReducer(state, { type: "TRANSCRIPT", text: "あ" })).toBe(state);
  });

  it("ADVANCE で次の質問へ進む", () => {
    const state = interviewReducer(listening(CONNECTED), { type: "ADVANCE" });
    expect(state.currentIndex).toBe(1);
    expect(state.phase).toBe("asking");
  });

  it("発話状態はフラグとして保持される", () => {
    const speaking = interviewReducer(listening(CONNECTED), { type: "SPEECH_STARTED" });
    expect(speaking.isUserSpeaking).toBe(true);
    expect(interviewReducer(speaking, { type: "SPEECH_STOPPED" }).isUserSpeaking).toBe(
      false,
    );
  });
});

describe("AIの発話表示", () => {
  it("生成が終わっても、音声が鳴っている間は発話中として扱う", () => {
    const speaking = run(
      [{ type: "ASSISTANT_STARTED" }, { type: "ASSISTANT_AUDIO", active: true }],
      CONNECTED,
    );
    expect(isAssistantActive(speaking)).toBe(true);

    // response.done が届いても、再生はまだ続いている。
    const generated = interviewReducer(speaking, { type: "ASSISTANT_DONE" });
    expect(generated.isAssistantSpeaking).toBe(false);
    expect(isAssistantActive(generated)).toBe(true);

    // 音が止まってはじめて発話終了とみなす。
    const silent = interviewReducer(generated, { type: "ASSISTANT_AUDIO", active: false });
    expect(isAssistantActive(silent)).toBe(false);
  });

  it("生成中はまだ音が出ていなくても発話中として扱う", () => {
    const started = interviewReducer(CONNECTED, { type: "ASSISTANT_STARTED" });
    expect(started.isAssistantAudible).toBe(false);
    expect(isAssistantActive(started)).toBe(true);
  });

  it("同じ値の ASSISTANT_AUDIO は状態を変えない", () => {
    expect(interviewReducer(CONNECTED, { type: "ASSISTANT_AUDIO", active: false })).toBe(
      CONNECTED,
    );
  });

  it("面接を終了すると発話表示を消す", () => {
    const speaking = run(
      [{ type: "ASSISTANT_DONE" }, { type: "ASSISTANT_AUDIO", active: true }],
      CONNECTED,
    );
    const ended = interviewReducer(speaking, { type: "END_INTERVIEW" });
    expect(isAssistantActive(ended)).toBe(false);
  });
});

describe("回答が十分かの判定", () => {
  const listeningWithAnswer = run(
    [{ type: "ASSISTANT_DONE" }, { type: "TRANSCRIPT", text: "山田です。" }],
    CONNECTED,
  );

  it("回答があれば REVIEW_START で判定フェーズへ入る", () => {
    const state = interviewReducer(listeningWithAnswer, { type: "REVIEW_START" });
    expect(state.phase).toBe("reviewing");
  });

  it("回答が空なら判定に入らない", () => {
    const state = listening(CONNECTED);
    expect(interviewReducer(state, { type: "REVIEW_START" })).toBe(state);
  });

  it("発話中は判定に入らない", () => {
    const speaking = interviewReducer(listeningWithAnswer, { type: "SPEECH_STARTED" });
    expect(interviewReducer(speaking, { type: "REVIEW_START" })).toBe(speaking);
  });

  it("判定中に話し始めたら回答待ちへ戻る", () => {
    const reviewing = interviewReducer(listeningWithAnswer, { type: "REVIEW_START" });
    const resumed = interviewReducer(reviewing, { type: "SPEECH_STARTED" });
    expect(resumed.phase).toBe("listening");
    expect(resumed.isUserSpeaking).toBe(true);
  });

  it("判定中の文字起こしも同じ回答へ追記される", () => {
    const reviewing = interviewReducer(listeningWithAnswer, { type: "REVIEW_START" });
    const state = interviewReducer(reviewing, { type: "TRANSCRIPT", text: "続きです。" });
    expect(state.answers[0]).toBe("山田です。 続きです。");
  });

  it("FOLLOW_UP で促しの読み上げに戻り、質問は進めない", () => {
    const reviewing = interviewReducer(listeningWithAnswer, { type: "REVIEW_START" });
    const state = interviewReducer(reviewing, { type: "FOLLOW_UP" });
    expect(state.phase).toBe("asking");
    expect(state.currentIndex).toBe(0);
    expect(state.followUpCounts[0]).toBe(1);
  });

  it("促しは1問につき上限回数まで", () => {
    let state: InterviewState = listeningWithAnswer;
    expect(canFollowUp(state)).toBe(true);

    for (let i = 0; i < MAX_FOLLOW_UPS; i += 1) {
      state = interviewReducer(state, { type: "REVIEW_START" });
      state = interviewReducer(state, { type: "FOLLOW_UP" });
      state = interviewReducer(state, { type: "ASSISTANT_DONE" });
    }

    expect(canFollowUp(state)).toBe(false);
    // 次の質問へ進めば、その質問ではまた促せる。
    const nextQuestion = interviewReducer(state, { type: "ADVANCE" });
    expect(canFollowUp(nextQuestion)).toBe(true);
  });

  it("reviewing 以外では FOLLOW_UP を無視する", () => {
    expect(interviewReducer(listeningWithAnswer, { type: "FOLLOW_UP" })).toBe(
      listeningWithAnswer,
    );
  });
});

describe("面接の一周", () => {
  it("5問を順番に出し、最終質問の後は締めのフェーズへ移る", () => {
    let state = CONNECTED;
    const seen: number[] = [];

    for (let i = 0; i < QUESTION_COUNT; i += 1) {
      expect(state.phase).toBe("asking");
      seen.push(state.currentIndex);
      state = interviewReducer(state, { type: "ASSISTANT_DONE" });
      state = interviewReducer(state, { type: "TRANSCRIPT", text: `回答${i + 1}` });
      state = interviewReducer(state, { type: "ADVANCE" });
    }

    expect(seen).toEqual([0, 1, 2, 3, 4]);
    // 講評へは自動で進まない。
    expect(state.phase).toBe("closing");
    expect(state.answers).toEqual(["回答1", "回答2", "回答3", "回答4", "回答5"]);
    expect(selectAnsweredCount(state)).toBe(QUESTION_COUNT);
    expect(selectScreen(state)).toBe("interview");
  });

  it("closing では終了ボタン以外で講評へ進まない", () => {
    const closing = run(
      [{ type: "ASSISTANT_DONE" }, { type: "TRANSCRIPT", text: "回答" }, { type: "ADVANCE" }],
      { ...CONNECTED, currentIndex: QUESTION_COUNT - 1 },
    );
    expect(closing.phase).toBe("closing");
    // 締めの挨拶が終わっても、フェーズは変わらない。
    expect(interviewReducer(closing, { type: "ASSISTANT_DONE" }).phase).toBe("closing");
    expect(interviewReducer(closing, { type: "ADVANCE" })).toBe(closing);
    expect(interviewReducer(closing, { type: "REVIEW_START" })).toBe(closing);
    // 終了ボタンでのみ講評へ進む。
    expect(interviewReducer(closing, { type: "END_INTERVIEW" }).phase).toBe("evaluating");
  });

  it("evaluating では ADVANCE を無視する", () => {
    const state = run(
      [{ type: "END_INTERVIEW" }],
      run([{ type: "ASSISTANT_DONE" }], CONNECTED),
    );
    expect(state.phase).toBe("evaluating");
    expect(interviewReducer(state, { type: "ADVANCE" })).toBe(state);
  });
});

describe("面接の終了と講評", () => {
  const evaluating = run([{ type: "ASSISTANT_DONE" }, { type: "END_INTERVIEW" }], CONNECTED);

  it("途中終了で evaluating になる", () => {
    expect(evaluating.phase).toBe("evaluating");
  });

  it("講評が返ると finished になり結果画面へ", () => {
    const state = interviewReducer(evaluating, {
      type: "EVALUATION_DONE",
      evaluation: { summary: "総評", strengths: ["よい"], improvements: [] },
    });
    expect(state.phase).toBe("finished");
    expect(state.evaluation?.summary).toBe("総評");
    expect(selectScreen(state)).toBe("result");
  });

  it("講評に失敗しても結果画面へ進み、エラーを保持する", () => {
    const state = interviewReducer(evaluating, {
      type: "EVALUATION_FAILED",
      message: "失敗",
    });
    expect(state.phase).toBe("finished");
    expect(state.evaluationError).toBe("失敗");
    expect(selectScreen(state)).toBe("result");
  });

  it("講評エラーのときだけ再試行できる", () => {
    const failed = interviewReducer(evaluating, {
      type: "EVALUATION_FAILED",
      message: "失敗",
    });
    const retried = interviewReducer(failed, { type: "RETRY_EVALUATION" });
    expect(retried.phase).toBe("evaluating");
    expect(retried.evaluationError).toBeNull();

    const succeeded = interviewReducer(evaluating, {
      type: "EVALUATION_DONE",
      evaluation: { summary: "総評", strengths: [], improvements: [] },
    });
    expect(interviewReducer(succeeded, { type: "RETRY_EVALUATION" })).toBe(succeeded);
  });
});

describe("エラーとリセット", () => {
  it("ERROR でエラーフェーズになる", () => {
    const state = interviewReducer(CONNECTED, { type: "ERROR", message: "切断" });
    expect(state.phase).toBe("error");
    expect(state.error).toBe("切断");
  });

  it("finished は ERROR で上書きされない", () => {
    const finished = run(
      [
        { type: "ASSISTANT_DONE" },
        { type: "END_INTERVIEW" },
        {
          type: "EVALUATION_DONE",
          evaluation: { summary: "総評", strengths: [], improvements: [] },
        },
      ],
      CONNECTED,
    );
    expect(interviewReducer(finished, { type: "ERROR", message: "切断" })).toBe(finished);
  });

  it("エラーからは再接続できる", () => {
    const errored = interviewReducer(CONNECTED, { type: "ERROR", message: "切断" });
    expect(interviewReducer(errored, { type: "CONNECT_START" }).phase).toBe("connecting");
  });

  it("RESET で初期状態に戻る", () => {
    const state = run([{ type: "TRANSCRIPT", text: "回答" }, { type: "RESET" }], CONNECTED);
    expect(state).toEqual(createInitialState());
  });
});

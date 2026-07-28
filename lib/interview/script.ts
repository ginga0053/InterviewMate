import { QUESTIONS } from "./questions";

export const OPENING_LINE = "それでは面接を始めます。";
export const BRIDGE_LINE = "ありがとうございます。それでは次の質問です。";
export const CLOSING_LINE =
  "ありがとうございます。以上で質問は終わりです。お疲れさまでした。これで面接を終了します。終了ボタンを押してください。";

/** 回答が中途半端なときに促す文の既定値。APIが文を返せなかった場合に使う。 */
export const DEFAULT_FOLLOW_UP_LINE =
  "ありがとうございます。もう少し詳しく教えていただけますか。";

/**
 * 指定した質問を読み上げるときの発話文を組み立てる。
 * 1問目は導入、2問目以降はつなぎの文を前置きする。
 */
export function buildQuestionUtterance(index: number): string {
  const question = QUESTIONS[index];
  if (question === undefined) {
    throw new RangeError(`質問インデックスが範囲外です: ${index}`);
  }
  const prefix = index === 0 ? OPENING_LINE : BRIDGE_LINE;
  return `${prefix} ${question}`;
}

/**
 * 「この文をそのまま読み上げる」ためのモデル指示。
 * 面接の進行判断はアプリ側が行うため、モデルには読み上げ以外をさせない。
 */
export function buildSpeakInstructions(utterance: string): string {
  return [
    "あなたは日本語の面接官です。",
    "次の【読み上げ文】を、一字一句そのまま、落ち着いた自然な口調で読み上げてください。",
    "要約、言い換え、追加の質問、相槌、コメントは一切しないでください。",
    "読み上げ文以外のことは話さないでください。",
    "",
    "【読み上げ文】",
    utterance,
  ].join("\n");
}

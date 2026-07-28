export type MicPermissionStatus = "idle" | "requesting" | "granted" | "denied";

/** getUserMedia の例外を画面表示用の日本語メッセージに変換する。 */
export function describeMicError(error: unknown): string {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name: unknown }).name)
      : "";

  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "マイクの使用が許可されませんでした。ブラウザの設定を確認してください。";
    case "NotFoundError":
    case "OverconstrainedError":
      return "マイクが見つかりませんでした。マイクが接続されているか確認してください。";
    case "NotReadableError":
      return "マイクを使用できませんでした。他のアプリが使用していないか確認してください。";
    default:
      return error instanceof Error && error.message
        ? `マイクの初期化に失敗しました: ${error.message}`
        : "マイクの初期化に失敗しました。";
  }
}

/** マイクの使用許可を求め、音声ストリームを返す。 */
export async function requestMicrophone(): Promise<MediaStream> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      "このブラウザはマイク入力に対応していません。HTTPSまたはlocalhostで開いているか確認してください。",
    );
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
}

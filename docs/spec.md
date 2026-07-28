# InterviewMate 仕様書 (MVP)

OpenAI Realtime API を使った、音声によるAI模擬面接WebアプリのMVP仕様。

- 最終更新: 2026-07-28
- ステータス: 実装済み（本ドキュメントは実装と同期）

---

## 1. 目的とスコープ

### 目的

Realtime API による音声会話を体験できる最小構成のアプリを作る。
固定質問による模擬面接を「開始 → 5問 → 講評」まで一周できることを最優先とする。
想定利用者は**就職活動中の学生**。

### スコープ内

- 固定5問の音声面接
- AIによる質問の読み上げ（音声）
- 応募者の回答の文字起こし
- 全回答をまとめた講評の生成
- ブラウザ ↔ OpenAI の WebRTC 直接接続（トークンはサーバー発行）

### スコープ外（実装しない）

- DB、認証、履歴保存
- 深掘り質問、回答内容に応じた質問分岐
- AIによる面接進行の判断
- 滑舌・感情・声のトーンの点数化
- 人格、病気、障害、採用可能性の判定
- 複数言語対応（日本語固定）
- 複数ユーザーの同時管理、レート制限、課金管理

---

## 2. 技術構成

| 項目 | 選択 |
| --- | --- |
| フレームワーク | Next.js (App Router) |
| 言語 | TypeScript |
| 音声対話 | OpenAI Realtime API (GA) |
| 接続方式 | ブラウザから WebRTC |
| 認証情報 | サーバーで ephemeral client secret を発行 |
| 講評生成 | OpenAI Responses API (Structured Outputs) |
| スタイル | プレーンCSS（`app/globals.css`） |
| テスト | Vitest（純粋ロジックのみ） |

### 使用するOpenAI API（GA形式）

実装時点（2026-07）の公式ドキュメントで推奨されているGA形式を使用する。

1. **短期トークン発行**（サーバー側）
   `POST https://api.openai.com/v1/realtime/client_secrets`
   - ヘッダー: `Authorization: Bearer ${OPENAI_API_KEY}`
   - ボディ: `{ "session": { "type": "realtime", "model": "...", "audio": {...}, "instructions": "..." } }`
   - レスポンス: `{ "value": "ek_...", "expires_at": ..., "session": {...} }`
   - `OpenAI-Beta: realtime=v1` ヘッダーは**付けない**（beta形式は使わない）

2. **WebRTC SDP交換**（ブラウザ側）
   `POST https://api.openai.com/v1/realtime/calls`
   - ヘッダー: `Authorization: Bearer ${ephemeral_key}`, `Content-Type: application/sdp`
   - ボディ: SDP offer（プレーンテキスト）
   - レスポンス: SDP answer（プレーンテキスト）

3. **イベント送受信**
   WebRTC データチャネル `oai-events` 上で JSON イベントを送受信する。
   GA のイベント名を使用する（例: `response.output_audio_transcript.delta`）。
   セッション設定（モデル、ボイス、文字起こし、VAD）はすべてトークン発行時の
   セッション設定で行うため、クライアントからは `session.update` を送らない。
   クライアントが送るのは `response.create`（発話指示）のみ。

4. **講評生成**（サーバー側）
   `POST https://api.openai.com/v1/responses`（`text.format.type = "json_schema"`, `strict: true`）

### モデル

環境変数で上書き可能。デフォルトは以下。

| 用途 | 環境変数 | デフォルト |
| --- | --- | --- |
| Realtime対話 | `OPENAI_REALTIME_MODEL` | `gpt-realtime-2.1` |
| 音声（ボイス） | `OPENAI_REALTIME_VOICE` | `marin` |
| 入力音声の文字起こし | `OPENAI_TRANSCRIBE_MODEL` | `gpt-4o-transcribe` |
| 講評生成 | `OPENAI_EVAL_MODEL` | `gpt-5.6-luna` |

---

## 3. セキュリティ方針

- `OPENAI_API_KEY` はサーバー側の環境変数からのみ読み込む。
- APIキーはクライアントへ返さない。`NEXT_PUBLIC_` 系の環境変数には一切入れない。
- ブラウザが受け取るのは短期トークン（`ek_...`）のみ。有効期限は既定で60秒〜10分程度（OpenAI側の仕様）。本実装では `expires_after.seconds = 600` を指定する。
- トークン発行APIは `POST` のみ受け付け、レスポンスは `{ value, expires_at, model }` に限定する（`session` オブジェクト全体は返さない）。
- 音声データはブラウザから直接 OpenAI へ送られ、アプリのサーバーは経由しない。
- 文字起こしテキストは講評生成時のみサーバーへ送信し、保存しない（メモリ上のみ）。

> 注: MVPのためトークン発行APIには認証・レート制限を設けていない。公開環境へデプロイする場合は必ずアクセス制御を追加すること（READMEにも記載）。

---

## 4. 画面仕様

アプリは単一ページ（`app/page.tsx`）で、`screen` ステートにより3画面を切り替える。

### 4.0 デザイン方針

- ダークテーマ。背景に紫〜シアンのアンビエントグラデーション、カードは半透明＋ブラー。
- スタイルは `app/globals.css` のグローバルクラスで管理する（外部UIライブラリ・外部フォントは使わない）。
- **会話の状態は文字ではなくアニメーションで表す。**
  「AI発話中」「回答をどうぞ」「回答中」といった状態ラベルは画面に表示しない。
- 状態は `components/VoiceOrb.tsx`（球体＋リング＋波形バー）で表現する。

| オーブの状態 | 表示 | 対応する条件 |
| --- | --- | --- |
| `ai` | 紫のリングが外側へ広がり、波形バーが動く | `isAssistantActive(state)` が true、または `asking` |
| `user` | シアンに変色し、リングと波形バーが速く動く | `listening` かつ発話検知中 |
| `connecting` | リングが回転する | `connecting`、`reviewing`、`evaluating` |
| `idle` | ゆっくり明滅（呼吸） | 上記以外（`listening` の無発話、開始画面など） |

`ai` の判定に `response.done` は使わない。生成完了後も音声の再生は続くため、
それを基準にするとAIが話している最中にアニメーションが止まってしまう。
`lib/realtime/audio-activity.ts` が受信音声の音量（RMS）を監視し、
実際に音が鳴っている間を `isAssistantAudible` として保持する。

```
isAssistantActive(state) = state.isAssistantAudible || state.isAssistantSpeaking
```

`isAssistantSpeaking`（生成中）も併用するのは、生成開始から最初の音が届くまでの
わずかな間もアニメーションを途切れさせないため。

アクセシビリティのため、同じ内容を `role="status" aria-live="polite"` の
視覚的に隠したテキスト（`.srOnly`）で読み上げ用にのみ提供する。
`prefers-reduced-motion: reduce` の環境ではアニメーションを無効化する。

### 4.1 開始画面 (`screen === "start"`)

- アプリの説明文（固定5問・音声面接・講評が出ること）
- 質問数 / 所要時間 / 保存データ数のサマリー
- 「マイクを許可」ボタン
- マイク許可の状態表示（ピル型バッジ。ここは**許可操作のための情報なのでテキストを残す**）
  - `idle`: マイク 未確認
  - `requesting`: マイク 確認中
  - `granted`: マイク 使用できます
  - `denied`: マイク 使用できません（理由をエラー表示）
- 「面接をはじめる」ボタン（マイク許可済みのときのみ有効）
- 折りたたみで質問一覧のプレビュー

### 4.2 面接画面 (`screen === "interview"`)

- 現在の質問番号（`02 / 05`）と、質問数ぶんのセグメント型プログレス
- 会話状態を表すオーブ（4.0 参照）
- 質問文（テキスト表示・中央寄せ）
- AIが質問を音声で読み上げる
- 応募者がマイクで回答する
- 現在の質問に対する回答の文字起こし（確定分を逐次追記表示）
- 「回答を終えて次へ」ボタン（手動で次の質問へ進む）
- 「面接を終了する」ボタン（その時点までの回答で結果画面へ）
- エラー時のみエラー内容と「開始画面に戻る」ボタンを表示
- `evaluating` のときは専用のローディング表示（オーブ＋「講評を作成しています」）に差し替える
- `closing`（全問終了後）のときは専用画面に差し替える
  - 締めの挨拶中はオーブがAI発話状態になる
  - 「全5問が終わりました」と、挨拶の終了後にボタンを押すよう促す説明
  - 「面接を終了する」ボタン（最初から押せる。押すと講評の生成へ進む）

### 4.3 結果画面 (`screen === "result"`)

- 総評（アクセント付きのカード）
- よかった点（最大3件）と改善点（最大3件）を2カラムのカードで表示
- 質問ごとに「質問文」と「回答の文字起こし」を一覧表示（未回答は「（回答なし）」）
- 「もう一度面接する」ボタン（状態をリセットして開始画面へ）
- 講評生成に失敗した場合はエラー表示と再試行ボタン（文字起こし一覧は表示したまま）

---

## 5. 質問

`lib/interview/questions.ts` に定数として持つ。順番固定。
**新卒・学生の就職活動を想定**した内容にする。

1. 自己紹介をお願いします。
2. 学生時代に力を入れたことを教えてください。
3. その経験で苦労したことを教えてください。
4. それをどのように乗り越えましたか。
5. 将来どのような仕事をしたいですか。

3問目以降は前の質問の内容を受ける（「その経験で」「それを」）ため、順番を入れ替えたり
一部だけ差し替えたりすると会話として成立しなくなる。変更する場合は流れごと見直すこと。

---

## 6. 面接進行

進行はすべて**アプリ側**が管理する。AIには進行判断を任せない。

### 6.1 AIの役割

AIがすることは「与えられた文章を読み上げること」だけ。
各質問は `response.create` の `instructions` に「以下の文章を一字一句そのまま読み上げる。それ以外は話さない」という指示とともに渡す。

読み上げ文の構成:

| タイミング | 読み上げ内容 |
| --- | --- |
| 1問目 | `それでは面接を始めます。` + 質問1 |
| 2〜5問目 | `ありがとうございます。それでは次の質問です。` + 質問N |
| 回答が中途半端なとき | 回答を促す一文（6.3 参照。既定: `ありがとうございます。もう少し詳しく教えていただけますか。`） |
| 全問終了時 | `ありがとうございます。以上で質問は終わりです。お疲れさまでした。これで面接を終了します。終了ボタンを押してください。` |

促しの一文も「そのまま読み上げる」指示で渡す。AIが自分で質問を足すことはない。

### 6.2 ターン管理

- サーバーVAD（`turn_detection.type = "server_vad"`）を使うが、`create_response: false` とし、**AIが勝手に応答しないようにする**。この設定はトークン発行時のセッション設定で指定する。
- `interrupt_response: false`。質問の読み上げ中に物音が入っても読み上げを中断しない。
- 発話区切りの検出（`input_audio_buffer.speech_started` / `speech_stopped`）と文字起こし（`conversation.item.input_audio_transcription.completed`）はサーバーVADの結果を利用する。

### 6.3 次の質問へ進む条件

**自動の場合**

1. `phase === "listening"` で、回答が1文字以上あり、`SILENCE_BEFORE_REVIEW_MS`（**11000ms**）
   新たな発話開始がなければ `REVIEW_START` を出し、判定フェーズ（`reviewing`）に入る。
   - 待機中に `speech_started` が来たらタイマーをキャンセルし、続きの文字起こしを同じ回答へ追記する。
2. `reviewing` では `POST /api/answer-check` を呼び、回答が質問への答えとして成立しているかを判定する。
   - **十分** → `ADVANCE`（次の質問へ）
   - **中途半端** → 回答を促す一文を読み上げ（`FOLLOW_UP`）、同じ質問のまま回答待ちへ戻る
   - 判定中に応募者が話し始めたら判定を破棄し、回答の続きとして聞き直す（`listening` へ戻る）
3. 促しは**1つの質問につき `MAX_FOLLOW_UPS`（1回）まで**。上限に達している場合は判定APIを呼ばず、
   そのまま次の質問へ進む（同じ質問で何度も止まらないようにするため）。

判定は「質問に答えているか」だけを見る。回答の質は評価しない（それは面接後の講評の役割）。
以下のいずれかに当てはまるときだけ「中途半端」と判定する。

- 質問に答えていない
- 一言だけで内容がほとんどない
- 話が途中で切れている
- 相槌やつなぎ言葉しかない

APIエラー・タイムアウト・解釈不能な応答はすべて「十分」として扱い、次の質問へ進む
（面接が進まなくなるほうが問題が大きいため、フェイルオープンにする）。

**手動の場合**

「回答を終えて次へ」ボタン。判定を挟まず即座に次の質問へ進む。

### 6.3.1 面接の終了

最終質問で `ADVANCE` が起きても、**講評画面へは自動で進まない**。

1. `phase = closing` になり、締めの挨拶を読み上げる。
   挨拶の最後は「これで面接を終了します。終了ボタンを押してください。」で終わる。
2. 挨拶を聞いている間は応募者の音声を送る必要がないため、マイクの送信だけ止める
   （`setMicrophoneEnabled(false)`。接続自体は維持する）。
3. 画面には「面接を終了する」ボタンを出し、**押されるまで待つ**。時間による自動遷移はしない。
4. ボタンが押されたら接続を閉じ、`END_INTERVIEW` → `evaluating` → 講評を生成して結果画面へ。

> **接続を `response.done` で閉じてはいけない。**
> `response.done` は「モデルの生成が完了した」イベントであり、「音声の再生が終わった」ではない。
> 生成はリアルタイムより速く進むため、このタイミングで閉じると締めの挨拶が途中でぶつ切りになる。
> 接続を閉じるのは、終了ボタン（`teardown`）か、保険の
> `CLOSING_SESSION_TIMEOUT_MS`（300000ms = 5分）のみ。

### 6.4 回答の保持

- 回答は `answers: string[]` として質問インデックスと1対1で対応させる。
- 1つの回答が複数の文字起こしイベントに分割された場合は、同じインデックスへスペース区切りで追記する。

---

## 7. 状態遷移

### 7.1 フェーズ

```
idle ──CONNECT_START──> connecting ──CONNECTED──> asking <───────────────┐
                            │                       │                    │
                            │                  ASSISTANT_DONE            │
                            │                       ▼                    │
                            │      ┌──────────> listening ──ADVANCE(最終問以外)──> (次の質問)
                            │      │                │       ▲
                            │  SPEECH_STARTED  REVIEW_START │
                            │      │                ▼       │
                            │      └────────── reviewing ───┘ FOLLOW_UP（促しを読み上げ → asking）
                            │                       │
                            │                  ADVANCE(最終問)
                            │                       ▼
                            │                    closing ──END_INTERVIEW(ボタン)──> evaluating
                            │                                                          │
                            └──ERROR──> error                          EVALUATION_DONE │ EVALUATION_FAILED
                                                                                       ▼
                                                                                    finished
```

`closing` からは**終了ボタン以外で先へ進まない**（時間による自動遷移なし）。

### 7.2 状態

`lib/interview/machine.ts` の純粋関数 `interviewReducer(state, event)` が管理する。
React に依存しないため単体テスト可能。

```ts
type InterviewPhase =
  | "idle"
  | "connecting"
  | "asking"       // 質問または促しの言葉を読み上げ中
  | "listening"    // 回答待ち
  | "reviewing"    // 無言が続いたので、回答が十分かを判定中
  | "closing"      // 全問終了。締めの挨拶と終了ボタンの操作待ち
  | "evaluating"
  | "finished"
  | "error";

interface InterviewState {
  phase: InterviewPhase;
  currentIndex: number;      // 0 始まり
  answers: string[];            // 質問数と同じ長さ
  followUpCounts: number[];     // 質問ごとの促し回数（上限 MAX_FOLLOW_UPS = 1）
  isUserSpeaking: boolean;
  isAssistantSpeaking: boolean; // response.created 〜 response.done（生成中）
  isAssistantAudible: boolean;  // AIの音声が実際に鳴っているか（表示用）
  error: string | null;
  evaluation: Evaluation | null;
  evaluationError: string | null;
}
```

### 7.3 イベント

| イベント | 発生源 | 効果 |
| --- | --- | --- |
| `CONNECT_START` | 面接開始ボタン | `phase = connecting` |
| `CONNECTED` | データチャネル open | `phase = asking`, `currentIndex = 0` |
| `ASSISTANT_STARTED` | `response.created` | `isAssistantSpeaking = true` |
| `ASSISTANT_DONE` | `response.done` | `isAssistantSpeaking = false`。`asking` なら `listening` へ |
| `ASSISTANT_AUDIO` | 受信音声の音量監視 | `isAssistantAudible` を更新（表示のみに使う） |
| `SPEECH_STARTED` | `input_audio_buffer.speech_started` | `isUserSpeaking = true`。`reviewing` なら `listening` へ戻す |
| `SPEECH_STOPPED` | `input_audio_buffer.speech_stopped` | `isUserSpeaking = false` |
| `TRANSCRIPT` | `...input_audio_transcription.completed` | `answers[currentIndex]` へ追記 |
| `REVIEW_START` | 無音タイマー（11秒） | `phase = reviewing` |
| `FOLLOW_UP` | 判定API「中途半端」 | `phase = asking`（促しを読み上げ）、`followUpCounts[currentIndex]++` |
| `ADVANCE` | 判定API「十分」 / 手動ボタン | 最終問でなければ次の質問（`asking`）、最終問なら `closing` |
| `END_INTERVIEW` | 面接終了ボタン | `phase = evaluating` |
| `RETRY_EVALUATION` | 講評の再生成ボタン | `finished` かつ講評エラー時のみ `evaluating` へ戻す |
| `EVALUATION_DONE` | 講評API成功 | `phase = finished`, `evaluation` 設定 |
| `EVALUATION_FAILED` | 講評API失敗 | `phase = finished`, `evaluationError` 設定 |
| `ERROR` | 接続・API・切断 | `phase = error`, `error` 設定 |
| `RESET` | もう一度面接する | 初期状態へ |

ガード:

- `ADVANCE` は `phase === "asking" | "listening" | "reviewing"` のときのみ有効。
- `TRANSCRIPT` は面接中（`asking` / `listening` / `reviewing`）のときのみ受け付ける。
- `REVIEW_START` は `listening` かつ発話中でなく、回答が空でないときのみ有効。
- `FOLLOW_UP` は `reviewing` のときのみ有効。
- `END_INTERVIEW` は面接中と `closing` のときのみ有効。
- `CONNECTED` は `connecting` のときのみ有効。
- `CONNECT_START` は `idle` / `error` のときのみ有効（エラーからの再接続を許す）。
- `EVALUATION_DONE` / `EVALUATION_FAILED` は `evaluating` のときのみ有効。
- `RETRY_EVALUATION` は `finished` かつ `evaluationError` があるときのみ有効。
- `ERROR` は `finished` の状態を上書きしない。
- `RESET` はどのフェーズからでも初期状態へ戻す。

---

## 8. モジュール構成

```
app/
  layout.tsx                     ルートレイアウト
  page.tsx                       画面切り替え（start / interview / result）
  globals.css                    スタイル
  api/
    realtime/token/route.ts      短期トークン発行（POST）
    answer-check/route.ts        回答が十分かの判定（POST）
    evaluate/route.ts            講評生成（POST）
components/
  StartScreen.tsx
  InterviewScreen.tsx
  ResultScreen.tsx
  VoiceOrb.tsx                   会話状態を表すアニメーション（文字によるステータス表示の代替）
hooks/
  useInterview.ts                Realtime接続 と reducer をつなぐReactフック
lib/
  interview/
    questions.ts                 固定質問
    types.ts                     共通型
    machine.ts                   状態遷移（純粋関数・テスト対象）
    script.ts                    読み上げ文の組み立て（純粋関数・テスト対象）
  realtime/
    session.ts                   WebRTC接続クラス（UI非依存）
    events.ts                    受信イベント→アプリイベントの変換（純粋関数・テスト対象）
    audio-activity.ts            受信音声の音量監視（AIが実際に話している間の判定）
    microphone.ts                マイク取得とエラーメッセージ変換
  answer-check/
    prompt.ts                    回答判定のプロンプト・スキーマ・正規化（テスト対象）
  evaluation/
    prompt.ts                    講評プロンプト組み立て（純粋関数・テスト対象）
    schema.ts                    講評のJSONスキーマと正規化（テスト対象）
  openai/
    config.ts                    環境変数の読み込みとOpenAIエラー整形（サーバー専用）
```

**分離方針**: Realtime接続処理（`lib/realtime/session.ts`）はReactに依存しない。
UIとの接続は `hooks/useInterview.ts` のみが担当する。

---

## 9. API仕様（アプリ内）

### 9.1 `POST /api/realtime/token`

リクエストボディなし。

レスポンス 200:
```json
{ "value": "ek_...", "expiresAt": 1756310470, "model": "gpt-realtime-2.1" }
```

レスポンス 500:
```json
{ "error": "サーバーの設定エラー: OPENAI_API_KEY が設定されていません。" }
```

### 9.2 `POST /api/answer-check`

リクエスト（質問文はサーバー側の定義を使うため、インデックスだけを受け取る）:
```json
{ "questionIndex": 0, "answer": "回答の文字起こし" }
```

レスポンス 200:
```json
{ "sufficient": false, "followUp": "ありがとうございます。もう少し詳しく教えていただけますか。" }
```

- `sufficient: true` のとき `followUp` は空文字。
- `followUp` は60文字を超える場合、既定文へ差し替える。
- APIキー未設定・OpenAIエラー・解釈不能な応答はすべて `{ "sufficient": true, "followUp": "" }` を
  200で返す（フェイルオープン。面接を止めない）。
- 応募者を待たせる処理のため `reasoning: { effort: "none" }` を付ける。
  モデルが未対応で 400 が返った場合は、パラメータを外して一度だけ再試行する。

### 9.3 `POST /api/evaluate`

リクエスト（回答のみを送る。質問文はサーバー側の定義を使うため、クライアントからは受け取らない）:
```json
{ "answers": ["回答1の文字起こし", "回答2の文字起こし", "", "", ""] }
```

- `answers` は質問と同じ順番の文字列配列。足りない要素は空文字として扱う。
- 1回答あたり4000文字で切り詰める。

レスポンス 200:
```json
{
  "summary": "総評テキスト",
  "strengths": ["よかった点1", "よかった点2"],
  "improvements": ["改善点1"]
}
```

- `strengths` / `improvements` は最大3件（サーバー側でも `slice(0, 3)` する）。
- 有効な回答が1件もない場合はOpenAIを呼ばず、固定メッセージを返す。
- エラー時は 4xx/5xx と `{ "error": "..." }`。

---

## 10. 評価（講評）

### 評価項目

- 質問に答えているか
- 回答の具体性
- 論理的な分かりやすさ
- 簡潔さ

### 出力

- 総評（`summary`）
- よかった点（`strengths`、最大3件）
- 改善点（`improvements`、最大3件）

### 禁止事項（プロンプトに明記）

- 人格、性格の判定
- 病気、障害の推測
- 採用可能性、合否の判定
- 滑舌、声、感情の点数化
- 数値スコアの付与

文字起こしには認識誤りが含まれうるため、言い回しの細部ではなく内容を評価するようプロンプトで指示する。

なお、面接中の `POST /api/answer-check` は**評価ではない**。
「質問への答えとして成立しているか」だけを判定し、回答の良し悪しは扱わない。
講評と同じく、人格・病気・障害・採用可能性は判定しない。

---

## 11. エラー処理

画面に表示する。

| 事象 | 表示 |
| --- | --- |
| マイク拒否（`NotAllowedError`） | 「マイクの使用が許可されませんでした。ブラウザの設定を確認してください。」 |
| マイクなし（`NotFoundError`） | 「マイクが見つかりませんでした。」 |
| トークン発行失敗 | 「接続用トークンの取得に失敗しました: {詳細}」 |
| SDP交換失敗 | 「OpenAIへの接続に失敗しました: {詳細}」 |
| 接続断（`connectionstate = failed/disconnected`） | 「接続が切断されました。」 |
| Realtimeサーバーからの `error` イベント | 「Realtime APIエラー: {message}」 |
| 講評生成失敗 | 結果画面に「講評の生成に失敗しました: {詳細}」＋再試行ボタン |
| 回答判定（`/api/answer-check`）の失敗 | 画面には出さない。「十分」として次の質問へ進む（フェイルオープン） |

---

## 12. 環境変数

`.env.example` 参照。

| 変数 | 必須 | 説明 |
| --- | --- | --- |
| `OPENAI_API_KEY` | ○ | サーバー側でのみ使用 |
| `OPENAI_REALTIME_MODEL` | | 既定 `gpt-realtime-2.1` |
| `OPENAI_REALTIME_VOICE` | | 既定 `marin` |
| `OPENAI_TRANSCRIBE_MODEL` | | 既定 `gpt-4o-transcribe` |
| `OPENAI_EVAL_MODEL` | | 既定 `gpt-5.6-luna`。講評と回答判定の両方に使う |

### 主なタイミング定数

| 定数 | 場所 | 値 | 意味 |
| --- | --- | --- | --- |
| `SILENCE_BEFORE_REVIEW_MS` | `hooks/useInterview.ts` | 11000 | 無言がこれだけ続いたら回答の判定に入る |
| `MAX_FOLLOW_UPS` | `lib/interview/machine.ts` | 1 | 1問あたりの促し回数の上限 |
| `CLOSING_SESSION_TIMEOUT_MS` | `hooks/useInterview.ts` | 300000 | 終了ボタンが押されない場合に接続を閉じる保険 |
| `silence_duration_ms` | `app/api/realtime/token/route.ts` | 800 | サーバーVADが発話の切れ目とみなす無音時間 |

---

## 13. テスト

Vitest で純粋ロジックのみを対象とする（音声・WebRTCの実接続はテストしない）。

- `lib/interview/machine.test.ts`: 状態遷移（接続→5問→締め→講評、判定と促しのガード、リセット、回答の追記、AI発話表示）
- `lib/interview/script.test.ts`: 読み上げ文の組み立て、締めの挨拶の末尾
- `lib/realtime/events.test.ts`: Realtimeイベントのマッピング
- `lib/answer-check/prompt.test.ts`: 回答判定のプロンプトと出力の正規化（フェイルオープンを含む）
- `lib/evaluation/prompt.test.ts`: プロンプト生成と出力の正規化（最大3件など）

---

## 14. 完了条件

| 条件 | 実装 | 検証状況 |
| --- | --- | --- |
| マイクを許可して面接を開始できる | 済 | 拒否時の表示は実機で確認。許可時の接続は実マイクが必要 |
| 5問が決められた順番で出る | 済 | `machine.test.ts` / `script.test.ts` で検証 |
| AIの質問を音声で聞ける | 済 | 実マイク環境が必要（未検証） |
| 各回答の文字起こしを保持できる | 済 | 状態遷移は `machine.test.ts` で検証 |
| 最終質問後に結果画面へ移動する | 済 | `closing` → 終了ボタン → 結果画面。`machine.test.ts` で検証 |
| 回答が中途半端なら回答を促す | 済 | `POST /api/answer-check` を実APIで検証（判定・促し文とも期待どおり） |
| 講評を確認できる | 済 | `POST /api/evaluate` を実APIで検証（総評・よかった点3件・改善点3件を取得） |
| 通常のOpenAI APIキーがブラウザへ露出しない | 済 | クライアントへ渡すのは `ek_` のみ。実機のHTMLにキーが出ないことを確認 |
| READMEの手順でローカル起動できる | 済 | `npm install` → `npm run dev` で起動を確認 |

> 未検証なのは実マイクを使う音声対話部分のみ。サーバー側の2つのAPIは実際のOpenAI APIに対して動作確認済み。
> `npm run lint` / `npm run build` / `npm test` / `npm run typecheck` はすべて成功している。

---

## 15. 既知の制約・今後の課題

- 自動での次質問への進行は無音時間（11秒）による判定のため、それ以上考え込むと判定に入ってしまう。
  ただし判定中や促しの後に話し始めれば回答の続きとして扱われるため、回答が失われることはない。
- 回答の判定はモデルによる推定であり、確実ではない。促しは1問1回までに制限している。
- 判定APIの分だけ、無音から次の質問までに1〜2秒の追加待ち時間が発生する。
- 締めの挨拶の間も接続は開いたままになる（終了ボタン待ち）。5分で自動的に閉じる。
- AIの発話表示は受信音声の音量で判定するため、AudioContext が使えない環境では
  生成中（`response.created` 〜 `response.done`）のみの表示に劣化する。
- 文字起こしの精度は入力環境に依存する。
- トークン発行APIが無防備なため、公開デプロイ時は認証・レート制限が必須。
- 面接結果は保存されないため、リロードで消える。

# InterviewMate

OpenAI Realtime API を使った、音声によるAI模擬面接WebアプリのMVPです。

AI面接官が固定の5問を音声で読み上げ、マイクで答えた内容を文字起こしし、
面接の最後に講評（総評・よかった点・改善点）を表示します。

- 詳細な仕様: [docs/spec.md](docs/spec.md)

## 特徴

- ブラウザから WebRTC で OpenAI Realtime API へ直接接続
- OpenAI APIキーはサーバー側だけで使用し、ブラウザには**短期トークンのみ**を渡す
- 面接の進行（質問の順番・終了条件）はアプリ側が管理し、AIには読み上げだけをさせる
- DB・認証・履歴保存なし（結果はメモリ上のみ）

## 必要なもの

- Node.js 20 以上（開発・確認は Node.js 22 で実施）
- npm
- OpenAI APIキー（Realtime API が利用できるもの）
- マイク付きの端末と、WebRTC対応ブラウザ（Chrome / Edge / Safari の最新版）

## セットアップ

1. 依存パッケージをインストールします。

```bash
npm install
```

2. 環境変数ファイルを作成します。

```bash
cp .env.example .env.local
```

Windows の PowerShell の場合:

```powershell
Copy-Item .env.example .env.local
```

3. `.env.local` を開き、`OPENAI_API_KEY` に自分のAPIキーを設定します。

```
OPENAI_API_KEY=sk-...
```

`.env.local` は `.gitignore` に含まれているため、コミットされません。

### 環境変数

| 変数 | 必須 | 既定値 | 説明 |
| --- | --- | --- | --- |
| `OPENAI_API_KEY` | ○ | - | OpenAI APIキー。サーバー側でのみ使用します。 |
| `OPENAI_REALTIME_MODEL` | | `gpt-realtime-2.1` | 音声対話に使う Realtime モデル |
| `OPENAI_REALTIME_VOICE` | | `marin` | AI面接官の声 |
| `OPENAI_TRANSCRIBE_MODEL` | | `gpt-4o-transcribe` | 入力音声の文字起こしモデル |
| `OPENAI_EVAL_MODEL` | | `gpt-5.6-luna` | 講評の生成と、回答が十分かの判定に使うテキストモデル |

> 使用しているアカウントで既定のモデルが利用できない場合は、上記の環境変数で
> 利用可能なモデルIDに変更してください。

## 起動方法

開発サーバーを起動します。

```bash
npm run dev
```

ブラウザで <http://localhost:3000> を開きます。

1. 開始画面で「マイクを許可」を押し、ブラウザの許可ダイアログで許可します。
2. 「面接をはじめる」を押すと接続が始まり、AIが1問目を読み上げます。
3. 音声で回答します。話し終えて**11秒**だまっていると、面接官が回答を確認します。
   - 回答として成立していれば、次の質問に進みます。
   - 中途半端だと判断された場合は「もう少し詳しく教えていただけますか」のように促され、
     同じ質問のまま回答を続けられます（1つの質問につき1回まで）。
   - 待たずに進めたいときは「回答を終えて次へ」を押します。
4. 5問目が終わると面接官が締めの挨拶をします。
   挨拶の最後に終了ボタンを押すよう案内があるので、**「面接を終了する」ボタンを押してください**。
   （時間で勝手に画面が切り替わることはありません）
5. 講評が作成され、結果画面に表示されます。

画面中央のオーブが会話の状態を表します。AIが話している間は紫のリングが外側へ広がり、
自分が話している間はシアンに変わります。接続中・講評生成中はリングが回転します。
AIの発話表示は受信音声の音量を監視しているため、実際に声が出ている間だけ動きます。

> マイクは `localhost` または HTTPS でのみ使用できます。他の端末から検証する場合は
> HTTPS でアクセスしてください。

## その他のコマンド

```bash
npm run build
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run typecheck
```

## 構成

```
app/
  page.tsx                    画面切り替え（開始 / 面接 / 結果）
  layout.tsx
  globals.css
  api/realtime/token/route.ts Realtime接続用の短期トークン発行
  api/answer-check/route.ts   回答が十分かの判定（促すか、次へ進むか）
  api/evaluate/route.ts       講評の生成
components/                   画面コンポーネント
hooks/useInterview.ts         Realtime接続と状態遷移をつなぐフック
lib/
  interview/                  質問・読み上げ文・状態遷移（Reactに非依存）
  realtime/                   WebRTC接続とイベント変換（Reactに非依存）
  evaluation/                 講評のプロンプトとスキーマ
  openai/config.ts            環境変数とOpenAIエラー処理
docs/spec.md                  仕様書
```

Realtime の接続処理（`lib/realtime/session.ts`）と状態遷移（`lib/interview/machine.ts`）は
UIから分離してあり、状態遷移は Vitest で単体テストしています。

## セキュリティについて

- `OPENAI_API_KEY` はサーバーの環境変数からのみ読み込み、クライアントには返しません。
- ブラウザが受け取るのは有効期限つきの短期トークン（`ek_...`）だけです。
- 音声はブラウザから OpenAI へ直接送信され、このアプリのサーバーは経由しません。
- **このMVPではトークン発行APIに認証もレート制限もありません。**
  インターネットに公開する場合は、必ずアクセス制御を追加してください。

## 制限事項

- 深掘り質問や、回答内容に応じた質問の変更は行いません。
  回答が中途半端なときの促しは、同じ質問について続きを話すよう促すだけで、新しい質問はしません。
- 人格、病気、障害、採用可能性の判定は行いません。滑舌や感情の点数化もしません。
- 面接結果は保存されないため、リロードすると消えます。
- 自動での質問送りは無音時間（11秒）を起点にしているため、それ以上考え込むと確認が入ります。
  そのまま話し始めれば回答の続きとして扱われるので、内容が失われることはありません。
- 回答が十分かどうかの判定はモデルによる推定で、確実ではありません。

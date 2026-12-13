# Security Policy

## Supported versions

このリポジトリはMVPです。セキュリティ修正は原則として最新の `main` ブランチにのみ適用します。

## Reporting a vulnerability

脆弱性や認証情報の露出を発見した場合は、公開Issueへ詳細を書き込まず、GitHubの
Private vulnerability reportingを利用してください。

報告には、影響範囲、再現手順、想定される悪用方法を含めてください。実在する利用者の
音声・文字起こし・認証情報は添付しないでください。

## Deployment warning

リポジトリ内のレート制限は単一プロセス向けの簡易実装です。公開デプロイでは、認証、
共有ストア型レート制限、WAF、OpenAI APIの利用上限・予算アラートを追加してください。

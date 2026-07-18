# practice-infrastructure

Docker + LocalStack を使って **AWS の主要サービスと認証・非同期処理**を学ぶための
「認証付きジョブ処理システム」です。すべて LocalStack の**無料版(Community)**で動作します。

- **フロントエンド**: Next.js (App Router) + React + TypeScript
- **バックエンド**: Express + TypeScript(**将来 Go / PHP に差し替え可能**）
- **ワーカー**: SQS を消費する非同期ジョブ処理プロセス
- **キャッシュ**: Redis と Memcached を同じ実装で切り替え比較

## 使っている AWS サービス

| サービス | 役割 |
|---------|------|
| **Cognito / STS / IAM** | サインアップ・ログイン・トークン検証、ロールベース認可、呼び出し元ID |
| **SQS** | ジョブキュー(+DLQ)・通知キュー・イベントキュー |
| **SNS** | ジョブ完了の Pub/Sub 通知 → SQS |
| **EventBridge** | ジョブ完了イベントのルール配信 → SQS(SNS との対比学習) |
| **Lambda + API Gateway** | サーバーレス経路のデモ |
| **S3 / DynamoDB** | ジョブ結果・ユーザー・ジョブ状態の保存 |
| **SSM / Secrets Manager** | アプリ設定・機密情報の取得 |
| **CloudWatch Logs** | ワーカーのログ出力・閲覧 |
| **Redis / Memcached**(本物) | キャッシュ hit/miss の検証(同じ実装でストアを切り替え比較) |

---

## アーキテクチャ / ジョブ処理フロー

```
[ログイン(Cognito)]
      │  Bearer token
      ▼
 frontend ──/api──▶ (BFF) ──▶ backend(Express) ──▶ SQS(jobs-queue) ──▶ worker
 (Next.js)  Route Handler          │                                       │
                                   │                          ┌────────────┼───────────────┐
                                   │                          ▼            ▼               ▼
                              DynamoDB(状態)             S3(結果)   CloudWatch Logs   処理完了イベント
                                                                              ┌────────┴─────────┐
                                                                              ▼                  ▼
                                                                       SNS ─▶ SQS(通知)   EventBridge ─▶ SQS(イベント)
```

- ブラウザは同一オリジンの `/api` を叩き、Next.js の Route Handler（`app/api/[...path]/route.ts`）が
  BFF として `BACKEND_URL`（Docker ではサービス名 `backend` の 3000 番）へ転送します
  （Authorization ヘッダも中継）。実装言語を差し替えてもフロントは無変更。
- 同じ「ジョブ完了」を **SNS(Pub/Sub)** と **EventBridge(ルール)** の2経路で受け取れるので、
  両者の違いを対比しながら学べます。

---

## 起動

```bash
docker compose up --build     # または make up
```

| URL | 内容 |
|-----|------|
| <http://localhost:5173> | フロントエンド(ダッシュボード) |
| <http://localhost:3000/api/health> | バックエンド ヘルスチェック |
| <http://localhost:4566/_localstack/health> | LocalStack ヘルス |

初回は LocalStack の初期化(`localstack/init/`)でリソース作成が走ります。
ログに `[init] DONE` が出れば準備完了です。

---

## 使い方(学習の流れ)

1. **サインアップ**: ダッシュボードで `admin` / `Password123`(8文字以上)でサインアップ。
   → `admin` は管理者ロール、それ以外は一般ユーザーになります。
2. **ジョブ投入**: 「ジョブ処理」で payload を入れて投入。
   一覧が `待機中 → 処理中 → 完了` と自動更新され、結果が表示されます。
3. **AWS サービス確認**: 各ボタンで SSM / Secrets / STS / 通知(SNS) / イベント(EventBridge) /
   CloudWatch / Lambda の結果を確認。
   - 「機密取得」「ログ取得」は **admin 専用**(一般ユーザーだと 403 = 認可のデモ)。
4. **キャッシュ / S3**: キャッシュストア(Redis / Memcached)を切り替えて hit/miss と応答時間を比較。
   S3 オブジェクト操作も試せます。
   - 同じ Cache-Aside 実装のまま裏側のストアだけ差し替わるので、「アプリコードは同じで
     キャッシュ基盤を交換できる」感覚が掴めます(ElastiCache は Redis/Memcached の
     マネージド版なので、本番移行も接続先を変えるだけ)。

### CLI で中身を確認

```bash
make aws-s3                                          # S3 バケット一覧
docker compose exec localstack awslocal s3 ls s3://practice-bucket/jobs/
make aws-sqs                                         # SQS キュー一覧
make aws-logs                                        # CloudWatch Logs を追跡
make redis-cli                                       # Redis CLI
make memcached-stats                                 # Memcached 統計 (get_hits/get_misses)
```

---

## ディレクトリ構成

```
.
├── docker-compose.yml       # 全サービス定義 (frontend/backend/worker/redis/localstack)
├── frontend/                # Next.js (App Router) + TypeScript
│   └── app/
│       ├── page.tsx                 # 認証ゲート + レイアウト
│       ├── layout.tsx / globals.css
│       ├── lib/client.ts            # /api ラッパー (トークン付与)
│       ├── components/              # AuthPanel / JobsPanel / SystemPanel / DemoPanel
│       └── api/[...path]/route.ts   # backend へ転送する BFF (Route Handler)
├── backend/express/         # Express 実装 (差し替え対象)
│   └── src/
│       ├── index.ts         # API サーバ
│       ├── worker.ts        # SQS ワーカー (別プロセス)
│       ├── middleware/auth.ts
│       ├── routes/          # auth / jobs / config / ops / serverless / cache / s3 / dynamo
│       └── services/        # aws / cognito / users / jobs / logger / resources
│                            #   cache(抽象) / redis / memcached
├── lambda/hello/            # Lambda 関数コード (hot-reload)
├── localstack/init/         # 起動時に全 AWS リソースを作成
└── docs/
    ├── API.md               # バックエンド API 契約
    └── ADD_BACKEND.md       # Go / PHP への差し替え手順
```

---

## 補足・既知の注意点

- **Lambda / API Gateway / EventBridge** は LocalStack でも構成が重く、環境により不安定になりがちです。
  そのためコア機能(認証・ジョブ処理)から分離し、**これらが失敗してもシステム全体は動く**設計です。
  - Lambda 実行には localstack への docker socket マウントが必要(compose 設定済み)。
- 対応サービス・API の最新状況は
  [LocalStack Feature Coverage](https://docs.localstack.cloud/references/coverage/) を参照。

## バックエンドを Go / PHP に差し替える

[docs/ADD_BACKEND.md](./docs/ADD_BACKEND.md) 参照。
[docs/API.md](./docs/API.md) の契約を満たし、ポート 3000・サービス名 backend を守れば、
`docker-compose.yml` の `build.context` を変えるだけで差し替えられます(ワーカーも同様)。

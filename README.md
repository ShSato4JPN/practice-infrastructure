# practice-infrastructure

Docker を使って **Redis キャッシュ** や **LocalStack (AWS: S3・DynamoDB)** の動作検証・
インフラ学習を行うためのプロジェクトです。

- **フロントエンド**: Next.js (App Router) + React + TypeScript
- **バックエンド**: Express + TypeScript（**将来 Go / PHP に差し替え可能**な構成）
- **キャッシュ**: Redis + 応答時間で hit/miss を体感できるデモ
- **AWS 学習**: LocalStack 上の S3 / DynamoDB を操作

---

## アーキテクチャ

```***
┌───────────────────────────┐   /api    ┌──────────────┐
│  frontend (Next.js)       │ ────────▶ │   backend    │  (Express / 差し替え可能)
│  ブラウザ → /api           │  (proxy)  │  port 3000   │
│  Route Handler (BFF)      │           └──────┬───────┘
│  port 5173                │                  │
└───────────────────────────┘        ┌─────────┼──────────┐
                                      ▼                    ▼
                                ┌──────────┐        ┌──────────────┐
                                │  redis   │        │  localstack  │
                                │  6379    │        │  4566 (S3/DDB)│
                                └──────────┘        └──────────────┘
```

ブラウザは常に同一オリジンの相対パス `/api` を叩き、Next.js の Route Handler
（`app/api/[...path]/route.ts`）が BFF として `BACKEND_URL`（Docker では
サービス名 `backend` の 3000 番）へ転送します。ブラウザは接続先を知らず CORS も不要で、
バックエンドの実装言語を差し替えてもフロントは無変更で動きます
（→ [docs/ADD_BACKEND.md](./docs/ADD_BACKEND.md)）。

---

## 必要なもの

- Docker / Docker Compose (v2)

（ローカル単体で動かす場合のみ Node.js 20+）

---

## 起動

```bash
# 全サービスをビルドして起動
docker compose up --build
# または
make up
```

起動後にアクセス:

| URL | 内容 |
|-----|------|
| <http://localhost:5173> | フロントエンド（検証ダッシュボード） |
| <http://localhost:3000/api/health> | バックエンド ヘルスチェック |
| <http://localhost:4566/_localstack/health> | LocalStack ヘルス |

停止:

```bash
docker compose down       # make down
docker compose down -v    # ボリューム含め削除 (make clean)
```

---

## 学べること / 触りどころ

### 1. Redis キャッシュ

ダッシュボードの「Redis キャッシュ検証」で同じキーを 2 回取得:
1回目は約 1.5 秒（MISS＝重い処理を実行）、2回目は数ミリ秒（HIT＝Redis から返却）。
TTL は 30 秒。「キャッシュ削除」で MISS を再現できます。

```bash
# CLI から中身を確認
make redis-cli
> KEYS cache:*
> TTL cache:sample
```

### 2. LocalStack S3

ダッシュボードからテキストをアップロード / 一覧 / 削除。

```bash
make aws-s3          # バケット一覧
docker compose exec localstack awslocal s3 ls s3://practice-bucket
```

### 3. LocalStack DynamoDB

ダッシュボードからアイテムを追加 / 一覧 / 削除。

```bash
make aws-dynamo      # テーブル一覧
docker compose exec localstack awslocal dynamodb scan --table-name practice-items
```

初期リソース（S3 バケット・DynamoDB テーブル）は
`localstack/init/10-init-resources.sh` が起動時に自動作成します。

---

## ディレクトリ構成

```
.
├── docker-compose.yml       # 全サービス定義
├── Makefile                 # 便利コマンド
├── frontend/                # Next.js (App Router) + TypeScript
│   └── app/
│       ├── page.tsx                 # 検証ダッシュボード
│       ├── layout.tsx               # ルートレイアウト
│       ├── globals.css              # スタイル
│       ├── lib/client.ts            # /api を叩く薄いラッパー
│       └── api/[...path]/route.ts   # backend へ転送する BFF (Route Handler)
├── backend/
│   └── express/             # Express 実装 (差し替え対象)
│       └── src/
│           ├── index.ts
│           ├── routes/      # health / cache / s3 / dynamo
│           └── services/    # redis / aws クライアント
├── localstack/init/         # 起動時の AWS リソース作成スクリプト
└── docs/
    ├── API.md               # バックエンド API 契約
    └── ADD_BACKEND.md       # Go / PHP への差し替え手順
```

---

## バックエンドを Go / PHP に差し替える

[docs/ADD_BACKEND.md](./docs/ADD_BACKEND.md) を参照。
要点は「[docs/API.md](./docs/API.md) の契約を満たす・ポート 3000・サービス名 backend」の 3 つだけ。
`docker-compose.yml` の `backend.build.context` を差し替えれば完了します。

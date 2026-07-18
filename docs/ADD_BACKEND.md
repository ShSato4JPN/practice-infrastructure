# バックエンドの差し替え方法 (Go / PHP など)

このプロジェクトは **バックエンドを簡単に差し替えられる**設計になっている。
ポイントは 3 つ:

1. フロントエンドは実装言語を知らない。相対パス `/api` を叩くだけ。
2. Vite proxy が `/api` を **サービス名 `backend` のポート 3000** に転送する。
3. バックエンドは [docs/API.md](./API.md) の契約を満たせばよい。

つまり「契約を満たす・ポート 3000 で待ち受ける・サービス名 backend」の 3 点を守れば、
Express を Go や PHP に置き換えてもフロント/Redis/LocalStack はそのまま動く。

---

## 手順

### 1. 新しい実装ディレクトリを追加
```
backend/
  express/   ← 既存 (Node)
  go/        ← 追加する例
  php/        ← 追加する例
```
それぞれに `Dockerfile` を置き、`3000` 番で HTTP サーバを起動する。

> 補足: このプロジェクトは API サーバ (`backend`) と SQS ワーカー (`worker`) の
> 2プロセス構成です。別言語へ移す場合は両方を実装します
> (同じイメージで起動コマンドを分けても、別ディレクトリに分けても構いません)。
> ワーカーは jobs-queue を受信し、DynamoDB 更新・S3 保存・SNS/EventBridge 発行を行います。

### 2. docker-compose.yml の build context を切り替え
```yaml
  backend:
    build:
      context: ./backend/go      # ← ここを差し替えるだけ
    ports:
      - "3000:3000"
    environment:
      # 同じ環境変数を読む (言語ごとに読み方は変わる)
      REDIS_URL: "redis://redis:6379"
      AWS_ENDPOINT: "http://localstack:4566"
      ...
```

### 3. 環境変数の対応
どの言語でも下記の環境変数を読んで接続先を決めること (docs/API.md と同じ挙動を実装):

| 変数 | 用途 |
|------|------|
| `PORT` | 待ち受けポート (3000) |
| `REDIS_URL` | Redis 接続先 |
| `AWS_ENDPOINT` | LocalStack エンドポイント |
| `AWS_REGION` / `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | AWS 認証 |
| `S3_BUCKET` / `DYNAMO_TABLE` | 対象リソース名 |

### 4. 起動して契約を検証
```bash
docker compose up --build
curl http://localhost:3000/api/health
```
フロント (http://localhost:5173) が今まで通り動けば差し替え成功。

---

## 複数バックエンドを共存させたい場合

`docker compose` のプロファイルを使うと、Express と Go を切り替えて起動できる。

```yaml
  backend:
    profiles: ["node"]
    build: { context: ./backend/express }
    ...
  backend-go:
    profiles: ["go"]
    build: { context: ./backend/go }
    # 同じ役割なので、使うときだけ container_name を backend に寄せる等で調整
```
```bash
docker compose --profile node up   # Express で起動
docker compose --profile go up     # Go で起動
```

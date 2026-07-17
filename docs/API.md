# API 契約 (Backend Contract)

バックエンド実装 (Express / Go / PHP …) は **すべてこの契約を満たす**こと。
フロントエンドは相対パス `/api` を叩き、Vite proxy 経由でバックエンドに転送される。
この契約さえ守れば、実装言語を差し替えてもフロントエンドは無変更で動く。

- ベースパス: `/api`
- リクエスト/レスポンス: JSON (`Content-Type: application/json`)
- ポート: `3000`（コンテナ名 `backend`）

---

## ヘルスチェック

### `GET /api/health`
```json
{ "status": "ok", "backend": "express", "redis": "connected", "timestamp": "..." }
```

---

## キャッシュ (Redis)

### `GET /api/cache/:key`
初回は重い処理を実行して結果を Redis に保存 (MISS)、TTL 内の再取得は Redis から返す (HIT)。
```json
{ "source": "cache|origin", "hit": true, "key": "sample",
  "value": "...", "elapsedMs": 3, "ttlSeconds": 28 }
```

### `DELETE /api/cache/:key`
```json
{ "key": "sample", "removed": true }
```

---

## S3 (LocalStack)

### `GET /api/s3/objects`
```json
{ "bucket": "practice-bucket", "count": 1,
  "objects": [{ "key": "hello.txt", "size": 12, "lastModified": "..." }] }
```

### `POST /api/s3/objects`  body: `{ "key": string, "content": string }`
```json
{ "bucket": "practice-bucket", "key": "hello.txt", "saved": true }
```

### `GET /api/s3/objects/:key`
```json
{ "bucket": "practice-bucket", "key": "hello.txt", "content": "..." }
```

### `DELETE /api/s3/objects/:key`
```json
{ "bucket": "practice-bucket", "key": "hello.txt", "deleted": true }
```

---

## DynamoDB (LocalStack)

### `GET /api/dynamo/items`
```json
{ "table": "practice-items", "count": 1,
  "items": [{ "id": "uuid", "name": "item-1", "createdAt": "..." }] }
```

### `POST /api/dynamo/items`  body: `{ "name": string }`
```json
{ "table": "practice-items", "item": { "id": "uuid", "name": "item-1", "createdAt": "..." } }
```

### `GET /api/dynamo/items/:id`
```json
{ "table": "practice-items", "item": { "id": "uuid", "name": "item-1" } }
```

### `DELETE /api/dynamo/items/:id`
```json
{ "table": "practice-items", "id": "uuid", "deleted": true }
```

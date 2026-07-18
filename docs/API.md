# API 契約 (Backend Contract)

バックエンド実装 (Express / Go / PHP …) は **すべてこの契約を満たす**こと。
フロントエンドは相対パス `/api` を叩き、Vite proxy 経由でバックエンドに転送される。

- ベースパス: `/api` / JSON / ポート `3000`(サービス名 `backend`)
- 認証: `Authorization: Bearer <accessToken>`(Cognito のアクセストークン)

凡例: 🔓 認証不要 / 🔒 要認証 / 👑 admin のみ

---

## ヘルスチェック

### 🔓 `GET /api/health`
```json
{ "status": "ok", "backend": "express", "redis": "connected", "timestamp": "..." }
```

---

## 認証 (Cognito)

### 🔓 `POST /api/auth/signup`  `{ username, password, email }`
`username === admin` のユーザーだけ role=admin。パスワードは8文字以上。
```json
{ "username": "admin", "role": "admin", "email": "admin@example.com" }
```

### 🔓 `POST /api/auth/login`  `{ username, password }`
```json
{ "accessToken": "...", "idToken": "...", "expiresIn": 3600, "tokenType": "Bearer" }
```

### 🔒 `GET /api/auth/me`
```json
{ "username": "admin", "email": "admin@example.com", "role": "admin" }
```

---

## ジョブ (SQS ワーカー)

### 🔒 `POST /api/jobs`  `{ type, payload }`
`type`: `uppercase` | `reverse` | `wordcount`。受理は 202、処理は非同期。
```json
{ "id": "uuid", "owner": "admin", "type": "uppercase",
  "payload": "hello", "status": "queued", "createdAt": "...", "updatedAt": "..." }
```

### 🔒 `GET /api/jobs`  (admin は全件、一般は自分のみ)
```json
{ "count": 1, "jobs": [ { "id": "...", "status": "done", "result": "HELLO", "resultS3Key": "jobs/uuid.json" } ] }
```

### 🔒 `GET /api/jobs/:id`
所有者または admin のみ。ジョブ1件を返す。

---

## 設定 / 機密

### 🔒 `GET /api/config`  (SSM Parameter Store)
```json
{ "prefix": "/practice/app",
  "parameters": { "/practice/app/greeting": "...", "/practice/app/feature-flags": "{...}" } }
```

### 👑 `GET /api/secret`  (Secrets Manager)
```json
{ "name": "practice/app/api-key", "value": "super-secret-api-key-ABC123" }
```

---

## 監視 / 通知

### 🔒 `GET /api/aws/identity`  (STS)
```json
{ "account": "000000000000", "arn": "...", "userId": "..." }
```

### 🔒 `GET /api/notifications`  (SNS → SQS を drain)
```json
{ "source": "sns->sqs", "count": 1, "items": [ { "jobId": "...", "status": "done", "result": "HELLO" } ] }
```

### 🔒 `GET /api/events`  (EventBridge → SQS を drain)
```json
{ "source": "eventbridge->sqs", "count": 1, "items": [ { "detail-type": "JobCompleted", "detail": {...} } ] }
```

### 👑 `GET /api/logs`  (CloudWatch Logs)
```json
{ "logGroup": "/practice/app", "count": 3, "events": [ { "timestamp": "...", "message": "job done ..." } ] }
```

---

## サーバーレス (Lambda / API Gateway)

### 🔒 `POST /api/lambda/echo`  `{ message }`  — Lambda を直接 Invoke
### 🔒 `GET /api/lambda/apigw`  — API Gateway 経由で Lambda を呼ぶ

どちらも `{ response | body, ... }` を返す。失敗時は 502 + hint(コア機能には影響しない)。

---

## 基本デモ (認証不要)

- `GET /api/cache/:key?store=redis|memcached` / `DELETE /api/cache/:key?store=redis|memcached`
  … Redis / Memcached を切り替えてキャッシュ検証 (実装は共通)。
  レスポンス例: `{ "store": "redis", "source": "cache", "hit": true, "value": "...", "elapsedMs": 2, "ttlSeconds": 30 }`
- `GET /api/s3/objects` / `POST /api/s3/objects` / `GET|DELETE /api/s3/objects/:key`  … S3
- `GET /api/dynamo/items` ほか  … DynamoDB CRUD

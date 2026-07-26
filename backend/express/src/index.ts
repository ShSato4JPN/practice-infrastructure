// エントリポイント (API サーバ)。ルーティングをまとめて起動する。
// ジョブの実処理は worker.ts (別プロセス) が担当する。
import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { connectRedis } from "./services/redis.js";
import { healthRouter } from "./routes/health.js";
import { cacheRouter } from "./routes/cache.js";
import { s3Router } from "./routes/s3.js";
import { dynamoRouter } from "./routes/dynamo.js";
import { authRouter } from "./routes/auth.js";
import { jobsRouter } from "./routes/jobs.js";
import { configRouter } from "./routes/config.js";
import { opsRouter } from "./routes/ops.js";
import { serverlessRouter } from "./routes/serverless.js";

// 安全網: 1リクエストの未処理エラーでサーバー全体を落とさない。
// Express4 は async ハンドラの reject を自動捕捉しないため、権限不足(AccessDenied)
// などが未処理 rejection となり、Node20 だとプロセスが exit してしまう。
process.on("unhandledRejection", (reason) => {
  console.error("[backend] unhandledRejection (継続):", reason);
});

const app = express();
app.use(cors());
app.use(express.json());

// --- 基本デモ ---
app.use("/api/health", healthRouter);
app.use("/api/cache", cacheRouter);
app.use("/api/s3", s3Router);
app.use("/api/dynamo", dynamoRouter);

// --- 認証付きシステム ---
app.use("/api/auth", authRouter); // ローカル認証: signup / login / me
app.use("/api/jobs", jobsRouter); // SQS ジョブ投入・参照
app.use("/api", configRouter); //     SSM / Secrets Manager
app.use("/api", opsRouter); //        STS / CloudWatch / 通知(SNS) / イベント(EventBridge)
app.use("/api", serverlessRouter); // Lambda / API Gateway

// 未定義ルート
app.use((_req, res) => res.status(404).json({ error: "not found" }));

async function main() {
  // Redis は「あれば使う」。未起動でも API 自体は落とさずに起動させる。
  // (health ルートは Redis 断でも disconnected を返す作りになっている)
  connectRedis().catch((err) => {
    console.warn("[backend] redis に接続できません (継続します):", err?.message ?? err);
  });

  app.listen(config.port, () => {
    console.log(`[backend] express listening on :${config.port}`);
  });
}

main().catch((err) => {
  console.error("[backend] fatal:", err);
  process.exit(1);
});

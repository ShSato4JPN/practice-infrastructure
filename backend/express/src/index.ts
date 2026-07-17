// エントリポイント。ルーティングをまとめてサーバを起動する。
import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { connectRedis } from "./services/redis.js";
import { healthRouter } from "./routes/health.js";
import { cacheRouter } from "./routes/cache.js";
import { s3Router } from "./routes/s3.js";
import { dynamoRouter } from "./routes/dynamo.js";

const app = express();
app.use(cors());
app.use(express.json());

// API 契約 (docs/API.md) に対応するルーティング
app.use("/api/health", healthRouter);
app.use("/api/cache", cacheRouter);
app.use("/api/s3", s3Router);
app.use("/api/dynamo", dynamoRouter);

// 未定義ルート
app.use((_req, res) => res.status(404).json({ error: "not found" }));

async function main() {
  await connectRedis();
  app.listen(config.port, () => {
    console.log(`[backend] express listening on :${config.port}`);
  });
}

main().catch((err) => {
  console.error("[backend] fatal:", err);
  process.exit(1);
});

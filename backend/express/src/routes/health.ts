// ヘルスチェック。Redis 接続状態も返す。
import { Router } from "express";
import { redis } from "../services/redis.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  let redisOk = false;
  try {
    const pong = await redis.ping();
    redisOk = pong === "PONG";
  } catch {
    redisOk = false;
  }

  res.json({
    status: "ok",
    backend: "express",
    redis: redisOk ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

// ヘルスチェック。Redis / Memcached の接続状態も返す。
import { Router } from "express";
import { redis } from "../services/redis.js";
import { memcached } from "../services/memcached.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  let redisOk = false;
  try {
    redisOk = (await redis.ping()) === "PONG";
  } catch {
    redisOk = false;
  }

  let memcachedOk = false;
  try {
    // ダミーキーの get が例外なく返れば接続OKとみなす
    await memcached.get("__healthcheck__");
    memcachedOk = true;
  } catch {
    memcachedOk = false;
  }

  res.json({
    status: "ok",
    backend: "express",
    redis: redisOk ? "connected" : "disconnected",
    memcached: memcachedOk ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

// Redis クライアントの初期化と接続管理。
import { createClient } from "redis";
import { config } from "../config.js";

export const redis = createClient({ url: config.redisUrl });

redis.on("error", (err) => console.error("[redis] error:", err));
redis.on("connect", () => console.log("[redis] connected:", config.redisUrl));

export async function connectRedis(): Promise<void> {
  if (!redis.isOpen) {
    await redis.connect();
  }
}

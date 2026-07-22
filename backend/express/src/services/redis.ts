// Redis クライアントの初期化と接続管理。
import { createClient } from "redis";
import { config } from "../config.js";

export const redis = createClient({
  url: config.redisUrl,
  // 未接続時にコマンドをキューせず即エラーにする。
  // これが無いと redis 断のとき health の redis.ping() がハングし、
  // ALB ヘルスチェックがタイムアウトする (クラウドで redis 未起動でも耐えるため)。
  disableOfflineQueue: true,
  socket: {
    // 再接続を指数バックオフに (redis 不在時のエラーログ洪水を抑える)
    reconnectStrategy: (retries) => Math.min(retries * 200, 5000),
  },
});

// error は多発しうるので警告レベルで軽く出す (スタックトレースは出さない)
redis.on("error", (err) => console.warn("[redis] error:", err?.message ?? err));
redis.on("connect", () => console.log("[redis] connected:", config.redisUrl));

export async function connectRedis(): Promise<void> {
  if (!redis.isOpen) {
    await redis.connect();
  }
}

// Redis クライアントの初期化と接続管理。
import { createClient } from "redis";
import { config } from "../config.js";

function buildRedis(url: string) {
  return createClient({
    url,
    // 未接続時にコマンドをキューせず即エラーにする。
    // これが無いと redis 断のとき health の redis.ping() がハングし、
    // ALB ヘルスチェックがタイムアウトする (クラウドで redis 未起動でも耐えるため)。
    disableOfflineQueue: true,
    socket: {
      // 再接続を指数バックオフに (redis 不在時のエラーログ洪水を抑える)
      reconnectStrategy: (retries) => Math.min(retries * 200, 5000),
    },
  });
}

// REDIS_URL が不正 (例: エンドポイント未解決の "redis://:") だと createClient が
// 例外を投げ、アプリ全体が起動時にクラッシュする。フォールバックして起動は継続する。
function makeRedis() {
  try {
    return buildRedis(config.redisUrl);
  } catch (err) {
    console.warn(
      `[redis] REDIS_URL が不正です ("${config.redisUrl}"): ` +
        `${(err as Error).message} → redis 無効で起動を継続`,
    );
    return buildRedis("redis://127.0.0.1:6379");
  }
}

export const redis = makeRedis();

// error は多発しうるので警告レベルで軽く出す (スタックトレースは出さない)
redis.on("error", (err) => console.warn("[redis] error:", err?.message ?? err));
redis.on("connect", () => console.log("[redis] connected:", config.redisUrl));

export async function connectRedis(): Promise<void> {
  if (!redis.isOpen) {
    await redis.connect();
  }
}

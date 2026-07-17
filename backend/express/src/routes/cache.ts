// キャッシュ検証用エンドポイント。
//   - Redis を使ったキャッシュ hit/miss の挙動を体験する
//   - あえて "重い処理" (sleep) を挟み、キャッシュの効果を応答時間で実感できる
import { Router } from "express";
import { redis } from "../services/redis.js";

export const cacheRouter = Router();

const TTL_SECONDS = 30;

// 重い計算を模したダミー処理 (1.5秒かかる想定)
async function expensiveComputation(key: string): Promise<string> {
  await new Promise((r) => setTimeout(r, 1500));
  return `computed-value-for(${key})@${new Date().toISOString()}`;
}

// GET /api/cache/:key
//   1回目 -> MISS (重い処理を実行して結果を Redis に TTL付きで保存)
//   2回目以降 (TTL内) -> HIT (Redis から即座に返す)
cacheRouter.get("/:key", async (req, res) => {
  const key = req.params.key;
  const redisKey = `cache:${key}`;
  const start = Date.now();

  try {
    const cached = await redis.get(redisKey);
    if (cached !== null) {
      return res.json({
        source: "cache",
        hit: true,
        key,
        value: cached,
        elapsedMs: Date.now() - start,
        ttlSeconds: await redis.ttl(redisKey),
      });
    }

    const value = await expensiveComputation(key);
    await redis.set(redisKey, value, { EX: TTL_SECONDS });

    return res.json({
      source: "origin",
      hit: false,
      key,
      value,
      elapsedMs: Date.now() - start,
      ttlSeconds: TTL_SECONDS,
    });
  } catch (err) {
    console.error("[cache] error:", err);
    return res.status(500).json({ error: "cache operation failed" });
  }
});

// DELETE /api/cache/:key -> キャッシュを手動で無効化して MISS を再現できる
cacheRouter.delete("/:key", async (req, res) => {
  const removed = await redis.del(`cache:${req.params.key}`);
  res.json({ key: req.params.key, removed: removed > 0 });
});

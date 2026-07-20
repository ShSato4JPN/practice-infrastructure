// キャッシュ検証用エンドポイント。
//   - Redis / Memcached を切り替えて Cache-Aside の hit/miss を体験する
//   - あえて "重い処理" (sleep) を挟み、キャッシュの効果を応答時間で実感できる
//   - ?store=redis|memcached でキャッシュストアを切り替え (実装は共通)
import { Router } from "express";
import { getStore } from "../services/cache.js";

export const cacheRouter = Router();

const TTL_SECONDS = 30;

// 重い計算を模したダミー処理 (1.5秒かかる想定)
async function expensiveComputation(key: string): Promise<string> {
  await new Promise((r) => setTimeout(r, 1500));
  return `computed-value-for(${key})@${new Date().toISOString()}`;
}

// GET /api/cache/:key?store=redis|memcached
//   1回目 -> MISS (重い処理を実行して結果をキャッシュに TTL付きで保存)
//   2回目以降 (TTL内) -> HIT (キャッシュから即座に返す)
cacheRouter.get("/:key", async (req, res) => {
  const store = getStore(req.query.store as string | undefined);
  const key = req.params.key;
  // ストアごとに名前空間を分け、Redis と Memcached を独立して比較できるようにする
  const cacheKey = `cache:${store.name}:${key}`;
  const start = Date.now();

  try {
    const cached = await store.get(cacheKey);
    if (cached !== null) {
      return res.json({
        store: store.name,
        source: "cache",
        hit: true,
        key,
        value: cached,
        elapsedMs: Date.now() - start,
        ttlSeconds: TTL_SECONDS,
      });
    }

    const value = await expensiveComputation(key);
    await store.set(cacheKey, value, TTL_SECONDS);

    return res.json({
      store: store.name,
      source: "origin",
      hit: false,
      key,
      value,
      elapsedMs: Date.now() - start,
      ttlSeconds: TTL_SECONDS,
    });
  } catch (err) {
    console.error(`[cache:${store.name}] error:`, err);
    return res
      .status(500)
      .json({ error: `cache operation failed (${store.name})` });
  }
});

// DELETE /api/cache/:key?store=redis|memcached -> キャッシュを手動で無効化
cacheRouter.delete("/:key", async (req, res) => {
  const store = getStore(req.query.store as string | undefined);
  const removed = await store.del(`cache:${store.name}:${req.params.key}`);
  res.json({ store: store.name, key: req.params.key, removed });
});

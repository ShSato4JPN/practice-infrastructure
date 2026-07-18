// キャッシュストアの抽象化。
// Redis と Memcached を「同じインターフェース」で扱えるようにし、
// アプリのキャッシュ処理 (Cache-Aside) をストア非依存にする。
// これにより「実装は同じで、裏側のキャッシュだけ差し替える」体験ができる。
import { redis } from "./redis.js";
import { memcached } from "./memcached.js";

export type StoreName = "redis" | "memcached";

export interface CacheStore {
  name: StoreName;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<boolean>;
}

// --- Redis 実装 ---
const redisStore: CacheStore = {
  name: "redis",
  async get(key) {
    return await redis.get(key);
  },
  async set(key, value, ttlSeconds) {
    await redis.set(key, value, { EX: ttlSeconds });
  },
  async del(key) {
    return (await redis.del(key)) > 0;
  },
};

// --- Memcached 実装 (memjs) ---
const memcachedStore: CacheStore = {
  name: "memcached",
  async get(key) {
    const { value } = await memcached.get(key);
    return value ? value.toString() : null;
  },
  async set(key, value, ttlSeconds) {
    // memcached の expires は秒 (0 で無期限)
    await memcached.set(key, value, { expires: ttlSeconds });
  },
  async del(key) {
    return await memcached.delete(key);
  },
};

const stores: Record<StoreName, CacheStore> = {
  redis: redisStore,
  memcached: memcachedStore,
};

// クエリ等から受け取った文字列を安全にストアへ解決する (既定は redis)。
export function getStore(name?: string): CacheStore {
  return name === "memcached" ? stores.memcached : stores.redis;
}

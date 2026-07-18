// Memcached クライアント (memjs)。
// Memcached は OSS で、AWS の ElastiCache(Memcached) と同じソフトウェア。
// ローカルではコンテナを立てるだけで無料で使える。
import memjs from "memjs";
import { config } from "../config.js";

// "host:port[,host:port...]" を受け取る
export const memcached = memjs.Client.create(config.memcachedServers, {
  // 接続失敗時に長時間ブロックしないよう短めのタイムアウト
  timeout: 1,
  retries: 1,
});

console.log("[memcached] servers:", config.memcachedServers);

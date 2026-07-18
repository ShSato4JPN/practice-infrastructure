"use client";
// 基本デモ: Redis / Memcached キャッシュと S3 オブジェクト操作。
import { useEffect, useState } from "react";
import { api, type CacheResponse, type S3Object, type StoreName } from "../lib/client";

export function DemoPanel() {
  return (
    <>
      <CacheCard />
      <S3Card />
    </>
  );
}

function CacheCard() {
  const [key, setKey] = useState("sample");
  const [store, setStore] = useState<StoreName>("redis");
  const [result, setResult] = useState<CacheResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchCache = async () => {
    setLoading(true);
    try {
      setResult(await api.getCache(key, store));
    } finally {
      setLoading(false);
    }
  };
  const clear = async () => {
    await api.clearCache(key, store);
    setResult(null);
  };

  return (
    <section className="card">
      <h2>⚡ キャッシュ (Redis / Memcached)</h2>
      <p className="hint">
        同じ Cache-Aside 実装で裏側のストアだけ切り替えられます。
        1回目は MISS (約1.5秒)、2回目以降は HIT (即時)。TTL 30 秒。
      </p>
      <div className="row">
        <select value={store} onChange={(e) => setStore(e.target.value as StoreName)}>
          <option value="redis">Redis</option>
          <option value="memcached">Memcached</option>
        </select>
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="cache key" />
        <button onClick={fetchCache} disabled={loading}>{loading ? "取得中..." : "取得"}</button>
        <button className="secondary" onClick={clear}>削除</button>
      </div>
      {result && (
        <div className={`result ${result.hit ? "hit" : "miss"}`}>
          <span className="badge">{result.hit ? "CACHE HIT" : "MISS (origin)"}</span>
          <span className="store-tag">{result.store}</span>
          <ul className="kv">
            <li>value: <code>{result.value}</code></li>
            <li>elapsed: <b>{result.elapsedMs} ms</b></li>
            <li>ttl: {result.ttlSeconds}s</li>
          </ul>
        </div>
      )}
    </section>
  );
}

function S3Card() {
  const [objects, setObjects] = useState<S3Object[]>([]);
  const [key, setKey] = useState("hello.txt");
  const [content, setContent] = useState("Hello LocalStack!");

  const refresh = async () => setObjects((await api.listObjects()).objects);
  useEffect(() => {
    refresh().catch(() => {});
  }, []);

  const upload = async () => {
    await api.putObject(key, content);
    await refresh();
  };
  const remove = async (k: string) => {
    await api.deleteObject(k);
    await refresh();
  };

  return (
    <section className="card">
      <h2>🪣 S3 (LocalStack)</h2>
      <p className="hint">ワーカーのジョブ結果も <code>jobs/</code> 配下に保存されます。</p>
      <div className="row">
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="object key" />
        <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="content" />
        <button onClick={upload}>アップロード</button>
      </div>
      <ul className="list">
        {objects.length === 0 && <li className="empty">オブジェクトなし</li>}
        {objects.map((o) => (
          <li key={o.key}>
            <span>📄 {o.key} ({o.size}B)</span>
            <button className="secondary small" onClick={() => remove(o.key)}>削除</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

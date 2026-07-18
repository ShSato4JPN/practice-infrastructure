"use client";

import { useEffect, useState } from "react";
import {
  api,
  type CacheResponse,
  type HealthResponse,
  type S3Object,
  type DynamoItem,
} from "./lib/client";

export default function Page() {
  return (
    <div className="container">
      <header>
        <h1>🧪 Practice Infrastructure</h1>
        <p className="subtitle">
          Docker / Redis キャッシュ / LocalStack (S3・DynamoDB) の動作検証ダッシュボード
        </p>
      </header>
      <HealthCard />
      <CacheCard />
      <S3Card />
      <DynamoCard />
    </div>
  );
}

/* ---------------- Health ---------------- */
function HealthCard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string>();

  const check = async () => {
    setError(undefined);
    try {
      setHealth(await api.health());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    check();
  }, []);

  return (
    <section className="card">
      <h2>ヘルスチェック</h2>
      <button onClick={check}>再チェック</button>
      {error && <p className="error">接続エラー: {error}</p>}
      {health && (
        <ul className="kv">
          <li>backend: <b>{health.backend}</b></li>
          <li>redis: <span className={health.redis === "connected" ? "ok" : "ng"}>{health.redis}</span></li>
          <li>time: {new Date(health.timestamp).toLocaleTimeString()}</li>
        </ul>
      )}
    </section>
  );
}

/* ---------------- Cache (Redis) ---------------- */
function CacheCard() {
  const [key, setKey] = useState("sample");
  const [result, setResult] = useState<CacheResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchCache = async () => {
    setLoading(true);
    try {
      setResult(await api.getCache(key));
    } finally {
      setLoading(false);
    }
  };
  const clear = async () => {
    await api.clearCache(key);
    setResult(null);
  };

  return (
    <section className="card">
      <h2>Redis キャッシュ検証</h2>
      <p className="hint">
        1回目は重い処理を実行 (MISS / 約1.5秒)、2回目以降は Redis から即返却 (HIT)。
        TTL は 30 秒。
      </p>
      <div className="row">
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="cache key" />
        <button onClick={fetchCache} disabled={loading}>
          {loading ? "取得中..." : "取得"}
        </button>
        <button className="secondary" onClick={clear}>キャッシュ削除</button>
      </div>
      {result && (
        <div className={`result ${result.hit ? "hit" : "miss"}`}>
          <span className="badge">{result.hit ? "CACHE HIT" : "MISS (origin)"}</span>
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

/* ---------------- S3 (LocalStack) ---------------- */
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
      <h2>S3 (LocalStack)</h2>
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

/* ---------------- DynamoDB (LocalStack) ---------------- */
function DynamoCard() {
  const [items, setItems] = useState<DynamoItem[]>([]);
  const [name, setName] = useState("item-1");

  const refresh = async () => setItems((await api.listItems()).items);
  useEffect(() => {
    refresh().catch(() => {});
  }, []);

  const add = async () => {
    await api.putItem(name);
    await refresh();
  };
  const remove = async (id: string) => {
    await api.deleteItem(id);
    await refresh();
  };

  return (
    <section className="card">
      <h2>DynamoDB (LocalStack)</h2>
      <div className="row">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="item name" />
        <button onClick={add}>追加</button>
      </div>
      <ul className="list">
        {items.length === 0 && <li className="empty">アイテムなし</li>}
        {items.map((it) => (
          <li key={it.id}>
            <span>🗂️ {it.name} <small>({it.id.slice(0, 8)})</small></span>
            <button className="secondary small" onClick={() => remove(it.id)}>削除</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

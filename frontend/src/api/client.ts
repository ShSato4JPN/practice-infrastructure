// バックエンド API 呼び出しの薄いラッパー。
// すべて相対パス /api を叩く -> Vite proxy がバックエンドへ転送する。
// バックエンド実装 (Express/Go/PHP) を差し替えてもこのファイルは不変。

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>("/health"),

  // キャッシュ
  getCache: (key: string) => request<CacheResponse>(`/cache/${key}`),
  clearCache: (key: string) =>
    request<{ key: string; removed: boolean }>(`/cache/${key}`, { method: "DELETE" }),

  // S3
  listObjects: () => request<S3ListResponse>("/s3/objects"),
  putObject: (key: string, content: string) =>
    request("/s3/objects", { method: "POST", body: JSON.stringify({ key, content }) }),
  deleteObject: (key: string) =>
    request(`/s3/objects/${key}`, { method: "DELETE" }),

  // DynamoDB
  listItems: () => request<DynamoListResponse>("/dynamo/items"),
  putItem: (name: string) =>
    request("/dynamo/items", { method: "POST", body: JSON.stringify({ name }) }),
  deleteItem: (id: string) =>
    request(`/dynamo/items/${id}`, { method: "DELETE" }),
};

// --- レスポンス型 ---
export interface HealthResponse {
  status: string;
  backend: string;
  redis: string;
  timestamp: string;
}
export interface CacheResponse {
  source: string;
  hit: boolean;
  key: string;
  value: string;
  elapsedMs: number;
  ttlSeconds: number;
}
export interface S3Object {
  key: string;
  size: number;
  lastModified: string;
}
export interface S3ListResponse {
  bucket: string;
  count: number;
  objects: S3Object[];
}
export interface DynamoItem {
  id: string;
  name: string;
  createdAt: string;
  [k: string]: unknown;
}
export interface DynamoListResponse {
  table: string;
  count: number;
  items: DynamoItem[];
}

// バックエンド API 呼び出しの薄いラッパー。
// ブラウザは同一オリジンの /api を叩き、Route Handler (BFF) が Express へ転送する。
// アクセストークンは localStorage に保持し、Authorization ヘッダに付与する。

const TOKEN_KEY = "accessToken";

export const auth = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = auth.get();
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // --- 基本デモ ---
  health: () => request<HealthResponse>("/health"),
  getCache: (key: string, store: StoreName = "redis") =>
    request<CacheResponse>(`/cache/${key}?store=${store}`),
  clearCache: (key: string, store: StoreName = "redis") =>
    request<{ store: string; key: string; removed: boolean }>(`/cache/${key}?store=${store}`, {
      method: "DELETE",
    }),
  listObjects: () => request<S3ListResponse>("/s3/objects"),
  putObject: (key: string, content: string) =>
    request("/s3/objects", { method: "POST", body: JSON.stringify({ key, content }) }),
  deleteObject: (key: string) => request(`/s3/objects/${key}`, { method: "DELETE" }),

  // --- 認証 (Cognito) ---
  signup: (username: string, password: string, email: string) =>
    request<Me>("/auth/signup", { method: "POST", body: JSON.stringify({ username, password, email }) }),
  login: (username: string, password: string) =>
    request<LoginResponse>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  me: () => request<Me>("/auth/me"),

  // --- ジョブ (SQS ワーカー) ---
  createJob: (type: string, payload: string) =>
    request<Job>("/jobs", { method: "POST", body: JSON.stringify({ type, payload }) }),
  listJobs: () => request<JobListResponse>("/jobs"),

  // --- 設定 / 機密 ---
  getConfig: () => request<ConfigResponse>("/config"),
  getSecret: () => request<{ name: string; value: string }>("/secret"),

  // --- 監視 / 通知 ---
  getIdentity: () => request<IdentityResponse>("/aws/identity"),
  getLogs: () => request<LogsResponse>("/logs"),
  getNotifications: () => request<QueueDrainResponse>("/notifications"),
  getEvents: () => request<QueueDrainResponse>("/events"),

  // --- サーバーレス ---
  lambdaEcho: (message: string) =>
    request<unknown>("/lambda/echo", { method: "POST", body: JSON.stringify({ message }) }),
  lambdaViaApigw: () => request<unknown>("/lambda/apigw"),
};

// --- 型 ---
export type StoreName = "redis" | "memcached";
export interface HealthResponse { status: string; backend: string; redis: string; memcached: string; timestamp: string; }
export interface CacheResponse { store: StoreName; source: string; hit: boolean; key: string; value: string; elapsedMs: number; ttlSeconds: number; }
export interface S3Object { key: string; size: number; lastModified: string; }
export interface S3ListResponse { bucket: string; count: number; objects: S3Object[]; }
export interface Me { username: string; email?: string; role: "admin" | "user"; }
export interface LoginResponse { accessToken: string; idToken?: string; expiresIn?: number; tokenType?: string; }
export interface Job {
  id: string; owner: string; type: string; payload: string;
  status: "queued" | "processing" | "done" | "failed";
  result?: string; resultS3Key?: string; error?: string;
  createdAt: string; updatedAt: string;
}
export interface JobListResponse { count: number; jobs: Job[]; }
export interface ConfigResponse { prefix: string; parameters: Record<string, string>; }
export interface IdentityResponse { account: string; arn: string; userId: string; }
export interface LogsResponse { logGroup: string; count: number; events: { timestamp: string | null; message: string }[]; }
export interface QueueDrainResponse { source: string; count: number; items: unknown[]; }

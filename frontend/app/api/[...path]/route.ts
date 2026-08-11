// Next.js の Route Handler を BFF (Backend For Frontend) として使う。
// ブラウザは同一オリジンの /api/* を叩き、このハンドラが Express へ転送する。
// これにより:
//   - ブラウザは常に相対パス /api を叩けばよい (CORS 不要)
//   - バックエンドの接続先 (URL) はサーバ側だけが知る
//   - 実装 (Express / Go / PHP) を差し替えてもフロントは影響を受けない
//
// 転送先は BACKEND_URL で切り替え可能:
//   - Docker:  http://backend:3000  (compose のサービス名)
//   - ローカル: http://localhost:3000

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:3000";

// AWS 上では ALB が「合言葉ヘッダを持つリクエストだけ」を通す設定になっている。
// (Lambda の送信元IPは動的で許可リストに載せられないため、IPの代わりの本人確認)
// ローカル (compose) では未設定 = ヘッダを付けない。backend 側は素通しなので問題ない。
const BACKEND_SECRET = process.env.BACKEND_SECRET ?? "";

// Express へリクエストをそのまま中継する共通処理。
async function proxy(req: Request, path: string[]): Promise<Response> {
  const search = new URL(req.url).search;
  const target = `${BACKEND_URL}/api/${path.join("/")}${search}`;

  console.log("URL");
  console.log(BACKEND_URL);

  // GET/HEAD 以外はボディを転送する。
  const hasBody = req.method !== "GET" && req.method !== "HEAD";

  // 認証トークン (Authorization) も転送する。
  const headers: Record<string, string> = {
    "Content-Type": req.headers.get("content-type") ?? "application/json",
  };
  const authz = req.headers.get("authorization");
  if (authz) headers["Authorization"] = authz;

  // ALB の通過に必要な合言葉 (ブラウザには渡らず、サーバ側でだけ付与される)
  if (BACKEND_SECRET) headers["X-Backend-Secret"] = BACKEND_SECRET;

  const init: RequestInit = {
    method: req.method,
    headers,
    body: hasBody ? await req.text() : undefined,
  };

  try {
    const res = await fetch(target, init);
    const body = await res.text();
    return new Response(body, {
      status: res.status,
      headers: {
        "Content-Type": res.headers.get("content-type") ?? "application/json",
      },
    });
  } catch {
    return Response.json(
      { error: `backend unreachable: ${target}` },
      { status: 502 },
    );
  }
}

type Context = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, ctx: Context) {
  console.log(req);
  return proxy(req, (await ctx.params).path);
}
export async function POST(req: Request, ctx: Context) {
  return proxy(req, (await ctx.params).path);
}
export async function PUT(req: Request, ctx: Context) {
  return proxy(req, (await ctx.params).path);
}
export async function PATCH(req: Request, ctx: Context) {
  return proxy(req, (await ctx.params).path);
}
export async function DELETE(req: Request, ctx: Context) {
  return proxy(req, (await ctx.params).path);
}

// 中継結果は常に最新を返す (キャッシュ無効)。
export const dynamic = "force-dynamic";

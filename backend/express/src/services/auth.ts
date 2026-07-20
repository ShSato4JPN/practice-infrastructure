// ローカル自前認証ヘルパー (Cognito の代替)。
//   - LocalStack Community では Cognito (Pro 機能) が使えないため、外部依存なしで実装。
//   - パスワードは Node 標準の scrypt でハッシュ化して DynamoDB に保存する。
//   - トークンは JWT 風 (HMAC-SHA256 署名) を自前で発行・検証する。
//
// 追加の npm 依存を増やさないよう、すべて Node 標準の crypto だけで完結させている。
import crypto from "node:crypto";
import { config } from "../config.js";

const SECRET = config.authSecret;

// --- パスワードハッシュ (scrypt) ------------------------------------------
// 保存形式: "<salt(hex)>:<hash(hex)>"
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  // 長さが違うと timingSafeEqual が例外を投げるため先にチェック
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// --- トークン (JWT 風 / HMAC-SHA256) ---------------------------------------
interface TokenPayload {
  username: string;
  email?: string;
  exp: number; // UNIX 秒
}

function sign(data: string): string {
  return crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
}

export interface IssuedToken {
  accessToken: string;
  expiresIn: number;
  tokenType: "Bearer";
}

export function issueToken(
  username: string,
  email: string | undefined,
  expiresInSec = 3600,
): IssuedToken {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + expiresInSec;
  const payload = Buffer.from(JSON.stringify({ username, email, exp })).toString("base64url");
  const signature = sign(`${header}.${payload}`);
  return {
    accessToken: `${header}.${payload}.${signature}`,
    expiresIn: expiresInSec,
    tokenType: "Bearer",
  };
}

// トークンを検証し username / email を返す。無効・期限切れなら例外。
export function verifyToken(token: string): { username: string; email?: string } {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed token");
  const [header, payload, signature] = parts;

  const expected = sign(`${header}.${payload}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error("invalid signature");
  }

  const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as TokenPayload;
  if (typeof data.exp !== "number" || data.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("token expired");
  }
  return { username: data.username, email: data.email };
}

// 認証エンドポイント (ローカル自前認証)。サインアップ / ログイン / 自分の情報。
import { Router } from "express";
import { createUser, getUser } from "../services/users.js";
import { hashPassword, verifyPassword, issueToken } from "../services/auth.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = Router();

// POST /api/auth/signup  { username, password, email }
authRouter.post("/signup", async (req, res) => {
  const { username, password, email } = req.body ?? {};
  if (!username || !password || !email) {
    return res.status(400).json({ error: "username, password, email are required" });
  }
  try {
    const existing = await getUser(username);
    if (existing) {
      return res.status(409).json({ error: "username already exists" });
    }
    const user = await createUser(username, hashPassword(password), email);
    res.status(201).json({ username: user.username, role: user.role, email: user.email });
  } catch (err) {
    console.error("[auth] signup error:", err);
    res.status(400).json({ error: `signup failed: ${(err as Error).message}` });
  }
});

// POST /api/auth/login  { username, password } -> トークン
authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body ?? {};
  if (!username || !password) {
    return res.status(400).json({ error: "username and password are required" });
  }
  try {
    const user = await getUser(username);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: "invalid credentials" });
    }
    res.json(issueToken(user.username, user.email));
  } catch (err) {
    console.error("[auth] login error:", err);
    res.status(401).json({ error: "invalid credentials" });
  }
});

// GET /api/auth/me  (要認証) -> 自分の情報
authRouter.get("/me", requireAuth, (req, res) => {
  res.json(req.user);
});

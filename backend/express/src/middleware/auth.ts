// 認証・認可ミドルウェア。
//   requireAuth  : Authorization: Bearer <accessToken> を検証し req.user を設定
//   requireAdmin : requireAuth に加えて role=admin を要求
import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "../services/cognito.js";
import { getRole, type Role } from "../services/users.js";

export interface AuthUser {
  username: string;
  email?: string;
  role: Role;
}

// Express の Request に user を生やす
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: "missing bearer token" });
  }
  try {
    const { username, email } = await verifyToken(token);
    const role = await getRole(username);
    req.user = { username, email, role };
    next();
  } catch {
    return res.status(401).json({ error: "invalid or expired token" });
  }
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  await requireAuth(req, res, () => {
    if (req.user?.role !== "admin") {
      return res.status(403).json({ error: "admin role required" });
    }
    next();
  });
}

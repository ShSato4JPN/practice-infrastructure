// 設定 (SSM Parameter Store) と機密 (Secrets Manager) の取得エンドポイント。
import { Router } from "express";
import { GetParametersByPathCommand } from "@aws-sdk/client-ssm";
import { GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";
import { ssm, secrets } from "../services/aws.js";
import { config } from "../config.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

export const configRouter = Router();

// GET /api/config  (要認証) -> SSM Parameter Store の値をまとめて返す
configRouter.get("/config", requireAuth, async (_req, res) => {
  try {
    const out = await ssm.send(
      new GetParametersByPathCommand({
        Path: config.aws.ssmPrefix,
        Recursive: true,
        WithDecryption: true,
      }),
    );
    const params: Record<string, string> = {};
    for (const p of out.Parameters ?? []) {
      if (p.Name) params[p.Name] = p.Value ?? "";
    }
    res.json({ prefix: config.aws.ssmPrefix, parameters: params });
  } catch (err) {
    console.error("[config] ssm error:", err);
    res.status(500).json({ error: "failed to read parameters" });
  }
});

// GET /api/secret  (admin のみ) -> Secrets Manager の値
//   認可のデモ: 一般ユーザーは 403 になる
configRouter.get("/secret", requireAdmin, async (_req, res) => {
  try {
    const out = await secrets.send(
      new GetSecretValueCommand({ SecretId: config.aws.secretName }),
    );
    res.json({ name: config.aws.secretName, value: out.SecretString });
  } catch (err) {
    console.error("[config] secret error:", err);
    res.status(500).json({ error: "failed to read secret" });
  }
});

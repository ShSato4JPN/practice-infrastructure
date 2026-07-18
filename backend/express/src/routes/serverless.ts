// サーバーレス経路のデモ (Lambda / API Gateway)。
// この2つは LocalStack でも構成が重く不安定になりやすいため、
// 失敗してもコア機能に影響しないよう、エラーは丁寧に返すだけにする。
import { Router } from "express";
import { InvokeCommand } from "@aws-sdk/client-lambda";
import { GetRestApisCommand } from "@aws-sdk/client-api-gateway";
import { lambda, apigateway } from "../services/aws.js";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";

export const serverlessRouter = Router();
serverlessRouter.use(requireAuth);

// POST /api/lambda/echo  { message } -> Lambda を直接 Invoke
serverlessRouter.post("/lambda/echo", async (req, res) => {
  try {
    const out = await lambda.send(
      new InvokeCommand({
        FunctionName: config.aws.lambdaName,
        Payload: Buffer.from(JSON.stringify({ body: req.body ?? {} })),
      }),
    );
    const text = out.Payload ? Buffer.from(out.Payload).toString() : "";
    let payload: unknown = text;
    try {
      payload = JSON.parse(text);
    } catch {
      /* JSON でなければそのまま */
    }
    res.json({ invoked: config.aws.lambdaName, response: payload });
  } catch (err) {
    console.error("[serverless] lambda invoke error:", err);
    res.status(502).json({
      error: "Lambda の呼び出しに失敗しました",
      hint: "Lambda 実行には localstack への docker socket マウントが必要です",
      detail: (err as Error).message,
    });
  }
});

// GET /api/lambda/apigw -> API Gateway 経由で Lambda を呼ぶ
serverlessRouter.get("/lambda/apigw", async (_req, res) => {
  try {
    // REST API の ID を名前から解決
    const apis = await apigateway.send(new GetRestApisCommand({}));
    const api = apis.items?.find((a) => a.name === config.aws.apiGatewayName);
    if (!api?.id) {
      return res.status(404).json({ error: "API Gateway not found" });
    }
    // LocalStack の invoke URL 形式
    const url = `${config.aws.endpoint}/restapis/${api.id}/dev/_user_request_/hello`;
    const resp = await fetch(url);
    const text = await resp.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* noop */
    }
    res.json({ apiId: api.id, url, status: resp.status, body });
  } catch (err) {
    console.error("[serverless] apigw error:", err);
    res.status(502).json({
      error: "API Gateway 経由の呼び出しに失敗しました",
      detail: (err as Error).message,
    });
  }
});

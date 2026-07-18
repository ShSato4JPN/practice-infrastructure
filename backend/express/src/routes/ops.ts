// 運用・監視系エンドポイント: STS 呼び出し元ID、CloudWatch Logs 閲覧、
// 通知キュー (SNS 経由) / イベントキュー (EventBridge 経由) の読み取り。
import { Router } from "express";
import { GetCallerIdentityCommand } from "@aws-sdk/client-sts";
import { FilterLogEventsCommand } from "@aws-sdk/client-cloudwatch-logs";
import { ReceiveMessageCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs";
import { sts, logs, sqs } from "../services/aws.js";
import { getQueueUrl } from "../services/resources.js";
import { config } from "../config.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

export const opsRouter = Router();

// GET /api/aws/identity  (要認証) -> STS GetCallerIdentity (IAM/STS のデモ)
opsRouter.get("/aws/identity", requireAuth, async (_req, res) => {
  try {
    const out = await sts.send(new GetCallerIdentityCommand({}));
    res.json({ account: out.Account, arn: out.Arn, userId: out.UserId });
  } catch (err) {
    console.error("[ops] sts error:", err);
    res.status(500).json({ error: "failed to get caller identity" });
  }
});

// GET /api/logs  (admin のみ) -> CloudWatch Logs から直近イベントを取得
opsRouter.get("/logs", requireAdmin, async (_req, res) => {
  try {
    const out = await logs.send(
      new FilterLogEventsCommand({ logGroupName: config.aws.logGroup, limit: 50 }),
    );
    const events = (out.events ?? []).map((e) => ({
      timestamp: e.timestamp ? new Date(e.timestamp).toISOString() : null,
      message: e.message,
    }));
    res.json({ logGroup: config.aws.logGroup, count: events.length, events });
  } catch (err) {
    console.error("[ops] logs error:", err);
    res.status(500).json({ error: "failed to read logs (ログがまだ無い可能性)" });
  }
});

// キューからメッセージを読み取り、読んだものは削除する (ドレイン)。
async function drainQueue(queueName: string) {
  const queueUrl = await getQueueUrl(queueName);
  const out = await sqs.send(
    new ReceiveMessageCommand({
      QueueUrl: queueUrl,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 1,
    }),
  );
  const messages = out.Messages ?? [];
  const parsed = messages.map((m) => {
    let body: unknown = m.Body;
    try {
      body = JSON.parse(m.Body ?? "");
    } catch {
      /* プレーンテキストならそのまま */
    }
    return body;
  });
  // 読み終えたら削除
  await Promise.all(
    messages
      .filter((m) => m.ReceiptHandle)
      .map((m) =>
        sqs.send(new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: m.ReceiptHandle! })),
      ),
  );
  return parsed;
}

// GET /api/notifications  (要認証) -> SNS 経由で届いたジョブ完了通知
opsRouter.get("/notifications", requireAuth, async (_req, res) => {
  try {
    const items = await drainQueue(config.aws.notificationsQueue);
    res.json({ source: "sns->sqs", count: items.length, items });
  } catch (err) {
    console.error("[ops] notifications error:", err);
    res.status(500).json({ error: "failed to read notifications" });
  }
});

// GET /api/events  (要認証) -> EventBridge ルール経由で届いたイベント
opsRouter.get("/events", requireAuth, async (_req, res) => {
  try {
    const items = await drainQueue(config.aws.eventsQueue);
    res.json({ source: "eventbridge->sqs", count: items.length, items });
  } catch (err) {
    console.error("[ops] events error:", err);
    res.status(500).json({ error: "failed to read events" });
  }
});

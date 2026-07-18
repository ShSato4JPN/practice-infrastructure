// SQS ワーカー (別プロセス / 別コンテナで動作)。
//   1. jobs-queue をロングポーリングで受信
//   2. DynamoDB のステータスを processing -> done/failed に更新
//   3. 結果を S3 に保存
//   4. CloudWatch Logs に記録
//   5. SNS に完了通知を発行 (-> notifications-queue に届く)
//   6. EventBridge に完了イベントを発行 (-> events-queue に届く)
import {
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from "@aws-sdk/client-sqs";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { PublishCommand } from "@aws-sdk/client-sns";
import { PutEventsCommand } from "@aws-sdk/client-eventbridge";
import { sqs, s3, sns, eventbridge } from "./services/aws.js";
import { getQueueUrl, topicArn } from "./services/resources.js";
import { updateJob } from "./services/jobs.js";
import { initLogStream, log } from "./services/logger.js";
import { config } from "./config.js";

interface JobMessage {
  jobId: string;
  type: string;
  payload: string;
}

// ジョブ種別ごとの「実処理」。学習用なので軽い計算を行う。
function runJob(type: string, payload: string): string {
  switch (type) {
    case "uppercase":
      return payload.toUpperCase();
    case "reverse":
      return [...payload].reverse().join("");
    case "wordcount":
      return String(payload.trim().split(/\s+/).filter(Boolean).length);
    default:
      return `unknown job type: ${type}`;
  }
}

async function handleMessage(body: string): Promise<void> {
  const msg = JSON.parse(body) as JobMessage;
  const { jobId, type, payload } = msg;
  await log(`job received`, { jobId, type });

  try {
    await updateJob(jobId, { status: "processing" });

    // 重い処理を模して少し待つ
    await new Promise((r) => setTimeout(r, 1500));
    const result = runJob(type, payload);

    // 結果を S3 に保存
    const resultS3Key = `jobs/${jobId}.json`;
    await s3.send(
      new PutObjectCommand({
        Bucket: config.aws.s3Bucket,
        Key: resultS3Key,
        Body: JSON.stringify({ jobId, type, payload, result }, null, 2),
        ContentType: "application/json",
      }),
    );

    await updateJob(jobId, { status: "done", result, resultS3Key });
    await log(`job done`, { jobId, result });

    // SNS で完了通知 (RawMessageDelivery で notifications-queue にそのまま届く)
    await sns
      .send(
        new PublishCommand({
          TopicArn: topicArn(config.aws.snsTopic),
          Message: JSON.stringify({ jobId, status: "done", result }),
          Subject: "JobCompleted",
        }),
      )
      .catch((e) => log("sns publish failed (best-effort)", { error: String(e) }));

    // EventBridge で完了イベント (ルールが events-queue にルーティング)
    await eventbridge
      .send(
        new PutEventsCommand({
          Entries: [
            {
              EventBusName: config.aws.eventBus,
              Source: "practice.jobs",
              DetailType: "JobCompleted",
              Detail: JSON.stringify({ jobId, status: "done", result }),
            },
          ],
        }),
      )
      .catch((e) => log("eventbridge putEvents failed (best-effort)", { error: String(e) }));
  } catch (err) {
    await log(`job failed`, { jobId, error: String(err) });
    await updateJob(jobId, { status: "failed", error: String(err) }).catch(() => {});
    throw err; // 再スロー -> SQS が再配信 (最終的に DLQ へ)
  }
}

async function main() {
  await initLogStream("worker");
  const queueUrl = await getQueueUrl(config.aws.jobsQueue);
  await log(`worker started`, { queueUrl });

  // ロングポーリングで受信し続ける
  for (;;) {
    try {
      const out = await sqs.send(
        new ReceiveMessageCommand({
          QueueUrl: queueUrl,
          MaxNumberOfMessages: 5,
          WaitTimeSeconds: 20,
        }),
      );
      for (const m of out.Messages ?? []) {
        try {
          await handleMessage(m.Body ?? "{}");
          // 成功したメッセージだけ削除
          await sqs.send(
            new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: m.ReceiptHandle! }),
          );
        } catch {
          // 失敗時は削除しない -> 可視性タイムアウト後に再配信される
        }
      }
    } catch (err) {
      console.error("[worker] receive loop error:", err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

main().catch((err) => {
  console.error("[worker] fatal:", err);
  process.exit(1);
});

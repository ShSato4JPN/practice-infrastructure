// SQS キュー URL / SNS トピック ARN を「名前」から実行時に解決するユーティリティ。
// 初期化スクリプト側で ID が動的に決まっても、backend 側は名前だけ知っていればよい。
// 一度解決した値はキャッシュする。
import { GetQueueUrlCommand } from "@aws-sdk/client-sqs";
import { sqs } from "./aws.js";
import { config, AWS_ACCOUNT_ID } from "../config.js";

const queueUrlCache = new Map<string, string>();

// リソース作成が完了するまで backend が先に立ち上がることがあるのでリトライする。
async function withRetry<T>(fn: () => Promise<T>, label: string, attempts = 10): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  throw new Error(`[resources] failed to resolve ${label}: ${String(lastErr)}`);
}

export async function getQueueUrl(queueName: string): Promise<string> {
  const cached = queueUrlCache.get(queueName);
  if (cached) return cached;
  const url = await withRetry(async () => {
    const out = await sqs.send(new GetQueueUrlCommand({ QueueName: queueName }));
    if (!out.QueueUrl) throw new Error("no QueueUrl");
    return out.QueueUrl;
  }, `queue url for ${queueName}`);
  queueUrlCache.set(queueName, url);
  return url;
}

// SNS トピック ARN は LocalStack では規則的に決まるので組み立てる。
export function topicArn(topicName: string): string {
  return `arn:aws:sns:${config.aws.region}:${AWS_ACCOUNT_ID}:${topicName}`;
}

// CloudWatch Logs へのログ出力 (ベストエフォート)。
// ログ送信の失敗が本処理を止めてはいけないので、すべて try/catch で握りつぶす。
import {
  CreateLogStreamCommand,
  PutLogEventsCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { logs } from "./aws.js";
import { config } from "../config.js";

const logGroupName = config.aws.logGroup;
let sequenceToken: string | undefined;
let streamName: string | undefined;

// ログストリームを用意 (プロセス起動ごとに1本)。
export async function initLogStream(prefix: string): Promise<void> {
  streamName = `${prefix}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  try {
    await logs.send(
      new CreateLogStreamCommand({ logGroupName, logStreamName: streamName }),
    );
  } catch (err) {
    console.warn("[logger] failed to create log stream:", String(err));
  }
}

// CloudWatch Logs にイベントを1件送る (コンソールにも出す)。
export async function log(message: string, meta?: Record<string, unknown>): Promise<void> {
  const line = meta ? `${message} ${JSON.stringify(meta)}` : message;
  console.log(line);
  if (!streamName) return;
  try {
    const out = await logs.send(
      new PutLogEventsCommand({
        logGroupName,
        logStreamName: streamName,
        logEvents: [{ message: line, timestamp: Date.now() }],
        sequenceToken,
      }),
    );
    sequenceToken = out.nextSequenceToken;
  } catch (err) {
    // シーケンストークン不整合などは無視 (ログはベストエフォート)
    console.warn("[logger] putLogEvents failed:", String(err));
  }
}

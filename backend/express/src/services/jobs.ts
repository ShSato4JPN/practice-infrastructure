// ジョブの永続化 (DynamoDB) とキュー投入 (SQS) を担うサービス。
// route (投入) と worker (消費) の両方から使う。
import { randomUUID } from "node:crypto";
import { PutCommand, GetCommand, ScanCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { SendMessageCommand } from "@aws-sdk/client-sqs";
import { dynamo, sqs } from "./aws.js";
import { getQueueUrl } from "./resources.js";
import { config } from "../config.js";

const TableName = config.aws.jobsTable;

export type JobStatus = "queued" | "processing" | "done" | "failed";

export interface Job {
  id: string;
  owner: string;
  type: string;
  payload: string;
  status: JobStatus;
  result?: string;
  resultS3Key?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

// ジョブを作成し、DynamoDB に保存してから SQS に投入する。
export async function enqueueJob(owner: string, type: string, payload: string): Promise<Job> {
  const now = new Date().toISOString();
  const job: Job = {
    id: randomUUID(),
    owner,
    type,
    payload,
    status: "queued",
    createdAt: now,
    updatedAt: now,
  };
  await dynamo.send(new PutCommand({ TableName, Item: job }));

  const queueUrl = await getQueueUrl(config.aws.jobsQueue);
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: queueUrl,
      MessageBody: JSON.stringify({ jobId: job.id, type, payload }),
    }),
  );
  return job;
}

export async function getJob(id: string): Promise<Job | null> {
  const out = await dynamo.send(new GetCommand({ TableName, Key: { id } }));
  return (out.Item as Job) ?? null;
}

// admin は全件、一般ユーザーは自分のジョブのみ。
export async function listJobs(owner: string, isAdmin: boolean): Promise<Job[]> {
  const out = isAdmin
    ? await dynamo.send(new ScanCommand({ TableName }))
    : await dynamo.send(
        new ScanCommand({
          TableName,
          FilterExpression: "#o = :owner",
          ExpressionAttributeNames: { "#o": "owner" },
          ExpressionAttributeValues: { ":owner": owner },
        }),
      );
  const items = (out.Items as Job[]) ?? [];
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// worker がステータスや結果を更新するためのヘルパー。
export async function updateJob(id: string, patch: Partial<Job>): Promise<void> {
  const entries = Object.entries({ ...patch, updatedAt: new Date().toISOString() });
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};
  const sets = entries.map(([k, v], i) => {
    names[`#k${i}`] = k;
    values[`:v${i}`] = v;
    return `#k${i} = :v${i}`;
  });
  await dynamo.send(
    new UpdateCommand({
      TableName,
      Key: { id },
      UpdateExpression: `SET ${sets.join(", ")}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    }),
  );
}

// ユーザーのロール管理 (認可用)。DynamoDB の users テーブルに保存する。
// Cognito はユーザー認証 (本人確認)、ロールはアプリ側 DynamoDB で管理する分担。
import { GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { dynamo } from "./aws.js";
import { config } from "../config.js";

export type Role = "admin" | "user";

export interface UserRecord {
  username: string;
  email?: string;
  role: Role;
  createdAt: string;
}

const TableName = config.aws.usersTable;

export async function createUser(username: string, email?: string): Promise<UserRecord> {
  // config.adminUsername と一致するユーザーだけ admin にする
  const role: Role = username === config.adminUsername ? "admin" : "user";
  const record: UserRecord = {
    username,
    email,
    role,
    createdAt: new Date().toISOString(),
  };
  await dynamo.send(new PutCommand({ TableName, Item: record }));
  return record;
}

export async function getUser(username: string): Promise<UserRecord | null> {
  const out = await dynamo.send(
    new GetCommand({ TableName, Key: { username } }),
  );
  return (out.Item as UserRecord) ?? null;
}

// トークンは有効だが DynamoDB に未登録なケースの保険 (既定 user ロール)。
export async function getRole(username: string): Promise<Role> {
  const user = await getUser(username);
  return user?.role ?? "user";
}

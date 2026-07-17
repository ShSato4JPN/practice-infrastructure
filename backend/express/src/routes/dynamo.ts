// LocalStack DynamoDB を使った CRUD の学習用エンドポイント。
import { Router } from "express";
import {
  PutCommand,
  ScanCommand,
  GetCommand,
  DeleteCommand,
} from "@aws-sdk/lib-dynamodb";
import { dynamo } from "../services/aws.js";
import { config } from "../config.js";
import { randomUUID } from "node:crypto";

export const dynamoRouter = Router();
const TableName = config.aws.dynamoTable;

// GET /api/dynamo/items -> 全件取得 (学習用途なので Scan で十分)
dynamoRouter.get("/items", async (_req, res) => {
  try {
    const out = await dynamo.send(new ScanCommand({ TableName }));
    res.json({ table: TableName, count: out.Count ?? 0, items: out.Items ?? [] });
  } catch (err) {
    console.error("[dynamo] scan error:", err);
    res.status(500).json({ error: "failed to scan items" });
  }
});

// POST /api/dynamo/items  body: { name: string, ... 任意フィールド }
dynamoRouter.post("/items", async (req, res) => {
  const { name, ...rest } = req.body ?? {};
  if (!name) {
    return res.status(400).json({ error: "name is required" });
  }
  const item = { id: randomUUID(), name, ...rest, createdAt: new Date().toISOString() };
  try {
    await dynamo.send(new PutCommand({ TableName, Item: item }));
    res.status(201).json({ table: TableName, item });
  } catch (err) {
    console.error("[dynamo] put error:", err);
    res.status(500).json({ error: "failed to put item" });
  }
});

// GET /api/dynamo/items/:id
dynamoRouter.get("/items/:id", async (req, res) => {
  try {
    const out = await dynamo.send(
      new GetCommand({ TableName, Key: { id: req.params.id } }),
    );
    if (!out.Item) return res.status(404).json({ error: "item not found" });
    res.json({ table: TableName, item: out.Item });
  } catch (err) {
    console.error("[dynamo] get error:", err);
    res.status(500).json({ error: "failed to get item" });
  }
});

// DELETE /api/dynamo/items/:id
dynamoRouter.delete("/items/:id", async (req, res) => {
  try {
    await dynamo.send(new DeleteCommand({ TableName, Key: { id: req.params.id } }));
    res.json({ table: TableName, id: req.params.id, deleted: true });
  } catch (err) {
    console.error("[dynamo] delete error:", err);
    res.status(500).json({ error: "failed to delete item" });
  }
});

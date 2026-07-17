// LocalStack S3 を使ったオブジェクト操作の学習用エンドポイント。
//   学習しやすいよう、ファイルではなくテキスト内容を JSON で送受信する。
import { Router } from "express";
import {
  PutObjectCommand,
  ListObjectsV2Command,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { s3 } from "../services/aws.js";
import { config } from "../config.js";

export const s3Router = Router();
const Bucket = config.aws.s3Bucket;

// GET /api/s3/objects -> バケット内のオブジェクト一覧
s3Router.get("/objects", async (_req, res) => {
  try {
    const out = await s3.send(new ListObjectsV2Command({ Bucket }));
    const objects = (out.Contents ?? []).map((o) => ({
      key: o.Key,
      size: o.Size,
      lastModified: o.LastModified,
    }));
    res.json({ bucket: Bucket, count: objects.length, objects });
  } catch (err) {
    console.error("[s3] list error:", err);
    res.status(500).json({ error: "failed to list objects" });
  }
});

// POST /api/s3/objects  body: { key: string, content: string }
s3Router.post("/objects", async (req, res) => {
  const { key, content } = req.body ?? {};
  if (!key || typeof content !== "string") {
    return res.status(400).json({ error: "key and content (string) are required" });
  }
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket,
        Key: key,
        Body: content,
        ContentType: "text/plain",
      }),
    );
    res.status(201).json({ bucket: Bucket, key, saved: true });
  } catch (err) {
    console.error("[s3] put error:", err);
    res.status(500).json({ error: "failed to put object" });
  }
});

// GET /api/s3/objects/:key -> 中身を取得
s3Router.get("/objects/:key", async (req, res) => {
  try {
    const out = await s3.send(
      new GetObjectCommand({ Bucket, Key: req.params.key }),
    );
    const content = await out.Body?.transformToString();
    res.json({ bucket: Bucket, key: req.params.key, content });
  } catch (err) {
    console.error("[s3] get error:", err);
    res.status(404).json({ error: "object not found" });
  }
});

// DELETE /api/s3/objects/:key
s3Router.delete("/objects/:key", async (req, res) => {
  try {
    await s3.send(new DeleteObjectCommand({ Bucket, Key: req.params.key }));
    res.json({ bucket: Bucket, key: req.params.key, deleted: true });
  } catch (err) {
    console.error("[s3] delete error:", err);
    res.status(500).json({ error: "failed to delete object" });
  }
});

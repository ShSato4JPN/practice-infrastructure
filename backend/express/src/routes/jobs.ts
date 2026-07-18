// ジョブ投入・参照エンドポイント (要認証)。実処理は worker が非同期に行う。
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { enqueueJob, getJob, listJobs } from "../services/jobs.js";

export const jobsRouter = Router();

// すべて認証必須
jobsRouter.use(requireAuth);

// POST /api/jobs  { type, payload }
//   type: "uppercase" | "wordcount" など (worker が解釈)
jobsRouter.post("/", async (req, res) => {
  const { type = "uppercase", payload } = req.body ?? {};
  if (typeof payload !== "string" || payload.length === 0) {
    return res.status(400).json({ error: "payload (non-empty string) is required" });
  }
  try {
    const job = await enqueueJob(req.user!.username, type, payload);
    res.status(202).json(job); // 202 Accepted: 受理したが処理は非同期
  } catch (err) {
    console.error("[jobs] enqueue error:", err);
    res.status(500).json({ error: "failed to enqueue job" });
  }
});

// GET /api/jobs -> 自分のジョブ一覧 (admin は全件)
jobsRouter.get("/", async (req, res) => {
  const jobs = await listJobs(req.user!.username, req.user!.role === "admin");
  res.json({ count: jobs.length, jobs });
});

// GET /api/jobs/:id
jobsRouter.get("/:id", async (req, res) => {
  const job = await getJob(req.params.id);
  if (!job) return res.status(404).json({ error: "job not found" });
  if (job.owner !== req.user!.username && req.user!.role !== "admin") {
    return res.status(403).json({ error: "forbidden" });
  }
  res.json(job);
});

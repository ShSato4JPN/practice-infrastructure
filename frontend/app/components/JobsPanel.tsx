"use client";
// ジョブ投入と一覧 (SQS ワーカー処理)。一定間隔でポーリングして状態遷移を観察する。
import { useEffect, useState } from "react";
import { api, type Job } from "../lib/client";

const STATUS_LABEL: Record<Job["status"], string> = {
  queued: "待機中",
  processing: "処理中",
  done: "完了",
  failed: "失敗",
};

export function JobsPanel() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [type, setType] = useState("uppercase");
  const [payload, setPayload] = useState("hello sqs worker");
  const [error, setError] = useState<string>();

  const refresh = async () => {
    try {
      setJobs((await api.listJobs()).jobs);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // 2秒ごとにポーリング (queued -> processing -> done が見える)
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, []);

  const submit = async () => {
    setError(undefined);
    try {
      await api.createJob(type, payload);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="card">
      <h2>⚙️ ジョブ処理 (SQS ワーカー)</h2>
      <p className="hint">
        投入するとキュー (SQS) に入り、別プロセスの worker が非同期で処理します。
        完了すると S3 に結果保存、SNS/EventBridge に通知が飛びます。
      </p>
      <div className="row">
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="uppercase">大文字化</option>
          <option value="reverse">逆順</option>
          <option value="wordcount">単語数</option>
        </select>
        <input value={payload} onChange={(e) => setPayload(e.target.value)} placeholder="payload" />
        <button onClick={submit}>ジョブ投入</button>
      </div>
      {error && <p className="error">{error}</p>}
      <ul className="list">
        {jobs.length === 0 && <li className="empty">ジョブなし</li>}
        {jobs.map((j) => (
          <li key={j.id}>
            <span>
              <span className={`status status-${j.status}`}>{STATUS_LABEL[j.status]}</span>{" "}
              <b>{j.type}</b>: {j.payload}
              {j.result !== undefined && <> → <code>{j.result}</code></>}
            </span>
            <small>{j.owner}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

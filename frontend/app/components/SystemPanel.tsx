"use client";
// AWS 各サービスを個別に叩いて結果を確認するパネル。
// SSM / Secrets / STS / CloudWatch / SNS通知 / EventBridge / Lambda。
import { useState } from "react";
import { api, type Me } from "../lib/client";

function ActionRow({
  label,
  hint,
  run,
  disabled,
}: {
  label: string;
  hint?: string;
  run: () => Promise<unknown>;
  disabled?: boolean;
}) {
  const [result, setResult] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const onClick = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setResult(JSON.stringify(await run(), null, 2));
    } catch (e) {
      setError((e as Error).message);
      setResult(undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="action">
      <div className="row">
        <button onClick={onClick} disabled={busy || disabled}>{label}</button>
        {hint && <span className="hint inline">{hint}</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {result && <pre className="json">{result}</pre>}
    </div>
  );
}

export function SystemPanel({ me }: { me: Me }) {
  const isAdmin = me.role === "admin";
  return (
    <section className="card">
      <h2>🔍 AWS サービス確認</h2>
      <ActionRow label="設定を取得 (SSM)" hint="/api/config" run={api.getConfig} />
      <ActionRow
        label="機密を取得 (Secrets Manager)"
        hint={isAdmin ? "/api/secret (admin)" : "admin 専用 (今のロールでは 403)"}
        run={api.getSecret}
        disabled={!isAdmin}
      />
      <ActionRow label="呼び出し元ID (STS)" hint="/api/aws/identity" run={api.getIdentity} />
      <ActionRow label="通知を取得 (SNS→SQS)" hint="/api/notifications" run={api.getNotifications} />
      <ActionRow label="イベントを取得 (EventBridge→SQS)" hint="/api/events" run={api.getEvents} />
      <ActionRow
        label="ログを取得 (CloudWatch)"
        hint={isAdmin ? "/api/logs (admin)" : "admin 専用"}
        run={api.getLogs}
        disabled={!isAdmin}
      />
      <ActionRow label="Lambda を実行" hint="/api/lambda/echo" run={() => api.lambdaEcho("hi")} />
      <ActionRow label="API Gateway 経由で Lambda" hint="/api/lambda/apigw" run={api.lambdaViaApigw} />
    </section>
  );
}

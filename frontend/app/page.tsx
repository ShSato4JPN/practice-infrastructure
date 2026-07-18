"use client";

import { useEffect, useState } from "react";
import { api, auth, type Me } from "./lib/client";
import { AuthPanel } from "./components/AuthPanel";
import { JobsPanel } from "./components/JobsPanel";
import { SystemPanel } from "./components/SystemPanel";
import { DemoPanel } from "./components/DemoPanel";

export default function Page() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  // 起動時にトークンがあれば自分の情報を取得してログイン状態を復元
  useEffect(() => {
    if (!auth.get()) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then(setMe)
      .catch(() => auth.clear())
      .finally(() => setLoading(false));
  }, []);

  const onLogout = () => {
    auth.clear();
    setMe(null);
  };

  return (
    <div className="container">
      <header>
        <h1>🧪 Practice Infrastructure</h1>
        <p className="subtitle">
          Cognito 認証 / SQS ワーカー / SNS・EventBridge / S3・DynamoDB / SSM・Secrets / CloudWatch
        </p>
        {me && (
          <div className="userbar">
            <span>
              👤 <b>{me.username}</b>{" "}
              <span className={`role role-${me.role}`}>{me.role}</span>
            </span>
            <button className="secondary small" onClick={onLogout}>ログアウト</button>
          </div>
        )}
      </header>

      {loading ? (
        <p>読み込み中...</p>
      ) : !me ? (
        <AuthPanel onLoggedIn={setMe} />
      ) : (
        <>
          <JobsPanel />
          <SystemPanel me={me} />
          <DemoPanel />
        </>
      )}
    </div>
  );
}

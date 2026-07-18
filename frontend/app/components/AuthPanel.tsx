"use client";
// サインアップ / ログイン (Cognito)。
import { useState } from "react";
import { api, auth, type Me } from "../lib/client";

export function AuthPanel({ onLoggedIn }: { onLoggedIn: (me: Me) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("Password123");
  const [email, setEmail] = useState("admin@example.com");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(undefined);
    setBusy(true);
    try {
      if (mode === "signup") {
        await api.signup(username, password, email);
      }
      const { accessToken } = await api.login(username, password);
      auth.set(accessToken);
      onLoggedIn(await api.me());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="tabs">
        <button className={mode === "login" ? "" : "secondary"} onClick={() => setMode("login")}>ログイン</button>
        <button className={mode === "signup" ? "" : "secondary"} onClick={() => setMode("signup")}>サインアップ</button>
      </div>
      <p className="hint">
        まず <code>admin</code> でサインアップすると管理者ロールになります (それ以外は一般ユーザー)。
        パスワードは8文字以上。
      </p>
      <div className="form">
        <label>ユーザー名<input value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        {mode === "signup" && (
          <label>メール<input value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        )}
        <label>パスワード<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      </div>
      {error && <p className="error">{error}</p>}
      <button onClick={submit} disabled={busy}>
        {busy ? "処理中..." : mode === "signup" ? "サインアップしてログイン" : "ログイン"}
      </button>
    </section>
  );
}

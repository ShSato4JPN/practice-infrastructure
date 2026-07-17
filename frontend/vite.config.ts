import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// /api へのリクエストをバックエンドへ転送 (プロキシ)。
// これにより、フロントは常に相対パス /api を叩けばよく、
// バックエンドの実装 (Express / Go / PHP) を差し替えても影響を受けない。
// 転送先は VITE_PROXY_TARGET で切り替え可能:
//   - Docker:  http://backend:3000  (compose のサービス名)
//   - ローカル: http://localhost:3000
const proxyTarget = process.env.VITE_PROXY_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: proxyTarget,
        changeOrigin: true,
      },
    },
  },
});

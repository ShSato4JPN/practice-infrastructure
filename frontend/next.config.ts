import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lambda へ載せるため、依存を同梱した最小サーバ (.next/standalone/server.js) を出力する。
  // ローカルの `next dev` には影響しない (build 時のみ効く)。
  output: "standalone",
};

export default nextConfig;

// CDK アプリのエントリポイント。スタックを組み立てて app に登録する。
import * as cdk from "aws-cdk-lib";
import { BackendStack } from "../lib/backend-stack";
import { FrontendStack } from "../lib/frontend-stack";

const app = new cdk.App();

// 両スタックで共通のデプロイ先 (認証プロファイルのアカウント/リージョン)
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION,
};

// 自分のIPだけ ALB に許可するため、デプロイ時に -c allowedIp=<IP>/32 で渡す。
//   例) cdk deploy -c allowedIp=203.0.113.4/32 --profile dev
//
// 未指定の場合は「誰もアクセスできない」ダミーIP(ドキュメント用予約帯)にする。
// これで bootstrap/synth は通り、指定を忘れても全世界公開にはならない(安全側に倒す)。
const allowedIp = app.node.tryGetContext("allowedIp") ?? "192.0.2.1/32";
if (allowedIp === "192.0.2.1/32") {
  console.warn(
    "[warn] allowedIp 未指定 → 誰もアクセスできない設定です。デプロイ時は " +
      "-c allowedIp=$(curl -s https://checkip.amazonaws.com)/32 を指定してください。",
  );
}

// ALB を通過するための合言葉。frontend の Lambda は送信元IPが動的で許可できないため、
// IP の代わりにこのヘッダで本人確認する。両スタックに同じ値を渡す。
//   生成例) openssl rand -hex 32
//   例) cdk deploy ... -c backendSecret=$BACKEND_SECRET
//
// 未指定なら合言葉ルールを作らない = 自分のIP以外は全部 403 (安全側に倒す)。
const backendSecret = app.node.tryGetContext("backendSecret") ?? "";
if (!backendSecret) {
  console.warn(
    "[warn] backendSecret 未指定 → ALB は自分のIP以外を全て 403 にします。" +
      "frontend から繋ぐ場合は -c backendSecret=<合言葉> を両スタックに指定してください。",
  );
}

new BackendStack(app, "PracticeBackendStack", {
  allowedIp,
  backendSecret,
  env,
});

// --- フロントエンド (Next.js on Lambda) --------------------------------------
// backend とは独立したスタック。片方だけ deploy / destroy できる。
//   cdk deploy PracticeFrontendStack -c backendUrl=http://<ALBのDNS名>
//
// backendUrl は BackendStack の出力 AlbUrl を手で渡す。
// (CDK の参照で繋ぐと backend を destroy できなくなるため、あえて疎結合にしている)
const backendUrl = app.node.tryGetContext("backendUrl") ?? "";
if (!backendUrl) {
  console.warn(
    "[warn] backendUrl 未指定 → フロントの /api 転送は失敗します。" +
      "デプロイ時は -c backendUrl=http://<ALBのDNS名> を指定してください。",
  );
}

new FrontendStack(app, "PracticeFrontendStack", {
  backendUrl,
  backendSecret,
  env,
});

// CDK アプリのエントリポイント。スタックを組み立てて app に登録する。
import * as cdk from "aws-cdk-lib";
import { BackendStack } from "../lib/backend-stack";

const app = new cdk.App();

// 自分のIPだけ ALB に許可するため、デプロイ時に -c allowedIp=<IP>/32 で渡す。
//   例) cdk deploy -c allowedIp=203.0.113.4/32 --profile dev
//
// 未指定の場合は「誰もアクセスできない」ダミーIP(ドキュメント用予約帯)にする。
// これで bootstrap/synth は通り、指定を忘れても全世界公開にはならない(安全側に倒す)。
const allowedIp = app.node.tryGetContext("allowedIp") ?? "192.0.2.1/32";
if (allowedIp === "192.0.2.1/32") {
  console.warn(
    "[warn] allowedIp 未指定 → 誰もアクセスできない設定です。デプロイ時は " +
      "-c allowedIp=$(curl -s https://checkip.amazonaws.com)/32 を指定してください。"
  );
}

new BackendStack(app, "PracticeBackendStack", {
  allowedIp,
  // 認証プロファイル (--profile) のアカウント/リージョンをそのまま使う
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
});

// =============================================================================
// Next.js を Lambda (Lambda Web Adapter) で動かすスタック
//
// 構成:
//   Lambda Function URL (固定URL / HTTPS)
//     └ Lambda (コンテナイメージ / arm64)
//         ├ /opt/extensions/lambda-adapter  ← invoke を HTTP に変換
//         └ node server.js (Next.js standalone) :8080
//                └ /api/* は BFF として backend (ALB) へ転送
//
// BackendStack (ECS on EC2) とは資源を共有しない完全に独立したスタック。
//   デプロイ : cdk deploy PracticeFrontendStack -c backendUrl=http://xxx
//   破棄     : cdk destroy PracticeFrontendStack   ← backend 側は残る
//
// なぜ ECS ではなく Lambda か:
//   常時起動の EC2/Fargate と違い、アクセスが無い間は課金されない。
//   代わりにコールドスタート (数百ms〜数秒) が発生する。
// =============================================================================
import * as cdk from "aws-cdk-lib";
import { Platform } from "aws-cdk-lib/aws-ecr-assets";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import { Construct } from "constructs";
import * as path from "path";

export interface FrontendStackProps extends cdk.StackProps {
  /**
   * BFF (app/api/[...path]/route.ts) の転送先。
   * BackendStack の出力 AlbUrl を渡す想定 (例 "http://practi-Alb...elb.amazonaws.com")。
   * スタック間の依存を作らないため、参照ではなく文字列で受け取る。
   */
  backendUrl: string;
  /**
   * ALB を通過するための合言葉。BackendStack に渡したものと同じ値にする。
   * Lambda の送信元IPは動的で許可リストに載せられないため、IPの代わりの本人確認。
   */
  backendSecret: string;
}

export class FrontendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);

    // --- 1. ログ出力先 --------------------------------------------------------
    // 学習用なのでログは短命に (放置しても課金が積み上がらない)。
    // 明示的に作らないと保持期間「無期限」のロググループが destroy 後も残る。
    const logGroup = new logs.LogGroup(this, "NextjsLogs", {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // --- 2. Lambda (コンテナイメージ) ----------------------------------------
    // Dockerfile.lambda を build → ECR push → Lambda が参照、までを cdk deploy が自動化。
    const fn = new lambda.DockerImageFunction(this, "Nextjs", {
      code: lambda.DockerImageCode.fromImageAsset(
        path.join(__dirname, "../../frontend"),
        {
          // ローカル開発用の Dockerfile とは別物を使う
          file: "Dockerfile.lambda",
          // Apple Silicon でも x86 でも、必ず arm64 向けにビルドする
          // (下の architecture と揃っていないと "exec format error" になる)
          platform: Platform.LINUX_ARM64,
        },
      ),
      // arm64 (Graviton) は x86 より約2割安く、Next.js の SSR でも問題なく動く
      architecture: lambda.Architecture.ARM_64,
      // メモリは CPU 割当と直結する。少なすぎると SSR とコールドスタートが遅い。
      memorySize: 1024,
      // SSR + backend への転送を考慮した上限。Function URL 自体の上限も参照。
      timeout: cdk.Duration.seconds(30),
      environment: {
        // BFF の転送先 (未設定だと route.ts の既定 localhost:3000 を見に行ってしまう)
        BACKEND_URL: props.backendUrl,
        // BFF が転送時に X-Backend-Secret として付与する (ブラウザには渡らない)
        BACKEND_SECRET: props.backendSecret,
        // LWA をストリーミングモードで動かす。下の invokeMode と必ず揃える。
        // これにより SSR のストリーミング (Suspense) がそのまま流れる。
        AWS_LWA_INVOKE_MODE: "response_stream",
      },
      logGroup,
    });

    // --- 3. Function URL (固定の HTTPS エンドポイント) -----------------------
    // API Gateway を挟まずに Lambda を直接 HTTP 公開できる。追加コストなし。
    const fnUrl = fn.addFunctionUrl({
      // 学習用に誰でもアクセス可。IAM 認証にしたい場合は AWS_IAM に変える。
      authType: lambda.FunctionUrlAuthType.NONE,
      // バッファリングせず順次返す。6MB のレスポンス上限が 20MB まで緩和される。
      invokeMode: lambda.InvokeMode.RESPONSE_STREAM,
    });

    // --- 4. 出力 --------------------------------------------------------------
    new cdk.CfnOutput(this, "FrontendUrl", {
      value: fnUrl.url,
      description: "ブラウザで開く Next.js の URL",
    });
    new cdk.CfnOutput(this, "BackendUrlInUse", {
      value: props.backendUrl,
      description: "BFF が転送している backend の URL",
    });
  }
}

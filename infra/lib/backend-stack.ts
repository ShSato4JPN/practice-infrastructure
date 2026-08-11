// =============================================================================
// backend を ECS on EC2 で最小構成デプロイするスタック
//
// 構成 (これまで図解してきた内容そのまま):
//   VPC (2AZ / NATなし / パブリックサブネットのみ)
//     ├ ALB (受付・固定URL / 自分のIPだけ許可)
//     └ ECS Cluster
//         └ Capacity Provider ─ ASG ─ EC2 × 1 (t3.micro / パブリック配置)
//               └ backend タスク (node dist/index.js)
//
// 使い終わったら `cdk destroy` で丸ごと消せる = 触らない間はほぼ $0。
// =============================================================================
import * as cdk from "aws-cdk-lib";
import * as autoscaling from "aws-cdk-lib/aws-autoscaling";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { Platform } from "aws-cdk-lib/aws-ecr-assets";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as elasticache from "aws-cdk-lib/aws-elasticache";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import { Construct } from "constructs";
import * as path from "path";

/**
 * ALB が「通してよいリクエスト」を見分けるための合言葉ヘッダ名。
 * frontend の BFF (app/api/[...path]/route.ts) が同じ名前で送る。
 */
export const BACKEND_SECRET_HEADER = "X-Backend-Secret";

export interface BackendStackProps extends cdk.StackProps {
  /** ALB へのアクセスを許可するIP (例 "203.0.113.4/32") */
  allowedIp: string;
  /**
   * 合言葉。このヘッダ値を持つリクエストは送信元IPを問わず通す。
   * 空文字なら該当ルールを作らない = IP以外は全部 403。
   */
  backendSecret: string;
}

export class BackendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: BackendStackProps) {
    super(scope, id, props);

    // --- 1. VPC ---------------------------------------------------------------
    // NATなし (natGateways: 0) + パブリックサブネットのみ。
    // ALB は最低2AZ必要なので maxAzs: 2 (2AZでもNAT無し・EC2 1台なのでコストは同じ)。
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        { name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
      ],
    });

    // --- 2. ECS クラスタ (司令塔) ---------------------------------------------
    const cluster = new ecs.Cluster(this, "Cluster", { vpc });

    // --- 2b. DynamoDB usersテーブル (signup/login が読み書きする) ------------
    // パーティションキーは username (services/users.ts の Key と一致させる)。
    const usersTable = new dynamodb.Table(this, "UsersTable", {
      partitionKey: { name: "username", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST, // オンデマンド (使った分だけ・無料枠内)
      removalPolicy: cdk.RemovalPolicy.DESTROY, // cdk destroy で削除 (学習用。データは消える)
    });

    // --- 3. EC2 キャパシティ (コンテナを載せる土台) --------------------------
    // Auto Scaling Group で t3.micro を1台。パブリックサブネットに公開IP付きで置く
    // ことで、NATなしでも IGW 経由で ECR/ECS に到達できる。
    const asg = new autoscaling.AutoScalingGroup(this, "Asg", {
      vpc,
      instanceType: new ec2.InstanceType("t3.micro"),
      machineImage: ecs.EcsOptimizedImage.amazonLinux2023(),
      minCapacity: 1,
      maxCapacity: 1,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      associatePublicIpAddress: true, // NATなしで外に出るため公開IPを付与
    });

    // ASG を ECS のキャパシティプロバイダとしてクラスタに接続
    const capacityProvider = new ecs.AsgCapacityProvider(
      this,
      "CapacityProvider",
      {
        autoScalingGroup: asg,
        // デフォルトの「マネージド終了保護」を無効化。
        // 有効だとEC2にscale-in保護がかかり、cdk destroy 時に ASG が
        // インスタンスを終了できず削除が固まる (今回ハマった原因)。
        enableManagedTerminationProtection: false,
      },
    );
    cluster.addAsgCapacityProvider(capacityProvider);

    // --- 3c. ElastiCache (マネージド Redis) ----------------------------------
    // backend が共有キャッシュとして使う。DynamoDBと同じく「作成→SG許可→接続先を環境変数」。

    // Redis 用のセキュリティグループ。backend の EC2 からの 6379 だけ許可。
    const redisSg = new ec2.SecurityGroup(this, "RedisSg", {
      vpc,
      description: "ElastiCache Redis SG",
    });
    redisSg.connections.allowFrom(
      asg,
      ec2.Port.tcp(6379),
      "backend EC2 to redis",
    );

    // どのサブネットに置くか (今回はパブリックサブネット。公開IPは付かずVPC内限定)。
    const redisSubnetGroup = new elasticache.CfnSubnetGroup(
      this,
      "RedisSubnetGroup",
      {
        description: "Redis subnet group",
        subnetIds: vpc.publicSubnets.map((s) => s.subnetId),
      },
    );

    // Redis 本体 (1ノード / 最小サイズ)。
    // ※ CfnCacheCluster の RedisEndpoint.Address は空文字を返す既知の癖があるため、
    //   エンドポイントが確実に解決される CfnReplicationGroup を使う。
    const redis = new elasticache.CfnReplicationGroup(this, "Redis", {
      replicationGroupDescription: "backend shared redis",
      engine: "redis",
      cacheNodeType: "cache.t4g.micro", // 最小・Graviton (安い)
      numCacheClusters: 1, // 単一ノード (プライマリのみ)
      automaticFailoverEnabled: false, // 単一ノードなのでフェイルオーバー無し
      securityGroupIds: [redisSg.securityGroupId],
      cacheSubnetGroupName: redisSubnetGroup.ref,
    });
    redis.addDependency(redisSubnetGroup);

    // PrimaryEndPoint は確実に解決される (CacheCluster の RedisEndpoint と違い空にならない)。
    const redisUrl = `redis://${redis.attrPrimaryEndPointAddress}:${redis.attrPrimaryEndPointPort}`;

    // --- 4. タスク定義 (どう動かすか = ECS固有の設定) ------------------------
    const taskDefinition = new ecs.Ec2TaskDefinition(this, "TaskDef");

    const container = taskDefinition.addContainer("backend", {
      // Dockerfile を build → ECR push → ここで参照、までを cdk deploy が自動化。
      // target 未指定なので Dockerfile 末尾の runner (本番) ステージが使われる。
      image: ecs.ContainerImage.fromAsset(
        path.join(__dirname, "../../backend/express"),
        // ビルド環境が Apple Silicon(ARM) でも、t3.micro(x86) 向けにビルドする。
        // これが無いと ARM イメージが x86 EC2 で "exec format error" になる。
        { platform: Platform.LINUX_AMD64 },
      ),
      // AWS SDK 群 + redis + express を読み込むため 256 だと OOM しやすい。
      // t3.micro(約950MB) に収まる範囲で 512 を確保する。
      memoryLimitMiB: 512,
      environment: {
        PORT: "3000", // アプリの listen ポート (config.port が読む)
        // AWS_ENDPOINT は"あえて設定しない" → SDK が本物のAWSを使う (LocalStackを見ない)
        AWS_REGION: this.region, // テーブルと同じリージョンを明示 (既定 us-east-1 を上書き)
        USERS_TABLE: usersTable.tableName, // 実際に作られたテーブル名を渡す
        REDIS_URL: redisUrl, // ElastiCache の接続先 (未指定なら localhost だった)
      },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "backend" }), // stdout を CloudWatch へ
    });

    // コンテナの3000を公開。hostPort未指定 = ECSが動的ポートを割当 (ALBが動的ポートに転送)
    container.addPortMappings({ containerPort: 3000 });

    // タスクロールに usersテーブルの読み書きを許可 (これが無いと AccessDenied)。
    // タスクロール = コンテナ内のアプリが AWS を呼ぶ時の権限 (静的キー不要)。
    usersTable.grantReadWriteData(taskDefinition.taskRole);

    // --- 5. ECS サービス (何個・どう維持するか) -----------------------------
    const service = new ecs.Ec2Service(this, "Service", {
      cluster,
      taskDefinition,
      desiredCount: 1,
      // EC2 1台なので、デプロイ中は旧タスクを止めてから新タスクを起動する
      // (瞬間的にダウンするが、学習用途では十分。メモリも足りる)
      minHealthyPercent: 0,
      maxHealthyPercent: 100,
      // タスク起動に失敗したら素早く失敗させ、自動で元に戻す (3時間ハング回避)
      circuitBreaker: { rollback: true },
      // 起動直後はヘルスチェック失敗を許容する猶予 (アプリ起動待ち)
      healthCheckGracePeriod: cdk.Duration.seconds(120),
    });

    // --- 6. ALB (受付・固定URL) ----------------------------------------------
    const alb = new elbv2.ApplicationLoadBalancer(this, "Alb", {
      vpc,
      internetFacing: true, // 外部公開 (パブリックサブネットに配置)
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
    });

    // リスナー: 80番で受ける。
    //
    // ★以前は SG (L4) で「自分のIPだけ」に絞っていたが、frontend の Lambda から
    //   叩けるようにするため方針を変えた。Lambda の送信元IPは AWS の共有レンジで
    //   動的に変わるため、IPでは許可しようがない (VPC に入れても internet-facing
    //   ALB へは NAT が必要になり、月$35 かかって割に合わない)。
    //
    //   代わりに SG は 0.0.0.0/0 で開け、L7 のリスナールールで絞る:
    //     既定           → 403 (誰も通さない)
    //     自分のIP       → 通す (今まで通り素で curl できる)
    //     合言葉ヘッダ有 → 通す (frontend の Lambda 用)
    const listener = alb.addListener("Listener", {
      port: 80,
      open: true, // SG は全開放。実際の制御は下のルールで行う
      // どのルールにも当たらなければ 403。ここが「デフォルト拒否」の要。
      defaultAction: elbv2.ListenerAction.fixedResponse(403, {
        contentType: "application/json",
        messageBody: JSON.stringify({ error: "forbidden" }),
      }),
    });

    // ターゲット = ECSサービス。
    // ルールから参照するため、addTargets ではなく明示的に作る。
    const targetGroup = new elbv2.ApplicationTargetGroup(this, "Backend", {
      vpc,
      port: 80,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      // 登録解除の待ち時間を短縮 (デフォルト300秒)。destroy/入れ替えが速くなる。
      deregistrationDelay: cdk.Duration.seconds(30),
      healthCheck: {
        path: "/api/health", // Redis断でも 200 を返す作りになっている
        healthyHttpCodes: "200",
      },
    });

    // 許可ルール1: 自分のIPからは今まで通り素通し (ヘッダ不要で curl できる)。
    // ヘルスチェックはリスナールールを通らない (ALB→ターゲット直接) ので影響なし。
    listener.addAction("AllowMyIp", {
      priority: 10,
      conditions: [elbv2.ListenerCondition.sourceIps([props.allowedIp])],
      action: elbv2.ListenerAction.forward([targetGroup]),
    });

    // 許可ルール2: 合言葉ヘッダを持つリクエストだけ通す (frontend の Lambda 用)。
    // 未指定 (空) の場合はルール自体を作らない → デフォルトの 403 に落ちる。
    if (props.backendSecret) {
      listener.addAction("AllowSecretHeader", {
        priority: 20,
        conditions: [
          elbv2.ListenerCondition.httpHeader(BACKEND_SECRET_HEADER, [
            props.backendSecret,
          ]),
        ],
        action: elbv2.ListenerAction.forward([targetGroup]),
      });
    }

    // ★重要: ALB → EC2 の動的ポート範囲(32768-65535)を明示的に許可する。
    // ブリッジネットワークの動的ポートマッピングでは、ECS が hostPort を
    // この範囲から自動割当する。ASG+キャパシティプロバイダ構成では addTargets
    // が SG を自動配線しないことがあり、これが無いと ALB のヘルスチェックが
    // コンテナに届かず "failed ELB health checks" で起動に失敗する。
    asg.connections.allowFrom(
      alb,
      ec2.Port.tcpRange(32768, 65535),
      "ALB to ECS dynamic host ports",
    );

    // --- 7. 出力 (deploy 後にURLを表示) --------------------------------------
    new cdk.CfnOutput(this, "AlbUrl", {
      value: `http://${alb.loadBalancerDnsName}`,
      description: "ブラウザ/curl でアクセスするURL",
    });
    new cdk.CfnOutput(this, "HealthUrl", {
      value: `http://${alb.loadBalancerDnsName}/api/health`,
      description: "ヘルスチェックURL",
    });
  }
}

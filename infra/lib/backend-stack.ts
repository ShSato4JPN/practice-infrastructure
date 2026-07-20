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
import { Construct } from "constructs";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as autoscaling from "aws-cdk-lib/aws-autoscaling";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as path from "path";

export interface BackendStackProps extends cdk.StackProps {
  /** ALB へのアクセスを許可するIP (例 "203.0.113.4/32") */
  allowedIp: string;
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
    const capacityProvider = new ecs.AsgCapacityProvider(this, "CapacityProvider", {
      autoScalingGroup: asg,
    });
    cluster.addAsgCapacityProvider(capacityProvider);

    // --- 4. タスク定義 (どう動かすか = ECS固有の設定) ------------------------
    const taskDefinition = new ecs.Ec2TaskDefinition(this, "TaskDef");

    const container = taskDefinition.addContainer("backend", {
      // Dockerfile を build → ECR push → ここで参照、までを cdk deploy が自動化。
      // target 未指定なので Dockerfile 末尾の runner (本番) ステージが使われる。
      image: ecs.ContainerImage.fromAsset(
        path.join(__dirname, "../../backend/express")
      ),
      memoryLimitMiB: 256, // t3.micro(1GB) に収まるサイズ
      environment: {
        PORT: "3000", // アプリの listen ポート (config.port が読む)
      },
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: "backend" }), // stdout を CloudWatch へ
    });

    // コンテナの3000を公開。hostPort未指定 = ECSが動的ポートを割当 (ALBが動的ポートに転送)
    container.addPortMappings({ containerPort: 3000 });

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
    });

    // --- 6. ALB (受付・固定URL) ----------------------------------------------
    const alb = new elbv2.ApplicationLoadBalancer(this, "Alb", {
      vpc,
      internetFacing: true, // 外部公開 (パブリックサブネットに配置)
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
    });

    // リスナー: 80番で受ける。open:false で「全開放しない」→ 自分のIPだけ後で許可。
    const listener = alb.addListener("Listener", { port: 80, open: false });
    listener.connections.allowDefaultPortFrom(
      ec2.Peer.ipv4(props.allowedIp),
      "allow my IP only"
    );

    // ターゲット = ECSサービス。ALB→EC2の動的ポートへの許可は CDK が自動配線。
    listener.addTargets("Backend", {
      port: 80,
      targets: [service],
      healthCheck: {
        path: "/api/health", // Redis断でも 200 を返す作りになっている
        healthyHttpCodes: "200",
      },
    });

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

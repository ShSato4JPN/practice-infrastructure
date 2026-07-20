# infra — backend を ECS on EC2 で最小デプロイする CDK

Express backend を **ECS on EC2** で AWS にデプロイするための CDK プロジェクト。
「使う時だけ `cdk deploy` → 終わったら `cdk destroy`」で、触らない間はほぼ $0。

---

## 全体構成

```
App (bin/app.ts)
 └ Stack: PracticeBackendStack (lib/backend-stack.ts)
     ├ VPC          … 2AZ / NATなし / パブリックサブネットのみ
     ├ ECS Cluster  … コンテナの司令塔
     ├ ASG (EC2)    … コンテナを載せる土台 (t3.micro × 1)
     ├ TaskDef      … どのイメージを・どう動かすか
     ├ Service      … 何個動かすか・維持する
     └ ALB          … 受付・固定URL / 自分のIPだけ許可
```

CDK は **App の中に Stack、Stack の中に各リソース** という入れ子構造。

### アクセスの流れ

```
あなたのPC 💻
   │ ① 自分のIPだけ許可 (SecurityGroup)
   ▼
ALB (受付・固定URL / パブリックサブネット)
   │ ② 動的ポートへ転送
   ▼
EC2 (t3.micro / パブリックサブネット / 公開IP)
   └ backend コンテナ (node dist/index.js)
        │ ③ 外部通信は IGW から直接 (NAT不要)
        ▼
     インターネット
```

---

## ファイル構成

| ファイル | 役割 |
|---|---|
| `bin/app.ts` | エントリポイント。スタックを生成し `allowedIp` を渡す |
| `lib/backend-stack.ts` | 構成本体。VPC〜ALB を定義 |
| `cdk.json` | CDK の起動設定 (`ts-node` でアプリを実行) |
| `package.json` | 依存 (`aws-cdk-lib` 等) |
| `tsconfig.json` | TypeScript 設定 (CommonJS / node16) |

---

## bin/app.ts（起動係）

```ts
const app = new cdk.App();                                           // (1) アプリの器

const allowedIp = app.node.tryGetContext("allowedIp") ?? "192.0.2.1/32"; // (2) IPを受け取る/未指定はダミー
if (allowedIp === "192.0.2.1/32") { console.warn(...); }             // (3) 未指定なら警告

new BackendStack(app, "PracticeBackendStack", {                       // (4) スタックを生成・登録
  allowedIp,
  env: {                                                              // (5) どのアカウント/リージョンに作るか
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
});
```

- **(1)** CDK アプリの一番外側の器。
- **(2)** `cdk deploy -c allowedIp=1.2.3.4/32` の値を取り出す。`context` は CDK に値を渡す仕組み。
  **未指定の場合は「誰もアクセスできない」ダミーIP (`192.0.2.1/32` = ドキュメント用予約帯) にする。**
  こうすることで `bootstrap`/`synth` はIP無しでも通り、指定を忘れても**全世界公開にはならない**(安全側に倒す)。
- **(3)** ダミーIPのまま (=未指定) なら警告を出す。デプロイ時は必ず `-c allowedIp=...` を指定すること。
- **(4)** スタックを実際に生成。第2引数 `"PracticeBackendStack"` が CloudFormation 上のスタック名。
- **(5)** `--profile dev` のアカウント/リージョンを自動で使う (`CDK_DEFAULT_*` に入る)。

> **なぜ throw をやめたか**: `cdk bootstrap` も内部でアプリを synth するため、未指定で throw すると
> bootstrap まで失敗してしまう。bootstrap は IP を使わないので、「未指定なら安全なダミー + 警告」に変更した。

---

## lib/backend-stack.ts（構成本体）

### 1. VPC — ネットワークの土地

```ts
const vpc = new ec2.Vpc(this, "Vpc", {
  maxAzs: 2,                 // ALB は最低2AZ必要
  natGateways: 0,            // NATなし (月$32を削減)
  subnetConfiguration: [
    { name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
  ],
});
```

- `natGateways: 0` … NAT ゲートウェイを作らない。コンテナはパブリック配置で IGW から直接外に出る。
- `maxAzs: 2` … ALB の「2AZ必須」制約を満たすため。**NAT無し・EC2 1台なのでコストは増えない**。
- `PUBLIC` のみ … プライベートサブネットを作らない (塀の奥に隠さない = NAT不要)。

### 2. ECS Cluster — 司令塔

```ts
const cluster = new ecs.Cluster(this, "Cluster", { vpc });
```

コンテナを「どこで・何個動かすか」を管理する頭脳。自身はコンテナを載せない。

### 3. ASG (EC2) — コンテナを載せる土台

```ts
const asg = new autoscaling.AutoScalingGroup(this, "Asg", {
  vpc,
  instanceType: new ec2.InstanceType("t3.micro"),
  machineImage: ecs.EcsOptimizedImage.amazonLinux2023(),
  minCapacity: 1,
  maxCapacity: 1,
  vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
  associatePublicIpAddress: true,   // NATなしで ECR/ECS に到達するため
});

const capacityProvider = new ecs.AsgCapacityProvider(this, "CapacityProvider", {
  autoScalingGroup: asg,
});
cluster.addAsgCapacityProvider(capacityProvider);
```

- `t3.micro × 1` … 実際にコンテナが動く EC2。学習用に1台。
- `EcsOptimizedImage` … ECS エージェント入りの専用 AMI。
- `associatePublicIpAddress: true` … 公開IPを付与。パブリックサブネット + 公開IP で **NATなしでも外部(ECR等)に到達**。
- `AsgCapacityProvider` … ASG(EC2の台数管理) と ECS(司令塔) を繋ぐ仲介役。

### 4. TaskDefinition — どう動かすか (ECS固有の設定)

```ts
const taskDefinition = new ecs.Ec2TaskDefinition(this, "TaskDef");

const container = taskDefinition.addContainer("backend", {
  image: ecs.ContainerImage.fromAsset(
    path.join(__dirname, "../../backend/express")
  ),
  memoryLimitMiB: 256,
  environment: { PORT: "3000" },
  logging: ecs.LogDrivers.awsLogs({ streamPrefix: "backend" }),
});

container.addPortMappings({ containerPort: 3000 });
```

- `fromAsset(...)` … **Dockerfile を build → ECR に push → ここで参照** までを `cdk deploy` が自動化。target 未指定なので Dockerfile 末尾の `runner`(本番) ステージが使われる。
- `memoryLimitMiB: 256` … t3.micro(1GB) に収まるサイズ。
- `environment: { PORT: "3000" }` … アプリの listen ポート (`config.port` が読む)。
- `logging: awsLogs` … コンテナの stdout を CloudWatch Logs に送る。
- `containerPort: 3000` … hostPort 未指定なので ECS が**動的ポート**を割当。ALB がその動的ポートに転送する。

### 5. Service — 何個・どう維持するか

```ts
const service = new ecs.Ec2Service(this, "Service", {
  cluster,
  taskDefinition,
  desiredCount: 1,
  minHealthyPercent: 0,       // EC2 1台なのでデプロイ中は旧タスクを止めてから新を起動
  maxHealthyPercent: 100,
  circuitBreaker: { rollback: true },  // 起動失敗を素早く検知し自動ロールバック
});
```

- `desiredCount: 1` … 常に1タスク動かす。
- `minHealthyPercent: 0 / maxHealthyPercent: 100` … EC2 1台構成でデプロイが詰まらないよう「旧を止めて新を起動」。瞬間ダウンするが学習用途では十分。
- `circuitBreaker: { rollback: true }` … タスク起動に失敗した時、**最大3時間ハングを回避**し、自動で前の状態に戻す。

### 6. ALB — 受付・固定URL

```ts
const alb = new elbv2.ApplicationLoadBalancer(this, "Alb", {
  vpc,
  internetFacing: true,
  vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
});

const listener = alb.addListener("Listener", { port: 80, open: false });
listener.connections.allowDefaultPortFrom(
  ec2.Peer.ipv4(props.allowedIp),
  "自分のIPだけ許可"
);

listener.addTargets("Backend", {
  port: 80,
  targets: [service],
  healthCheck: { path: "/api/health", healthyHttpCodes: "200" },
});
```

- `internetFacing: true` … 外部公開の ALB。パブリックサブネットに配置。
- `addListener({ port: 80, open: false })` … 80番で受ける。`open: false` で全開放せず、
- `allowDefaultPortFrom(自分のIP)` … **自分のIPだけ**を許可 (SecurityGroup)。
- `addTargets({ targets: [service] })` … 転送先を ECS サービスに。ALB→EC2 の動的ポートへの許可は **CDK が自動配線**。
- `healthCheck: /api/health` … Redis 断でも 200 を返す作りなのでヘルスチェックを通過できる。

### 7. 出力 — deploy 後にURLを表示

```ts
new cdk.CfnOutput(this, "AlbUrl",    { value: `http://${alb.loadBalancerDnsName}` });
new cdk.CfnOutput(this, "HealthUrl", { value: `http://${alb.loadBalancerDnsName}/api/health` });
```

`cdk deploy` 完了時に、アクセス用の URL がターミナルに表示される。

---

## デプロイ手順

```bash
cd infra

# 1. SSO ログイン (切れていたら)
aws sso login --profile dev

# 2. 初回だけ: CDK の土台 (S3/ECR/IAM) を用意
cdk bootstrap --profile dev

# 3. デプロイ (自分のグローバルIPを自動取得して許可)
cdk deploy -c allowedIp=$(curl -s https://checkip.amazonaws.com)/32 --profile dev

# 4. 確認 (出力された HealthUrl に対して)
curl http://xxxxx.ap-northeast-1.elb.amazonaws.com/api/health

# 5. 終わったら必ず片付け (課金停止)
cdk destroy --profile dev
```

> Docker Desktop を起動した状態で `cdk deploy` すること (イメージをビルドするため)。

### `cdk synth` — デプロイ前のリハーサル (任意)

```bash
cdk synth        # AWSに触らず、CloudFormationテンプレートを生成するだけ
```

- CDKコード (TypeScript) を実行し、結果を `cdk.out/*.template.json` に書き出す。
- 中身は `cdk.json` の `"app": "npx ts-node bin/app.ts"` を走らせている。
- **AWSには一切触らない = 無料・安全**。コードの誤りをデプロイ前に確認できる。
- `cdk deploy` は内部で「synth → AWSへ適用」を行う。`synth` はその前半だけ。
- `cat cdk.out/PracticeBackendStack.template.json` を見ると、約100行のコードが
  CloudFormation の数百行に展開されているのが分かる。

---

## コストの考え方

| 状態 | 費用 |
|---|---|
| `cdk destroy` 済み (触らない間) | **ほぼ $0** (bootstrap の S3/ECR 数円のみ) |
| 使用中 (数時間 × 数回/月) | **月 $1〜2 程度** |
| 消し忘れて放置 (EC2+ALB を24h×1ヶ月) | 約 $28/月 ⚠️ |

**リスクは「destroy し忘れ」だけ**。作業終わりに `cdk destroy` する + 予算アラート($5) で守る。

---

## よくあるハマり

| 症状 | 対処 |
|---|---|
| `cdk bootstrap` で権限エラー | `aws sso login --profile dev` が切れている → 再ログイン |
| deploy で Docker エラー | Docker Desktop が起動しているか確認 |
| curl が繋がらない | ①ヘルスチェック通過待ち(1-2分) ②IPが変わったら再deploy |

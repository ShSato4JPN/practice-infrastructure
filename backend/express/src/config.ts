// 環境変数を一元管理。docker-compose.yml で各値を注入している。
const env = (key: string, fallback: string) => process.env[key] ?? fallback;

export const config = {
  port: Number(process.env.PORT ?? 3000),

  redisUrl: env("REDIS_URL", "redis://localhost:6379"),
  memcachedServers: env("MEMCACHED_SERVERS", "localhost:11211"),

  // 管理者ロールを割り当てるユーザー名 (このユーザーだけ role=admin になる)
  adminUsername: env("ADMIN_USERNAME", "admin"),

  // トークン署名用シークレット (本番では必ず環境変数で上書きすること)
  authSecret: env("AUTH_SECRET", "dev-secret-change-me"),

  aws: {
    // AWS_ENDPOINT が設定されていれば使う(ローカルの LocalStack)。
    // 未設定なら undefined = SDK が本物の AWS エンドポイントを使う(本番)。
    endpoint: process.env.AWS_ENDPOINT || undefined,
    region: env("AWS_REGION", "us-east-1"),
    // 明示的なキーがあれば使う(LocalStack の test/test)。
    // 無ければ undefined = 既定のプロバイダチェーン(ECS タスクロール等)を使う。
    credentials:
      process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
        ? {
            accessKeyId: process.env.AWS_ACCESS_KEY_ID,
            secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
          }
        : undefined,

    // ストレージ / DB
    s3Bucket: env("S3_BUCKET", "practice-bucket"),
    dynamoTable: env("DYNAMO_TABLE", "practice-items"),
    usersTable: env("USERS_TABLE", "practice-users"),
    jobsTable: env("JOBS_TABLE", "practice-jobs"),

    // メッセージング (キュー名で解決 -> URL/ARN は実行時に取得する)
    jobsQueue: env("SQS_JOBS_QUEUE", "practice-jobs-queue"),
    notificationsQueue: env("SQS_NOTIFICATIONS_QUEUE", "practice-notifications-queue"),
    eventsQueue: env("SQS_EVENTS_QUEUE", "practice-events-queue"),
    snsTopic: env("SNS_TOPIC", "practice-job-events"),
    eventBus: env("EVENT_BUS", "practice-bus"),

    // 設定 / 機密
    ssmPrefix: env("SSM_PREFIX", "/practice/app"),
    secretName: env("SECRET_NAME", "practice/app/api-key"),

    // 監視
    logGroup: env("LOG_GROUP", "/practice/app"),

    // サーバーレス
    lambdaName: env("LAMBDA_NAME", "practice-hello"),
    apiGatewayName: env("APIGW_NAME", "practice-api"),
  },
};

// LocalStack の固定アカウントID
export const AWS_ACCOUNT_ID = "000000000000";

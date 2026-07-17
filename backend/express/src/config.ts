// 環境変数を一元管理。docker-compose.yml で各値を注入している。
export const config = {
  port: Number(process.env.PORT ?? 3000),

  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",

  aws: {
    // LocalStack のエンドポイント。本物の AWS を使う場合は undefined にする。
    endpoint: process.env.AWS_ENDPOINT ?? "http://localhost:4566",
    region: process.env.AWS_REGION ?? "us-east-1",
    // LocalStack はダミー認証情報で動く
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "test",
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "test",
    },
    s3Bucket: process.env.S3_BUCKET ?? "practice-bucket",
    dynamoTable: process.env.DYNAMO_TABLE ?? "practice-items",
  },
};

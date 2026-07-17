// AWS SDK v3 クライアント。LocalStack を指すよう endpoint を上書きしている。
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { config } from "../config.js";

const common = {
  region: config.aws.region,
  endpoint: config.aws.endpoint,
  credentials: config.aws.credentials,
};

// forcePathStyle: LocalStack の S3 は path-style URL が必要
export const s3 = new S3Client({ ...common, forcePathStyle: true });

const dynamoClient = new DynamoDBClient(common);
// DocumentClient を使うと JS オブジェクトのまま put/get できて学習しやすい
export const dynamo = DynamoDBDocumentClient.from(dynamoClient);

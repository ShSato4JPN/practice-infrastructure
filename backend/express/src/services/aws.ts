// AWS SDK v3 クライアント群。すべて LocalStack (endpoint 上書き) を指す。
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { SQSClient } from "@aws-sdk/client-sqs";
import { SNSClient } from "@aws-sdk/client-sns";
import { SSMClient } from "@aws-sdk/client-ssm";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { STSClient } from "@aws-sdk/client-sts";
import { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import { LambdaClient } from "@aws-sdk/client-lambda";
import { APIGatewayClient } from "@aws-sdk/client-api-gateway";
import { config } from "../config.js";

const common = {
  region: config.aws.region,
  endpoint: config.aws.endpoint,
  credentials: config.aws.credentials,
};

// forcePathStyle: LocalStack の S3 は path-style URL が必要
export const s3 = new S3Client({ ...common, forcePathStyle: true });

const dynamoClient = new DynamoDBClient(common);
export const dynamo = DynamoDBDocumentClient.from(dynamoClient);

export const sqs = new SQSClient(common);
export const sns = new SNSClient(common);
export const ssm = new SSMClient(common);
export const secrets = new SecretsManagerClient(common);
export const cognito = new CognitoIdentityProviderClient(common);
export const sts = new STSClient(common);
export const logs = new CloudWatchLogsClient(common);
export const eventbridge = new EventBridgeClient(common);
export const lambda = new LambdaClient(common);
export const apigateway = new APIGatewayClient(common);

#!/bin/bash
# =============================================================================
# LocalStack 初期化スクリプト (ready.d で自動実行)
#   学習用システムが使う AWS リソースをすべて作成する。
#   awslocal は LocalStack 同梱の aws CLI ラッパー。
#   ID を取り出すときは `--query ... --output text` を使い jq 依存を避ける。
#   何度実行しても壊れないよう、作成系は `|| true` で保護し ID は再取得する。
# =============================================================================
set -uo pipefail

REGION="us-east-1"
ACCOUNT="000000000000"
arn_sqs() { echo "arn:aws:sqs:${REGION}:${ACCOUNT}:$1"; }

echo "=================== [init] START ==================="

# --- S3 --------------------------------------------------------------------
echo "[init] S3 bucket"
awslocal s3 mb "s3://practice-bucket" --region "$REGION" || true

# --- DynamoDB --------------------------------------------------------------
create_table() {
  local name="$1"; local key="$2"
  awslocal dynamodb create-table \
    --table-name "$name" \
    --attribute-definitions AttributeName="$key",AttributeType=S \
    --key-schema AttributeName="$key",KeyType=HASH \
    --billing-mode PAY_PER_REQUEST --region "$REGION" || true
}
echo "[init] DynamoDB tables"
create_table "practice-items" "id"
create_table "practice-users" "username"
create_table "practice-jobs"  "id"

# --- SQS (DLQ -> jobs / notifications / events) ----------------------------
echo "[init] SQS queues"
awslocal sqs create-queue --queue-name practice-jobs-dlq --region "$REGION" || true
# jobs-queue: 3回失敗したら DLQ へ (redrive policy)
awslocal sqs create-queue --queue-name practice-jobs-queue --region "$REGION" \
  --attributes "{\"RedrivePolicy\":\"{\\\"deadLetterTargetArn\\\":\\\"$(arn_sqs practice-jobs-dlq)\\\",\\\"maxReceiveCount\\\":\\\"3\\\"}\"}" || true
awslocal sqs create-queue --queue-name practice-notifications-queue --region "$REGION" || true
awslocal sqs create-queue --queue-name practice-events-queue --region "$REGION" || true

# --- SNS -> notifications-queue (RawMessageDelivery) -----------------------
echo "[init] SNS topic + subscription"
TOPIC_ARN=$(awslocal sns create-topic --name practice-job-events --region "$REGION" \
  --query 'TopicArn' --output text)
SUB_ARN=$(awslocal sns subscribe \
  --topic-arn "$TOPIC_ARN" \
  --protocol sqs \
  --notification-endpoint "$(arn_sqs practice-notifications-queue)" \
  --return-subscription-arn --region "$REGION" --output text)
# 本文をそのまま SQS に流す (SNS のエンベロープを外す)
awslocal sns set-subscription-attributes \
  --subscription-arn "$SUB_ARN" \
  --attribute-name RawMessageDelivery --attribute-value true --region "$REGION" || true

# --- EventBridge: bus + rule -> events-queue -------------------------------
echo "[init] EventBridge bus + rule"
awslocal events create-event-bus --name practice-bus --region "$REGION" || true
awslocal events put-rule \
  --name practice-job-completed \
  --event-bus-name practice-bus \
  --event-pattern '{"source":["practice.jobs"],"detail-type":["JobCompleted"]}' \
  --region "$REGION" || true
awslocal events put-targets \
  --rule practice-job-completed \
  --event-bus-name practice-bus \
  --targets "Id=1,Arn=$(arn_sqs practice-events-queue)" \
  --region "$REGION" || true

# --- SSM Parameter Store ---------------------------------------------------
echo "[init] SSM parameters"
awslocal ssm put-parameter --name /practice/app/greeting \
  --value "Hello from SSM Parameter Store" --type String --overwrite --region "$REGION" || true
awslocal ssm put-parameter --name /practice/app/feature-flags \
  --value '{"newDashboard":true,"betaWorker":false}' --type String --overwrite --region "$REGION" || true

# --- Secrets Manager -------------------------------------------------------
echo "[init] Secrets Manager"
awslocal secretsmanager create-secret --name practice/app/api-key \
  --secret-string "super-secret-api-key-ABC123" --region "$REGION" \
  || awslocal secretsmanager put-secret-value --secret-id practice/app/api-key \
       --secret-string "super-secret-api-key-ABC123" --region "$REGION" || true

# --- CloudWatch Logs -------------------------------------------------------
echo "[init] CloudWatch Logs group"
awslocal logs create-log-group --log-group-name /practice/app --region "$REGION" || true

# --- Cognito (User Pool + Client) ------------------------------------------
echo "[init] Cognito user pool + client"
POOL_ID=$(awslocal cognito-idp create-user-pool \
  --pool-name practice-pool \
  --policies '{"PasswordPolicy":{"MinimumLength":8,"RequireUppercase":false,"RequireLowercase":false,"RequireNumbers":false,"RequireSymbols":false}}' \
  --region "$REGION" --query 'UserPool.Id' --output text 2>/dev/null)
if [ -z "${POOL_ID:-}" ] || [ "$POOL_ID" = "None" ]; then
  POOL_ID=$(awslocal cognito-idp list-user-pools --max-results 60 --region "$REGION" \
    --query "UserPools[?Name=='practice-pool'].Id | [0]" --output text)
fi
echo "[init]   pool id = $POOL_ID"
awslocal cognito-idp create-user-pool-client \
  --user-pool-id "$POOL_ID" \
  --client-name practice-client \
  --no-generate-secret \
  --explicit-auth-flows ALLOW_USER_PASSWORD_AUTH ALLOW_REFRESH_TOKEN_AUTH \
  --region "$REGION" >/dev/null 2>&1 || true

# --- Lambda (hot-reload で ./lambda/hello を実行) --------------------------
echo "[init] Lambda function"
awslocal iam create-role --role-name practice-lambda-role \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' \
  --region "$REGION" >/dev/null 2>&1 || true
awslocal lambda create-function \
  --function-name practice-hello \
  --runtime nodejs20.x \
  --handler index.handler \
  --role "arn:aws:iam::${ACCOUNT}:role/practice-lambda-role" \
  --code S3Bucket=hot-reload,S3Key=/opt/code/lambda/hello \
  --timeout 15 --region "$REGION" >/dev/null 2>&1 || true

# --- API Gateway (REST) -> Lambda proxy /hello -----------------------------
echo "[init] API Gateway REST API"
API_ID=$(awslocal apigateway get-rest-apis --region "$REGION" \
  --query "items[?name=='practice-api'].id | [0]" --output text 2>/dev/null)
if [ -z "${API_ID:-}" ] || [ "$API_ID" = "None" ]; then
  API_ID=$(awslocal apigateway create-rest-api --name practice-api --region "$REGION" \
    --query 'id' --output text)
  ROOT_ID=$(awslocal apigateway get-resources --rest-api-id "$API_ID" --region "$REGION" \
    --query "items[?path=='/'].id | [0]" --output text)
  RES_ID=$(awslocal apigateway create-resource --rest-api-id "$API_ID" \
    --parent-id "$ROOT_ID" --path-part hello --region "$REGION" --query 'id' --output text)
  awslocal apigateway put-method --rest-api-id "$API_ID" --resource-id "$RES_ID" \
    --http-method GET --authorization-type NONE --region "$REGION" >/dev/null
  awslocal apigateway put-integration --rest-api-id "$API_ID" --resource-id "$RES_ID" \
    --http-method GET --type AWS_PROXY --integration-http-method POST \
    --uri "arn:aws:apigateway:${REGION}:lambda:path/2015-03-31/functions/arn:aws:lambda:${REGION}:${ACCOUNT}:function:practice-hello/invocations" \
    --region "$REGION" >/dev/null
  awslocal apigateway create-deployment --rest-api-id "$API_ID" \
    --stage-name dev --region "$REGION" >/dev/null
  awslocal lambda add-permission --function-name practice-hello \
    --statement-id apigw --action lambda:InvokeFunction \
    --principal apigateway.amazonaws.com --region "$REGION" >/dev/null 2>&1 || true
fi
echo "[init]   api id = $API_ID  (invoke: /restapis/${API_ID}/dev/_user_request_/hello)"

echo "=================== [init] DONE ===================="

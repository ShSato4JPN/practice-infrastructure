#!/bin/bash
# =============================================================================
# LocalStack 初期化スクリプト
#   コンテナ起動完了時 (ready.d) に自動実行され、学習に使う AWS リソースを作成。
#   awslocal は LocalStack イメージに同梱された aws CLI ラッパー。
# =============================================================================
set -euo pipefail

REGION="us-east-1"
BUCKET="practice-bucket"
TABLE="practice-items"

echo "[init] Creating S3 bucket: ${BUCKET}"
awslocal s3 mb "s3://${BUCKET}" --region "${REGION}" || true

echo "[init] Creating DynamoDB table: ${TABLE}"
awslocal dynamodb create-table \
  --table-name "${TABLE}" \
  --attribute-definitions AttributeName=id,AttributeType=S \
  --key-schema AttributeName=id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region "${REGION}" || true

echo "[init] Done. Resources are ready."

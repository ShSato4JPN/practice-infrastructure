# 学習用インフラ環境 便利コマンド集
# 使い方: make up / make down / make logs など

.PHONY: up down build logs ps restart clean aws-s3 aws-dynamo redis-cli backend-logs

## 全サービスをビルドして起動
up:
	docker compose up --build

## バックグラウンドで起動
upd:
	docker compose up --build -d

## 停止・削除
down:
	docker compose down

## イメージ再ビルド
build:
	docker compose build

## 全ログを追跡
logs:
	docker compose logs -f

## バックエンドのログのみ
backend-logs:
	docker compose logs -f backend

## 稼働状況
ps:
	docker compose ps

## 再起動
restart:
	docker compose restart

## ボリューム含め完全削除
clean:
	docker compose down -v

## LocalStack の S3 バケット一覧を確認 (awslocal 相当を curl で)
aws-s3:
	docker compose exec localstack awslocal s3 ls

## LocalStack の DynamoDB テーブル一覧を確認
aws-dynamo:
	docker compose exec localstack awslocal dynamodb list-tables

## SQS キュー一覧
aws-sqs:
	docker compose exec localstack awslocal sqs list-queues

## CloudWatch Logs を追跡
aws-logs:
	docker compose exec localstack awslocal logs tail /practice/app --follow

## Redis CLI に接続
redis-cli:
	docker compose exec redis redis-cli

## Memcached の統計情報を表示 (ヒット/ミス数 get_hits, get_misses など)
memcached-stats:
	docker compose exec memcached sh -c 'printf "stats\r\nquit\r\n" | nc -w1 localhost 11211'

## ワーカーのログのみ
worker-logs:
	docker compose logs -f worker

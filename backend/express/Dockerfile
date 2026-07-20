# =============================================================================
# backend 用 Dockerfile (マルチステージ / dev と本番を1ファイルで両立)
#
#   dev    : tsx watch でホットリロード起動   -> docker-compose が使う
#   runner : node dist で本番起動 (軽量)        -> CDK / ECS が使う (デフォルト)
#
# 使い分け:
#   開発  : docker compose (build.target: dev で dev ステージを選ぶ)
#   本番  : docker build backend/express      (target 未指定 = 最後の runner)
#
# メモ：
# docker-compose.yml の target=dev を設定しない場合、一番最後に定義されている runner が選択される。
# runner の場合はビルドされて最適化された dist/index.js が実行されるのでホットリロードが効かないので target=dev が必要
# =============================================================================

# ---- base: 依存の定義だけ共有 --------------------------------------------
FROM node:20-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./

# ---- dev: 開発サーバ (tsx watch) -----------------------------------------
# ソースは compose の volume で上書きされる前提。単体ビルドでも動くよう COPY も残す。
FROM base AS dev
RUN npm ci
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ---- builder: TypeScript を tsc でコンパイル (src -> dist) ----------------
FROM base AS builder
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---- prod-deps: 本番依存だけを別途インストール (dev 依存を除外) -----------
FROM base AS prod-deps
RUN npm ci --omit=dev

# ---- runner: 本番の最終イメージ (dist + 本番依存だけ) ---------------------
# ステージを最後に置くことで、target 未指定の docker build はこれを選ぶ。
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder   /app/dist         ./dist
COPY package.json ./
USER node
# ← ドキュメント (実際の公開はしない)
EXPOSE 3000
CMD ["node", "dist/index.js"]

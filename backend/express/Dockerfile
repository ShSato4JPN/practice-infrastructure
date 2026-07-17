# 学習用のため開発サーバ (tsx watch) をそのまま動かすシンプルな構成。
# 本番向けにする場合は multi-stage build + npm run build + node dist を使う。
FROM node:20-alpine

WORKDIR /app

# 依存だけ先にインストールしてレイヤキャッシュを効かせる
COPY package.json ./
RUN npm install

# ソースをコピー (開発時は docker-compose の volume で上書きされる)
COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev"]

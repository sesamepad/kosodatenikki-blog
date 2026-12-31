# ====== ビルドステージ ======
FROM node:22-bookworm AS builder

# 作業ディレクトリ
WORKDIR /app

# package と tsconfig をコピー
COPY package*.json tsconfig*.json ./

# 依存関係インストール
RUN npm ci

# ソースコードをコピー（本番データを除く）
COPY ./src ./src
COPY ./etc ./etc

# TypeScript ビルド
RUN npm run build

# ====== 本番依存インストールステージ ======
FROM node:22-bookworm AS prod-deps

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

# ====== 実行ステージ ======
FROM node:22-bookworm-slim

WORKDIR /app

# 本番依存関係とビルド成果物をコピー
COPY package*.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/etc ./etc

# sqlite3 CLI（初回 DB 初期化用）および日本語フォント（OGP 画像自動生成用・IPA Font License v1.0）を導入
RUN apt-get update \
  && apt-get install -y --no-install-recommends sqlite3 fonts-ipafont-gothic fontconfig \
  && fc-cache -fv \
  && rm -rf /var/lib/apt/lists/*

# SQLファイルもコピー（scheduler・初回初期化用）
RUN mkdir -p ./dist/db
COPY ./src/db/schema.sql ./dist/db/schema.sql

# エントリポイント設定
RUN chmod +x /app/etc/entrypoint.sh
ENTRYPOINT ["/app/etc/entrypoint.sh"]

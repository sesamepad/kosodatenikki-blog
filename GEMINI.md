# GEMINI.md - kosodatenikki-blog プロジェクトガイド

このファイルは、`kosodatenikki-blog` リポジトリで作業する AI エージェントおよび開発者向けのプロジェクト固有ルールと構成リファレンスです。

---

## 1. プロジェクト概要

子育て日記ブログ（`kosodatenikki.jp`）のフルスタック Web アプリケーションです。

- **Frontend**: React 19 + Vite 7 + TypeScript（本番は Nginx で SPA 配信・`/api/` リバースプロキシ）
- **Backend**: Express 5 + TypeScript + SQLite（`better-sqlite3`、ポート `3001`、REST API および管理画面用 API）
- **Scheduler**: `node-cron` による定期バッチ実行コンテナ（アクセスログ集計・人気記事集計・失効トークン削除）
- **本番運用**: ARM64 環境（`linux/arm64`）上で `docker-compose.yml`（`frontend` / `backend` / `scheduler` / `cloudflared`）により稼働

---

## 2. ディレクトリ構成

```text
kosodatenikki-blog/
├── .github/workflows/
│   └── deploy.yml              # main push 時のマルチアーキテクチャ Docker ビルド & Docker Hub push
├── backend/
│   ├── Dockerfile              # Node 22 マルチステージビルド（builder -> slim + sqlite3）
│   ├── package.json            # CommonJS / Express / SQLite / TypeScript
│   ├── tsconfig.json           # tsc ビルド設定（strict: true, outDir: ./dist）
│   ├── tsconfig.build.json     # NodeNext 設定ファイル（参考）
│   ├── etc/entrypoint.sh       # 起動時に /app/data/blog.db を schema.sql から自動初期化
│   ├── data/                   # SQLite DB・集計データ格納先（.gitkeep 以外 git 管理外）
│   ├── posts/                  # 記事 Markdown・画像格納先（.gitkeep 以外 git 管理外）
│   └── src/
│       ├── index.ts            # Express API エントリポイント（:3001）
│       ├── db.ts               # DB 接続ユーティリティ
│       ├── db/schema.sql       # SQLite テーブル定義（初回起動時に自動適用）
│       ├── middleware/         # JWT 認証ミドルウェア等
│       ├── routes/             # 公開 API（posts, post, relationPosts, contact）
│       │   └── admin/          # 管理 API（認証・記事/下書き・カテゴリ・タグ・画像/サムネイル）
│       ├── scheduler/          # node-cron スケジューラー（scheduler.ts）
│       ├── scripts/            # 定期バッチスクリプト群（accessLogBatch, popularPosts, cleadRevokedTokens）
│       └── utils/              # 共通ユーティリティ（jws, categoryList, tagList）
├── frontend/
│   ├── Dockerfile              # Node 22 で Vite ビルド -> nginx:alpine で配信
│   ├── eslint.config.js        # ESLint 設定（Flat Config）
│   ├── package.json            # ESM / React 19 / Vite 7 / TypeScript / ESLint 9
│   ├── vite.config.ts          # Vite 設定（@ -> ./src エイリアス、開発時 /api プロキシ）
│   ├── tsconfig.json           # Project References（tsconfig.app.json / tsconfig.node.json）
│   ├── nginx/default.conf      # SPA フォールバック、/api/ プロキシ、/data/ 静的配信
│   ├── .env.production         # 本番 API ベース URL（VITE_API_BASE_URL）
│   ├── public/                 # 静的公開ファイル（ads.txt 等）
│   └── src/
│       ├── auth/               # 認証コンテキスト・ProtectedRoute
│       ├── components/         # UI コンポーネント（admin / common / desktop / mobile）
│       ├── hooks/              # カスタムフック（useIsMobile 等）
│       ├── layouts/            # レイアウト（AdminLayout / DesktopLayout / MobileLayout）
│       ├── pages/              # ページ（admin / common / desktop / mobile）
│       ├── routes/             # ルーティング（AdminRoutes / PublicRoutes）
│       ├── styles/             # CSS（admin / common / desktop / mobile）
│       ├── types/              # 型定義
│       └── assets/             # 画像・アイコン素材
├── docker-compose.yml          # 本番コンテナ構成（frontend, backend, scheduler, cloudflared）
├── .editorconfig               # フォーマット規約（space 2, LF, UTF-8）
└── README.md                   # 本番サーバーへのデプロイ手順
```

---

## 3. Git 運用・PR 作成ルール（厳守）

### 3.1 `main` ブランチへの直接プッシュ禁止

- **`main` ブランチへの直接コミットおよび直接プッシュ（`git push origin main`）は厳禁** です。
- `.github/workflows/deploy.yml` により、`main` への push は即座に本番用 `:latest` Docker イメージのビルド＆Docker Hub へのプッシュをトリガーします。
- 変更作業を行う際は、必ず最新の `main` から作業用ブランチを作成してください。
  - ブランチ命名例: `feature/<機能名>`, `fix/<修正内容>`, `chore/<作業内容>`, `docs/<ドキュメント内容>`

### 3.2 Pull Request 作成ルール（`gh pr create`）

- 作業および検証が完了したら、作業ブランチをリモートへ push し、`gh pr create` を使用して `main` 向けの Pull Request を作成してください。
  ```bash
  git push -u origin <branch-name>
  gh pr create --base main --title "<簡潔なタイトル>" --body "<変更概要・変更点・確認結果>"
  ```
- PR の本文には最低限以下を記載してください:
  - 変更の目的・背景
  - 主な変更内容
  - 実行したビルド・Lint・テスト等の確認結果
- ユーザーからの明示的な指示がない限り、PR を自動でマージしないでください。

---

## 4. テスト・ビルド・Lint 確認ルール（厳守）

現在 `.github/workflows/deploy.yml` には PR 時の自動テスト・Lint・ビルド検証ジョブが含まれていません。そのため、**コミット・PR 作成前に必ずローカルで以下の検証を実施し、すべて成功することを確認** してください。

### 4.1 Frontend（`frontend/` を変更した場合）

```bash
cd frontend
npm run build   # tsc -b && vite build（型チェック + 本番ビルド）
npm run lint    # eslint .（静的解析）
```

- 開発サーバー確認が必要な場合: `npm run dev`（`vite --host`）または `npm run preview`

### 4.2 Backend（`backend/` を変更した場合）

```bash
cd backend
npm run build   # tsc（TypeScript コンパイル + 型チェック）
```

- 開発サーバー起動確認が必要な場合: `npm run dev`（`tsx watch src/index.ts`）

### 4.3 テスト実行について

- 現時点では `backend/package.json` の `npm test` は未実装（`Error: no test specified` で `exit 1`）であり、`frontend/package.json` にも `test` スクリプトは定義されていません。
- テストスイートが導入・追加された場合は、PR 作成前に必ず該当の `npm test` を実行して全件パスすることを確認してください。
- テスト未整備の領域を変更した場合は、ビルド・型チェック・Lint に加え、変更箇所に応じた動作確認（API 疎通、UI レンダリング、バッチ実行など）を行い、確認結果を PR に記載してください。

### 4.4 Docker / インフラ設定を変更した場合

- `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`, `backend/etc/entrypoint.sh`, `frontend/nginx/default.conf`, `backend/src/db/schema.sql` を変更した場合は、可能な限りローカルで `docker build` が通ることを確認してください。
  ```bash
  docker build -t blog-backend-check ./backend
  docker build -t blog-frontend-check ./frontend
  ```

---

## 5. CI/CD とデプロイ構成の注意点

- **GitHub Actions (`.github/workflows/deploy.yml`)**:
  - `main` ブランチへの push で起動し、Docker Buildx により `linux/amd64,linux/arm64` 向けに以下 3 イメージをビルド＆Docker Hub へ push します:
    - `${DOCKERHUB_USERNAME}/blog-backend:latest`（context: `./backend`）
    - `${DOCKERHUB_USERNAME}/blog-scheduler:latest`（context: `./backend`）
    - `${DOCKERHUB_USERNAME}/blog-frontend:latest`（context: `./frontend`）
- **Docker イメージ仕様**:
  - `backend/Dockerfile`: ビルドステージ `node:22-bookworm` → 本番依存インストールステージ `node:22-bookworm` → 実行ステージ `node:22-bookworm-slim`（`sqlite3` CLI を導入し `src/db/schema.sql` を `dist/db/schema.sql` にコピー、`entrypoint.sh` 経由で起動）。
  - `frontend/Dockerfile`: ビルドステージ `node:22-alpine` → 実行ステージ `nginx:alpine`（`dist/` を `/usr/share/nginx/html` へ、`nginx/default.conf` を `/etc/nginx/conf.d/default.conf` へ配置）。
  - `docker-compose.yml` では `backend` と `scheduler` の両方が `sesame830/blog-backend:latest` を利用し、`command` を切り替えて起動します。
- **本番反映**:
  - 正しい反映順序は **`main` マージ → GitHub Actions による Docker Hub へのイメージ配信完了 → オンプレサーバーでのコンテナ更新** である。
  - ユーザーから明示的に本番デプロイの指示があった場合のみ（指示がない限り自動デプロイしないこと）、以下の手順で本番反映を行う:
    1. `gh run list --workflow=deploy.yml --limit 1`（または `gh run watch`）を実行し、最新の `main` マージに対する GitHub Actions ワークフローが `completed` / `success` になっていることを確認する。ビルド中の場合は完了まで待機する。
    2. 配信完了を確認した後、SSH 経由でオンプレサーバー上のデプロイスクリプトを実行する。
       ```bash
       ssh -p 2222 sesame@rpi "sudo /usr/local/bin/deploy-blog.sh"
       ```

---

## 6. コーディング規約・実装時の注意事項

- **フォーマット（`.editorconfig` / `.vscode/settings.json`）**:
  - インデント: 半角スペース 2 文字
  - 改行コード: `LF`（`\n`）
  - 文字コード: `UTF-8`
  - 末尾の余分な空白を削除し、ファイル末尾に改行を入れる
  - TypeScript / JavaScript の文字列はダブルクォート（`"`）を基調とする
- **TypeScript 厳格設定**:
  - Frontend（`tsconfig.app.json`）は `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `verbatimModuleSyntax: true` が有効です。型インポートには `import type` を使用し、未使用の変数・引数を残さないでください。
  - Backend（`tsconfig.json`）は `strict: true`, `module: "commonjs"` です。
- **Desktop / Mobile 分離設計**:
  - Frontend の `pages/`, `components/`, `layouts/`, `styles/` は `desktop/`・`mobile/`・`common/`・`admin/` に分離されています。UI や表示ロジックを修正する際は、デスクトップ版・モバイル版双方への影響を必ず確認してください。
- **Scheduler スクリプトのパス整合性**:
  - `backend/src/scheduler/scheduler.ts` はコンパイル後の `./dist/scripts/*.js` を `exec` で直接呼び出しています（例: `cleadRevokedTokens.js`）。`backend/src/scripts/` のファイル名や出力先を変更する場合は `scheduler.ts` も合わせて更新してください。
- **機密情報・永続データの取り扱い**:
  - `.env`、`backend/.env.production`、`backend/data/*`、`backend/posts/*`、認証情報（JWT 秘密鍵、SMTP パスワード、Cloudflare 証明書等）は絶対にコミットしないでください（`frontend/.env.production` のみ公開 URL 定義として Git 管理対象です）。

---

## 7. 進捗の記録（必須）

- 作業の区切り（コミット前）に、必ずリポジトリ直下の `STATUS.md` を更新すること。
  - 進行中: 今やっていることと状態を1行で
  - 完了（直近）: 終わったこと、検証方法、日付
  - 次にやること: 優先順に最大5件
  - 詰まっている点・判断待ち: 論点と選択肢
- コミットメッセージは「何を・なぜ」が分かる形にすること。
- 方針判断が必要な論点は、勝手に決めず `STATUS.md` の「判断待ち」に選択肢付きで残すこと。
- `STATUS.md` には確定した事実だけを書き、推測は「(推測)」と明記すること。
- 「完了」は検証まで終わったものだけ入れること。古い完了項目は月1回程度で削ること（履歴は Git が持つ）。

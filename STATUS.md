# STATUS

最終更新: 2026-12-16
現在の目標: 残タスク2件（アクセス解析ダッシュボード、AdSense審査対応）を進められる状態にする。残タスクの正は Google Tasks の【ブログ開発】で、本ファイルと同期する

## 進行中
- [ ] Google AdSense 審査通過に向けた対応（Issue #27・PR レビュー・マージ・本番反映・再申請待ち）

## 完了（直近）
- 2026-12-16 Google AdSense 審査通過に向けたクローラー対策・初期 HTML 注入・ポリシー整備（Issue #27・PR 作成済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、`/robots.txt`（`text/plain`）・`/sitemap.xml`（公開記事 XML）・記事／主要ページの初期 HTML（`title`/`description`/`canonical`/OGP/JSON-LD/本文 HTML・404 応答・XSS エスケープ）を検証、本番公開記事（全21件中16件完了・残り5件は一時503）を読み取り専用 Gemini チェックで点検
- 2026-12-16 アクセス計測基盤の見直し＋管理画面アクセス解析ダッシュボード実装（Issue #25・PR #26 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB での自動マイグレーション・旧/新ログ混在集計・冪等性・保持期間・ボット除外・生IP非保存・`GET /api/admin/analytics` を検証
- 2026-12-16 進捗同期の仕組みづくり — 本ファイルと `GEMINI.md` の進捗記録ルールを追加（PR #22 マージ済み）、本番デプロイと公開サイト・APIの200応答を確認
- 2026-12-12 Gemini 記事チェックのデフォルトモデルを gemini-3.5-flash-lite に更新（PR #21 マージ済み）
- 2026-12-12 Gemini API を使ったエディター記事チェック機能を追加（PR #20 マージ済み）
- 2026-12-11 カード表示用抜粋文の編集機能と管理エディター UX の向上（PR #19 マージ済み）
- 2026-12-11 ブログの初期表示・API レスポンス・SQLite クエリを最適化（PR #18 マージ済み）
- 2026-12-11 フロントエンド・バックエンドの重複ロジック共通化、型厳格化、既存バグ修正（PR #17 マージ済み）

## 次にやること（優先順）
1. Issue #27 PR のレビュー・マージおよび本番反映（明示指示後に Muse 側で実施）
2. 本番反映後、`/robots.txt`・`/sitemap.xml`・記事初期 HTML の疎通確認、Google Search Console へのサイトマップ送信・インデックス確認
3. 記事コンテンツの軽微な品質改善（`#52` の `NISU`→`NICU` 修正、短め記事 `#53`/`#67` の加筆検討、空カテゴリ「料理」の扱い決定）後、伊藤さんが AdSense 管理画面から再申請

## 詰まっている点・判断待ち
- 空カテゴリ「料理」（公開記事0件）の扱い — 案A: 再申請前に料理カテゴリ記事を1〜2件公開する / 案B: 記事ができるまでヘッダーの「料理」リンクを一時非表示にする（決めるのは伊藤さん）
- 本番 `.env.production` への `ACCESS_LOG_SALT` 個別設定要否 — 案A（推奨）: ランダム64文字を設定 / 案B: 未設定のまま `JWT_SECRET` フォールバックで運用（そのままでも動作）

## デプロイ・注意
- `main` への直接プッシュは禁止。作業ブランチから PR を作成する（`GEMINI.md` 3章）
- `main` マージで GitHub Actions が Docker イメージをビルド＆Docker Hub へ push する。本番反映は明示指示があった場合のみ
- 機密情報・永続データ（`.env`、`backend/data/*`、`backend/posts/*` 等）はコミットしない

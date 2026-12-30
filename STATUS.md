# STATUS

最終更新: 2026-12-31
現在の目標: アップロード画像の自動最適化（Issue #35）、Google Drive 自動バックアップ本番設定（Issue #41）、AdSense 再申請の仕上げ。残タスクの正は Google Tasks の【ブログ開発】で、本ファイルと同期する

## 進行中
- [ ] アップロード画像の自動最適化（Issue #35・PR レビュー・方針確定・マージ待ち）
- [ ] DB・画像の Google Drive 自動バックアップ＋復旧手順（Issue #41・PR #43 マージ済み、本番 rclone 認証・systemd timer セットアップ待ち）

## 完了（直近）
- 2026-12-31 アップロード画像の自動最適化（リサイズ・EXIF回転＆メタデータ除去・新規アップロード WebP 変換・サムネイル `cover.jpg` 最適化・失敗時フォールバック）を実装（Issue #35・PR 作成済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト画像（大/小 JPEG・EXIF回転＋GPS付き・透過 PNG・アニメ GIF・サムネイル・破損画像）で実測検証
- 2026-12-29 DB・画像の自動バックアップ＆復旧基盤を実装（Issue #41・PR #43 マージ済み） — `backend` `npm run build`、テスト用データによるオンライン SQLite スナップショット・暗号化・世代削除・リストア往復を検証
- 2026-12-28 エディターのハイブリッド自動一時保存機能（案A: `localStorage` 2秒退避＋ページ離脱時フラッシュ＋新規/下書きのみ30秒サーバー自動保存＋復元バナー）を実装（PR #29 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、API・ヘルパーを検証
- 2026-12-16 Google AdSense 審査通過に向けたクローラー対策・初期 HTML 注入・ポリシー整備（Issue #27・PR #28 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、`/robots.txt`・`/sitemap.xml`・初期 HTML 注入を検証
- 2026-12-16 アクセス計測基盤の見直し＋管理画面アクセス解析ダッシュボード実装（Issue #25・PR #26 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB での集計・冪等性・API を検証
- 2026-12-16 進捗同期の仕組みづくり — 本ファイルと `GEMINI.md` の進捗記録ルールを追加（PR #22 マージ済み）、本番デプロイと公開サイト・APIの200応答を確認

## 次にやること（優先順）
1. Issue #35 PR のレビュー・方針確定・マージおよび本番反映（明示指示後に実施）
2. Issue #41 の方針確定後、本番 Raspberry Pi で `rclone` 認証・`/etc/blog-backup/backup.env` 設定・`systemd timer` 登録・初回手動テスト実行を行う
3. 本番反映後、`/robots.txt`・`/sitemap.xml`・記事初期 HTML の疎通確認、Google Search Console へのサイトマップ送信・インデックス確認
4. 記事コンテンツの軽微な品質改善（`#52` の `NISU`→`NICU` 修正、短め記事 `#53`/`#67` の加筆検討、空カテゴリ「料理」の扱い決定）後、伊藤さんが AdSense 管理画面から再申請

## 詰まっている点・判断待ち
- 画像最適化の最大幅・WebP 採用・元画像保持（Issue #35） — 最大幅: 案A（推奨デフォルト）本文 1920px / サムネイル 1200px vs 案B 本文 1600px / サムネイル 1200px。WebP: 案A（推奨デフォルト）新規本文画像は WebP 変換（サムネイルは OGP・既存URL互換のため `cover.jpg` JPEG 最適化） vs 案B `IMAGE_WEBP_ENABLED=false` で JPEG/PNG 最適化のみ。元画像: 案A（推奨デフォルト）最適化後のみ保存（SD容量節約） vs 案B 元画像も別保存。決めるのは伊藤さん
- 既存アップロード画像への一括最適化適用（Issue #35） — 案A（推奨）: 新規アップロードから段階適用し、既存画像はそのまま維持（本 PR 方針）／案B: Google Drive バックアップ完了後に、拡張子を変えない既存 JPEG/PNG の再圧縮・リサイズ専用バッチを別 PR で実施。決めるのは伊藤さん
- バックアップの暗号化方式（Issue #41） — 案A（推奨）: `rclone-crypt`（Google Drive 上に暗号化リモートを重ねる）／案B: `openssl`（ローカルで `.tar.gz.enc` に AES-256-CBC PBKDF2 暗号化してから転送）／案C: 暗号化なし（秘密情報を含めない場合のみ可）。決めるのは伊藤さん
- バックアップ世代数（Issue #41） — 案A（推奨デフォルト）: 日次 30 世代 ＋ 月次 12 世代（計 42 世代）／案B: 日次 14 世代 ＋ 月次 6 世代。決めるのは伊藤さん
- `.env.production` 等秘密情報のバックアップ含否（Issue #41） — 案A（推奨デフォルト）: 含めない（パスワードマネージャー等で別管理）／案B: 暗号化（案A または 案B）を有効にした上で含める（平文保存はスクリプトで禁止済み）。決めるのは伊藤さん
- 空カテゴリ「料理」（公開記事0件）の扱い — 案A: 再申請前に料理カテゴリ記事を1〜2件公開する / 案B: 記事ができるまでヘッダーの「料理」リンクを一時非表示にする（決めるのは伊藤さん）
- 本番 `.env.production` への `ACCESS_LOG_SALT` 個別設定要否 — 案A（推奨）: ランダム64文字を設定 / 案B: 未設定のまま `JWT_SECRET` フォールバックで運用（そのままでも動作）

## デプロイ・注意
- `main` への直接プッシュは禁止。作業ブランチから PR を作成する（`GEMINI.md` 3章）
- `main` マージで GitHub Actions が Docker イメージをビルド＆Docker Hub へ push する。本番反映は明示指示があった場合のみ
- 機密情報・永続データ（`.env`、`backend/data/*`、`backend/posts/*` 等）はコミットしない

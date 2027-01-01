# STATUS

最終更新: 2027-01-02
現在の目標: リンク切れ・画像欠落定期チェック（Issue #42）、Google Drive 自動バックアップ本番設定（Issue #41）、最新 `main` の本番反映、AdSense 再申請の仕上げ。残タスクの正は Google Tasks の【ブログ開発】で、本ファイルと同期する

## 進行中
- [ ] リンク切れ・画像欠落の定期チェック（Issue #42、ブランチ `feat/link-check`・PRレビュー・マージ待ち）
- [ ] RSS フィード配信（`/feed.xml`・Issue #34、PR #51 マージ済み・本番反映待ち）
- [ ] 執筆・運用機能（記事の予約投稿 #37・期限付き下書きプレビュー共有リンク #38、PR #50 マージ済み・本番反映待ち）
- [ ] 記事表示・SEO 改善（記事内目次 #31・パンくず＋BreadcrumbList JSON-LD #39・OGP画像自動生成 #36、PR #48 マージ済み・本番反映待ち）
- [ ] 読者導線強化（記事キーワード検索 #30・前後記事ナビ #32・関連記事精度改善 #40、PR #47 マージ済み・本番反映待ち）
- [ ] DB・画像の Google Drive 自動バックアップ＋復旧手順（Issue #41・PR #43 マージ済み、本番 rclone 認証・systemd timer セットアップ待ち）

## 完了（直近）
- 2027-01-02 リンク切れ・画像欠落の定期チェック（Issue #42: 毎週日曜 03:00 JST 自動実行・公開記事のみ対象・内部リンク/ローカル画像は DB/FS 直接確認・外部 URL は同時実行2/同一ホスト1秒間隔/10秒タイムアウト/5xx1回リトライ/HEAD→GETフォールバック/リダイレクト5ホップ/明示UA・403等は「要確認」分離・直近12回保持・管理画面専用ページ `/admin/link-check`＋手動実行＋多重実行防止）を実装（ブランチ `feat/link-check`、推奨デフォルト採用・伊藤さん未確認） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB＋ローカルモック HTTP サーバーでの非破壊マイグレーション・壊れたリンク/欠落画像検出・正常非混入・403要確認分類・HEAD→GET/リダイレクト/5xxリトライ/タイムアウト/ホスト間隔・下書き/予約中除外・409多重実行防止・既存ページ回帰を検証
- 2027-01-02 RSS 2.0 フィード配信（Issue #34: `/feed.xml` 直近20件・抜粋のみ・`guid isPermaLink="true"`・RFC 822 `+0900` JST・XMLエスケープ＋制御文字除去・`application/rss+xml; charset=utf-8`・`public, max-age=600`・Nginx プロキシ追加・初期HTML `<link rel="alternate" type="application/rss+xml">` 注入・フッターUI変更なし）を実装・方針確定（PR #51 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB での厳格 XML パース・20件制限/新着順・下書き/予約中/取り下げ除外・特殊文字エスケープ・canonical URL一致・初期HTML alternate リンク・既存ページ回帰を検証
- 2027-01-01 執筆・運用機能（記事の予約投稿 #37［JST統一 `YYYY-MM-DDTHH:mm:ss+09:00`・毎分cron公開・過去日時400エラー・公開日時は予定日時記録・自動一時保存と非競合］・期限付き下書きプレビュー共有リンク #38［256-bit `base64url` トークン・SHA-256 ハッシュ保存・デフォルト72h（24h/72h/7日/30日）・即時失効・公開/削除後404・トークン検証付き未ログイン画像配信・確認用バナー付きプレビュー・`noindex, nofollow` SSR/Nginx/ヘッダー・レート制限］）を実装・方針確定（PR #50 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB でのマイグレーション・予約公開前後/JST/遅延公開/取消・プレビュー発行/ハッシュ保存/未ログイン画像/期限切れ/失効/公開後404・既存ページ回帰を検証
- 2027-01-01 記事表示・SEO 改善（記事内目次自動生成 #31［h2/h3・2件未満非表示・連番ID `section-N`・本文冒頭折りたたみ初期展開・SSR出力あり］・パンくずリスト＋`BreadcrumbList` JSON-LD #39［記事/カテゴリ/タグ/固定ページ］・OGP画像自動生成 #36［1200×630 PNG・`cover.jpg`優先・ライムグリーン基調カード・`fonts-ipafont-gothic`・キャッシュ＆記事更新追随・下書き404］）を実装・方針確定（PR #48 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB での SSR/API/OGP画像生成（1200×630 PNG・キャッシュ更新・下書き404）・JSON-LD妥当性・FE/BE目次抽出一致・既存ページ回帰を検証
- 2027-01-01 読者導線強化（記事キーワード検索 #30［新着順・Markdown記法除去本文］・前後記事ナビゲーション #32［関連記事の前・文言「← 古い記事 / 新しい記事 →」］・関連記事スコアリング改善 #40［共通タグ×10＋同カテゴリ×6＋新しさ最大3点］）を実装・方針確定（PR #47 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB での検索・前後ナビ・関連記事・既存ページ回帰を検証
- 2026-12-31 アップロード画像の自動最適化（最大幅 本文1920px/サムネイル1200px・EXIF回転＆メタデータ除去・新規本文WebP変換・サムネイル`cover.jpg`最適化・最適化後のみ保存・新規分から段階適用・失敗時フォールバック）を実装（Issue #35・PR #45 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト画像で実測検証
- 2026-12-29 DB・画像の自動バックアップ＆復旧基盤を実装（Issue #41・PR #43 マージ済み） — `backend` `npm run build`、テスト用データによるオンライン SQLite スナップショット・暗号化・世代削除・リストア往復を検証
- 2026-12-28 エディターのハイブリッド自動一時保存機能（案A: `localStorage` 2秒退避＋ページ離脱時フラッシュ＋新規/下書きのみ30秒サーバー自動保存＋復元バナー）を実装（PR #29 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、API・ヘルパーを検証
- 2026-12-16 Google AdSense 審査通過に向けたクローラー対策・初期 HTML 注入・ポリシー整備（Issue #27・PR #28 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、`/robots.txt`・`/sitemap.xml`・初期 HTML 注入を検証
- 2026-12-16 アクセス計測基盤の見直し＋管理画面アクセス解析ダッシュボード実装（Issue #25・PR #26 マージ済み） — `backend` `npm run build`、`frontend` `npm run build` / `npm run lint`、テスト用 DB での集計・冪等性・API を検証

## 次にやること（優先順）
1. リンク切れ・画像欠落チェック PR（Issue #42）の論点確認・マージおよび本番反映（明示指示後に実施）
2. PR #47・#48・#50・#51 を含む最新 `main` の本番反映（明示指示後に実施）
3. Issue #41 の方針確定後、本番 Raspberry Pi で `rclone` 認証・`/etc/blog-backup/backup.env` 設定・`systemd timer` 登録・初回手動テスト実行を行う
4. 本番反映後、`/robots.txt`・`/sitemap.xml`・`/feed.xml`・記事初期 HTML・動的 OGP 画像・予約投稿・下書きプレビュー・管理画面 `/admin/link-check` 手動実行の疎通確認、Google Search Console へのサイトマップ送信・インデックス確認
5. 記事コンテンツの軽微な品質改善（`#52` の `NISU`→`NICU` 修正、短め記事 `#53`/`#67` の加筆検討、空カテゴリ「料理」の扱い決定）後、伊藤さんが AdSense 管理画面から再申請

## 詰まっている点・判断待ち
- リンクチェック結果の管理画面表示場所（Issue #42） — 案A（推奨デフォルトとして実装済み）: 専用ページ `/admin/link-check`（サイドバー＋ダッシュボードカードから遷移）／案B: ダッシュボード内に結果テーブルを直接埋め込み表示。決めるのは伊藤さん
- リンク切れ検出時の通知方法（Issue #42） — 案A（推奨デフォルトとして実装済み）: 管理画面表示のみ／案B: 問題検出時にメールや Webhook 等の外部通知も送信する。決めるのは伊藤さん
- 403 等のボット対策サイトの扱い（Issue #42） — 案A（推奨デフォルトとして実装済み）: 「要確認（warning）」としてリンク切れ（broken）から分けて表示／案B: 403 等もすべてリンク切れとして一括表示する。決めるのは伊藤さん
- バックアップの暗号化方式（Issue #41） — 案A（推奨）: `rclone-crypt`（Google Drive 上に暗号化リモートを重ねる）／案B: `openssl`（ローカルで `.tar.gz.enc` に AES-256-CBC PBKDF2 暗号化してから転送）／案C: 暗号化なし（秘密情報を含めない場合のみ可）。決めるのは伊藤さん
- バックアップ世代数（Issue #41） — 案A（推奨デフォルト）: 日次 30 世代 ＋ 月次 12 世代（計 42 世代）／案B: 日次 14 世代 ＋ 月次 6 世代。決めるのは伊藤さん
- `.env.production` 等秘密情報のバックアップ含否（Issue #41） — 案A（推奨デフォルト）: 含めない（パスワードマネージャー等で別管理）／案B: 暗号化（案A または 案B）を有効にした上で含める（平文保存はスクリプトで禁止済み）。決めるのは伊藤さん
- 空カテゴリ「料理」（公開記事0件）の扱い — 案A: 再申請前に料理カテゴリ記事を1〜2件公開する / 案B: 記事ができるまでヘッダーの「料理」リンクを一時非表示にする（決めるのは伊藤さん）
- 本番 `.env.production` への `ACCESS_LOG_SALT` 個別設定要否 — 案A（推奨）: ランダム64文字を設定 / 案B: 未設定のまま `JWT_SECRET` フォールバックで運用（そのままでも動作）

## デプロイ・注意
- `main` への直接プッシュは禁止。作業ブランチから PR を作成する（`GEMINI.md` 3章）
- `main` マージで GitHub Actions が Docker イメージをビルド＆Docker Hub へ push する。本番反映は明示指示があった場合のみ
- 機密情報・永続データ（`.env`、`backend/data/*`、`backend/posts/*` 等）はコミットしない

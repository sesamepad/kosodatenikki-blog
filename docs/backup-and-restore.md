# バックアップ・復旧手順書（Google Drive 5TB）

`kosodatenikki-blog` の永続データ（SQLite DB・記事 Markdown・アップロード画像）を Google Drive（Google AI Pro 5TB）へ日次自動バックアップし、Raspberry Pi のストレージ故障や誤操作時に復旧するための運用・復旧手順書です。

---

## 1. バックアップ構成と対象データ

### 1.1 バックアップ対象

| 対象 | 本番パス | 取得方法 | 備考 |
| --- | --- | --- | --- |
| SQLite DB | `/var/www/blog-app/backend/data/blog.db` | **オンラインスナップショット**（`VACUUM INTO` + `PRAGMA integrity_check`） | WAL モード稼働中でも DB 破損なしで整合性の取れた単一ファイルを取得 |
| 集計・一覧 JSON | `/var/www/blog-app/backend/data/*.json` | ファイルコピー | `categories.json`, `tags.json`, `popular_posts.json` 等（`-wal`/`-shm` は除外） |
| 記事・画像 | `/var/www/blog-app/backend/posts/` | ディレクトリコピー | 各記事の `<id>.md`, `cover.jpg`, 挿入画像一式 |
| メタ情報 | アーカイブ内 `manifest.json` | 自動生成 | 取得日時・ホスト名・整合性結果・ファイル数・暗号化方式を記録 |

### 1.2 秘密情報（`.env.production` 等）の扱い

- 既定（`BACKUP_INCLUDE_SECRETS=false`）では `.env.production` や Cloudflare 証明書等の秘密情報は **バックアップに含めません**（別途パスワードマネージャー等で保管）。
- `BACKUP_INCLUDE_SECRETS=true` として `backend/.env.production` を含める場合、**暗号化が必須**です。`BACKUP_ENCRYPTION_MODE=none` での実行はスクリプトが安全のためエラー停止します（平文での外部保存を構造上防止）。

### 1.3 暗号化方式の選択肢（設定切替可能）

`backup.env` の `BACKUP_ENCRYPTION_MODE` で選択できます（最終方針は伊藤さん確認後に確定）：

- **案A（推奨）: `rclone-crypt`** — Google Drive 上に `rclone` の `crypt` リモートを重ね、ファイル名・中身を透過的に暗号化。パスフレーズファイルを別途管理する必要がなく、rclone 標準コマンドでそのままリストア可能。
- **案B: `openssl`** — 転送前にローカルで `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt` による暗号化（`.tar.gz.enc`）を実施。rclone の設定に依存せず、アーカイブ単体で暗号化が完結。
- **案C: `none`** — 非暗号化 `.tar.gz` を Google Drive へ保存（`BACKUP_INCLUDE_SECRETS=false` の場合のみ許可。Google アカウント 2FA と Google 側の保存時暗号化に委ねる方式）。

### 1.4 実行頻度・世代管理（提案デフォルト）

- **実行頻度**: 毎日 **03:30 JST**（毎日 0:00 のアクセス集計・0:05 の人気記事集計完了後）
- **日次（`daily/`）**: 直近 **30 世代**（`RETENTION_DAILY_COUNT=30`）
- **月次（`monthly/`）**: 直近 **12 世代**（`RETENTION_MONTHLY_COUNT=12`）。毎月 1 日、または当月分が未保存の場合に自動で `monthly/blog-backup-YYYYMM.tar.gz(.enc)` を保存
- **安全な削除順序**: 当日のアップロードが完全に成功した後にのみ、古い世代を自動削除します。

---

## 2. 本番 Raspberry Pi での初回セットアップ手順

> [!IMPORTANT]
> `rclone.conf`・`/etc/blog-backup/backup.env`・暗号化パスフレーズ等の認証情報は、**絶対に Git リポジトリへコミットしないでください**。

### 2.1 `rclone` と `sqlite3` の確認・インストール

```bash
sudo apt-get update
sudo apt-get install -y rclone sqlite3 curl
rclone version
```

（※ホストに `sqlite3` が無い場合でも、稼働中の `blog-app-backend-1` コンテナ内の `sqlite3` を自動利用します）

### 2.2 Google Drive 用の `rclone` リモート設定

ヘッドレス環境（SSH 接続の Raspberry Pi）では、手元 PC で OAuth 認証トークンを発行するのが確実です。

1. **手元 PC 側**（ブラウザが使える端末に rclone を入れて実行）：
   ```bash
   rclone authorize "drive"
   ```
   ブラウザが開くので Google AI Pro のアカウントでログイン・許可し、ターミナルに表示された JSON トークン（`{"access_token":...}`）をコピーします。

2. **Raspberry Pi 側**（root で設定する場合）：
   ```bash
   sudo rclone config
   ```
   - `n`（New remote）→ 名前: `gdrive`
   - Storage: `drive`（Google Drive）
   - `client_id` / `client_secret`: 空のまま Enter（任意で独自 OAuth Client を設定しても可）
   - `scope`: `1`（Full access）または `3`（drive.file: rclone が作成したファイルのみアクセス可・推奨）
   - `Use web browser to automatically authenticate`: `n`
   - `config_token`: 手元 PC で取得した JSON トークンを貼り付け

3. **（案A: `rclone-crypt` を採用する場合）暗号化リモートを追加**：
   続けて `sudo rclone config` で `n`（New remote）を実行：
   - 名前: `gdrive-crypt`
   - Storage: `crypt`
   - Remote to encrypt/decrypt: `gdrive:kosodatenikki-blog-encrypted`
   - Filename encryption: `standard`
   - Directory name encryption: `true`
   - Password / Salt: 強力なパスワードを生成し、**必ずパスワードマネージャー等へ控えを保存**（紛失すると復号不可になります！）

4. **接続確認**：
   ```bash
   sudo rclone lsd gdrive-crypt:
   ```
   エラーが出なければ接続成功です。

### 2.3 バックアップ設定ファイル（`/etc/blog-backup/backup.env`）の配置

リポジトリの `scripts/backup-blog.sh` / `scripts/restore-blog.sh` をサーバー側へ配置し、設定ファイルを作成します。

```bash
sudo mkdir -p /var/www/blog-app/scripts /etc/blog-backup /var/lib/blog-backup
# リポジトリからスクリプトを配置（例: scp または git clone したディレクトリからコピー）
sudo cp scripts/backup-blog.sh scripts/restore-blog.sh /var/www/blog-app/scripts/
sudo chmod 750 /var/www/blog-app/scripts/backup-blog.sh /var/www/blog-app/scripts/restore-blog.sh

sudo cp scripts/backup.env.example /etc/blog-backup/backup.env
sudo chmod 600 /etc/blog-backup/backup.env
sudo nano /etc/blog-backup/backup.env
```

案B（`BACKUP_ENCRYPTION_MODE=openssl`）を選んだ場合は、パスフレーズファイルも作成し、**控えを必ず別媒体（パスワードマネージャー等）へ保管**してください：

```bash
sudo sh -c 'openssl rand -base64 48 > /etc/blog-backup/passphrase.key'
sudo chmod 600 /etc/blog-backup/passphrase.key
```

### 2.4 初回手動テスト実行

```bash
sudo /var/www/blog-app/scripts/backup-blog.sh --env-file /etc/blog-backup/backup.env
```

成功確認：

```bash
cat /var/lib/blog-backup/status.json
sudo rclone ls gdrive-crypt:kosodatenikki-blog
```

`daily/`・`monthly/`・`latest-status.json` が Google Drive 側に保存されていれば成功です。

### 2.5 定時実行の登録（`systemd timer` 推奨）

```bash
sudo cp scripts/systemd/blog-backup.service /etc/systemd/system/
sudo cp scripts/systemd/blog-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now blog-backup.timer
sudo systemctl list-timers blog-backup.timer
```

> `cron` で運用したい場合は `sudo crontab -e` に以下を登録します：
> ```cron
> CRON_TZ=Asia/Tokyo
> 30 3 * * * /var/www/blog-app/scripts/backup-blog.sh --env-file /etc/blog-backup/backup.env
> ```

---

## 3. 監視・失敗検知・最終成功日時の確認

### 3.1 最終成功日時の確認

1. **ローカルのステータス JSON**：
   ```bash
   cat /var/lib/blog-backup/status.json
   ```
   - `lastStatus`: `"success"` または `"failed"`
   - `lastSuccessAt`: 最後にバックアップが成功した日時（JST ISO 8601。失敗しても前回成功日時を保持）
   - `lastError`: 失敗したステップと終了コード
2. **Google Drive 上のステータス JSON**（Pi にログインできない時でも確認可能）：
   ```bash
   rclone cat gdrive-crypt:kosodatenikki-blog/latest-status.json
   ```
3. **実行ログ**：
   ```bash
   tail -n 50 /var/log/blog-backup.log
   sudo journalctl -u blog-backup.service -n 50 --no-pager
   ```

### 3.2 失敗時の自動通知（Webhook / カスタムコマンド）

`/etc/blog-backup/backup.env` に以下を設定すると、バックアップ失敗時に即時通知が飛びます：

- **Discord / Slack Webhook**:
  ```dotenv
  BACKUP_NOTIFY_WEBHOOK_URL=https://discord.com/api/webhooks/xxxx/yyyy
  BACKUP_NOTIFY_ON_SUCCESS=false
  ```
- **独自コマンド通知**（メール送信スクリプト等）:
  ```dotenv
  BACKUP_NOTIFY_COMMAND=/usr/local/bin/notify-backup.sh
  ```
  実行時に環境変数 `BACKUP_EVENT`（`failed` / `success`）・`BACKUP_MESSAGE`・`BACKUP_TIMESTAMP` が渡されます。

---

## 4. 復旧（リストア）手順書

### 4.1 稼働中サーバーで最新または特定世代へ復旧する場合

1. **Google Drive 上のバックアップ一覧を確認**：
   ```bash
   sudo rclone lsf gdrive-crypt:kosodatenikki-blog/daily/ | sort -r | head -n 10
   sudo rclone lsf gdrive-crypt:kosodatenikki-blog/monthly/ | sort -r
   ```

2. **最新の日次バックアップから復元（コンテナ停止・既存データ退避・DB整合性検証・再起動を自動実行）**：
   ```bash
   sudo /var/www/blog-app/scripts/restore-blog.sh \
     --env-file /etc/blog-backup/backup.env \
     --latest-remote gdrive-crypt:kosodatenikki-blog/daily \
     --target-dir /var/www/blog-app \
     --restart-docker
   ```

3. **特定の世代を指定して復元する場合**：
   ```bash
   sudo /var/www/blog-app/scripts/restore-blog.sh \
     --env-file /etc/blog-backup/backup.env \
     --from-remote gdrive-crypt:kosodatenikki-blog/daily/blog-backup-20261229-033000.tar.gz \
     --target-dir /var/www/blog-app \
     --restart-docker
   ```
   （※`openssl` 暗号化ファイル `.tar.gz.enc` の場合、`backup.env` の `BACKUP_PASSPHRASE_FILE` または `--passphrase-file /etc/blog-backup/passphrase.key` を指定します）

4. **復元後の動作確認チェックリスト**：
   - `sudo docker ps` で `frontend` / `backend` / `scheduler` / `cloudflared` がすべて `Up` であること
   - `curl -fsS http://127.0.0.1:3001/api/posts?page=1` で記事一覧が返ること
   - 公開サイト（`https://kosodatenikki.jp`）で最新記事本文・サムネイル・記事内画像が表示されること
   - 管理画面（`/admin`）でログインおよび記事編集・アクセス解析が動作すること
   - 復元前の退避データ（`/var/www/blog-app/.pre-restore-backup-YYYYMMDD-HHMMSS`）は動作に問題がないことを確認した後に削除して構いません。

### 4.2 SD カード・Raspberry Pi 故障時のゼロからの完全復旧手順

1. 新しい SD カードへ Raspberry Pi OS（64-bit ARM64）をセットアップし、Docker / Docker Compose / `rclone` / `sqlite3` をインストール
2. `/var/www/blog-app` を作成し、以下を再配置：
   - `docker-compose.yml`
   - `frontend/.env.production`
   - `backend/.env.production`（パスワードマネージャー等の控え、または暗号化バックアップ内 `secrets/backend.env.production` から復元）
   - Cloudflare Tunnel 認証ファイル（`/home/sesame/.cloudflared/`）
   - `scripts/backup-blog.sh`・`scripts/restore-blog.sh`
3. 新環境で `rclone config` を実行し、Google Drive（および `rclone-crypt` 使用時は同じ暗号化パスワード・ソルトで `gdrive-crypt`）を再設定
4. `restore-blog.sh` で最新アーカイブを `/var/www/blog-app` へ展開：
   ```bash
   sudo /var/www/blog-app/scripts/restore-blog.sh \
     --latest-remote gdrive-crypt:kosodatenikki-blog/daily \
     --target-dir /var/www/blog-app
   ```
5. 権限を整えてコンテナを起動：
   ```bash
   cd /var/www/blog-app
   sudo docker compose pull
   sudo docker compose up -d
   ```
6. 4.1 の動作確認チェックリストを実施し、最後に 2.5 の `systemd timer` を再登録して自動バックアップを再開する

### 4.3 スクリプトを使わず手動で復元する緊急手順

```bash
# 1. コンテナ停止
cd /var/www/blog-app && sudo docker compose stop backend scheduler

# 2. 取得（.enc の場合は openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -salt -in ... -out restore.tar.gz -pass file:/etc/blog-backup/passphrase.key）
sudo rclone copyto gdrive-crypt:kosodatenikki-blog/daily/blog-backup-YYYYMMDD-HHMMSS.tar.gz /tmp/restore.tar.gz

# 3. 展開＆整合性確認
mkdir -p /tmp/blog-restore && tar -xzf /tmp/restore.tar.gz -C /tmp/blog-restore
sqlite3 /tmp/blog-restore/data/blog.db "PRAGMA integrity_check;"

# 4. 古い WAL/SHM を必ず削除してから配置
sudo rm -f /var/www/blog-app/backend/data/blog.db*
sudo cp -a /tmp/blog-restore/data/. /var/www/blog-app/backend/data/
sudo rm -rf /var/www/blog-app/backend/posts/*
sudo cp -a /tmp/blog-restore/posts/. /var/www/blog-app/backend/posts/

# 5. コンテナ起動＆一時ファイル削除
cd /var/www/blog-app && sudo docker compose up -d
rm -rf /tmp/blog-restore /tmp/restore.tar.gz
```

---

## 5. ローカル環境でのバックアップ／リストア検証手順

本番データや本番 Google Drive を使わず、ダミーの SQLite DB・記事・画像とモック `rclone` を使って、`scripts/backup-blog.sh` → `scripts/restore-blog.sh` の往復動作を手元で検証できます。

- `backend`: `npm run build` で `backend/dist/scripts/sqliteSnapshot.js` を生成
- `BACKUP_ENCRYPTION_MODE=openssl`（または `none`）＋ローカルディレクトリをモック `rclone` リモートに見立てて `backup-blog.sh` を実行
- 別ディレクトリに対して `restore-blog.sh --latest-remote ... --target-dir <別ディレクトリ>` を実行し、SQLite の記事レコード・Markdown・画像・`PRAGMA integrity_check` が完全復元されることを確認

#!/usr/bin/env bash
set -euo pipefail

export TZ="${TZ:-Asia/Tokyo}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE=""
ARCHIVE_PATH=""
REMOTE_FILE=""
LATEST_REMOTE=""
TARGET_DIR=""
PASSPHRASE_FILE=""
RESTART_DOCKER="false"
NO_SAFETY_BACKUP="false"
RCLONE_BIN="${RCLONE_BIN:-rclone}"
RCLONE_CONFIG="${RCLONE_CONFIG:-}"
SQLITE_SNAPSHOT_NODE_SCRIPT="${SQLITE_SNAPSHOT_NODE_SCRIPT:-${SCRIPT_DIR}/../backend/dist/scripts/sqliteSnapshot.js}"

usage() {
  cat <<'EOF'
Usage:
  restore-blog.sh --archive /path/to/blog-backup-YYYYMMDD-HHMMSS.tar.gz[.enc] --target-dir /var/www/blog-app [options]
  restore-blog.sh --latest-remote gdrive-crypt:kosodatenikki-blog/daily --target-dir /var/www/blog-app [options]
  restore-blog.sh --from-remote gdrive-crypt:kosodatenikki-blog/daily/blog-backup-....tar.gz --target-dir /var/www/blog-app [options]

Options:
  --env-file <path>          backup.env を読み込む（RCLONE_CONFIG / BACKUP_PASSPHRASE_FILE 等）
  --archive <path>           ローカルのバックアップアーカイブから復元
  --latest-remote <remote>   指定 rclone リモートフォルダ内の最新アーカイブを取得して復元
  --from-remote <remoteFile> 指定 rclone リモートファイルを取得して復元
  --target-dir <dir>         復元先のアプリルートディレクトリ（配下に backend/data, backend/posts を復元）
  --passphrase-file <path>   .enc ファイル復号用のパスフレーズファイル
  --restart-docker           復元前に docker compose stop、復元後に docker compose up -d を実行
  --no-safety-backup         復元前の既存データ退避をスキップする
  -h, --help                 ヘルプを表示
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="$2"
      shift 2
      ;;
    --archive)
      ARCHIVE_PATH="$2"
      shift 2
      ;;
    --latest-remote)
      LATEST_REMOTE="$2"
      shift 2
      ;;
    --from-remote)
      REMOTE_FILE="$2"
      shift 2
      ;;
    --target-dir)
      TARGET_DIR="$2"
      shift 2
      ;;
    --passphrase-file)
      PASSPHRASE_FILE="$2"
      shift 2
      ;;
    --restart-docker)
      RESTART_DOCKER="true"
      shift
      ;;
    --no-safety-backup)
      NO_SAFETY_BACKUP="true"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -n "$ENV_FILE" && -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

PASSPHRASE_FILE="${PASSPHRASE_FILE:-${BACKUP_PASSPHRASE_FILE:-}}"
TARGET_DIR="${TARGET_DIR:-${BLOG_APP_DIR:-}}"

if [[ -z "$TARGET_DIR" ]]; then
  echo "Error: --target-dir を指定してください" >&2
  exit 1
fi

run_rclone() {
  if [[ -n "$RCLONE_CONFIG" ]]; then
    "$RCLONE_BIN" --config "$RCLONE_CONFIG" "$@"
  else
    "$RCLONE_BIN" "$@"
  fi
}

verify_sqlite_db() {
  local db_file="$1"
  if command -v sqlite3 >/dev/null 2>&1; then
    local res
    res="$(sqlite3 "$db_file" "PRAGMA integrity_check;")"
    [[ "$res" == "ok" ]]
    return $?
  fi
  if command -v node >/dev/null 2>&1 && [[ -f "$SQLITE_SNAPSHOT_NODE_SCRIPT" ]]; then
    node "$SQLITE_SNAPSHOT_NODE_SCRIPT" verify "$db_file" >/dev/null
    return $?
  fi
  echo "WARN: sqlite3 / sqliteSnapshot.js が見つからないため integrity_check をスキップします" >&2
  return 0
}

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/blog-restore-work.XXXXXX")"
cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

# 1. リモートからの取得（指定時）
if [[ -n "$LATEST_REMOTE" ]]; then
  latest_name="$(run_rclone lsf --files-only "$LATEST_REMOTE" | grep -E '^blog-backup-[0-9]+(-[0-9]+)?\.tar\.gz(\.enc)?$' | LC_ALL=C sort -r | head -n 1 || true)"
  if [[ -z "$latest_name" ]]; then
    echo "Error: リモートにバックアップが見つかりません: $LATEST_REMOTE" >&2
    exit 1
  fi
  REMOTE_FILE="${LATEST_REMOTE%/}/${latest_name}"
fi

if [[ -n "$REMOTE_FILE" ]]; then
  base_name="$(basename "$REMOTE_FILE")"
  ARCHIVE_PATH="${WORK_DIR}/${base_name}"
  echo "📥 リモートから取得中: ${REMOTE_FILE}"
  run_rclone copyto "$REMOTE_FILE" "$ARCHIVE_PATH"
fi

if [[ -z "$ARCHIVE_PATH" || ! -f "$ARCHIVE_PATH" ]]; then
  echo "Error: 復元対象のアーカイブが見つかりません: ${ARCHIVE_PATH}" >&2
  exit 1
fi

# 2. 復号（.enc の場合）
TAR_TO_EXTRACT="$ARCHIVE_PATH"
if [[ "$ARCHIVE_PATH" == *.enc ]]; then
  if [[ -z "$PASSPHRASE_FILE" || ! -s "$PASSPHRASE_FILE" ]]; then
    echo "Error: 暗号化アーカイブの復号には --passphrase-file（または BACKUP_PASSPHRASE_FILE）が必須です" >&2
    exit 1
  fi
  TAR_TO_EXTRACT="${WORK_DIR}/decrypted.tar.gz"
  echo "🔓 アーカイブを復号中..."
  BACKUP_ENC_PASS="$(head -n 1 "$PASSPHRASE_FILE" | tr -d '\r\n')" \
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -salt \
      -in "$ARCHIVE_PATH" \
      -out "$TAR_TO_EXTRACT" \
      -pass env:BACKUP_ENC_PASS
fi

# 3. 一時ディレクトリへ展開して整合性チェック（本番反映前に検証）
EXTRACT_DIR="${WORK_DIR}/extracted"
mkdir -p "$EXTRACT_DIR"
tar -xzf "$TAR_TO_EXTRACT" -C "$EXTRACT_DIR"

if [[ ! -f "${EXTRACT_DIR}/data/blog.db" ]]; then
  echo "Error: アーカイブ内に data/blog.db が見つかりません" >&2
  exit 1
fi

echo "🔍 SQLite DB の整合性を検証中..."
if ! verify_sqlite_db "${EXTRACT_DIR}/data/blog.db"; then
  echo "Error: 復元対象 DB の PRAGMA integrity_check に失敗しました。復元を中止します。" >&2
  exit 1
fi
echo "✅ SQLite DB 整合性チェック OK"

if [[ -f "${EXTRACT_DIR}/manifest.json" ]]; then
  echo "📄 manifest.json:"
  cat "${EXTRACT_DIR}/manifest.json"
fi

# 4. 必要に応じて Docker コンテナを停止
if [[ "$RESTART_DOCKER" == "true" ]]; then
  echo "⏸️  Docker コンテナを停止中..."
  (cd "$TARGET_DIR" && docker compose stop backend scheduler)
fi

# 5. 既存データの安全退避
TARGET_DATA_DIR="${TARGET_DIR}/backend/data"
TARGET_POSTS_DIR="${TARGET_DIR}/backend/posts"
mkdir -p "$TARGET_DATA_DIR" "$TARGET_POSTS_DIR"

if [[ "$NO_SAFETY_BACKUP" != "true" ]]; then
  if [[ -f "${TARGET_DATA_DIR}/blog.db" ]] || [[ -n "$(find "$TARGET_POSTS_DIR" -mindepth 1 -maxdepth 1 ! -name '.gitkeep' 2>/dev/null | head -n 1)" ]]; then
    SAFETY_DIR="${TARGET_DIR}/.pre-restore-backup-$(date '+%Y%m%d-%H%M%S')"
    mkdir -p "${SAFETY_DIR}/data" "${SAFETY_DIR}/posts"
    cp -a "${TARGET_DATA_DIR}/." "${SAFETY_DIR}/data/" 2>/dev/null || true
    cp -a "${TARGET_POSTS_DIR}/." "${SAFETY_DIR}/posts/" 2>/dev/null || true
    echo "🛡️  既存データを退避しました: ${SAFETY_DIR}"
  fi
fi

# 6. 古い WAL / SHM / 記事ファイルをクリーンアップしてから復元
rm -f "${TARGET_DATA_DIR}/blog.db" "${TARGET_DATA_DIR}/blog.db-wal" "${TARGET_DATA_DIR}/blog.db-shm" "${TARGET_DATA_DIR}/blog.db-journal"
cp -a "${EXTRACT_DIR}/data/." "${TARGET_DATA_DIR}/"

find "$TARGET_POSTS_DIR" -mindepth 1 ! -name '.gitkeep' -exec rm -rf {} + 2>/dev/null || true
if [[ -d "${EXTRACT_DIR}/posts" ]]; then
  cp -a "${EXTRACT_DIR}/posts/." "${TARGET_POSTS_DIR}/"
fi

RESTORED_POST_FILES="$(find "$TARGET_POSTS_DIR" -type f ! -name '.gitkeep' | wc -l | tr -d '[:space:]')"
echo "✅ 復元完了: data=${TARGET_DATA_DIR}, posts=${TARGET_POSTS_DIR} (ファイル数=${RESTORED_POST_FILES})"

if [[ -d "${EXTRACT_DIR}/secrets" ]]; then
  echo "ℹ️  このアーカイブには暗号化された secrets/ が含まれています。必要な場合のみ手動で確認・配置してください。"
fi

# 7. 必要に応じて Docker コンテナを再起動
if [[ "$RESTART_DOCKER" == "true" ]]; then
  echo "🚀 Docker コンテナを起動中..."
  (cd "$TARGET_DIR" && docker compose up -d)
fi

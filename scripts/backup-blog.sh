#!/usr/bin/env bash
set -euo pipefail

export TZ="${TZ:-Asia/Tokyo}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${BACKUP_ENV_FILE:-/etc/blog-backup/backup.env}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --env-file)
      ENV_FILE="$2"
      shift 2
      ;;
    --help|-h)
      cat <<'EOF'
Usage: backup-blog.sh [--env-file /path/to/backup.env]

kosodatenikki-blog の SQLite DB（オンラインスナップショット）と記事・画像を
アーカイブし、Google Drive（rclone リモート）へ日次・月次世代管理付きで転送します。
EOF
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

# デフォルト設定
BLOG_APP_DIR="${BLOG_APP_DIR:-/var/www/blog-app}"
DATA_DIR="${DATA_DIR:-${BLOG_APP_DIR}/backend/data}"
POSTS_DIR="${POSTS_DIR:-${BLOG_APP_DIR}/backend/posts}"
SECRETS_ENV_PATH="${SECRETS_ENV_PATH:-${BLOG_APP_DIR}/backend/.env.production}"

RCLONE_BIN="${RCLONE_BIN:-rclone}"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"
RCLONE_CONFIG="${RCLONE_CONFIG:-}"

BACKUP_ENCRYPTION_MODE="${BACKUP_ENCRYPTION_MODE:-rclone-crypt}"
BACKUP_PASSPHRASE_FILE="${BACKUP_PASSPHRASE_FILE:-}"
BACKUP_INCLUDE_SECRETS="${BACKUP_INCLUDE_SECRETS:-false}"

RETENTION_DAILY_COUNT="${RETENTION_DAILY_COUNT:-30}"
RETENTION_MONTHLY_COUNT="${RETENTION_MONTHLY_COUNT:-12}"

LOCAL_BACKUP_DIR="${LOCAL_BACKUP_DIR:-}"
LOCAL_BACKUP_KEEP_COUNT="${LOCAL_BACKUP_KEEP_COUNT:-3}"

BACKEND_CONTAINER_NAME="${BACKEND_CONTAINER_NAME:-blog-app-backend-1}"
SQLITE_SNAPSHOT_NODE_SCRIPT="${SQLITE_SNAPSHOT_NODE_SCRIPT:-${SCRIPT_DIR}/../backend/dist/scripts/sqliteSnapshot.js}"

BACKUP_LOG_FILE="${BACKUP_LOG_FILE:-/var/log/blog-backup.log}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-/var/lib/blog-backup/status.json}"
BACKUP_LOCK_FILE="${BACKUP_LOCK_FILE:-/tmp/kosodatenikki-blog-backup.lock}"

BACKUP_NOTIFY_WEBHOOK_URL="${BACKUP_NOTIFY_WEBHOOK_URL:-}"
BACKUP_NOTIFY_ON_SUCCESS="${BACKUP_NOTIFY_ON_SUCCESS:-false}"
BACKUP_NOTIFY_COMMAND="${BACKUP_NOTIFY_COMMAND:-}"

RUN_TIMESTAMP_ISO="$(date '+%Y-%m-%dT%H:%M:%S%z')"
RUN_STAMP="$(date '+%Y%m%d-%H%M%S')"
RUN_YEAR_MONTH="$(date '+%Y%m')"
RUN_DAY="$(date '+%d')"
CURRENT_STEP="init"
STAGING_DIR=""
LAST_ARCHIVE_NAME=""
LAST_ARCHIVE_SIZE=0
LAST_SHA256=""
DAILY_PRUNED_COUNT=0
MONTHLY_PRUNED_COUNT=0
MONTHLY_UPLOADED="false"
FAILURE_REPORTED="false"

mkdir -p "$(dirname "$BACKUP_LOG_FILE")" "$(dirname "$BACKUP_STATUS_FILE")"

log() {
  local level="$1"
  shift
  local msg="$*"
  local ts
  ts="$(date '+%Y-%m-%dT%H:%M:%S%z')"
  printf '[%s] [%s] %s\n' "$ts" "$level" "$msg" | tee -a "$BACKUP_LOG_FILE" >&2
}

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/}"
  s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

read_previous_last_success() {
  if [[ -f "$BACKUP_STATUS_FILE" ]]; then
    sed -n 's/.*"lastSuccessAt"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$BACKUP_STATUS_FILE" | head -n 1 || true
  fi
}

write_status_file() {
  local status="$1"
  local error_msg="${2:-}"
  local prev_success
  prev_success="$(read_previous_last_success)"

  local last_success_json="null"
  if [[ "$status" == "success" ]]; then
    last_success_json="\"$(json_escape "$RUN_TIMESTAMP_ISO")\""
  elif [[ -n "$prev_success" ]]; then
    last_success_json="\"$(json_escape "$prev_success")\""
  fi

  local error_json="null"
  if [[ -n "$error_msg" ]]; then
    error_json="\"$(json_escape "$error_msg")\""
  fi

  local tmp_status="${BACKUP_STATUS_FILE}.tmp.$$"
  cat >"$tmp_status" <<EOF
{
  "lastRunAt": "$(json_escape "$RUN_TIMESTAMP_ISO")",
  "lastStatus": "$(json_escape "$status")",
  "lastSuccessAt": ${last_success_json},
  "lastArchiveName": "$(json_escape "$LAST_ARCHIVE_NAME")",
  "lastArchiveSizeBytes": ${LAST_ARCHIVE_SIZE},
  "lastSha256": "$(json_escape "$LAST_SHA256")",
  "encryptionMode": "$(json_escape "$BACKUP_ENCRYPTION_MODE")",
  "includesSecrets": ${BACKUP_INCLUDE_SECRETS},
  "monthlyUploaded": ${MONTHLY_UPLOADED},
  "dailyPrunedCount": ${DAILY_PRUNED_COUNT},
  "monthlyPrunedCount": ${MONTHLY_PRUNED_COUNT},
  "lastError": ${error_json}
}
EOF
  mv -f "$tmp_status" "$BACKUP_STATUS_FILE"
}

send_notification() {
  local event="$1"
  local message="$2"

  if [[ -n "$BACKUP_NOTIFY_WEBHOOK_URL" ]] && command -v curl >/dev/null 2>&1; then
    local escaped_msg
    escaped_msg="$(json_escape "$message")"
    # Discord ("content") / Slack ("text") 双方で読める JSON ペイロード
    local payload="{\"content\":\"${escaped_msg}\",\"text\":\"${escaped_msg}\"}"
    curl -fsS -m 15 -H "Content-Type: application/json" -d "$payload" "$BACKUP_NOTIFY_WEBHOOK_URL" >/dev/null 2>&1 || \
      log "WARN" "Webhook 通知の送信に失敗しました"
  fi

  if [[ -n "$BACKUP_NOTIFY_COMMAND" ]]; then
    BACKUP_EVENT="$event" BACKUP_MESSAGE="$message" BACKUP_TIMESTAMP="$RUN_TIMESTAMP_ISO" \
      bash -c "$BACKUP_NOTIFY_COMMAND" >/dev/null 2>&1 || \
      log "WARN" "通知コマンドの実行に失敗しました"
  fi
}

cleanup() {
  if [[ -n "$STAGING_DIR" && -d "$STAGING_DIR" ]]; then
    rm -rf "$STAGING_DIR"
  fi
}

fail_backup() {
  local err_text="$1"
  local exit_code="${2:-1}"
  if [[ "$FAILURE_REPORTED" != "true" ]]; then
    FAILURE_REPORTED="true"
    log "ERROR" "$err_text"
    write_status_file "failed" "$err_text" || true
    send_notification "failed" "[kosodatenikki-blog] バックアップ失敗 (${RUN_TIMESTAMP_ISO}): ${err_text}" || true
  fi
  cleanup
  exit "$exit_code"
}

on_error() {
  local exit_code=$?
  local err_text="Backup failed at step '${CURRENT_STEP}' (exit=${exit_code})"
  fail_backup "$err_text" "$exit_code"
}

trap on_error ERR
trap cleanup EXIT

run_rclone() {
  if [[ -n "$RCLONE_CONFIG" ]]; then
    "$RCLONE_BIN" --config "$RCLONE_CONFIG" "$@"
  else
    "$RCLONE_BIN" "$@"
  fi
}

compute_sha256() {
  local target_file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$target_file" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$target_file" | awk '{print $1}'
  else
    openssl dgst -sha256 "$target_file" | awk '{print $NF}'
  fi
}

get_file_size() {
  local target_file="$1"
  wc -c < "$target_file" | tr -d '[:space:]'
}

create_sqlite_snapshot() {
  local src_db="$1"
  local dst_db="$2"

  if [[ ! -f "$src_db" ]]; then
    log "ERROR" "SQLite DB が見つかりません: $src_db"
    return 1
  fi

  if command -v sqlite3 >/dev/null 2>&1; then
    log "INFO" "ホストの sqlite3 CLI でオンラインスナップショットを取得します (VACUUM INTO)"
    local escaped_dst="${dst_db//\'/\'\'}"
    sqlite3 -cmd ".timeout 10000" "$src_db" "VACUUM INTO '${escaped_dst}';"
    local check_result
    check_result="$(sqlite3 "$dst_db" "PRAGMA integrity_check;")"
    if [[ "$check_result" != "ok" ]]; then
      log "ERROR" "SQLite integrity_check 失敗: $check_result"
      return 1
    fi
    return 0
  fi

  if command -v node >/dev/null 2>&1 && [[ -f "$SQLITE_SNAPSHOT_NODE_SCRIPT" ]]; then
    log "INFO" "Node sqliteSnapshot.js でオンラインスナップショットを取得します (VACUUM INTO)"
    node "$SQLITE_SNAPSHOT_NODE_SCRIPT" snapshot "$src_db" "$dst_db" >/dev/null
    return 0
  fi

  if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "$BACKEND_CONTAINER_NAME"; then
    log "INFO" "Docker コンテナ (${BACKEND_CONTAINER_NAME}) 内の sqlite3 でオンラインスナップショットを取得します"
    local container_tmp="/tmp/blog-backup-${RUN_STAMP}.db"
    docker exec "$BACKEND_CONTAINER_NAME" sqlite3 -cmd ".timeout 10000" /app/data/blog.db "VACUUM INTO '${container_tmp}';"
    local check_result
    check_result="$(docker exec "$BACKEND_CONTAINER_NAME" sqlite3 "$container_tmp" "PRAGMA integrity_check;")"
    if [[ "$check_result" != "ok" ]]; then
      docker exec "$BACKEND_CONTAINER_NAME" rm -f "$container_tmp" || true
      log "ERROR" "コンテナ内 SQLite integrity_check 失敗: $check_result"
      return 1
    fi
    docker cp "${BACKEND_CONTAINER_NAME}:${container_tmp}" "$dst_db"
    docker exec "$BACKEND_CONTAINER_NAME" rm -f "$container_tmp" || true
    return 0
  fi

  log "ERROR" "オンラインスナップショット手段が見つかりません（sqlite3 CLI / sqliteSnapshot.js / 稼働中コンテナのいずれかが必要です）"
  return 1
}

prune_remote_dir() {
  local remote_subdir="$1"
  local pattern="$2"
  local keep_count="$3"
  local pruned=0

  if ! [[ "$keep_count" =~ ^[0-9]+$ ]] || [[ "$keep_count" -lt 1 ]]; then
    echo 0
    return 0
  fi

  local files_list
  files_list="$(run_rclone lsf --files-only "$remote_subdir" 2>/dev/null | grep -E "$pattern" | LC_ALL=C sort -r || true)"

  local index=0
  while IFS= read -r filename; do
    [[ -z "$filename" ]] && continue
    index=$((index + 1))
    if [[ "$index" -gt "$keep_count" ]]; then
      log "INFO" "世代管理により古いバックアップを削除: ${remote_subdir}/${filename}"
      run_rclone deletefile "${remote_subdir}/${filename}"
      run_rclone deletefile "${remote_subdir}/${filename}.sha256" >/dev/null 2>&1 || true
      pruned=$((pruned + 1))
    fi
  done <<< "$files_list"

  echo "$pruned"
}

# 1. 多重実行防止（Linux の flock があれば使用）
CURRENT_STEP="lock"
if command -v flock >/dev/null 2>&1; then
  exec 9>"$BACKUP_LOCK_FILE"
  if ! flock -n 9; then
    log "WARN" "別プロセスのバックアップが実行中のため終了します"
    exit 0
  fi
fi

# 2. 事前バリデーション
CURRENT_STEP="validate_config"
if [[ -z "$RCLONE_REMOTE" ]]; then
  fail_backup "RCLONE_REMOTE が未設定です（例: gdrive-crypt:kosodatenikki-blog）"
fi

if ! command -v "$RCLONE_BIN" >/dev/null 2>&1; then
  fail_backup "rclone コマンドが見つかりません: $RCLONE_BIN"
fi

case "$BACKUP_ENCRYPTION_MODE" in
  rclone-crypt|openssl|none)
    ;;
  *)
    fail_backup "不正な BACKUP_ENCRYPTION_MODE: $BACKUP_ENCRYPTION_MODE (rclone-crypt | openssl | none)"
    ;;
esac

if [[ "$BACKUP_INCLUDE_SECRETS" == "true" && "$BACKUP_ENCRYPTION_MODE" == "none" ]]; then
  fail_backup "秘密情報（.env.production 等）を平文のまま外部保存することは禁止されています。BACKUP_ENCRYPTION_MODE を rclone-crypt または openssl に設定してください。"
fi

if [[ "$BACKUP_ENCRYPTION_MODE" == "openssl" ]]; then
  if [[ -z "$BACKUP_PASSPHRASE_FILE" || ! -s "$BACKUP_PASSPHRASE_FILE" ]]; then
    fail_backup "BACKUP_ENCRYPTION_MODE=openssl の場合は空でない BACKUP_PASSPHRASE_FILE が必須です"
  fi
  if ! command -v openssl >/dev/null 2>&1; then
    fail_backup "openssl コマンドが見つかりません"
  fi
fi

log "INFO" "バックアップ開始 (app=${BLOG_APP_DIR}, remote=${RCLONE_REMOTE}, encryption=${BACKUP_ENCRYPTION_MODE})"

# 3. ステージング作成 & オンライン SQLite スナップショット
CURRENT_STEP="snapshot_sqlite"
STAGING_DIR="$(mktemp -d "${TMPDIR:-/tmp}/blog-backup-stage.XXXXXX")"
mkdir -p "${STAGING_DIR}/payload/data" "${STAGING_DIR}/payload/posts"

create_sqlite_snapshot "${DATA_DIR}/blog.db" "${STAGING_DIR}/payload/data/blog.db"

# DB 以外の静的 JSON（categories.json / tags.json / popular_posts.json 等）も退避
CURRENT_STEP="copy_data_and_posts"
if [[ -d "$DATA_DIR" ]]; then
  for item in "${DATA_DIR}"/*; do
    [[ -e "$item" ]] || continue
    base="$(basename "$item")"
    case "$base" in
      blog.db|blog.db-wal|blog.db-shm|blog.db-journal|.gitkeep)
        continue
        ;;
      *)
        cp -a "$item" "${STAGING_DIR}/payload/data/"
        ;;
    esac
  done
fi

if [[ -d "$POSTS_DIR" ]]; then
  for item in "${POSTS_DIR}"/*; do
    [[ -e "$item" ]] || continue
    base="$(basename "$item")"
    [[ "$base" == ".gitkeep" ]] && continue
    cp -a "$item" "${STAGING_DIR}/payload/posts/"
  done
fi

if [[ "$BACKUP_INCLUDE_SECRETS" == "true" ]]; then
  mkdir -p "${STAGING_DIR}/payload/secrets"
  if [[ -f "$SECRETS_ENV_PATH" ]]; then
    cp -a "$SECRETS_ENV_PATH" "${STAGING_DIR}/payload/secrets/backend.env.production"
  fi
fi

POSTS_FILE_COUNT="$(find "${STAGING_DIR}/payload/posts" -type f | wc -l | tr -d '[:space:]')"
cat > "${STAGING_DIR}/payload/manifest.json" <<EOF
{
  "schemaVersion": 1,
  "createdAt": "$(json_escape "$RUN_TIMESTAMP_ISO")",
  "hostname": "$(json_escape "$(hostname 2>/dev/null || echo unknown)")",
  "dbFile": "data/blog.db",
  "dbIntegrity": "ok",
  "postsFileCount": ${POSTS_FILE_COUNT},
  "includesSecrets": ${BACKUP_INCLUDE_SECRETS},
  "encryptionMode": "$(json_escape "$BACKUP_ENCRYPTION_MODE")"
}
EOF

# 4. アーカイブ作成（＋ openssl 暗号化）
CURRENT_STEP="create_archive"
BASE_ARCHIVE_NAME="blog-backup-${RUN_STAMP}.tar.gz"
TAR_PATH="${STAGING_DIR}/${BASE_ARCHIVE_NAME}"
tar -czf "$TAR_PATH" -C "${STAGING_DIR}/payload" .

FINAL_ARCHIVE_PATH="$TAR_PATH"
FINAL_ARCHIVE_NAME="$BASE_ARCHIVE_NAME"
ARCHIVE_EXT="tar.gz"

if [[ "$BACKUP_ENCRYPTION_MODE" == "openssl" ]]; then
  CURRENT_STEP="encrypt_archive"
  FINAL_ARCHIVE_NAME="${BASE_ARCHIVE_NAME}.enc"
  FINAL_ARCHIVE_PATH="${STAGING_DIR}/${FINAL_ARCHIVE_NAME}"
  BACKUP_ENC_PASS="$(head -n 1 "$BACKUP_PASSPHRASE_FILE" | tr -d '\r\n')" \
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt \
      -in "$TAR_PATH" \
      -out "$FINAL_ARCHIVE_PATH" \
      -pass env:BACKUP_ENC_PASS
  rm -f "$TAR_PATH"
  ARCHIVE_EXT="tar.gz.enc"
fi

LAST_ARCHIVE_NAME="$FINAL_ARCHIVE_NAME"
LAST_ARCHIVE_SIZE="$(get_file_size "$FINAL_ARCHIVE_PATH")"
LAST_SHA256="$(compute_sha256 "$FINAL_ARCHIVE_PATH")"
CHECKSUM_PATH="${FINAL_ARCHIVE_PATH}.sha256"
printf '%s  %s\n' "$LAST_SHA256" "$FINAL_ARCHIVE_NAME" > "$CHECKSUM_PATH"

log "INFO" "アーカイブ作成完了: ${FINAL_ARCHIVE_NAME} (${LAST_ARCHIVE_SIZE} bytes, sha256=${LAST_SHA256})"

# 5. Google Drive（rclone リモート）へ日次転送
CURRENT_STEP="upload_daily"
REMOTE_DAILY_DIR="${RCLONE_REMOTE%/}/daily"
REMOTE_MONTHLY_DIR="${RCLONE_REMOTE%/}/monthly"

run_rclone copyto "$FINAL_ARCHIVE_PATH" "${REMOTE_DAILY_DIR}/${FINAL_ARCHIVE_NAME}"
run_rclone copyto "$CHECKSUM_PATH" "${REMOTE_DAILY_DIR}/${FINAL_ARCHIVE_NAME}.sha256"
log "INFO" "日次バックアップ転送完了: ${REMOTE_DAILY_DIR}/${FINAL_ARCHIVE_NAME}"

# 6. 月次バックアップ（毎月1日、または当月アーカイブが未作成の場合に自動保存）
CURRENT_STEP="upload_monthly"
MONTHLY_NAME="blog-backup-${RUN_YEAR_MONTH}.${ARCHIVE_EXT}"
NEED_MONTHLY="false"
if [[ "$RUN_DAY" == "01" ]]; then
  NEED_MONTHLY="true"
else
  existing_monthly="$(run_rclone lsf --files-only "$REMOTE_MONTHLY_DIR" 2>/dev/null | grep -E "^blog-backup-${RUN_YEAR_MONTH}\.tar\.gz(\.enc)?$" || true)"
  if [[ -z "$existing_monthly" ]]; then
    NEED_MONTHLY="true"
  fi
fi

if [[ "$NEED_MONTHLY" == "true" ]]; then
  run_rclone copyto "$FINAL_ARCHIVE_PATH" "${REMOTE_MONTHLY_DIR}/${MONTHLY_NAME}"
  MONTHLY_CHECKSUM_PATH="${STAGING_DIR}/${MONTHLY_NAME}.sha256"
  printf '%s  %s\n' "$LAST_SHA256" "$MONTHLY_NAME" > "$MONTHLY_CHECKSUM_PATH"
  run_rclone copyto "$MONTHLY_CHECKSUM_PATH" "${REMOTE_MONTHLY_DIR}/${MONTHLY_NAME}.sha256"
  MONTHLY_UPLOADED="true"
  log "INFO" "月次バックアップ転送完了: ${REMOTE_MONTHLY_DIR}/${MONTHLY_NAME}"
fi

# 7. 古い世代の自動削除（転送成功後にのみ実施）
CURRENT_STEP="prune_generations"
DAILY_PRUNED_COUNT="$(prune_remote_dir "$REMOTE_DAILY_DIR" '^blog-backup-[0-9]{8}-[0-9]{6}\.tar\.gz(\.enc)?$' "$RETENTION_DAILY_COUNT")"
MONTHLY_PRUNED_COUNT="$(prune_remote_dir "$REMOTE_MONTHLY_DIR" '^blog-backup-[0-9]{6}\.tar\.gz(\.enc)?$' "$RETENTION_MONTHLY_COUNT")"

# 8. 任意でローカルキャッシュにも保持
if [[ -n "$LOCAL_BACKUP_DIR" ]]; then
  CURRENT_STEP="local_cache"
  mkdir -p "$LOCAL_BACKUP_DIR"
  cp -f "$FINAL_ARCHIVE_PATH" "${LOCAL_BACKUP_DIR}/${FINAL_ARCHIVE_NAME}"
  cp -f "$CHECKSUM_PATH" "${LOCAL_BACKUP_DIR}/${FINAL_ARCHIVE_NAME}.sha256"
  if [[ "$LOCAL_BACKUP_KEEP_COUNT" =~ ^[0-9]+$ && "$LOCAL_BACKUP_KEEP_COUNT" -ge 1 ]]; then
    local_idx=0
    while IFS= read -r local_file; do
      [[ -z "$local_file" ]] && continue
      local_idx=$((local_idx + 1))
      if [[ "$local_idx" -gt "$LOCAL_BACKUP_KEEP_COUNT" ]]; then
        rm -f "${LOCAL_BACKUP_DIR}/${local_file}" "${LOCAL_BACKUP_DIR}/${local_file}.sha256"
      fi
    done < <(find "$LOCAL_BACKUP_DIR" -maxdepth 1 -type f -printf '%f\n' 2>/dev/null | grep -E '^blog-backup-[0-9]{8}-[0-9]{6}\.tar\.gz(\.enc)?$' | LC_ALL=C sort -r || true)
  fi
fi

# 9. ステータス JSON 記録 & リモートへ最終成功状態アップロード
CURRENT_STEP="record_status"
write_status_file "success" ""
run_rclone copyto "$BACKUP_STATUS_FILE" "${RCLONE_REMOTE%/}/latest-status.json" || \
  log "WARN" "latest-status.json のアップロードに失敗しました（バックアップ本体は保存済み）"

log "INFO" "バックアップ正常終了 (daily_pruned=${DAILY_PRUNED_COUNT}, monthly_pruned=${MONTHLY_PRUNED_COUNT}, monthly_uploaded=${MONTHLY_UPLOADED})"

if [[ "$BACKUP_NOTIFY_ON_SUCCESS" == "true" ]]; then
  send_notification "success" "[kosodatenikki-blog] バックアップ成功 (${RUN_TIMESTAMP_ISO}): ${FINAL_ARCHIVE_NAME} (${LAST_ARCHIVE_SIZE} bytes)"
fi

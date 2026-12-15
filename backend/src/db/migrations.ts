import { getDBConnection } from "../db";

let totpTableMigrationPromise: Promise<void> | null = null;
let performanceIndexesPromise: Promise<void> | null = null;
let postExcerptColumnPromise: Promise<void> | null = null;
let accessAnalyticsPromise: Promise<void> | null = null;

const PERFORMANCE_INDEXES: Array<{ table: string; sql: string }> = [
  {
    table: "POSTS",
    sql: "CREATE INDEX IF NOT EXISTS IDX_POSTS_STATUS_CREATE_DATE ON POSTS (STATUS, CREATE_DATE DESC)",
  },
  {
    table: "POSTS",
    sql: "CREATE INDEX IF NOT EXISTS IDX_POSTS_STATUS_CATEGORY_UPDATE_DATE ON POSTS (STATUS, CATEGORY_ID, UPDATE_DATE DESC)",
  },
  {
    table: "POST_TAGS",
    sql: "CREATE INDEX IF NOT EXISTS IDX_POST_TAGS_TAG_ID ON POST_TAGS (TAG_ID, POST_ID)",
  },
  {
    table: "ACCESS_TOTALS",
    sql: "CREATE INDEX IF NOT EXISTS IDX_ACCESS_TOTALS_DATE_POST ON ACCESS_TOTALS (ACCESS_DATE, POST_ID)",
  },
  {
    table: "ACCESS_LOGS_DAILY",
    sql: "CREATE INDEX IF NOT EXISTS IDX_ACCESS_LOGS_DAILY_POST_ID ON ACCESS_LOGS_DAILY (POST_ID)",
  },
  {
    table: "REVOKED_TOKENS",
    sql: "CREATE INDEX IF NOT EXISTS IDX_REVOKED_TOKENS_TOKEN ON REVOKED_TOKENS (TOKEN)",
  },
];

/**
 * 既存の SQLite DB（/app/data/blog.db）に対しても安全に実行できる
 * TOTP デバイス管理テーブルの自動マイグレーション。
 * 既存テーブル・既存データには一切変更を加えない。
 */
export function ensureTotpTables(): Promise<void> {
  if (!totpTableMigrationPromise) {
    totpTableMigrationPromise = (async () => {
      const db = await getDBConnection();
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS ADMIN_TOTP_DEVICES (
            ID INTEGER PRIMARY KEY AUTOINCREMENT,
            ADMIN_USER_ID INTEGER NOT NULL,
            DEVICE_NAME TEXT NOT NULL,
            SECRET_ENCRYPTED TEXT NOT NULL,
            IS_ENABLED INTEGER NOT NULL DEFAULT 0,
            LAST_USED_STEP INTEGER,
            CREATED_AT DATETIME DEFAULT CURRENT_TIMESTAMP,
            LAST_USED_AT DATETIME,
            FOREIGN KEY (ADMIN_USER_ID) REFERENCES ADMIN_USERS(ID) ON DELETE CASCADE
          );

          CREATE INDEX IF NOT EXISTS IDX_ADMIN_TOTP_DEVICES_USER_ENABLED
            ON ADMIN_TOTP_DEVICES (ADMIN_USER_ID, IS_ENABLED);
        `);
      } catch (err) {
        totpTableMigrationPromise = null;
        throw err;
      }
    })();
  }

  return totpTableMigrationPromise;
}

/**
 * 既存の SQLite DB に対して検索・集計高速化用のインデックスを安全に追加する。
 */
export function ensurePerformanceIndexes(): Promise<void> {
  if (!performanceIndexesPromise) {
    performanceIndexesPromise = (async () => {
      const db = await getDBConnection();
      try {
        const existingTables = new Set(
          (
            db
              .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
              .all() as Array<{ name: string }>
          ).map((row) => row.name)
        );

        for (const indexDef of PERFORMANCE_INDEXES) {
          if (existingTables.has(indexDef.table)) {
            db.exec(indexDef.sql);
          }
        }
      } catch (err) {
        performanceIndexesPromise = null;
        throw err;
      }
    })();
  }

  return performanceIndexesPromise;
}

/**
 * 既存の POSTS テーブルに EXCERPT カラム（NULL 許容）が存在しない場合のみ安全に追加する。
 * 既存記事のレコードは EXCERPT = NULL となり、従来の MAIN_TEXT へ自動フォールバックする。
 */
export function ensurePostExcerptColumn(): Promise<void> {
  if (!postExcerptColumnPromise) {
    postExcerptColumnPromise = (async () => {
      const db = await getDBConnection();
      try {
        const postsTable = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'POSTS'"
          )
          .get() as { name: string } | undefined;

        if (!postsTable) return;

        const columns = db.prepare("PRAGMA table_info(POSTS)").all() as Array<{
          name: string;
        }>;
        const hasExcerpt = columns.some(
          (col) => col.name.toUpperCase() === "EXCERPT"
        );

        if (!hasExcerpt) {
          db.exec("ALTER TABLE POSTS ADD COLUMN EXCERPT TEXT");
        }
      } catch (err) {
        postExcerptColumnPromise = null;
        throw err;
      }
    })();
  }

  return postExcerptColumnPromise;
}

/**
 * アクセス解析用の集計テーブルと、ACCESS_LOGS_DAILY への追加カラムを用意する。
 * 既存データには変更を加えない（追加カラムは NULL 許容）。
 *
 * 集計テーブル（いずれも日別・JST）:
 * - ACCESS_DAILY_SITE: サイト全体の PV / UU
 * - ACCESS_DAILY_POST: 記事別の PV / UU
 * - ACCESS_DAILY_REFERRER: 参照元ホスト別の PV / UU
 * - ACCESS_DAILY_DEVICE: デバイス種別ごとの PV / UU
 */
export function ensureAccessAnalyticsTables(): Promise<void> {
  if (!accessAnalyticsPromise) {
    accessAnalyticsPromise = (async () => {
      const db = await getDBConnection();
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS ACCESS_DAILY_SITE (
            ACCESS_DATE TEXT PRIMARY KEY,
            PV_COUNT INTEGER NOT NULL,
            UU_COUNT INTEGER NOT NULL
          );

          CREATE TABLE IF NOT EXISTS ACCESS_DAILY_POST (
            ACCESS_DATE TEXT NOT NULL,
            POST_ID INTEGER NOT NULL,
            PV_COUNT INTEGER NOT NULL,
            UU_COUNT INTEGER NOT NULL,
            PRIMARY KEY (ACCESS_DATE, POST_ID)
          );

          CREATE TABLE IF NOT EXISTS ACCESS_DAILY_REFERRER (
            ACCESS_DATE TEXT NOT NULL,
            REFERRER_HOST TEXT NOT NULL,
            PV_COUNT INTEGER NOT NULL,
            UU_COUNT INTEGER NOT NULL,
            PRIMARY KEY (ACCESS_DATE, REFERRER_HOST)
          );

          CREATE TABLE IF NOT EXISTS ACCESS_DAILY_DEVICE (
            ACCESS_DATE TEXT NOT NULL,
            DEVICE_TYPE TEXT NOT NULL,
            PV_COUNT INTEGER NOT NULL,
            UU_COUNT INTEGER NOT NULL,
            PRIMARY KEY (ACCESS_DATE, DEVICE_TYPE)
          );
        `);

        const logsTable = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ACCESS_LOGS_DAILY'"
          )
          .get() as { name: string } | undefined;

        if (logsTable) {
          const columns = db
            .prepare("PRAGMA table_info(ACCESS_LOGS_DAILY)")
            .all() as Array<{ name: string }>;
          const existing = new Set(
            columns.map((col) => col.name.toUpperCase())
          );
          const additions: Array<[string, string]> = [
            ["REFERRER_HOST", "TEXT"],
            ["DEVICE_TYPE", "TEXT"],
            ["VISITOR_HASH", "TEXT"],
          ];
          for (const [name, type] of additions) {
            if (!existing.has(name)) {
              db.exec(
                `ALTER TABLE ACCESS_LOGS_DAILY ADD COLUMN ${name} ${type}`
              );
            }
          }
          db.exec(
            "CREATE INDEX IF NOT EXISTS IDX_ACCESS_LOGS_DAILY_DATE ON ACCESS_LOGS_DAILY (ACCESSED_DATE)"
          );
        }
      } catch (err) {
        accessAnalyticsPromise = null;
        throw err;
      }
    })();
  }

  return accessAnalyticsPromise;
}

export async function ensureDatabaseSchema(): Promise<void> {
  await ensureTotpTables();
  await ensurePostExcerptColumn();
  await ensureAccessAnalyticsTables();
  await ensurePerformanceIndexes();
}

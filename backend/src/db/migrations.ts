import { getDBConnection } from "../db";

let totpTableMigrationPromise: Promise<void> | null = null;
let performanceIndexesPromise: Promise<void> | null = null;
let postExcerptColumnPromise: Promise<void> | null = null;
let analyticsSchemaPromise: Promise<void> | null = null;
let scheduledPostColumnPromise: Promise<void> | null = null;
let previewTokensTablePromise: Promise<void> | null = null;
let linkCheckTablesPromise: Promise<void> | null = null;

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
    table: "ACCESS_LOGS_DAILY",
    sql: "CREATE INDEX IF NOT EXISTS IDX_ACCESS_LOGS_DAILY_ACCESS_DATE ON ACCESS_LOGS_DAILY (ACCESS_DATE, POST_ID)",
  },
  {
    table: "ACCESS_LOGS_DAILY",
    sql: "CREATE INDEX IF NOT EXISTS IDX_ACCESS_LOGS_DAILY_ACCESSED_DATE ON ACCESS_LOGS_DAILY (ACCESSED_DATE)",
  },
  {
    table: "ANALYTICS_DAILY_POSTS",
    sql: "CREATE INDEX IF NOT EXISTS IDX_ANALYTICS_DAILY_POSTS_POST_DATE ON ANALYTICS_DAILY_POSTS (POST_ID, ACCESS_DATE)",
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
 * 既存の SQLite DB に対してアクセス計測・日別集計テーブルおよび新カラムを安全に追加する。
 * 既存テーブル・既存データは一切変更しない（追加のみ）。
 */
export function ensureAnalyticsSchema(): Promise<void> {
  if (!analyticsSchemaPromise) {
    analyticsSchemaPromise = (async () => {
      const db = await getDBConnection();
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS ANALYTICS_DAILY_SITE (
            ACCESS_DATE TEXT PRIMARY KEY,
            PV INTEGER NOT NULL DEFAULT 0,
            UU INTEGER NOT NULL DEFAULT 0,
            UPDATED_AT DATETIME DEFAULT CURRENT_TIMESTAMP
          );

          CREATE TABLE IF NOT EXISTS ANALYTICS_DAILY_POSTS (
            ACCESS_DATE TEXT NOT NULL,
            POST_ID INTEGER NOT NULL,
            PV INTEGER NOT NULL DEFAULT 0,
            UU INTEGER NOT NULL DEFAULT 0,
            UPDATED_AT DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (ACCESS_DATE, POST_ID)
          );

          CREATE TABLE IF NOT EXISTS ANALYTICS_DAILY_REFERRERS (
            ACCESS_DATE TEXT NOT NULL,
            REFERRER_HOST TEXT NOT NULL,
            PV INTEGER NOT NULL DEFAULT 0,
            UU INTEGER NOT NULL DEFAULT 0,
            UPDATED_AT DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (ACCESS_DATE, REFERRER_HOST)
          );

          CREATE TABLE IF NOT EXISTS ANALYTICS_DAILY_DEVICES (
            ACCESS_DATE TEXT NOT NULL,
            DEVICE_TYPE TEXT NOT NULL,
            PV INTEGER NOT NULL DEFAULT 0,
            UU INTEGER NOT NULL DEFAULT 0,
            UPDATED_AT DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (ACCESS_DATE, DEVICE_TYPE)
          );

          CREATE INDEX IF NOT EXISTS IDX_ANALYTICS_DAILY_POSTS_POST_DATE
            ON ANALYTICS_DAILY_POSTS (POST_ID, ACCESS_DATE);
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
          const existingCols = new Set(
            columns.map((col) => col.name.toUpperCase())
          );

          const additionalColumns: Array<{ name: string; definition: string }> =
            [
              { name: "ACCESS_DATE", definition: "TEXT" },
              { name: "VISITOR_HASH", definition: "TEXT" },
              { name: "REFERRER_HOST", definition: "TEXT" },
              { name: "DEVICE_TYPE", definition: "TEXT" },
            ];

          for (const col of additionalColumns) {
            if (!existingCols.has(col.name)) {
              db.exec(
                `ALTER TABLE ACCESS_LOGS_DAILY ADD COLUMN ${col.name} ${col.definition}`
              );
            }
          }

          db.exec(`
            CREATE INDEX IF NOT EXISTS IDX_ACCESS_LOGS_DAILY_ACCESS_DATE
              ON ACCESS_LOGS_DAILY (ACCESS_DATE, POST_ID);
            CREATE INDEX IF NOT EXISTS IDX_ACCESS_LOGS_DAILY_ACCESSED_DATE
              ON ACCESS_LOGS_DAILY (ACCESSED_DATE);
          `);
        }
      } catch (err) {
        analyticsSchemaPromise = null;
        throw err;
      }
    })();
  }

  return analyticsSchemaPromise;
}

/**
 * 既存の POSTS テーブルに SCHEDULED_AT カラム（予約公開予定日時・JST ISO-8601）を安全に追加する。
 */
export function ensureScheduledPostColumn(): Promise<void> {
  if (!scheduledPostColumnPromise) {
    scheduledPostColumnPromise = (async () => {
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
        const hasScheduledAt = columns.some(
          (col) => col.name.toUpperCase() === "SCHEDULED_AT"
        );

        if (!hasScheduledAt) {
          db.exec("ALTER TABLE POSTS ADD COLUMN SCHEDULED_AT TEXT");
        }

        db.exec(`
          CREATE INDEX IF NOT EXISTS IDX_POSTS_STATUS_SCHEDULED_AT
            ON POSTS (STATUS, SCHEDULED_AT);
        `);
      } catch (err) {
        scheduledPostColumnPromise = null;
        throw err;
      }
    })();
  }

  return scheduledPostColumnPromise;
}

/**
 * 既存の SQLite DB に対して下書きプレビュー共有トークンテーブルを安全に追加する。
 */
export function ensurePreviewTokensTable(): Promise<void> {
  if (!previewTokensTablePromise) {
    previewTokensTablePromise = (async () => {
      const db = await getDBConnection();
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS POST_PREVIEW_TOKENS (
            ID INTEGER PRIMARY KEY AUTOINCREMENT,
            POST_ID INTEGER NOT NULL,
            TOKEN_HASH TEXT NOT NULL UNIQUE,
            EXPIRES_AT TEXT NOT NULL,
            REVOKED_AT TEXT,
            CREATED_AT TEXT NOT NULL,
            FOREIGN KEY (POST_ID) REFERENCES POSTS(ID) ON DELETE CASCADE
          );

          CREATE INDEX IF NOT EXISTS IDX_POST_PREVIEW_TOKENS_POST_ID
            ON POST_PREVIEW_TOKENS (POST_ID, REVOKED_AT, EXPIRES_AT);
        `);
      } catch (err) {
        previewTokensTablePromise = null;
        throw err;
      }
    })();
  }

  return previewTokensTablePromise;
}

/**
 * 既存の SQLite DB に対してリンク・画像チェック履歴テーブルを安全に追加する。
 */
export function ensureLinkCheckTables(): Promise<void> {
  if (!linkCheckTablesPromise) {
    linkCheckTablesPromise = (async () => {
      const db = await getDBConnection();
      try {
        db.exec(`
          CREATE TABLE IF NOT EXISTS LINK_CHECK_RUNS (
            ID INTEGER PRIMARY KEY AUTOINCREMENT,
            TRIGGER_TYPE TEXT NOT NULL,
            STATUS TEXT NOT NULL,
            STARTED_AT TEXT NOT NULL,
            FINISHED_AT TEXT,
            POSTS_CHECKED INTEGER NOT NULL DEFAULT 0,
            TOTAL_ITEMS INTEGER NOT NULL DEFAULT 0,
            OK_COUNT INTEGER NOT NULL DEFAULT 0,
            BROKEN_COUNT INTEGER NOT NULL DEFAULT 0,
            WARNING_COUNT INTEGER NOT NULL DEFAULT 0,
            ERROR_MESSAGE TEXT
          );

          CREATE TABLE IF NOT EXISTS LINK_CHECK_RESULTS (
            ID INTEGER PRIMARY KEY AUTOINCREMENT,
            RUN_ID INTEGER NOT NULL,
            POST_ID INTEGER NOT NULL,
            POST_TITLE TEXT NOT NULL,
            CHECK_TYPE TEXT NOT NULL,
            TARGET_URL TEXT NOT NULL,
            RESULT_STATUS TEXT NOT NULL,
            HTTP_STATUS INTEGER,
            REASON TEXT NOT NULL,
            CHECKED_AT TEXT NOT NULL,
            FOREIGN KEY (RUN_ID) REFERENCES LINK_CHECK_RUNS(ID) ON DELETE CASCADE
          );

          CREATE INDEX IF NOT EXISTS IDX_LINK_CHECK_RESULTS_RUN_STATUS
            ON LINK_CHECK_RESULTS (RUN_ID, RESULT_STATUS, POST_ID);
        `);
      } catch (err) {
        linkCheckTablesPromise = null;
        throw err;
      }
    })();
  }

  return linkCheckTablesPromise;
}

export async function ensureDatabaseSchema(): Promise<void> {
  await ensureTotpTables();
  await ensurePostExcerptColumn();
  await ensureScheduledPostColumn();
  await ensurePreviewTokensTable();
  await ensureLinkCheckTables();
  await ensureAnalyticsSchema();
  await ensurePerformanceIndexes();
}

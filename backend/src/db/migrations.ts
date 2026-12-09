import { getDBConnection } from "../db";

let totpTableMigrationPromise: Promise<void> | null = null;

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
        await db.exec(`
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
      } finally {
        await db.close();
      }
    })();
  }

  return totpTableMigrationPromise;
}

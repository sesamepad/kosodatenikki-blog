import Database from "better-sqlite3";

const DB_PATH = process.env.DB_PATH || "./data/blog.db";

export type SqlParam =
  | string
  | number
  | bigint
  | Buffer
  | boolean
  | null
  | undefined;

export type SqlRow = Record<string, unknown>;

let dbInstance: Database.Database | null = null;

function normalizeParams(
  params: SqlParam[] = []
): Array<string | number | bigint | Buffer | null> {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    return value;
  });
}

// SQLiteの共通接続関数（better-sqlite3 シングルトン接続）
export async function getDBConnection(): Promise<Database.Database> {
  if (!dbInstance || !dbInstance.open) {
    dbInstance = new Database(DB_PATH);
    dbInstance.pragma("journal_mode = WAL");
    dbInstance.pragma("synchronous = NORMAL");
    dbInstance.pragma("busy_timeout = 5000");
    dbInstance.pragma("cache_size = -16000");
  }
  return dbInstance;
}

// 汎用SELECT関数（複数件）
export async function fetchAll<T = SqlRow>(
  sql: string,
  params: SqlParam[] = []
): Promise<T[]> {
  const db = await getDBConnection();
  const stmt = db.prepare(sql);
  const normalized = normalizeParams(params);
  return stmt.all(...normalized) as T[];
}

// 1件だけ取得するSELECT関数（件数カウントなどに使用）
export async function fetchOne<T = SqlRow>(
  sql: string,
  params: SqlParam[] = []
): Promise<T | undefined> {
  const db = await getDBConnection();
  const stmt = db.prepare(sql);
  const normalized = normalizeParams(params);
  return stmt.get(...normalized) as T | undefined;
}

// 汎用実行関数（INSERT/UPDATE/DELETE）
export async function execute(
  sql: string,
  params: SqlParam[] = []
): Promise<void> {
  const db = await getDBConnection();
  const stmt = db.prepare(sql);
  const normalized = normalizeParams(params);
  stmt.run(...normalized);
}

// 実行結果（lastID / changes）を返す実行関数
export async function executeWithResult(
  sql: string,
  params: SqlParam[] = []
): Promise<{ lastID?: number; changes?: number }> {
  const db = await getDBConnection();
  const stmt = db.prepare(sql);
  const normalized = normalizeParams(params);
  const result = stmt.run(...normalized);
  return {
    lastID: Number(result.lastInsertRowid),
    changes: result.changes,
  };
}

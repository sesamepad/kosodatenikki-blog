import Database from "better-sqlite3";
import fs from "fs";
import path from "path";

function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

function verifyDatabase(dbPath: string): string {
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    db.pragma("busy_timeout = 10000");
    const rows = db.pragma("integrity_check") as Array<{
      integrity_check: string;
    }>;
    const result = rows.map((r) => r.integrity_check).join("; ");
    if (result !== "ok") {
      throw new Error(`SQLite integrity_check failed: ${result}`);
    }
    return result;
  } finally {
    db.close();
  }
}

function createOnlineSnapshot(srcPath: string, destPath: string): void {
  const resolvedSrc = path.resolve(srcPath);
  const resolvedDest = path.resolve(destPath);

  if (!fs.existsSync(resolvedSrc)) {
    throw new Error(`Source DB not found: ${resolvedSrc}`);
  }

  fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });
  if (fs.existsSync(resolvedDest)) {
    fs.unlinkSync(resolvedDest);
  }

  const srcDb = new Database(resolvedSrc, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    srcDb.pragma("busy_timeout = 10000");
    srcDb.exec(`VACUUM INTO '${escapeSqlString(resolvedDest)}'`);
  } finally {
    srcDb.close();
  }

  verifyDatabase(resolvedDest);
}

function main(): void {
  const args = process.argv.slice(2);
  const mode = args[0];

  if (mode === "verify" && args[1]) {
    const status = verifyDatabase(args[1]);
    console.log(status);
    return;
  }

  if (mode === "snapshot" && args[1] && args[2]) {
    createOnlineSnapshot(args[1], args[2]);
    console.log("ok");
    return;
  }

  // 互換ショートハンド: node sqliteSnapshot.js <src> <dst>
  if (args.length === 2 && mode !== "verify" && mode !== "snapshot") {
    createOnlineSnapshot(args[0], args[1]);
    console.log("ok");
    return;
  }

  console.error(
    "Usage:\n  node dist/scripts/sqliteSnapshot.js snapshot <src.db> <dst.db>\n  node dist/scripts/sqliteSnapshot.js verify <target.db>"
  );
  process.exit(1);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

// Use DB_PATH env var if provided (e.g. persistent disk), otherwise backend/database.sqlite
const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(process.cwd(), 'database.sqlite');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS collections (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    description TEXT    NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS requests (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    collection_id INTEGER REFERENCES collections(id) ON DELETE CASCADE,
    name          TEXT    NOT NULL,
    method        TEXT    NOT NULL DEFAULT 'GET',
    url           TEXT    NOT NULL DEFAULT '',
    headers       TEXT    NOT NULL DEFAULT '[]',
    params        TEXT    NOT NULL DEFAULT '[]',
    body          TEXT    NOT NULL DEFAULT '',
    assertions    TEXT    NOT NULL DEFAULT '[]',
    extractors    TEXT    NOT NULL DEFAULT '[]',
    created_at    INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS history (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id       INTEGER REFERENCES requests(id) ON DELETE SET NULL,
    method           TEXT    NOT NULL,
    url              TEXT    NOT NULL,
    request_headers  TEXT    NOT NULL DEFAULT '{}',
    request_body     TEXT    NOT NULL DEFAULT '',
    status_code      INTEGER,
    status_text      TEXT,
    response_headers TEXT    NOT NULL DEFAULT '{}',
    response_body    TEXT    NOT NULL DEFAULT '',
    duration_ms      INTEGER,
    size_bytes       INTEGER,
    executed_at      INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS environments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    variables  TEXT    NOT NULL DEFAULT '{}',
    is_active  INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS global_variables (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    variables  TEXT    NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  INSERT OR IGNORE INTO global_variables (id, variables) VALUES (1, '{}');
`);

// Migrate existing requests table to include assertions & extractors if missing
try {
  const cols = db.prepare('PRAGMA table_info(requests)').all() as Array<{ name: string }>;
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('assertions')) {
    db.exec(`ALTER TABLE requests ADD COLUMN assertions TEXT NOT NULL DEFAULT '[]';`);
  }
  if (!colNames.has('extractors')) {
    db.exec(`ALTER TABLE requests ADD COLUMN extractors TEXT NOT NULL DEFAULT '[]';`);
  }
} catch (e) {
  console.warn('Requests table migration notice:', e);
}

// Seed initial global variables if none exist or are empty
try {
  const gRow = db.prepare('SELECT variables FROM global_variables WHERE id = 1').get() as { variables: string } | undefined;
  if (!gRow || gRow.variables === '{}' || gRow.variables === '') {
    db.prepare('UPDATE global_variables SET variables = ? WHERE id = 1').run(
      JSON.stringify({
        baseUrl: 'https://httpbin.org',
        sampleToken: 'eyJhGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      })
    );
  }

  // Seed initial environment if environments table is empty
  const envCountRow = db.prepare('SELECT COUNT(*) as count FROM environments').get() as { count: number } | undefined;
  if (envCountRow && envCountRow.count === 0) {
    db.prepare('INSERT INTO environments (name, variables, is_active) VALUES (?, ?, 1)').run(
      'Development',
      JSON.stringify({
        baseUrl: 'https://httpbin.org',
        apiVersion: 'v1',
      })
    );
  }
} catch (e) {
  console.warn('Initial variables seed notice:', e);
}

export default db;

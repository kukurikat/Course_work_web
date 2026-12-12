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

  // Seed ready-to-run Demo Collections if they do not exist yet
  const findColStmt = db.prepare('SELECT id FROM collections WHERE name = ?');
  const insertColStmt = db.prepare('INSERT INTO collections (name, description) VALUES (?, ?)');
  const insertReqStmt = db.prepare(`
    INSERT INTO requests (collection_id, name, method, url, headers, params, body, assertions, extractors, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const nowSec = Math.floor(Date.now() / 1000);

  // 1) Demo: Request Chaining & Tests
  if (!findColStmt.get('Demo: Request Chaining & Tests')) {
    const colId = Number(
      insertColStmt.run(
        'Demo: Request Chaining & Tests',
        '2-step example: Step 1 extracts {{chainedToken}} from JSON response, Step 2 sends it in Authorization header.',
      ).lastInsertRowid,
    );

    insertReqStmt.run(
      colId,
      '1. Login & Extract Token',
      'POST',
      '{{baseUrl}}/post',
      JSON.stringify([{ key: 'Content-Type', value: 'application/json', enabled: true }]),
      '[]',
      JSON.stringify({ user: 'student', role: 'admin', sessionToken: 'demo-jwt-998877' }, null, 2),
      JSON.stringify([
        { id: 'demo-a1', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'demo-a2', enabled: true, type: 'json_exists', target: 'json.sessionToken', expected: '' },
      ]),
      JSON.stringify([
        { id: 'demo-e1', enabled: true, variableName: 'chainedToken', source: 'json', path: 'json.sessionToken' },
      ]),
      nowSec + 10,
    );

    insertReqStmt.run(
      colId,
      '2. Verify Chained Token',
      'GET',
      '{{baseUrl}}/headers',
      JSON.stringify([{ key: 'Authorization', value: 'Bearer {{chainedToken}}', enabled: true }]),
      '[]',
      '',
      JSON.stringify([
        { id: 'demo-a3', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'demo-a4', enabled: true, type: 'body_contains', target: '', expected: 'demo-jwt-998877' },
      ]),
      '[]',
      nowSec + 9,
    );
  }

  // 2) JSONPlaceholder (REST CRUD)
  if (!findColStmt.get('JSONPlaceholder (REST CRUD)')) {
    const colId = Number(
      insertColStmt.run(
        'JSONPlaceholder (REST CRUD)',
        'Full CRUD demo collection (GET, POST, PUT, DELETE) with Query Params, JSON Body, and TypeGen-ready responses.',
      ).lastInsertRowid,
    );

    insertReqStmt.run(
      colId,
      'GET Posts (with Params)',
      'GET',
      'https://jsonplaceholder.typicode.com/posts?userId=1&_limit=5',
      '[]',
      JSON.stringify([
        { key: 'userId', value: '1', enabled: true },
        { key: '_limit', value: '5', enabled: true },
      ]),
      '',
      JSON.stringify([
        { id: 'crud-a1', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'crud-a2', enabled: true, type: 'duration_lt', target: '', expected: '3000' },
        { id: 'crud-a3', enabled: true, type: 'json_exists', target: '[0].title', expected: '' },
      ]),
      '[]',
      nowSec + 8,
    );

    insertReqStmt.run(
      colId,
      'GET Single Post',
      'GET',
      'https://jsonplaceholder.typicode.com/posts/1',
      '[]',
      '[]',
      '',
      JSON.stringify([
        { id: 'crud-a4', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'crud-a5', enabled: true, type: 'json_eq', target: 'userId', expected: '1' },
      ]),
      '[]',
      nowSec + 7,
    );

    insertReqStmt.run(
      colId,
      'POST Create Post',
      'POST',
      'https://jsonplaceholder.typicode.com/posts',
      JSON.stringify([{ key: 'Content-Type', value: 'application/json', enabled: true }]),
      '[]',
      JSON.stringify({ title: 'Coursework API Test', body: 'Testing POST request', userId: 1 }, null, 2),
      JSON.stringify([
        { id: 'crud-a6', enabled: true, type: 'status_eq', target: '', expected: '201' },
        { id: 'crud-a7', enabled: true, type: 'json_exists', target: 'id', expected: '' },
      ]),
      '[]',
      nowSec + 6,
    );

    insertReqStmt.run(
      colId,
      'PUT Update Post',
      'PUT',
      'https://jsonplaceholder.typicode.com/posts/1',
      JSON.stringify([{ key: 'Content-Type', value: 'application/json', enabled: true }]),
      '[]',
      JSON.stringify({ id: 1, title: 'Updated Title', body: 'Updated content', userId: 1 }, null, 2),
      JSON.stringify([
        { id: 'crud-a8', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'crud-a9', enabled: true, type: 'json_eq', target: 'title', expected: 'Updated Title' },
      ]),
      '[]',
      nowSec + 5,
    );

    insertReqStmt.run(
      colId,
      'DELETE Post',
      'DELETE',
      'https://jsonplaceholder.typicode.com/posts/1',
      '[]',
      '[]',
      '',
      JSON.stringify([{ id: 'crud-a10', enabled: true, type: 'status_eq', target: '', expected: '200' }]),
      '[]',
      nowSec + 4,
    );
  }

  // 3) HTTPBin & Auth / Status Codes
  if (!findColStmt.get('HTTPBin & Auth / Status Codes')) {
    const colId = Number(
      insertColStmt.run(
        'HTTPBin & Auth / Status Codes',
        'Environment variables ({{baseUrl}}, {{sampleToken}}), Bearer Auth, UUID extraction, and 4xx/5xx status testing.',
      ).lastInsertRowid,
    );

    insertReqStmt.run(
      colId,
      'GET Generate UUID',
      'GET',
      '{{baseUrl}}/uuid',
      '[]',
      '[]',
      '',
      JSON.stringify([
        { id: 'hb-a1', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'hb-a2', enabled: true, type: 'json_exists', target: 'uuid', expected: '' },
      ]),
      JSON.stringify([
        { id: 'hb-e1', enabled: true, variableName: 'generatedUuid', source: 'json', path: 'uuid' },
      ]),
      nowSec + 3,
    );

    insertReqStmt.run(
      colId,
      'GET Bearer Auth Check',
      'GET',
      '{{baseUrl}}/bearer',
      JSON.stringify([{ key: 'Authorization', value: 'Bearer {{sampleToken}}', enabled: true }]),
      '[]',
      '',
      JSON.stringify([
        { id: 'hb-a3', enabled: true, type: 'status_eq', target: '', expected: '200' },
        { id: 'hb-a4', enabled: true, type: 'json_eq', target: 'authenticated', expected: 'true' },
      ]),
      '[]',
      nowSec + 2,
    );

    insertReqStmt.run(
      colId,
      'GET Simulate 404 Not Found',
      'GET',
      '{{baseUrl}}/status/404',
      '[]',
      '[]',
      '',
      JSON.stringify([{ id: 'hb-a5', enabled: true, type: 'status_eq', target: '', expected: '404' }]),
      '[]',
      nowSec + 1,
    );

    insertReqStmt.run(
      colId,
      'GET Simulate 500 Server Error',
      'GET',
      '{{baseUrl}}/status/500',
      '[]',
      '[]',
      '',
      JSON.stringify([{ id: 'hb-a6', enabled: true, type: 'status_eq', target: '', expected: '200' }]),
      '[]',
      nowSec,
    );
  }
} catch (e) {
  console.warn('Initial variables seed notice:', e);
}

export default db;

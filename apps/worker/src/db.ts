import Database from "better-sqlite3";
import type {
  SourceRow,
  ItemRow,
  CheckpointRow,
  FailureRow,
  ItemStatus,
} from "@rag-feeds/core";

const DB_PATH = process.env.DB_PATH ?? "./data/metadata.db";

let db: Database.Database | null = null;

/**
 * Get database instance (singleton)
 */
export function getDb(): Database.Database {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
  }
  return db;
}

/**
 * Initialize database schema
 */
export function initDb(): void {
  const database = getDb();

  database.exec(`
    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      "group" TEXT NOT NULL,
      url TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      canonical_url TEXT NOT NULL,
      guid_hash TEXT NOT NULL,
      published_at TEXT,
      ingested_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      last_error TEXT,
      FOREIGN KEY (source_id) REFERENCES sources(id)
    );

    CREATE INDEX IF NOT EXISTS idx_items_source_id ON items(source_id);
    CREATE INDEX IF NOT EXISTS idx_items_guid_hash ON items(guid_hash);
    CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);

    CREATE TABLE IF NOT EXISTS checkpoints (
      source_id TEXT PRIMARY KEY,
      last_poll_at TEXT NOT NULL,
      last_etag TEXT,
      last_modified TEXT,
      FOREIGN KEY (source_id) REFERENCES sources(id)
    );

    CREATE TABLE IF NOT EXISTS failures (
      scope TEXT NOT NULL,
      key TEXT NOT NULL,
      first_seen TEXT NOT NULL,
      last_seen TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      last_error TEXT NOT NULL,
      PRIMARY KEY (scope, key)
    );

    CREATE TABLE IF NOT EXISTS digests (
      user_id TEXT PRIMARY KEY,
      last_delivered_at TEXT NOT NULL
    );
  `);
}

/**
 * Source operations
 */
export function upsertSource(source: SourceRow): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO sources (id, type, "group", url, enabled)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      type = excluded.type,
      "group" = excluded."group",
      url = excluded.url,
      enabled = excluded.enabled
  `).run(source.id, source.type, source.group, source.url, source.enabled ? 1 : 0);
}

export function getSource(id: string): SourceRow | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(id) as {
    id: string;
    type: string;
    group: string;
    url: string;
    enabled: number;
  } | undefined;

  if (!row) return null;

  return {
    id: row.id,
    type: row.type as SourceRow["type"],
    group: row.group,
    url: row.url,
    enabled: row.enabled === 1,
  };
}

export function getAllSources(): SourceRow[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM sources WHERE enabled = 1').all() as Array<{
    id: string;
    type: string;
    group: string;
    url: string;
    enabled: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    type: row.type as SourceRow["type"],
    group: row.group,
    url: row.url,
    enabled: row.enabled === 1,
  }));
}

/**
 * Item operations
 */
export function itemExists(guidHash: string): boolean {
  const db = getDb();
  const row = db.prepare('SELECT 1 FROM items WHERE guid_hash = ?').get(guidHash);
  return row !== undefined;
}

export function insertItem(item: Omit<ItemRow, "status" | "last_error">): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO items (id, source_id, canonical_url, guid_hash, published_at, ingested_at, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(
    item.id,
    item.source_id,
    item.canonical_url,
    item.guid_hash,
    item.published_at,
    item.ingested_at
  );
}

export function updateItemStatus(
  id: string,
  status: ItemStatus,
  error?: string
): void {
  const db = getDb();
  db.prepare(`
    UPDATE items SET status = ?, last_error = ?, ingested_at = ?
    WHERE id = ?
  `).run(status, error ?? null, new Date().toISOString(), id);
}

/**
 * Checkpoint operations
 */
export function getCheckpoint(sourceId: string): CheckpointRow | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM checkpoints WHERE source_id = ?').get(sourceId) as CheckpointRow | undefined;
  return row ?? null;
}

export function upsertCheckpoint(checkpoint: CheckpointRow): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO checkpoints (source_id, last_poll_at, last_etag, last_modified)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(source_id) DO UPDATE SET
      last_poll_at = excluded.last_poll_at,
      last_etag = excluded.last_etag,
      last_modified = excluded.last_modified
  `).run(
    checkpoint.source_id,
    checkpoint.last_poll_at,
    checkpoint.last_etag,
    checkpoint.last_modified
  );
}

/**
 * Failure operations
 */
export function recordFailure(scope: string, key: string, error: string): void {
  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO failures (scope, key, first_seen, last_seen, count, last_error)
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT(scope, key) DO UPDATE SET
      last_seen = excluded.last_seen,
      count = count + 1,
      last_error = excluded.last_error
  `).run(scope, key, now, now, error);
}

export function getFailuresSince(since: Date): FailureRow[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT * FROM failures WHERE last_seen >= ?
  `).all(since.toISOString()) as FailureRow[];
  return rows;
}

/**
 * Digest operations
 */
export function getLastDigestTime(userId: string): Date | null {
  const db = getDb();
  const row = db.prepare('SELECT last_delivered_at FROM digests WHERE user_id = ?').get(userId) as { last_delivered_at: string } | undefined;
  return row ? new Date(row.last_delivered_at) : null;
}

export function updateLastDigestTime(userId: string, time: Date): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO digests (user_id, last_delivered_at)
    VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET last_delivered_at = excluded.last_delivered_at
  `).run(userId, time.toISOString());
}

/**
 * Close database connection
 */
export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

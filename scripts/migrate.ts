/**
 * Database migration script
 * Initializes the SQLite database schema
 */

import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DB_PATH = process.env.DB_PATH ?? "./data/metadata.db";

function main(): void {
  console.log("Running database migration...");

  // Ensure data directory exists
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
    console.log(`Created directory: ${dataDir}`);
  }

  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");

  console.log(`Database path: ${DB_PATH}`);

  // Create tables
  db.exec(`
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

  console.log("Created tables: sources, items, checkpoints, failures, digests");

  db.close();
  console.log("Migration complete!");
}

main();

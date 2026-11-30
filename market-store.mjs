import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const folder = new URL('./data/', import.meta.url);
if (!process.env.VALDO_DB_PATH) mkdirSync(folder, { recursive: true });
const db = new DatabaseSync(process.env.VALDO_DB_PATH || new URL('market.sqlite', folder));
db.exec(`
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS source_cache (
    key TEXT PRIMARY KEY, body TEXT NOT NULL, etag TEXT, expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS market_snapshots (
    league TEXT PRIMARY KEY, body TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS unique_items (
    league TEXT NOT NULL, item_key TEXT NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY (league, item_key)
  );
  CREATE TABLE IF NOT EXISTS source_pause (
    id INTEGER PRIMARY KEY CHECK (id = 1), until_ms INTEGER NOT NULL
  );
`);

const readSource = db.prepare('SELECT body, etag, expires FROM source_cache WHERE key = ?');
const readSourceExpiry = db.prepare('SELECT expires FROM source_cache WHERE key = ?');
const writeSource = db.prepare('INSERT OR REPLACE INTO source_cache VALUES (?, ?, ?, ?)');
const readSnapshot = db.prepare('SELECT body FROM market_snapshots WHERE league = ?');
const writeSnapshot = db.prepare('INSERT OR REPLACE INTO market_snapshots VALUES (?, ?)');
const readUnique = db.prepare('SELECT body FROM unique_items WHERE league = ? AND item_key = ?');
const writeUnique = db.prepare('INSERT INTO unique_items VALUES (?, ?, ?) ON CONFLICT(league, item_key) DO UPDATE SET body = excluded.body');
const readPause = db.prepare('SELECT until_ms FROM source_pause WHERE id = 1');
const writePause = db.prepare('INSERT INTO source_pause VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET until_ms = max(until_ms, excluded.until_ms)');

export const store = {
  source(key) {
    const row = readSource.get(key);
    return row && { ...row, data: JSON.parse(row.body) };
  },
  sourceExpiry(key) { return readSourceExpiry.get(key)?.expires ?? 0; },
  saveSource(key, data, etag, expires) {
    writeSource.run(key, JSON.stringify(data), etag, expires);
  },
  snapshot(league) {
    const row = readSnapshot.get(league);
    return row && JSON.parse(row.body);
  },
  saveSnapshot(league, data, items) {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const [key, profile] of items) writeUnique.run(league, key, JSON.stringify(profile));
      writeSnapshot.run(league, JSON.stringify(data));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
  uniqueItem(league, key) {
    const row = readUnique.get(league, key);
    return row && JSON.parse(row.body);
  },
  pausedUntil() { return readPause.get()?.until_ms ?? 0; },
  pause(until) { writePause.run(until); },
};

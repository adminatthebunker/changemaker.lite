/**
 * Migration script to update the jobs table to support new job types.
 * SQLite doesn't support ALTER TABLE for CHECK constraints, so we recreate the table.
 *
 * Run with: npx tsx scripts/migrate-job-types.ts
 */

import Database from 'better-sqlite3';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || join(__dirname, '../../../data');
const DB_PATH = join(DATA_DIR, 'library.db');

console.log(`Migrating database at: ${DB_PATH}`);

const db = new Database(DB_PATH);

// Enable foreign keys temporarily off for the migration
db.pragma('foreign_keys = OFF');

try {
  // Start transaction
  db.exec('BEGIN TRANSACTION');

  // Check if the old table has the constraint we need to update
  const tableInfo = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='jobs'").get() as { sql: string } | undefined;

  if (!tableInfo) {
    console.log('Jobs table does not exist. Creating new table...');

    // Create the jobs table with new job types
    db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        type TEXT NOT NULL CHECK(type IN ('compilation', 'scan', 'organize', 'organize_studio', 'reencode_streaming', 'compile_random', 'compile_quad', 'compile_quad_horizontal', 'compile_triple_vertical', 'compile_mega', 'compile_gif')),
        status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed')),
        progress INTEGER DEFAULT 0,
        log TEXT,
        params TEXT,
        started_at INTEGER,
        completed_at INTEGER,
        created_at INTEGER DEFAULT (unixepoch())
      )
    `);
  } else {
    console.log('Current jobs table schema:', tableInfo.sql);

    // Check if migration is needed
    if (tableInfo.sql.includes('organize_studio')) {
      console.log('Migration already applied. Skipping.');
    } else {
      console.log('Applying migration...');

      // Create new table with updated CHECK constraint
      db.exec(`
        CREATE TABLE jobs_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          type TEXT NOT NULL CHECK(type IN ('compilation', 'scan', 'organize', 'organize_studio', 'reencode_streaming', 'compile_random', 'compile_quad', 'compile_quad_horizontal', 'compile_triple_vertical', 'compile_mega', 'compile_gif')),
          status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'running', 'completed', 'failed')),
          progress INTEGER DEFAULT 0,
          log TEXT,
          params TEXT,
          started_at INTEGER,
          completed_at INTEGER,
          created_at INTEGER
        )
      `);

      // Copy data from old table
      db.exec(`
        INSERT INTO jobs_new (id, type, status, progress, log, params, started_at, completed_at, created_at)
        SELECT id, type, status, progress, log, params, started_at, completed_at, created_at
        FROM jobs
      `);

      // Drop old table
      db.exec('DROP TABLE jobs');

      // Rename new table
      db.exec('ALTER TABLE jobs_new RENAME TO jobs');

      console.log('Migration completed successfully!');
    }
  }

  // Commit transaction
  db.exec('COMMIT');

  // Verify the new schema
  const newTableInfo = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='jobs'").get() as { sql: string } | undefined;
  console.log('\nNew jobs table schema:', newTableInfo?.sql);

} catch (error) {
  // Rollback on error
  db.exec('ROLLBACK');
  console.error('Migration failed:', error);
  process.exit(1);
} finally {
  db.pragma('foreign_keys = ON');
  db.close();
}

console.log('\nMigration complete!');

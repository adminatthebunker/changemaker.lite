import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

const { Pool } = pg;

// PostgreSQL connection URL
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://mediamanager:mediamanager@localhost:5432/library';

// Create connection pool
const pool = new Pool({
  connectionString: DATABASE_URL,
  // Pool configuration
  max: 20,                    // Maximum number of clients in the pool
  idleTimeoutMillis: 30000,   // Close idle clients after 30 seconds
  connectionTimeoutMillis: 5000, // Return an error after 5 seconds if connection cannot be established
});

// Handle pool errors
pool.on('error', (err) => {
  console.error('Unexpected error on idle PostgreSQL client', err);
});

// Test connection on startup
pool.connect()
  .then(client => {
    console.log('Connected to PostgreSQL database');
    client.release();
  })
  .catch(err => {
    console.error('Failed to connect to PostgreSQL database:', err.message);
  });

export const db = drizzle(pool, { schema });

export { schema };
export type { DirectoryType } from './schema.js';
export default db;

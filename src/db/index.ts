import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

// Connection pooling via Object Method: connects lazily when queries run,
// using the app runtime SQL_USER credentials provided by Cloud SQL.
export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

/**
 * Verifies live Cloud SQL responsiveness within a bounded timeout for /api/health.
 */
export async function checkDatabaseHealth(timeoutMs = 4_000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Database ping timed out')), timeoutMs);
      }),
    ]);
    return true;
  } catch (error) {
    console.error('Database health check failed:', error);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Closes idle and active PostgreSQL connections cleanly during server shutdown.
 */
export async function closeDatabasePool(): Promise<void> {
  if (global._postgresPool) {
    const activePool = global._postgresPool;
    global._postgresPool = undefined;
    await activePool.end();
  }
}

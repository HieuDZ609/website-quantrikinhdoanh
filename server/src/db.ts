import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
const localSchema = resolve(here, 'schema.sql');
const srcSchema = resolve(here, '..', 'src', 'schema.sql');
const schemaPath = existsSync(localSchema) ? localSchema : srcSchema;

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface Db {
  readonly kind: 'postgres' | 'pglite';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

class PgAdapter implements Db {
  readonly kind = 'postgres' as const;
  constructor(private readonly pool: pg.Pool) {}

  async query<T>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const result = await this.pool.query(sql, params);
    return { rows: result.rows as T[], rowCount: result.rowCount };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    const tx: Db = {
      kind: 'postgres',
      query: async <R>(sql: string, params: unknown[] = []) => {
        const res = await client.query(sql, params);
        return { rows: res.rows as R[], rowCount: res.rowCount };
      },
      exec: async (sql: string) => { await client.query(sql); },
      transaction: (inner) => inner(tx),
      close: async () => {},
    };
    try {
      await client.query('BEGIN');
      const value = await fn(tx);
      await client.query('COMMIT');
      return value;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class PGliteAdapter implements Db {
  readonly kind = 'pglite' as const;
  constructor(private readonly db: PGlite) {}

  async query<T>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const result = await this.db.query<T>(sql, params as never[]);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  }

  async exec(sql: string): Promise<void> {
    await this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T> {
    await this.db.exec('BEGIN');
    try {
      const value = await fn(this);
      await this.db.exec('COMMIT');
      return value;
    } catch (err) {
      await this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}

export async function createDb(databaseUrl?: string, dataDir?: string): Promise<Db> {
  let db: Db;
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    db = new PgAdapter(pool);
    await db.query('SELECT 1');
  } else {
    const dir = dataDir ?? resolve(here, '..', '.data', 'pglite');
    mkdirSync(dirname(dir), { recursive: true });
    const pglite = dataDir === 'memory' ? new PGlite() : new PGlite(dir);
    await pglite.waitReady;
    db = new PGliteAdapter(pglite);
  }
  await db.exec(readFileSync(schemaPath, 'utf8'));
  return db;
}

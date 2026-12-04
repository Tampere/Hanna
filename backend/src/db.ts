import pg from 'pg';
import {
  DatabasePool,
  createPool,
  createTypeParserPreset,
  sql as slonikSql,
  stringifyDsn,
} from 'slonik';

import { env } from '@backend/env.js';
import { logger } from '@backend/logging.js';

function buildDsn(password: string) {
  return (
    stringifyDsn({
      databaseName: env.db.database,
      host: env.db.host,
      port: env.db.port,
      username: env.db.username,
      password,
    }) + `?sslmode=${env.db.sslMode}`
  );
}

export const connectionDsn = buildDsn(env.db.password);

/** Connection string safe for logging */
const redactedConnectionDsn = buildDsn('********');

let pool: DatabasePool | null = null;

export function createPgPool() {
  logger.info(`creating pg pool with ${redactedConnectionDsn}`);
  return new pg.Pool({
    connectionString: connectionDsn,
    connectionTimeoutMillis: 1000,
    idleTimeoutMillis: 5000,
    max: 5,
  });
}

export async function createDatabasePool() {
  logger.info(`Connecting to ${redactedConnectionDsn}`);
  pool = await createPool(connectionDsn, {
    connectionTimeout: 1000,
    idleTimeout: 5000,
    maximumPoolSize: 10,
    typeParsers: [
      ...createTypeParserPreset(),
      // Convert int8 to numbers
      {
        name: 'int8',
        parse(value) {
          return parseInt(value, 10);
        },
      },
      // Convert timestamps to JS dates
      {
        name: 'timestamp',
        parse(value) {
          return new Date(value + ' UTC');
        },
      },
      {
        name: 'timestamptz',
        parse(value) {
          return new Date(value);
        },
      },
    ],
  });
}

export function getPool() {
  if (pool) {
    return pool;
  } else {
    throw Error('DB pool is not initialized');
  }
}

export const sql = {
  ...slonikSql,
  unsafe: undefined,
  untyped: slonikSql.unsafe,
};

export function textToTsQuery(text: string) {
  const searchTerm =
    text
      ?.trim()
      .split(/\s+/)
      .filter((term) => term.length > 0)
      .map((term) => `${term}:*`)
      .join(' & ') || null;
  if (!searchTerm) {
    return null;
  }

  return sql.fragment`to_tsquery('simple', ${searchTerm})`;
}

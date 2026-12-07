import pg from 'pg';

// Connexion via les variables standard de Postgres (PGHOST, PGUSER,
// PGPASSWORD, PGDATABASE, PGPORT) ou via DATABASE_URL si elle est définie.
export const pool = new pg.Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, max: 10 }
    : { max: 10 },
);

pool.on('error', (err) => {
  console.error('[db] erreur sur une connexion inactive :', err.message);
});

export const q = (text, params) => pool.query(text, params);

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Applique les migrations dans l'ordre, une seule fois chacune.
// Lancé par le service repas-migrate avant le démarrage du site.
import { pool } from './db.js';

const MIGRATIONS = [
  {
    id: 1,
    name: 'schema initial',
    sql: `
      CREATE TABLE sessions (
        token_hash text PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX sessions_expires ON sessions (expires_at);

      CREATE TABLE photos (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        mime       text NOT NULL,
        data       bytea NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE categories (
        id         serial PRIMARY KEY,
        name       text NOT NULL,
        color      smallint NOT NULL DEFAULT 0,
        icon       smallint NOT NULL DEFAULT 0,
        position   integer NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX categories_name_lower ON categories (lower(name));

      CREATE TABLE recipes (
        id          serial PRIMARY KEY,
        name        text NOT NULL,
        description text NOT NULL DEFAULT '',
        prep_min    integer NOT NULL DEFAULT 0,
        cook_min    integer NOT NULL DEFAULT 0,
        level       text NOT NULL DEFAULT 'Facile',
        servings    integer NOT NULL DEFAULT 4,
        ingredients jsonb NOT NULL DEFAULT '[]'::jsonb,
        steps       jsonb NOT NULL DEFAULT '[]'::jsonb,
        favorite    boolean NOT NULL DEFAULT false,
        photo_id    uuid REFERENCES photos(id) ON DELETE SET NULL,
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE recipe_categories (
        recipe_id   integer NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        category_id integer NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        PRIMARY KEY (recipe_id, category_id)
      );
      CREATE INDEX recipe_categories_cat ON recipe_categories (category_id);

      CREATE TABLE shopping_items (
        id          serial PRIMARY KEY,
        name        text NOT NULL,
        qty         double precision,
        unit        text NOT NULL DEFAULT '',
        recipe_name text NOT NULL DEFAULT '',
        done        boolean NOT NULL DEFAULT false,
        created_at  timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE plan_entries (
        id         serial PRIMARY KEY,
        day        date NOT NULL,
        recipe_id  integer NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX plan_entries_day ON plan_entries (day);

      INSERT INTO categories (name, color, icon, position) VALUES
        ('Entrées', 0, 0, 1), ('Plats', 1, 1, 2), ('Desserts', 0, 2, 3),
        ('Végétarien', 3, 3, 4), ('Apéritif', 2, 4, 5), ('Brunch', 5, 5, 6);
    `,
  },
];

async function main() {
  const client = await pool.connect();
  try {
    // Un seul migrateur à la fois, même si plusieurs conteneurs démarrent.
    await client.query('SELECT pg_advisory_lock(737271)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query('SELECT id FROM schema_migrations');
    const done = new Set(rows.map((r) => r.id));
    let applied = 0;
    for (const m of MIGRATIONS) {
      if (done.has(m.id)) continue;
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query('INSERT INTO schema_migrations (id, name) VALUES ($1, $2)', [m.id, m.name]);
        await client.query('COMMIT');
        applied++;
        console.log(`[migrate] ${m.id} — ${m.name} : appliquée`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    console.log(applied ? `[migrate] ${applied} migration(s) appliquée(s)` : '[migrate] base à jour');
  } finally {
    await client.query('SELECT pg_advisory_unlock(737271)').catch(() => {});
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[migrate] échec :', err);
  process.exit(1);
});

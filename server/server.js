import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, q, tx } from './db.js';

const PORT = Number(process.env.PORT) || 3000;
const COOKIE = 'repas_sid';
const SESSION_DAYS = 365;
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const APP_PASSWORD = process.env.APP_PASSWORD || '';
if (!APP_PASSWORD) {
  console.error('[web] APP_PASSWORD manquant : le site refuse de démarrer sans mot de passe.');
  process.exit(1);
}

const LEVELS = ['Facile', 'Moyen', 'Difficile'];
const N_COLORS = 6;
const N_ICONS = 6;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const app = express();
app.disable('x-powered-by');
// Derrière Traefik : 1 proxy de confiance (pour l'IP réelle et le HTTPS).
const tp = process.env.TRUST_PROXY ?? '1';
app.set('trust proxy', /^\d+$/.test(tp) ? Number(tp) : tp === 'true' ? true : tp === 'false' ? false : tp);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "manifest-src 'self'",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '));
  res.setHeader('Permissions-Policy', 'microphone=(), geolocation=()');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});

// ---------- utilitaires ----------
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const sha = (t) => crypto.createHash('sha256').update(t).digest();
const clean = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const cleanText = (s, max) => (typeof s === 'string' ? s.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const int = (v, min, max, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const toId = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null; };
const isUuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
function setCookie(req, res, value, maxAge) {
  res.append('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${req.secure ? '; Secure' : ''}`);
}

// ---------- limitation des tentatives de connexion ----------
const attempts = new Map();
function tooMany(key, max = 10, windowMs = 15 * 60_000) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) { attempts.set(key, { n: 1, reset: now + windowMs }); return false; }
  a.n++;
  return a.n > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, a] of attempts) if (a.reset < now) attempts.delete(k);
}, 10 * 60_000).unref();

// ---------- santé (avant l'authentification) ----------
app.get('/api/health', wrap(async (req, res) => {
  await q('SELECT 1');
  res.json({ ok: true });
}));

// ---------- session ----------
app.use('/api', wrap(async (req, res, next) => {
  const token = readCookie(req, COOKIE);
  req.authed = false;
  if (token && /^[A-Za-z0-9_-]{20,100}$/.test(token)) {
    const hash = sha(token).toString('hex');
    const { rows } = await q('SELECT expires_at FROM sessions WHERE token_hash = $1 AND expires_at > now()', [hash]);
    if (rows[0]) {
      req.authed = true;
      req.sessionHash = hash;
      // Prolonge la session à chaque visite (au plus une fois par jour).
      if (new Date(rows[0].expires_at) - Date.now() < (SESSION_DAYS - 1) * 86400_000) {
        await q(`UPDATE sessions SET expires_at = now() + interval '${SESSION_DAYS} days' WHERE token_hash = $1`, [hash]);
        setCookie(req, res, token, SESSION_DAYS * 86400);
      }
    }
  }
  next();
}));

app.use(express.json({ limit: '1mb' }));

// Les requêtes qui modifient viennent forcément du site lui-même.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try { host = new URL(origin).host; } catch { /* origine illisible : refusée */ }
    if (host !== req.headers.host) return res.status(403).json({ error: 'Origine refusée.' });
  }
  next();
});

app.get('/api/me', (req, res) => res.json({ authed: req.authed }));

app.post('/api/login', wrap(async (req, res) => {
  if (tooMany('ip:' + req.ip)) fail(429, 'Trop de tentatives, réessaie dans quelques minutes.');
  const pw = typeof req.body?.password === 'string' ? req.body.password : '';
  const ok = crypto.timingSafeEqual(sha(pw.normalize('NFKC')), sha(APP_PASSWORD.normalize('NFKC')));
  if (!ok) fail(401, 'Mot de passe incorrect.');
  attempts.delete('ip:' + req.ip);
  const token = crypto.randomBytes(32).toString('base64url');
  await q(`INSERT INTO sessions (token_hash, expires_at) VALUES ($1, now() + interval '${SESSION_DAYS} days')`,
    [sha(token).toString('hex')]);
  setCookie(req, res, token, SESSION_DAYS * 86400);
  res.json({ authed: true });
}));

app.post('/api/logout', wrap(async (req, res) => {
  if (req.sessionHash) await q('DELETE FROM sessions WHERE token_hash = $1', [req.sessionHash]);
  setCookie(req, res, '', 0);
  res.json({ authed: false });
}));

// Tout le reste de l'API demande d'être connecté.
app.use('/api', (req, res, next) => (req.authed ? next() : res.status(401).json({ error: 'Connexion requise.' })));

// ---------- photos ----------
app.post('/api/photos', express.raw({ type: PHOTO_TYPES, limit: '8mb' }), wrap(async (req, res) => {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
  if (!PHOTO_TYPES.includes(mime) || !Buffer.isBuffer(req.body) || req.body.length < 100) fail(400, 'Image invalide.');
  const b = req.body;
  const magicOk = (mime === 'image/jpeg' && b[0] === 0xff && b[1] === 0xd8)
    || (mime === 'image/png' && b.subarray(1, 4).toString() === 'PNG')
    || (mime === 'image/webp' && b.subarray(8, 12).toString() === 'WEBP');
  if (!magicOk) fail(400, 'Image invalide.');
  const { rows } = await q('INSERT INTO photos (mime, data) VALUES ($1, $2) RETURNING id', [mime, b]);
  res.json({ id: rows[0].id });
}));

app.get('/api/photos/:id', wrap(async (req, res) => {
  if (!isUuid(req.params.id)) fail(404, 'Introuvable.');
  const { rows } = await q('SELECT mime, data FROM photos WHERE id = $1', [req.params.id]);
  if (!rows[0]) fail(404, 'Introuvable.');
  res.set('Content-Type', rows[0].mime);
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.send(rows[0].data);
}));

// Supprime les photos qui ne servent plus à aucune recette.
const dropOrphanPhotos = (db, ids) => {
  const list = ids.filter(Boolean);
  if (!list.length) return null;
  return db.query(`DELETE FROM photos p WHERE p.id = ANY($1::uuid[])
    AND NOT EXISTS (SELECT 1 FROM recipes r WHERE r.photo_id = p.id)`, [list]);
};

// ---------- catégories ----------
async function listCategories() {
  const { rows } = await q(`SELECT c.id, c.name, c.color, c.icon,
      (SELECT count(*)::int FROM recipe_categories rc WHERE rc.category_id = c.id) AS count
    FROM categories c ORDER BY c.position, c.id`);
  return rows;
}

function readCategory(body) {
  const name = clean(body?.name, 40);
  if (!name) fail(400, 'Donne un nom à la catégorie.');
  return { name, color: int(body?.color, 0, N_COLORS - 1, 0), icon: int(body?.icon, 0, N_ICONS - 1, 0) };
}
const uniqueName = (err) => {
  if (err.code === '23505') throw new HttpError(409, 'Une catégorie porte déjà ce nom.');
  throw err;
};

app.get('/api/categories', wrap(async (req, res) => res.json(await listCategories())));

app.post('/api/categories', wrap(async (req, res) => {
  const c = readCategory(req.body);
  const { rows } = await q(`INSERT INTO categories (name, color, icon, position)
    VALUES ($1, $2, $3, (SELECT coalesce(max(position), 0) + 1 FROM categories)) RETURNING id`,
  [c.name, c.color, c.icon]).catch(uniqueName);
  res.json({ id: rows[0].id, categories: await listCategories() });
}));

app.put('/api/categories/:id', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  const c = readCategory(req.body);
  const r = await q('UPDATE categories SET name = $2, color = $3, icon = $4 WHERE id = $1',
    [id, c.name, c.color, c.icon]).catch(uniqueName);
  if (!r.rowCount) fail(404, 'Catégorie introuvable.');
  res.json({ categories: await listCategories() });
}));

app.delete('/api/categories/:id', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  await q('DELETE FROM categories WHERE id = $1', [id]);
  res.json({ categories: await listCategories() });
}));

// ---------- recettes ----------
const RECIPE_SELECT = `SELECT r.id, r.name, r.description, r.prep_min, r.cook_min, r.level, r.servings,
    r.ingredients, r.steps, r.favorite, r.photo_id, r.created_at, r.updated_at,
    coalesce((SELECT array_agg(rc.category_id ORDER BY c.position, c.id) FROM recipe_categories rc
      JOIN categories c ON c.id = rc.category_id WHERE rc.recipe_id = r.id), '{}') AS categories
  FROM recipes r`;

const shapeRecipe = (r) => ({
  id: r.id, name: r.name, description: r.description, prepMin: r.prep_min, cookMin: r.cook_min,
  level: r.level, servings: r.servings, ingredients: r.ingredients, steps: r.steps,
  favorite: r.favorite, photoId: r.photo_id, categories: r.categories,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

async function getRecipe(id) {
  const { rows } = await q(`${RECIPE_SELECT} WHERE r.id = $1`, [id]);
  return rows[0] ? shapeRecipe(rows[0]) : null;
}

function readRecipe(body) {
  const name = clean(body?.name, 120);
  if (!name) fail(400, 'Donne un nom à la recette.');
  const ingredients = (Array.isArray(body.ingredients) ? body.ingredients : []).slice(0, 80).map((i) => {
    const qty = i?.qty === null || i?.qty === '' || i?.qty === undefined ? null : Number(i.qty);
    return {
      qty: Number.isFinite(qty) && qty > 0 && qty < 1e6 ? Math.round(qty * 1000) / 1000 : null,
      unit: clean(i?.unit, 30),
      name: clean(i?.name, 120),
    };
  }).filter((i) => i.name);
  const steps = (Array.isArray(body.steps) ? body.steps : []).slice(0, 60)
    .map((s) => cleanText(s, 2000)).filter(Boolean);
  const categories = [...new Set((Array.isArray(body.categories) ? body.categories : []).map(toId).filter(Boolean))].slice(0, 30);
  const photoId = body.photoId === null || body.photoId === undefined || body.photoId === '' ? null
    : (isUuid(body.photoId) ? body.photoId : fail(400, 'Photo invalide.'));
  return {
    name,
    description: cleanText(body.description, 600),
    prepMin: int(body.prepMin, 0, 2880, 0),
    cookMin: int(body.cookMin, 0, 2880, 0),
    level: LEVELS.includes(body.level) ? body.level : 'Facile',
    servings: int(body.servings, 1, 50, 4),
    ingredients, steps, categories, photoId,
  };
}

async function saveCategories(db, recipeId, categories) {
  await db.query('DELETE FROM recipe_categories WHERE recipe_id = $1', [recipeId]);
  if (categories.length) {
    await db.query(`INSERT INTO recipe_categories (recipe_id, category_id)
      SELECT $1, c.id FROM categories c WHERE c.id = ANY($2::int[])`, [recipeId, categories]);
  }
}

app.get('/api/recipes', wrap(async (req, res) => {
  const { rows } = await q(`${RECIPE_SELECT} ORDER BY r.created_at DESC, r.id DESC`);
  res.json(rows.map(shapeRecipe));
}));

app.get('/api/recipes/:id', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  res.json(await getRecipe(id) ?? fail(404, 'Recette introuvable.'));
}));

app.post('/api/recipes', wrap(async (req, res) => {
  const r = readRecipe(req.body);
  const id = await tx(async (db) => {
    const { rows } = await db.query(`INSERT INTO recipes
      (name, description, prep_min, cook_min, level, servings, ingredients, steps, photo_id, favorite)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [r.name, r.description, r.prepMin, r.cookMin, r.level, r.servings,
      JSON.stringify(r.ingredients), JSON.stringify(r.steps), r.photoId, req.body.favorite === true]);
    await saveCategories(db, rows[0].id, r.categories);
    return rows[0].id;
  });
  res.json(await getRecipe(id));
}));

app.put('/api/recipes/:id', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  const r = readRecipe(req.body);
  await tx(async (db) => {
    const old = await db.query('SELECT photo_id FROM recipes WHERE id = $1 FOR UPDATE', [id]);
    if (!old.rows[0]) fail(404, 'Recette introuvable.');
    await db.query(`UPDATE recipes SET name = $2, description = $3, prep_min = $4, cook_min = $5,
        level = $6, servings = $7, ingredients = $8, steps = $9, photo_id = $10, updated_at = now()
      WHERE id = $1`,
    [id, r.name, r.description, r.prepMin, r.cookMin, r.level, r.servings,
      JSON.stringify(r.ingredients), JSON.stringify(r.steps), r.photoId]);
    await saveCategories(db, id, r.categories);
    if (old.rows[0].photo_id !== r.photoId) await dropOrphanPhotos(db, [old.rows[0].photo_id]);
  });
  res.json(await getRecipe(id));
}));

app.put('/api/recipes/:id/favorite', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  const r = await q('UPDATE recipes SET favorite = $2 WHERE id = $1', [id, req.body?.favorite === true]);
  if (!r.rowCount) fail(404, 'Recette introuvable.');
  res.json({ ok: true });
}));

app.delete('/api/recipes/:id', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  await tx(async (db) => {
    const { rows } = await db.query('DELETE FROM recipes WHERE id = $1 RETURNING photo_id', [id]);
    if (rows[0]) await dropOrphanPhotos(db, [rows[0].photo_id]);
  });
  res.json({ ok: true });
}));

// ---------- liste de courses ----------
const listShopping = async () => (await q(`SELECT id, name, qty, unit, recipe_name AS "recipeName", done
  FROM shopping_items ORDER BY done, id`)).rows;

app.get('/api/shopping', wrap(async (req, res) => res.json(await listShopping())));

app.post('/api/shopping', wrap(async (req, res) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 100).map((i) => {
    const qty = i?.qty === null || i?.qty === undefined || i?.qty === '' ? null : Number(i.qty);
    return {
      name: clean(i?.name, 120),
      qty: Number.isFinite(qty) && qty > 0 && qty < 1e6 ? Math.round(qty * 1000) / 1000 : null,
      unit: clean(i?.unit, 30),
      recipeName: clean(i?.recipeName, 120),
    };
  }).filter((i) => i.name);
  if (!items.length) fail(400, 'Rien à ajouter.');
  await tx(async (db) => {
    for (const i of items) {
      await db.query('INSERT INTO shopping_items (name, qty, unit, recipe_name) VALUES ($1, $2, $3, $4)',
        [i.name, i.qty, i.unit, i.recipeName]);
    }
  });
  res.json(await listShopping());
}));

// Les articles identiques sont regroupés à l'affichage : on agit sur plusieurs ids à la fois.
const readIds = (body) => (Array.isArray(body?.ids) ? body.ids : []).slice(0, 500).map(toId).filter(Boolean);

app.post('/api/shopping/done', wrap(async (req, res) => {
  await q('UPDATE shopping_items SET done = $2 WHERE id = ANY($1::int[])', [readIds(req.body), req.body?.done === true]);
  res.json(await listShopping());
}));

app.post('/api/shopping/remove', wrap(async (req, res) => {
  await q('DELETE FROM shopping_items WHERE id = ANY($1::int[])', [readIds(req.body)]);
  res.json(await listShopping());
}));

app.delete('/api/shopping', wrap(async (req, res) => {
  if (req.query.done === '1') await q('DELETE FROM shopping_items WHERE done');
  else await q('DELETE FROM shopping_items');
  res.json(await listShopping());
}));

// ---------- planning ----------
const listPlan = async (from, to) => (await q(`SELECT id, to_char(day, 'YYYY-MM-DD') AS day, recipe_id AS "recipeId"
  FROM plan_entries WHERE day BETWEEN $1 AND $2 ORDER BY day, id`, [from, to])).rows;

app.get('/api/plan', wrap(async (req, res) => {
  const { from, to } = req.query;
  if (!isDay(from) || !isDay(to)) fail(400, 'Dates invalides.');
  res.json(await listPlan(from, to));
}));

app.post('/api/plan', wrap(async (req, res) => {
  const { day } = req.body || {};
  const recipeId = toId(req.body?.recipeId);
  if (!isDay(day) || !recipeId) fail(400, 'Requête invalide.');
  const n = await q('SELECT count(*)::int AS n FROM plan_entries WHERE day = $1', [day]);
  if (n.rows[0].n >= 10) fail(400, 'Déjà assez de plats ce jour-là.');
  await q('INSERT INTO plan_entries (day, recipe_id) SELECT $1, id FROM recipes WHERE id = $2', [day, recipeId]);
  res.json({ ok: true });
}));

app.delete('/api/plan/:id', wrap(async (req, res) => {
  const id = toId(req.params.id) ?? fail(404, 'Introuvable.');
  await q('DELETE FROM plan_entries WHERE id = $1', [id]);
  res.json({ ok: true });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Introuvable.' }));

// ---------- site (build Vite) ----------
app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y', index: false }));
app.use(express.static(DIST, {
  index: false,
  setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=3600'),
}));
app.get('*', (req, res, next) => {
  if (!req.accepts('html')) return next();
  res.set('Cache-Control', 'no-cache').sendFile(path.join(DIST, 'index.html'), (err) => err && next(err));
});

// ---------- erreurs ----------
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Requête invalide.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Fichier trop lourd.' });
  console.error(`[web] ${req.method} ${req.path} :`, err);
  res.status(500).json({ error: 'Erreur du serveur, réessaie dans un instant.' });
});

// ---------- ménage quotidien : sessions expirées, photos jamais utilisées ----------
async function cleanup() {
  try {
    const s = await q('DELETE FROM sessions WHERE expires_at < now()');
    const p = await q(`DELETE FROM photos p WHERE p.created_at < now() - interval '1 day'
      AND NOT EXISTS (SELECT 1 FROM recipes r WHERE r.photo_id = p.id)`);
    const d = await q(`DELETE FROM plan_entries WHERE day < current_date - 90`);
    if (s.rowCount || p.rowCount || d.rowCount) {
      console.log(`[cleanup] ${s.rowCount} session(s), ${p.rowCount} photo(s), ${d.rowCount} ancien(s) repas planifié(s)`);
    }
  } catch (err) {
    console.error('[cleanup]', err.message);
  }
}
setTimeout(cleanup, 60_000).unref();
setInterval(cleanup, 24 * 3600_000).unref();

const server = app.listen(PORT, () => console.log(`[web] Repas écoute sur le port ${PORT}`));
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  });
}

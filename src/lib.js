// ---------- appels à l'API ----------
export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function api(path, { method = 'GET', body, raw, type } = {}) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (raw) { init.body = raw; init.headers['Content-Type'] = type; }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  let res;
  try { res = await fetch('/api' + path, init); }
  catch { throw new ApiError(0, 'Pas de connexion au serveur.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('repas:logout'));
    throw new ApiError(res.status, data?.error || 'Erreur inattendue.');
  }
  return data;
}

// ---------- couleurs et icônes des catégories (reprises de la maquette) ----------
export const PALETTE = [
  { label: 'Rose', bg: '#FCE1E8', ink: '#B83E66' },
  { label: 'Bleu', bg: '#DCEAF9', ink: '#2F5D8A' },
  { label: 'Lilas', bg: '#EAE1F7', ink: '#6A4A9C' },
  { label: 'Menthe', bg: '#DDF2E8', ink: '#2E7A57' },
  { label: 'Pêche', bg: '#FDE7D6', ink: '#A2531E' },
  { label: 'Beurre', bg: '#FBF1C9', ink: '#7A6310' },
];

export const GLYPHS = [
  { label: 'Bol', d: 'M3 12h18a9 9 0 0 1-18 0zM8 8c0-1.5 1-2 1-3.5M12 8c0-1.5 1-2 1-3.5M16 8c0-1.5 1-2 1-3.5' },
  { label: 'Couverts', d: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2 1-3 4-3 8h3' },
  { label: 'Gâteau', d: 'M4 20h16v-8H4zM4 15c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 4 0M12 12V8M12 5v.01' },
  { label: 'Feuille', d: 'M5 19c0-8 5-14 14-14 0 9-6 14-14 14zM5 19l7-7' },
  { label: 'Verre', d: 'M6 3h12l-6 9zM12 12v8M8 21h8' },
  { label: 'Soleil', d: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5' },
];

export const LEVELS = ['Facile', 'Moyen', 'Difficile'];
export const SORTS = ['Plus récentes', 'Plus rapides', 'Alphabétique', "Favoris d'abord"];
export const SORT_SHORT = ['Récentes', 'Plus rapides', 'A → Z', 'Favoris'];
export const MAX_TIME = 120;
export const DEFAULT_FILTERS = { sort: 0, cats: [], maxTime: MAX_TIME, level: 'Toutes', favOnly: false };

// Couleur d'une recette : celle de sa première catégorie, sinon rose.
export function recipeTheme(recipe, catsById) {
  const c = recipe.categories.map((id) => catsById.get(id)).find(Boolean);
  const p = PALETTE[c ? c.color : 0] || PALETTE[0];
  return { ...p, glyph: (GLYPHS[c ? c.icon : 0] || GLYPHS[0]).d, cat: c };
}

// ---------- formats ----------
export const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

export function fmtDuration(min) {
  if (!min) return '0 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

export const totalTime = (r) => (r.prepMin || 0) + (r.cookMin || 0);

export function fmtNumber(v) {
  if (v === null || v === undefined) return '';
  const r = v >= 10 ? Math.round(v) : Math.round(v * 100) / 100;
  const nice = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  const whole = Math.floor(r);
  const frac = Math.round((r - whole) * 100) / 100;
  if (nice[frac] && r < 10) return (whole ? whole + ' ' : '') + nice[frac];
  return String(Math.round(r * 10) / 10).replace('.', ',');
}

export function fmtQty(qty, unit) {
  if (qty === null || qty === undefined) return unit || '';
  return fmtNumber(qty) + (unit ? ' ' + unit : '');
}

// « 1,5 kg », « 1/2 », « ½ c. à soupe », « 3 » → { qty, unit }
const FRACS = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
export function parseQty(text) {
  const t = String(text || '').trim();
  if (!t) return { qty: null, unit: '' };
  let qty = null;
  let rest = t;
  // « 2 1/2 » ou « 1/2 »
  let m = t.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)(.*)$/);
  if (m && Number(m[3]) > 0) {
    qty = (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3]);
    rest = m[4];
  } else if ((m = t.match(/^(\d+(?:[.,]\d+)?)?\s*([¼½¾⅓⅔])?(.*)$/)) && (m[1] || m[2])) {
    qty = (m[1] ? Number(m[1].replace(',', '.')) : 0) + (m[2] ? FRACS[m[2]] : 0);
    rest = m[3];
  }
  if (qty === null || !(qty > 0) || !Number.isFinite(qty)) return { qty: null, unit: t.slice(0, 30) };
  return { qty, unit: rest.trim().slice(0, 30) };
}

export const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// ---------- dates (planning) ----------
export const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function startOfWeek(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// ---------- photo : redimensionnée dans le navigateur avant l'envoi ----------
export async function shrinkPhoto(file, max = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Image illisible.'));
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image illisible.'))), 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? 'Bonsoir !' : h < 18 ? 'Bonjour !' : 'Bonsoir !';
};

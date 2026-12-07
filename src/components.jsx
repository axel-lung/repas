import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GLYPHS, PALETTE, fmtDuration, recipeTheme, totalTime } from './lib.js';

// ---------- routeur minimal (History API) ----------
const listeners = new Set();
const notify = () => listeners.forEach((l) => l());
window.addEventListener('popstate', notify);

export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname + location.search) return;
  // idx = profondeur dans le site : 0 pour la page d'arrivée.
  const idx = history.state?.idx || 0;
  if (replace) history.replaceState({ idx }, '', to);
  else history.pushState({ idx: idx + 1 }, '', to);
  window.scrollTo(0, 0);
  notify();
}
// Retour à la page précédente du site, ou à `fallback` si on est arrivé directement ici.
export const back = (fallback = '/') => {
  if (history.state?.idx > 0) history.back();
  else navigate(fallback, { replace: true });
};
export const usePath = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => location.pathname);

export function Link({ to, replace, onClick, ...rest }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to, { replace });
      }}
      {...rest}
    />
  );
}

// ---------- données partagées ----------
export const Store = createContext(null);
export const useStore = () => useContext(Store);

// ---------- icônes ----------
const P = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  filter: <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  sort: <path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  book: <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></>,
  grid: <><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></>,
  cart: <><path d="M3 4h2l2 11h11l2-8H6" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" /></>,
  check: <path d="M5 12l5 5 9-10" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  play: <path d="M8 5v14l11-7z" />,
  trash: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
};
export function Icon({ name, d, size = 22, sw = 1.8, fill = 'none', className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
      strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d ? <path d={d} /> : P[name]}
    </svg>
  );
}

// ---------- barre de navigation ----------
const TABS = [
  { to: '/', label: 'Recettes', icon: 'book', match: (p) => p === '/' || p.startsWith('/recette') },
  { to: '/categories', label: 'Catégories', icon: 'grid', match: (p) => p.startsWith('/categories') },
  { to: '/planning', label: 'Planning', icon: 'calendar', match: (p) => p.startsWith('/planning') },
  { to: '/courses', label: 'Courses', icon: 'cart', match: (p) => p.startsWith('/courses') },
];
export function BottomNav() {
  const path = usePath();
  const { shopping } = useStore();
  const left = shopping.filter((i) => !i.done).length;
  return (
    <nav className="nav" aria-label="Navigation principale">
      <div className="nav-in">
        {TABS.map((t) => (
          <Link key={t.to} to={t.to} replace aria-current={t.match(path) ? 'page' : undefined}>
            <span><Icon name={t.icon} /></span>{t.label}
            {t.to === '/courses' && left > 0 && <b className="badge" aria-label={`${left} à acheter`}>{left}</b>}
          </Link>
        ))}
      </div>
    </nav>
  );
}

// ---------- feuille du bas ----------
export function Sheet({ label, onClose, children, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <>
      <button type="button" className="veil" aria-label="Fermer" onClick={onClose} />
      <section ref={ref} tabIndex={-1} className={'sheet ' + className} role="dialog" aria-modal="true" aria-label={label}>
        <div className="grip" />
        {children}
      </section>
    </>
  );
}

// ---------- toast ----------
export function useToast() {
  const [toast, setToast] = useState(null);
  const t = useRef();
  useEffect(() => () => clearTimeout(t.current), []);
  const show = (text) => {
    clearTimeout(t.current);
    setToast({ text, key: Date.now() });
    t.current = setTimeout(() => setToast(null), 2600);
  };
  const node = toast && (
    <div key={toast.key} className="toast" role="status">
      <span className="ok"><Icon name="check" size={14} sw={3} /></span>{toast.text}
    </div>
  );
  return [node, show];
}

// ---------- vignette d'une recette ----------
export function RecipeThumb({ recipe, theme, className = 'tile', size = 36 }) {
  if (recipe.photoId) {
    return <div className={className} style={{ background: theme.bg }}><img src={`/api/photos/${recipe.photoId}`} alt="" loading="lazy" /></div>;
  }
  return (
    <div className={className} style={{ background: theme.bg, color: theme.ink }}>
      <Icon d={theme.glyph} size={size} sw={1.5} />
    </div>
  );
}

export function FavIcon({ on }) {
  return on
    ? <Icon name="heart" className="pop" fill="currentColor" />
    : <Icon name="heart" />;
}

export function RecipeCard({ recipe, catsById, onFav, style }) {
  const th = recipeTheme(recipe, catsById);
  return (
    <article className="card" style={style}>
      <Link to={`/recette/${recipe.id}`}>
        <RecipeThumb recipe={recipe} theme={th} />
        <div style={{ minWidth: 0 }}>
          {th.cat && <span className="cat" style={{ color: th.ink }}>{th.cat.name}</span>}
          <h3>{recipe.name}</h3>
          <div className="meta">
            <Icon name="clock" size={15} />
            <span>{fmtDuration(totalTime(recipe))}</span><span aria-hidden="true">·</span><span>{recipe.level}</span>
          </div>
        </div>
      </Link>
      <button type="button" className="fav" onClick={() => onFav(recipe)} aria-label={recipe.favorite ? `Retirer ${recipe.name} des favoris` : `Ajouter ${recipe.name} aux favoris`} aria-pressed={recipe.favorite}>
        <FavIcon on={recipe.favorite} />
      </button>
    </article>
  );
}

// ---------- créer / modifier une catégorie ----------
export function CategorySheet({ category, onClose, onSaved }) {
  const { saveCategory, deleteCategory } = useStore();
  const [name, setName] = useState(category?.name || '');
  const [color, setColor] = useState(category?.color ?? 1);
  const [icon, setIcon] = useState(category?.icon ?? 0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const p = PALETTE[color];
  const ok = name.trim().length > 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setError('');
    try {
      const id = await saveCategory({ id: category?.id, name: name.trim(), color, icon });
      onSaved?.(id);
      onClose();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  const remove = async () => {
    const n = category.count;
    if (!confirm(`Supprimer la catégorie « ${category.name} » ?${n ? `\nLes ${n} recette(s) concernée(s) sont conservées.` : ''}`)) return;
    setBusy(true);
    try { await deleteCategory(category.id); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <Sheet label={category ? 'Modifier la catégorie' : 'Nouvelle catégorie'} onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'contents' }}>
        <div className="sheet-head"><h2>{category ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h2></div>
        <div className="sheet-body" style={{ gap: 18 }}>
          <div className="preview-row">
            <span className="preview-ic" style={{ background: p.bg, color: p.ink }}><Icon d={GLYPHS[icon].d} size={28} sw={1.7} /></span>
            <input className="fld" aria-label="Nom de la catégorie" placeholder="Ex. : Repas du dimanche" value={name}
              maxLength={40} onChange={(e) => setName(e.target.value)} style={{ height: 52, fontWeight: 600 }} />
          </div>
          <fieldset>
            <legend className="label">Couleur</legend>
            <div className="swatches">
              {PALETTE.map((k, i) => (
                <button key={k.label} type="button" className="sw" aria-label={k.label} aria-pressed={i === color} onClick={() => setColor(i)}
                  style={{ background: k.bg, boxShadow: i === color ? `0 0 0 2.5px ${k.ink}` : undefined }} />
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="label">Icône</legend>
            <div className="icons6">
              {GLYPHS.map((g, i) => (
                <button key={g.label} type="button" aria-label={g.label} aria-pressed={i === icon} onClick={() => setIcon(i)}>
                  <Icon d={g.d} sw={1.7} />
                </button>
              ))}
            </div>
          </fieldset>
          {error && <p className="err" role="alert">{error}</p>}
          <button className="btn" disabled={!ok || busy}>{category ? 'Enregistrer' : 'Créer la catégorie'}</button>
          {category && <button type="button" className="danger-link" onClick={remove} disabled={busy}>Supprimer cette catégorie</button>}
        </div>
      </form>
    </Sheet>
  );
}

export function Spinner() {
  return <div className="center-load" role="status" aria-label="Chargement"><div className="spinner" /></div>;
}

import { useMemo, useState } from 'react';
import { BottomNav, Icon, Link, RecipeCard, Sheet, useStore } from '../components.jsx';
import { DEFAULT_FILTERS, LEVELS, MAX_TIME, SORTS, SORT_SHORT, fmtDuration, greeting, norm, plural, totalTime } from '../lib.js';

export function applyFilters(recipes, f, query = '') {
  const q = norm(query);
  const cats = new Set(f.cats);
  let list = recipes.filter((r) =>
    (!cats.size || r.categories.some((c) => cats.has(c)))
    && (f.maxTime >= MAX_TIME || totalTime(r) <= f.maxTime)
    && (f.level === 'Toutes' || r.level === f.level)
    && (!f.favOnly || r.favorite)
    && (!q || norm(r.name).includes(q) || r.ingredients.some((i) => norm(i.name).includes(q))));
  if (f.sort === 1) list = list.slice().sort((a, b) => totalTime(a) - totalTime(b));
  if (f.sort === 2) list = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  if (f.sort === 3) list = list.slice().sort((a, b) => Number(b.favorite) - Number(a.favorite));
  return list;
}

// Nombre de filtres actifs (hors tri) : affiché sur le bouton.
const activeCount = (f) => (f.cats.length ? 1 : 0) + (f.maxTime < MAX_TIME ? 1 : 0) + (f.level !== 'Toutes' ? 1 : 0) + (f.favOnly ? 1 : 0);

function headline() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return "Qu'est-ce qu'on cuisine aujourd'hui ?";
  if (h >= 11 && h < 15) return "Qu'est-ce qu'on mange ce midi ?";
  return "Qu'est-ce qu'on cuisine ce soir ?";
}

export default function Home() {
  const { recipes, categories, catsById, filters, setFilters, toggleFav, logout } = useStore();
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState(null);
  const items = useMemo(() => applyFilters(recipes, filters, query), [recipes, filters, query]);
  const nActive = activeCount(filters);

  const pick = (id) => setFilters((f) => ({
    ...f,
    cats: id === null || (f.cats.length === 1 && f.cats[0] === id) ? [] : [id],
  }));

  return (
    <main className="screen">
      <header className="head">
        <div>
          <p className="hello">{greeting()}</p>
          <h1 className="h1">{headline()}</h1>
        </div>
        <button type="button" className="round blue" aria-label="Mon profil" onClick={() => setSheet('profile')}>
          <Icon name="user" />
        </button>
      </header>

      <div className="searchbar" role="search">
        <label className="search">
          <Icon name="search" size={20} />
          <input type="search" aria-label="Rechercher une recette" placeholder="Rechercher une recette, un ingrédient…"
            value={query} onChange={(e) => setQuery(e.target.value)} enterKeyHint="search" />
          {query && (
            <button type="button" className="clear" aria-label="Effacer la recherche" onClick={() => setQuery('')}>
              <Icon name="close" size={18} />
            </button>
          )}
        </label>
        <button type="button" className="filter-btn" aria-label={nActive ? `Filtrer et trier (${nActive} filtre${nActive > 1 ? 's' : ''} actif${nActive > 1 ? 's' : ''})` : 'Filtrer et trier'}
          onClick={() => setSheet('filters')}>
          <Icon name="filter" />
          {nActive > 0 && <span className="dot" aria-hidden="true">{nActive}</span>}
        </button>
      </div>

      <div className="chips scroll-x">
        <button type="button" className="chip" aria-pressed={filters.cats.length === 0} onClick={() => pick(null)}>Tout</button>
        {categories.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={filters.cats.includes(c.id)} onClick={() => pick(c.id)}>{c.name}</button>
        ))}
        <Link to="/categories?nouvelle" className="chip add"><Icon name="plus" size={16} sw={2.2} />Catégorie</Link>
      </div>

      <div className="list-head">
        <h2 className="h2" aria-live="polite">{items.length ? plural(items.length, 'recette', 'recettes') : 'Aucune recette'}</h2>
        <button type="button" className="link-btn" onClick={() => setFilters((f) => ({ ...f, sort: (f.sort + 1) % SORTS.length }))}>
          <Icon name="sort" size={18} />Trier : {SORT_SHORT[filters.sort]}
        </button>
      </div>

      <div className="cards">
        {items.map((r, i) => (
          <RecipeCard key={r.id} recipe={r} catsById={catsById} onFav={toggleFav} style={{ animationDelay: `${Math.min(i, 8) * 0.06}s` }} />
        ))}
        {items.length === 0 && (recipes.length === 0 ? (
          <div className="empty">
            <p className="t">Votre carnet est vide</p>
            <p className="s">Ajoutez votre première recette : elle apparaîtra ici.</p>
            <Link to="/recette/nouvelle" className="btn">Ajouter une recette</Link>
          </div>
        ) : (
          <div className="empty">
            <p className="t">Aucune recette trouvée</p>
            <p className="s">Essayez un autre mot ou une autre catégorie.</p>
            {(nActive > 0 || query) && (
              <button type="button" className="btn ghost" onClick={() => { setQuery(''); setFilters((f) => ({ ...DEFAULT_FILTERS, sort: f.sort })); }}>
                Effacer la recherche et les filtres
              </button>
            )}
          </div>
        ))}
      </div>

      <Link to="/recette/nouvelle" className="fab"><Icon name="plus" sw={2.2} />Nouvelle recette</Link>
      <BottomNav />

      {sheet === 'filters' && <FiltersSheet onClose={() => setSheet(null)} />}
      {sheet === 'profile' && (
        <Sheet label="Mon profil" onClose={() => setSheet(null)}>
          <div className="sheet-head"><h2>Mon profil</h2></div>
          <div className="sheet-body">
            <p style={{ margin: 0, color: 'var(--soft)', lineHeight: 1.5 }}>
              {plural(recipes.length, 'recette', 'recettes')} · {plural(recipes.filter((r) => r.favorite).length, 'favori', 'favoris')} · {plural(categories.length, 'catégorie', 'catégories')}
            </p>
            <button type="button" className="btn ghost block" onClick={logout}><Icon name="logout" />Se déconnecter de cet appareil</button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

function FiltersSheet({ onClose }) {
  const { recipes, categories, filters, setFilters } = useStore();
  const [f, setF] = useState(filters);
  const n = useMemo(() => applyFilters(recipes, f).length, [recipes, f]);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const toggleCat = (id) => set({ cats: f.cats.includes(id) ? f.cats.filter((x) => x !== id) : [...f.cats, id] });
  const apply = () => { setFilters(f); onClose(); };
  const mt = f.maxTime;

  return (
    <Sheet label="Filtrer et trier" onClose={onClose} className="tall">
      <div className="sheet-head">
        <h2>Filtrer &amp; trier</h2>
        <button type="button" className="link-btn" onClick={() => setF(DEFAULT_FILTERS)}>Réinitialiser</button>
      </div>
      <div className="sheet-body">
        <fieldset>
          <legend className="legend">Trier par</legend>
          <div className="opts2">
            {SORTS.map((label, i) => (
              <button key={label} type="button" className="opt" aria-pressed={f.sort === i} onClick={() => set({ sort: i })}>{label}</button>
            ))}
          </div>
        </fieldset>

        {categories.length > 0 && (
          <fieldset>
            <legend className="legend">Catégories</legend>
            <div className="wrap">
              {categories.map((c) => (
                <button key={c.id} type="button" className="pill" aria-pressed={f.cats.includes(c.id)} onClick={() => toggleCat(c.id)}>{c.name}</button>
              ))}
            </div>
          </fieldset>
        )}

        <div>
          <div className="range-head">
            <label htmlFor="temps">Temps total maximum</label>
            <span>{mt >= MAX_TIME ? '2 h et +' : fmtDuration(mt)}</span>
          </div>
          <input id="temps" type="range" min="10" max={MAX_TIME} step="5" value={mt} onChange={(e) => set({ maxTime: Number(e.target.value) })} />
          <div className="range-foot"><span>10 min</span><span>2 h et +</span></div>
        </div>

        <fieldset>
          <legend className="legend">Difficulté</legend>
          <div className="seg">
            {LEVELS.map((l) => (
              <button key={l} type="button" aria-pressed={f.level === l} onClick={() => set({ level: f.level === l ? 'Toutes' : l })}>{l}</button>
            ))}
          </div>
        </fieldset>

        <button type="button" className="switch" role="switch" aria-checked={f.favOnly} onClick={() => set({ favOnly: !f.favOnly })}>
          Uniquement mes favoris
          <span className="track"><span /></span>
        </button>
      </div>
      <div className="sheet-foot">
        <button type="button" className="btn block" onClick={apply}>{n === 0 ? 'Aucune recette' : 'Voir ' + plural(n, 'recette', 'recettes')}</button>
      </div>
    </Sheet>
  );
}

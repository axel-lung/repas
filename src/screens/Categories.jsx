import { useEffect, useState } from 'react';
import { BottomNav, CategorySheet, Icon, navigate, useStore } from '../components.jsx';
import { GLYPHS, PALETTE, plural } from '../lib.js';

export default function Categories() {
  const { categories, setFilters } = useStore();
  // null = fermé, 'new' = création, sinon la catégorie à modifier
  const [sheet, setSheet] = useState(() => (location.search.includes('nouvelle') ? 'new' : null));
  const [born, setBorn] = useState(null);

  useEffect(() => {
    if (location.search) history.replaceState(history.state, '', '/categories');
  }, []);

  const open = (c) => {
    setFilters((f) => ({ ...f, cats: [c.id] }));
    navigate('/');
  };

  return (
    <main className="screen">
      <header className="head" style={{ display: 'block' }}>
        <h1 className="h1">Catégories</h1>
        <p className="lead">Regroupez vos recettes comme vous aimez cuisiner.</p>
      </header>

      <div className="cat-grid">
        {categories.map((c, i) => {
          const p = PALETTE[c.color] || PALETTE[0];
          return (
            <div key={c.id} className={'cat-tile' + (c.id === born ? ' born' : '')}
              style={{ background: p.bg, color: p.ink, animationDelay: c.id === born ? '0s' : `${Math.min(i, 8) * 0.06}s`, padding: 0 }}>
              <button type="button" onClick={() => open(c)} aria-label={`Voir les recettes : ${c.name}`}
                style={{ all: 'unset', boxSizing: 'border-box', cursor: 'pointer', flex: 1, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderRadius: 22, minHeight: 132 }}>
                <span className="ic"><Icon d={(GLYPHS[c.icon] || GLYPHS[0]).d} size={24} sw={1.7} /></span>
                <span>
                  <span className="nm">{c.name}</span>
                  <span className="ct">{c.count === 0 ? 'Aucune recette' : plural(c.count, 'recette', 'recettes')}</span>
                </span>
              </button>
              <button type="button" className="edit" aria-label={`Modifier la catégorie ${c.name}`} onClick={() => setSheet(c)}
                style={{ border: 'none', color: p.ink }}>
                <Icon name="edit" size={18} />
              </button>
            </div>
          );
        })}
        <button type="button" className="cat-tile new" onClick={() => setSheet('new')} style={{ animationDelay: `${Math.min(categories.length, 8) * 0.06}s` }}>
          <span className="ic"><Icon name="plus" sw={2.2} /></span>
          Nouvelle catégorie
        </button>
      </div>

      <BottomNav />
      {sheet && (
        <CategorySheet
          category={sheet === 'new' ? null : sheet}
          onClose={() => setSheet(null)}
          onSaved={(id) => { if (sheet === 'new') setBorn(id); }}
        />
      )}
    </main>
  );
}

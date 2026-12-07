import { useCallback, useEffect, useMemo, useState } from 'react';
import { BottomNav, Icon, Link, RecipeThumb, Sheet, Spinner, useStore, useToast } from '../components.jsx';
import { addDays, api, dayKey, norm, plural, recipeTheme, startOfWeek } from '../lib.js';

const fmtDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

export default function Planning() {
  const { recipes, catsById, addToShopping } = useStore();
  const [monday, setMonday] = useState(() => startOfWeek(new Date()));
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(null);
  const [toast, showToast] = useToast();
  const byId = useMemo(() => new Map(recipes.map((r) => [r.id, r])), [recipes]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const from = dayKey(days[0]);
  const to = dayKey(days[6]);
  const today = dayKey(new Date());

  const load = useCallback(async () => {
    setError('');
    try { setEntries(await api(`/plan?from=${from}&to=${to}`)); }
    catch (err) { setError(err.message); }
  }, [from, to]);
  useEffect(() => { setEntries(null); load(); }, [load]);

  const add = async (day, recipe) => {
    setPicking(null);
    try { await api('/plan', { method: 'POST', body: { day, recipeId: recipe.id } }); await load(); }
    catch (err) { showToast(err.message); }
  };
  const remove = async (id) => {
    setEntries((list) => list.filter((e) => e.id !== id));
    try { await api(`/plan/${id}`, { method: 'DELETE' }); } catch (err) { showToast(err.message); load(); }
  };

  const planned = (entries || []).map((e) => byId.get(e.recipeId)).filter(Boolean);
  const weekToCart = async () => {
    const items = planned.flatMap((r) => r.ingredients.map((i) => ({ ...i, recipeName: r.name })));
    if (!items.length) return showToast('Aucun ingrédient à ajouter');
    try {
      await addToShopping(items);
      showToast(`${plural(items.length, 'ingrédient ajouté', 'ingrédients ajoutés')} aux courses`);
    } catch (err) { showToast(err.message); }
  };

  return (
    <main className="screen">
      {toast}
      <header className="head" style={{ display: 'block' }}>
        <h1 className="h1">Planning</h1>
        <p className="lead">Prévoyez les repas de la semaine.</p>
      </header>

      <div className="week-nav">
        <button type="button" className="round blue" aria-label="Semaine précédente" onClick={() => setMonday(addDays(monday, -7))}><Icon name="back" sw={2} /></button>
        <div style={{ textAlign: 'center' }}>
          <strong>{fmtShort.format(days[0])} – {fmtShort.format(days[6])}</strong>
          {from > today || to < today ? (
            <div><button type="button" className="link-btn" style={{ minHeight: 32, margin: '0 auto' }} onClick={() => setMonday(startOfWeek(new Date()))}>Revenir à cette semaine</button></div>
          ) : <div className="sub">Cette semaine</div>}
        </div>
        <button type="button" className="round blue" aria-label="Semaine suivante" onClick={() => setMonday(addDays(monday, 7))}><Icon name="next" sw={2} /></button>
      </div>

      {error && <div style={{ padding: '12px 20px' }}><p className="err" role="alert">{error}</p></div>}
      {!entries && !error ? <Spinner /> : (
        <div className="days">
          {days.map((d, i) => {
            const k = dayKey(d);
            const list = (entries || []).filter((e) => e.day === k && byId.has(e.recipeId));
            return (
              <section key={k} className={'day' + (k === today ? ' today' : '')} style={{ animationDelay: `${i * 0.04}s` }} aria-label={fmtDay.format(d)}>
                <div className="day-head">
                  <h3>{fmtDay.format(d)}</h3>
                  <button type="button" className="add" onClick={() => setPicking(k)} disabled={!recipes.length} aria-label={`Ajouter un plat le ${fmtDay.format(d)}`}>+ Ajouter</button>
                </div>
                {list.length === 0 && <p className="none">Rien de prévu.</p>}
                {list.map((e) => {
                  const r = byId.get(e.recipeId);
                  return (
                    <div key={e.id} className="meal">
                      <Link to={`/recette/${r.id}`}>
                        <RecipeThumb recipe={r} theme={recipeTheme(r, catsById)} className="mini" size={22} />
                        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{r.name}</span>
                      </Link>
                      <button type="button" className="x" aria-label={`Retirer ${r.name} du planning`} onClick={() => remove(e.id)}><Icon name="close" size={18} sw={2} /></button>
                    </div>
                  );
                })}
              </section>
            );
          })}
          {planned.length > 0 && (
            <button type="button" className="btn ghost block" onClick={weekToCart}><Icon name="cart" />Ajouter la semaine aux courses</button>
          )}
        </div>
      )}

      <BottomNav />
      {picking && <PickRecipe day={picking} onClose={() => setPicking(null)} onPick={(r) => add(picking, r)} />}
    </main>
  );
}

function PickRecipe({ day, onClose, onPick }) {
  const { recipes, catsById } = useStore();
  const [q, setQ] = useState('');
  const list = recipes.filter((r) => !q || norm(r.name).includes(norm(q)))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, 'fr'));
  const d = new Date(day + 'T12:00:00');
  return (
    <Sheet label="Choisir une recette" onClose={onClose}>
      <div className="sheet-head"><h2 style={{ fontSize: 22 }}>{fmtDay.format(d)}</h2></div>
      <div style={{ padding: '4px 20px 8px' }}>
        <label className="search">
          <Icon name="search" size={20} />
          <input type="search" aria-label="Rechercher une recette" placeholder="Rechercher une recette…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <div className="sheet-body" style={{ gap: 8 }}>
        <div className="pick-list">
          {list.map((r) => (
            <button key={r.id} type="button" className="pick" onClick={() => onPick(r)}>
              <RecipeThumb recipe={r} theme={recipeTheme(r, catsById)} className="mini" size={22} />
              <span style={{ flex: 1, minWidth: 0 }}>{r.name}</span>
              {r.favorite && <span style={{ color: 'var(--pink-ink)' }}><Icon name="heart" size={18} fill="currentColor" /></span>}
            </button>
          ))}
          {list.length === 0 && <p className="muted-note">Aucune recette trouvée.</p>}
        </div>
      </div>
    </Sheet>
  );
}

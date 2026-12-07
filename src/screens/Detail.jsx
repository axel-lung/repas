import { useEffect, useRef, useState } from 'react';
import { FavIcon, Icon, Link, back, navigate, useStore, useToast } from '../components.jsx';
import { PALETTE, fmtDuration, fmtQty, plural, recipeTheme } from '../lib.js';

export default function Detail({ id }) {
  const { recipes, catsById, toggleFav, addToShopping } = useStore();
  const recipe = recipes.find((r) => r.id === id);
  const [servings, setServings] = useState(recipe?.servings || 4);
  const [tab, setTab] = useState('ing');
  const [done, setDone] = useState({});
  const [cooking, setCooking] = useState(false);
  const [toast, showToast] = useToast();

  useEffect(() => { if (!recipe) navigate('/', { replace: true }); }, [recipe]);
  useEffect(() => { if (recipe) document.title = `${recipe.name} – Mes recettes`; return () => { document.title = 'Mes recettes'; }; }, [recipe]);
  if (!recipe) return null;

  const th = recipeTheme(recipe, catsById);
  const k = servings / (recipe.servings || 1);
  const ingredients = recipe.ingredients.map((i) => ({ ...i, qty: i.qty === null ? null : i.qty * k }));
  const cats = recipe.categories.map((c) => catsById.get(c)).filter(Boolean);
  const onIng = tab === 'ing';

  const toCart = async () => {
    if (!ingredients.length) return showToast('Aucun ingrédient à ajouter');
    try {
      await addToShopping(ingredients.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, recipeName: recipe.name })));
      showToast(`${plural(ingredients.length, 'ingrédient ajouté', 'ingrédients ajoutés')} aux courses`);
    } catch (err) { showToast(err.message); }
  };

  return (
    <main className="screen no-nav">
      {toast}
      <div className="hero" style={{ background: th.bg }}>
        {recipe.photoId ? <img className="photo" src={`/api/photos/${recipe.photoId}`} alt={recipe.name} /> : <Bowl theme={th} />}
        <div className="hero-bar">
          <button type="button" className="round on-photo" aria-label="Retour aux recettes" onClick={() => back('/')}>
            <Icon name="back" sw={2} />
          </button>
          <div>
            <Link to={`/recette/${recipe.id}/modifier`} className="round on-photo" aria-label="Modifier la recette" style={{ color: 'var(--blue-ink)' }}>
              <Icon name="edit" size={20} />
            </Link>
            <button type="button" className="round on-photo" style={{ color: 'var(--pink-ink)' }} onClick={() => toggleFav(recipe)}
              aria-label={recipe.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} aria-pressed={recipe.favorite}>
              <FavIcon on={recipe.favorite} />
            </button>
          </div>
        </div>
      </div>

      <article className="sheet-card">
        {cats.length > 0 && (
          <div className="tags">
            {cats.map((c) => (
              <span key={c.id} className="tag" style={{ background: PALETTE[c.color].bg, color: PALETTE[c.color].ink }}>{c.name}</span>
            ))}
          </div>
        )}
        <h1 className="h1">{recipe.name}</h1>
        {recipe.description ? <p className="desc">{recipe.description}</p> : <div style={{ height: 18 }} />}

        <div className="stats">
          <div><div className="k">Préparation</div><div className="v">{fmtDuration(recipe.prepMin)}</div></div>
          <div><div className="k">Cuisson</div><div className="v">{fmtDuration(recipe.cookMin)}</div></div>
          <div><div className="k">Difficulté</div><div className="v">{recipe.level}</div></div>
        </div>

        <div className="servings">
          <span id="portions">Portions</span>
          <div className="stepper" role="group" aria-labelledby="portions">
            <button type="button" aria-label="Moins de portions" onClick={() => setServings((s) => Math.max(1, s - 1))}>−</button>
            <output aria-live="polite">{servings}</output>
            <button type="button" aria-label="Plus de portions" onClick={() => setServings((s) => Math.min(50, s + 1))}>+</button>
          </div>
        </div>

        <div role="tablist" className="tabs">
          <button type="button" role="tab" id="tab-ing" aria-controls="pan-ing" aria-selected={onIng} onClick={() => setTab('ing')}>Ingrédients</button>
          <button type="button" role="tab" id="tab-steps" aria-controls="pan-steps" aria-selected={!onIng} onClick={() => setTab('steps')}>Étapes</button>
          <span className="ink" aria-hidden="true" style={{ transform: onIng ? 'none' : 'translateX(100%)' }} />
        </div>

        {onIng ? (
          <div role="tabpanel" id="pan-ing" aria-labelledby="tab-ing">
            {ingredients.length === 0 ? <p className="muted-note">Aucun ingrédient renseigné.</p> : (
              <ul className="ings">
                {ingredients.map((i, idx) => (
                  <li key={idx}>
                    <button type="button" className="ing" aria-pressed={!!done[idx]} onClick={() => setDone((d) => ({ ...d, [idx]: !d[idx] }))}>
                      <span className="box"><Icon name="check" size={14} sw={3} /></span>
                      <span className="n">{i.name}</span>
                      <span className="q">{i.qty === null && !i.unit ? 'à votre goût' : fmtQty(i.qty, i.unit)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div role="tabpanel" id="pan-steps" aria-labelledby="tab-steps">
            {recipe.steps.length === 0 ? <p className="muted-note">Aucune étape renseignée.</p> : (
              <ol className="steps">
                {recipe.steps.map((text, i) => (
                  <li key={i}><span className="num">{i + 1}</span><p>{text}</p></li>
                ))}
              </ol>
            )}
          </div>
        )}
      </article>

      <div className="footer-bar soft">
        <div>
          <button type="button" className="btn ghost square" aria-label="Ajouter les ingrédients à la liste de courses" onClick={toCart}>
            <Icon name="cart" />
          </button>
          <button type="button" className="btn block" disabled={!recipe.steps.length} onClick={() => setCooking(true)}>
            <Icon name="play" size={20} fill="currentColor" sw={0} />Lancer le mode cuisine
          </button>
        </div>
      </div>

      {cooking && <CookMode recipe={recipe} ingredients={ingredients} servings={servings} onClose={() => setCooking(false)} />}
    </main>
  );
}

function Bowl({ theme }) {
  return (
    <svg className="bowl" width="170" height="170" viewBox="0 0 120 120" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path className="s1" d="M44 34c0-6 5-8 5-14" stroke={theme.ink} strokeOpacity=".7" strokeWidth="3" />
      <path className="s2" d="M60 30c0-6 5-8 5-14" stroke={theme.ink} strokeOpacity=".7" strokeWidth="3" />
      <path className="s3" d="M76 34c0-6 5-8 5-14" stroke={theme.ink} strokeOpacity=".7" strokeWidth="3" />
      <path d="M14 56h92a46 46 0 0 1-92 0z" fill="#FFFFFF" stroke={theme.ink} strokeWidth="3" />
      <ellipse cx="60" cy="56" rx="46" ry="9" fill={theme.bg} stroke={theme.ink} strokeWidth="3" />
      <circle cx="50" cy="55" r="2.5" fill="#FFFFFF" /><circle cx="68" cy="57" r="2" fill="#FFFFFF" />
      <path d="M40 100h40" stroke={theme.ink} strokeWidth="3" />
    </svg>
  );
}

// Plein écran, une étape à la fois, écran maintenu allumé si possible.
function CookMode({ recipe, ingredients, servings, onClose }) {
  const [i, setI] = useState(-1); // -1 = rappel des ingrédients
  const n = recipe.steps.length;
  const lock = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    let alive = true;
    const ask = () => navigator.wakeLock?.request('screen').then((l) => { if (alive) lock.current = l; else l.release(); }).catch(() => {});
    ask();
    const onVis = () => { if (document.visibilityState === 'visible') ask(); };
    const onKey = (e) => {
      if (e.key === 'Escape') close.current();
      if (e.key === 'ArrowRight') setI((x) => Math.min(n - 1, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(-1, x - 1));
    };
    document.addEventListener('visibilitychange', onVis);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      alive = false;
      lock.current?.release().catch(() => {});
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [n]);

  const last = i === n - 1;
  return (
    <div className="cook" role="dialog" aria-modal="true" aria-label={`Mode cuisine : ${recipe.name}`}>
      <div className="cook-in">
        <div className="cook-top">
          <button type="button" className="round" aria-label="Quitter le mode cuisine" onClick={onClose}><Icon name="close" sw={2} /></button>
          <span className="t">{recipe.name}</span>
          <span style={{ width: 44 }} />
        </div>
        <div className="progress" aria-hidden="true"><span style={{ width: `${((i + 1) / n) * 100}%` }} /></div>
        {i < 0 ? (
          <div className="cook-step" key="ing">
            <span className="lbl">Avant de commencer · {plural(servings, 'portion', 'portions')}</span>
            {ingredients.length ? (
              <ul className="ings">
                {ingredients.map((x, idx) => (
                  <li key={idx} className="ing" style={{ cursor: 'default' }}>
                    <span className="n">{x.name}</span><span className="q">{fmtQty(x.qty, x.unit)}</span>
                  </li>
                ))}
              </ul>
            ) : <p>Tout est prêt ? C'est parti !</p>}
          </div>
        ) : (
          <div className="cook-step" key={i} aria-live="polite">
            <span className="num">{i + 1}</span>
            <span className="lbl">Étape {i + 1} sur {n}</span>
            <p>{recipe.steps[i]}</p>
          </div>
        )}
        <div className="cook-nav">
          <button type="button" className="btn ghost" disabled={i < 0} onClick={() => setI(i - 1)}><Icon name="back" />Précédente</button>
          {last
            ? <button type="button" className="btn" onClick={onClose}><Icon name="check" />Terminé</button>
            : <button type="button" className="btn" onClick={() => setI(i + 1)}>{i < 0 ? 'Commencer' : 'Suivante'}<Icon name="next" /></button>}
        </div>
      </div>
    </div>
  );
}

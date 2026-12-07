import { useEffect, useMemo, useRef, useState } from 'react';
import { CategorySheet, Icon, back, navigate, useStore, useToast } from '../components.jsx';
import { LEVELS, api, fmtQty, parseQty, shrinkPhoto } from '../lib.js';

let uid = 0;
const key = () => ++uid;

function initialState(recipe) {
  return {
    name: recipe?.name || '',
    description: recipe?.description || '',
    cats: recipe?.categories || [],
    prepMin: recipe ? String(recipe.prepMin || '') : '',
    cookMin: recipe ? String(recipe.cookMin || '') : '',
    level: recipe?.level || 'Facile',
    servings: recipe?.servings || 4,
    photoId: recipe?.photoId || null,
    ings: recipe?.ingredients.length
      ? recipe.ingredients.map((i) => ({ k: key(), qty: fmtQty(i.qty, i.unit), name: i.name }))
      : [{ k: key(), qty: '', name: '' }],
    steps: recipe?.steps.length ? recipe.steps.map((t) => ({ k: key(), text: t })) : [{ k: key(), text: '' }],
  };
}

const snapshot = (s) => JSON.stringify({ ...s, ings: s.ings.map(({ qty, name }) => [qty, name]), steps: s.steps.map((x) => x.text) });

export default function Editor({ id }) {
  const { recipes, categories, saveRecipe, deleteRecipe } = useStore();
  const recipe = id ? recipes.find((r) => r.id === id) : null;
  const [s, setS] = useState(() => initialState(recipe));
  const initial = useMemo(() => snapshot(initialState(recipe)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [fresh, setFresh] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [catSheet, setCatSheet] = useState(false);
  const [toast, showToast] = useToast();
  const fileRef = useRef(null);
  const nameRef = useRef(null);

  useEffect(() => { if (id && !recipe) navigate('/', { replace: true }); }, [id, recipe]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const dirty = snapshot(s) !== initial;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  if (id && !recipe) return null;

  const set = (patch) => setS((x) => ({ ...x, ...patch }));
  const patchRow = (list, k, patch) => setS((x) => ({ ...x, [list]: x[list].map((r) => (r.k === k ? { ...r, ...patch } : r)) }));
  const removeRow = (list, k) => setS((x) => ({ ...x, [list]: x[list].filter((r) => r.k !== k) }));
  const addRow = (list, row) => {
    const k = key();
    setS((x) => ({ ...x, [list]: [...x[list], { k, ...row }] }));
    setFresh((f) => ({ ...f, [k]: true }));
    setTimeout(() => document.getElementById(`row-${k}`)?.focus(), 30);
  };
  const toggleCat = (cid) => set({ cats: s.cats.includes(cid) ? s.cats.filter((c) => c !== cid) : [...s.cats, cid] });

  const pickPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true); setError('');
    try {
      const blob = await shrinkPhoto(file);
      setPreview(URL.createObjectURL(blob));
      const { id: photoId } = await api('/photos', { method: 'POST', raw: blob, type: 'image/jpeg' });
      set({ photoId });
    } catch (err) {
      setPreview(null);
      setError(err.message || "La photo n'a pas pu être envoyée.");
    } finally { setUploading(false); }
  };

  const close = () => {
    if (dirty && !confirm('Quitter sans enregistrer ? Vos modifications seront perdues.')) return;
    back(recipe ? `/recette/${recipe.id}` : '/');
  };

  const save = async (e) => {
    e?.preventDefault();
    if (busy || uploading) return;
    if (!s.name.trim()) { setError('Donnez un nom à la recette.'); nameRef.current?.focus(); return; }
    setBusy(true); setError('');
    try {
      const saved = await saveRecipe({
        id: recipe?.id,
        name: s.name, description: s.description, categories: s.cats,
        prepMin: Number(s.prepMin) || 0, cookMin: Number(s.cookMin) || 0,
        level: s.level, servings: s.servings, photoId: s.photoId,
        ingredients: s.ings.filter((i) => i.name.trim()).map((i) => ({ ...parseQty(i.qty), name: i.name })),
        steps: s.steps.map((x) => x.text).filter((t) => t.trim()),
      });
      showToast('Recette enregistrée');
      setTimeout(() => navigate(`/recette/${saved.id}`, { replace: true }), 700);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Supprimer définitivement « ${recipe.name} » ?`)) return;
    setBusy(true);
    try {
      await deleteRecipe(recipe.id);
      navigate('/', { replace: true });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  const photoSrc = preview || (s.photoId ? `/api/photos/${s.photoId}` : null);

  return (
    <main className="screen no-nav">
      {toast}
      <header className="bar-head">
        <button type="button" className="round" aria-label="Fermer sans enregistrer" onClick={close}><Icon name="close" size={20} sw={2} /></button>
        <h1>{recipe ? 'Modifier la recette' : 'Nouvelle recette'}</h1>
        <span style={{ width: 44 }} />
      </header>

      <form className="form" onSubmit={save} noValidate>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
        <button type="button" className={'photo-pick' + (photoSrc ? ' has' : '')} onClick={() => fileRef.current?.click()} disabled={uploading}>
          {photoSrc && <img src={photoSrc} alt="" />}
          <span className={photoSrc ? 'over' : ''} style={photoSrc ? undefined : { display: 'contents' }}>
            <Icon name="camera" size={photoSrc ? 20 : 30} sw={1.6} />
            {uploading ? 'Envoi de la photo…' : photoSrc ? 'Changer la photo' : 'Ajouter une photo'}
          </span>
        </button>
        {photoSrc && !uploading && (
          <div className="photo-actions">
            <button type="button" className="link-btn" style={{ color: 'var(--danger)' }} onClick={() => { setPreview(null); set({ photoId: null }); }}>Retirer la photo</button>
          </div>
        )}

        <div>
          <label className="label" htmlFor="nom">Nom de la recette</label>
          <input ref={nameRef} id="nom" className="fld" value={s.name} maxLength={120} required
            placeholder="Ex. : Velouté de potimarron" onChange={(e) => set({ name: e.target.value })} />
        </div>

        <div>
          <label className="label" htmlFor="desc">Description <span className="sub">facultatif</span></label>
          <textarea id="desc" className="fld" rows={2} maxLength={600} value={s.description}
            placeholder="Une soupe douce et réconfortante…" onChange={(e) => set({ description: e.target.value })} />
        </div>

        <fieldset>
          <legend className="label">Catégories</legend>
          <div className="wrap">
            {categories.map((c) => (
              <button key={c.id} type="button" className="pill" aria-pressed={s.cats.includes(c.id)} onClick={() => toggleCat(c.id)}>{c.name}</button>
            ))}
            <button type="button" className="pill add" onClick={() => setCatSheet(true)}>+ Nouvelle</button>
          </div>
        </fieldset>

        <div className="grid2">
          <div>
            <label className="label" htmlFor="prep">Préparation</label>
            <div className="unit-fld"><input id="prep" inputMode="numeric" value={s.prepMin} placeholder="0"
              onChange={(e) => set({ prepMin: e.target.value.replace(/\D/g, '').slice(0, 4) })} /><span>min</span></div>
          </div>
          <div>
            <label className="label" htmlFor="cuisson">Cuisson</label>
            <div className="unit-fld"><input id="cuisson" inputMode="numeric" value={s.cookMin} placeholder="0"
              onChange={(e) => set({ cookMin: e.target.value.replace(/\D/g, '').slice(0, 4) })} /><span>min</span></div>
          </div>
        </div>

        <fieldset>
          <legend className="label">Difficulté</legend>
          <div className="seg" style={{ background: '#EEF4FB' }}>
            {LEVELS.map((l) => (
              <button key={l} type="button" aria-pressed={s.level === l} onClick={() => set({ level: l })}>{l}</button>
            ))}
          </div>
        </fieldset>

        <section>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <h2 className="h2">Ingrédients</h2>
            <div className="stepper" role="group" aria-label="Nombre de personnes" style={{ background: 'var(--blue-tint)', borderRadius: 16, padding: 4 }}>
              <button type="button" aria-label="Moins de personnes" style={{ width: 36, height: 36 }} onClick={() => set({ servings: Math.max(1, s.servings - 1) })}>−</button>
              <span className="sub" style={{ minWidth: 92, textAlign: 'center', color: 'var(--blue-deep)', fontWeight: 700 }}>pour {s.servings} pers.</span>
              <button type="button" aria-label="Plus de personnes" style={{ width: 36, height: 36 }} onClick={() => set({ servings: Math.min(50, s.servings + 1) })}>+</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {s.ings.map((i) => (
              <div key={i.k} className={'ing-row' + (fresh[i.k] ? ' row-new' : '')}>
                <input id={`row-${i.k}`} className="fld qty" aria-label="Quantité" value={i.qty} placeholder="Qté" maxLength={40}
                  onChange={(e) => patchRow('ings', i.k, { qty: e.target.value })} />
                <input className="fld name" aria-label="Ingrédient" value={i.name} placeholder="Ingrédient" maxLength={120}
                  onChange={(e) => patchRow('ings', i.k, { name: e.target.value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addRow('ings', { qty: '', name: '' }); } }} />
                <button type="button" className="x" aria-label={`Retirer ${i.name || 'cet ingrédient'}`} onClick={() => removeRow('ings', i.k)}>
                  <Icon name="close" size={18} sw={2} />
                </button>
              </div>
            ))}
            <button type="button" className="dashed" onClick={() => addRow('ings', { qty: '', name: '' })}>+ Ajouter un ingrédient</button>
            <p className="sub" style={{ margin: 0 }}>Astuce : écrivez la quantité avec son unité (« 200 g », « 1/2 c. à soupe »). Elle s'adaptera au nombre de portions.</p>
          </div>
        </section>

        <section>
          <h2 className="h2" style={{ marginBottom: 10 }}>Étapes</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {s.steps.map((st, idx) => (
              <div key={st.k} className={'step-row' + (fresh[st.k] ? ' row-new' : '')}>
                <span className="num">{idx + 1}</span>
                <textarea id={`row-${st.k}`} className="fld" aria-label={`Description de l'étape ${idx + 1}`} rows={2} maxLength={2000}
                  value={st.text} placeholder="Décrivez l'étape…" onChange={(e) => patchRow('steps', st.k, { text: e.target.value })} />
                <button type="button" className="x" style={{ marginTop: 2 }} aria-label={`Retirer l'étape ${idx + 1}`} onClick={() => removeRow('steps', st.k)}>
                  <Icon name="close" size={18} sw={2} />
                </button>
              </div>
            ))}
            <button type="button" className="dashed" onClick={() => addRow('steps', { text: '' })}>+ Ajouter une étape</button>
          </div>
        </section>

        {error && <p className="err" role="alert">{error}</p>}
        {recipe && <button type="button" className="danger-link" onClick={remove} disabled={busy}>Supprimer cette recette</button>}
      </form>

      <div className="footer-bar">
        <div>
          <button type="button" className="btn block" onClick={save} disabled={busy || uploading}>
            {busy ? 'Enregistrement…' : 'Enregistrer la recette'}
          </button>
        </div>
      </div>

      {catSheet && <CategorySheet onClose={() => setCatSheet(false)} onSaved={(cid) => setS((x) => ({ ...x, cats: [...x.cats, cid] }))} />}
    </main>
  );
}

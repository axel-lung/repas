import { useMemo, useState } from 'react';
import { BottomNav, Icon, useStore, useToast } from '../components.jsx';
import { api, fmtQty, norm, parseQty, plural } from '../lib.js';

// Regroupe « 1 oignon » + « 2 oignons » d'une autre recette en une seule ligne.
function group(items) {
  const map = new Map();
  for (const i of items) {
    const k = `${i.done ? 1 : 0}|${norm(i.name).replace(/s$/, '')}|${norm(i.unit)}`;
    const g = map.get(k);
    if (!g) map.set(k, { key: k, ids: [i.id], name: i.name, unit: i.unit, qty: i.qty, done: i.done, from: i.recipeName ? [i.recipeName] : [] });
    else {
      g.ids.push(i.id);
      g.qty = g.qty === null || i.qty === null ? (g.qty ?? i.qty) : g.qty + i.qty;
      if (i.recipeName && !g.from.includes(i.recipeName)) g.from.push(i.recipeName);
    }
  }
  return [...map.values()];
}

export default function Courses() {
  const { shopping, setShopping } = useStore();
  const [text, setText] = useState('');
  const [toast, showToast] = useToast();
  const groups = useMemo(() => group(shopping), [shopping]);
  const todo = groups.filter((g) => !g.done);
  const done = groups.filter((g) => g.done);

  const run = async (fn) => {
    try { setShopping(await fn()); } catch (err) { showToast(err.message); }
  };
  const toggle = (g) => {
    setShopping((list) => list.map((i) => (g.ids.includes(i.id) ? { ...i, done: !g.done } : i)));
    run(() => api('/shopping/done', { method: 'POST', body: { ids: g.ids, done: !g.done } }));
  };
  const remove = (g) => run(() => api('/shopping/remove', { method: 'POST', body: { ids: g.ids } }));
  const add = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    // « 2 kg pommes de terre » → quantité + unité + nom ; « pain » → juste le nom.
    const m = t.match(/^([\d.,/¼½¾]+)\s*(g|kg|mg|ml|cl|dl|l|boîtes?|sachets?|tranches?|bottes?|paquets?)?\.?\s+(.+)$/i);
    const qty = m ? parseQty(m[1]).qty : null;
    const item = qty !== null ? { qty, unit: m[2] || '', name: m[3] } : { qty: null, unit: '', name: t };
    setText('');
    run(() => api('/shopping', { method: 'POST', body: { items: [item] } }));
  };
  const clearDone = () => run(() => api('/shopping?done=1', { method: 'DELETE' }));
  const clearAll = () => {
    if (confirm('Vider toute la liste de courses ?')) run(() => api('/shopping', { method: 'DELETE' }));
  };

  const row = (g) => (
    <li key={g.key}>
      <button type="button" className="ing" aria-pressed={g.done} onClick={() => toggle(g)}>
        <span className="box"><Icon name="check" size={14} sw={3} /></span>
        <span className="n">
          {g.name}
          {g.from.length > 0 && <span className="from">{g.from.join(', ')}</span>}
        </span>
        <span className="q">{fmtQty(g.qty, g.unit)}</span>
      </button>
      <button type="button" className="x" aria-label={`Supprimer ${g.name}`} onClick={() => remove(g)}><Icon name="close" size={18} sw={2} /></button>
    </li>
  );

  return (
    <main className="screen">
      {toast}
      <header className="head" style={{ display: 'block' }}>
        <h1 className="h1">Courses</h1>
        <p className="lead">{todo.length ? `${plural(todo.length, 'article', 'articles')} à acheter` : 'Tout est acheté !'}</p>
      </header>

      <form className="add-item" onSubmit={add}>
        <input className="fld" aria-label="Ajouter un article" placeholder="Ex. : 6 œufs, pain, 1 l lait…" value={text}
          maxLength={120} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
        <button aria-label="Ajouter à la liste" disabled={!text.trim()}><Icon name="plus" sw={2.2} /></button>
      </form>

      {groups.length === 0 ? (
        <div className="cards" style={{ paddingTop: 20 }}>
          <div className="empty">
            <p className="t">Votre liste est vide</p>
            <p className="s">Ajoutez des articles ci-dessus, ou depuis une recette avec le bouton panier.</p>
          </div>
        </div>
      ) : (
        <>
          <ul className="shop">{todo.map(row)}</ul>
          {done.length > 0 && (
            <>
              <div className="list-head" style={{ paddingTop: 20 }}>
                <h2 className="h2">Dans le panier</h2>
                <button type="button" className="link-btn" onClick={clearDone}>Retirer les articles cochés</button>
              </div>
              <ul className="shop" style={{ paddingTop: 0 }}>{done.map(row)}</ul>
            </>
          )}
          <div className="shop-actions" style={{ justifyContent: 'center', paddingTop: 16 }}>
            <button type="button" className="danger-link" onClick={clearAll}>Vider la liste</button>
          </div>
        </>
      )}
      <BottomNav />
    </main>
  );
}

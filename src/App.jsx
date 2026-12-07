import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, DEFAULT_FILTERS } from './lib.js';
import { Store, Spinner, navigate, usePath } from './components.jsx';
import Login from './screens/Login.jsx';
import Home from './screens/Home.jsx';
import Detail from './screens/Detail.jsx';
import Editor from './screens/Editor.jsx';
import Categories from './screens/Categories.jsx';
import Planning from './screens/Planning.jsx';
import Courses from './screens/Courses.jsx';

function loadFilters() {
  try {
    const f = JSON.parse(localStorage.getItem('repas:filters'));
    return f && typeof f === 'object' ? { ...DEFAULT_FILTERS, ...f } : DEFAULT_FILTERS;
  } catch { return DEFAULT_FILTERS; }
}

export default function App() {
  const [authed, setAuthed] = useState(null);
  const [recipes, setRecipes] = useState(null);
  const [categories, setCategories] = useState([]);
  const [shopping, setShopping] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [filters, setFiltersState] = useState(loadFilters);
  const path = usePath();

  const setFilters = useCallback((f) => {
    setFiltersState((prev) => {
      const next = typeof f === 'function' ? f(prev) : f;
      try { localStorage.setItem('repas:filters', JSON.stringify(next)); } catch { /* stockage plein ou bloqué */ }
      return next;
    });
  }, []);

  useEffect(() => {
    api('/me').then((m) => setAuthed(m.authed)).catch(() => setAuthed(false));
    const onLogout = () => setAuthed(false);
    window.addEventListener('repas:logout', onLogout);
    return () => window.removeEventListener('repas:logout', onLogout);
  }, []);

  const loadAll = useCallback(async () => {
    setLoadError('');
    try {
      const [r, c, s] = await Promise.all([api('/recipes'), api('/categories'), api('/shopping')]);
      setRecipes(r); setCategories(c); setShopping(s);
    } catch (err) {
      if (err.status !== 401) setLoadError(err.message);
    }
  }, []);

  useEffect(() => { if (authed) loadAll(); }, [authed, loadAll]);

  const store = useMemo(() => {
    const catsById = new Map(categories.map((c) => [c.id, c]));
    const refreshCategories = async () => setCategories(await api('/categories'));
    return {
      recipes: recipes || [], categories, catsById, shopping, filters, setFilters, setShopping,
      async saveRecipe(data) {
        const saved = data.id
          ? await api(`/recipes/${data.id}`, { method: 'PUT', body: data })
          : await api('/recipes', { method: 'POST', body: data });
        setRecipes((list) => (data.id ? list.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...list]));
        await refreshCategories();
        return saved;
      },
      async deleteRecipe(id) {
        await api(`/recipes/${id}`, { method: 'DELETE' });
        setRecipes((list) => list.filter((r) => r.id !== id));
        await refreshCategories();
      },
      async toggleFav(recipe) {
        const favorite = !recipe.favorite;
        const set = (v) => setRecipes((list) => list.map((r) => (r.id === recipe.id ? { ...r, favorite: v } : r)));
        set(favorite);
        try { await api(`/recipes/${recipe.id}/favorite`, { method: 'PUT', body: { favorite } }); }
        catch { set(!favorite); }
      },
      async saveCategory(c) {
        const out = c.id
          ? await api(`/categories/${c.id}`, { method: 'PUT', body: c })
          : await api('/categories', { method: 'POST', body: c });
        setCategories(out.categories);
        return c.id || out.id;
      },
      async deleteCategory(id) {
        const out = await api(`/categories/${id}`, { method: 'DELETE' });
        setCategories(out.categories);
        setRecipes((list) => list.map((r) => ({ ...r, categories: r.categories.filter((x) => x !== id) })));
        setFilters((f) => ({ ...f, cats: f.cats.filter((x) => x !== id) }));
      },
      async addToShopping(items) {
        setShopping(await api('/shopping', { method: 'POST', body: { items } }));
      },
      async logout() {
        await api('/logout', { method: 'POST' }).catch(() => {});
        setRecipes(null);
        setAuthed(false);
        navigate('/', { replace: true });
      },
    };
  }, [recipes, categories, shopping, filters, setFilters]);

  if (authed === null) return <div className="app"><Spinner /></div>;
  if (!authed) return <div className="app"><Login onDone={() => setAuthed(true)} /></div>;
  if (loadError) {
    return (
      <div className="app login">
        <p className="err" role="alert">{loadError}</p>
        <button type="button" className="btn" onClick={loadAll}>Réessayer</button>
      </div>
    );
  }
  if (!recipes) return <div className="app"><Spinner /></div>;

  return (
    <Store.Provider value={store}>
      <div className="app">{route(path)}</div>
    </Store.Provider>
  );
}

function route(path) {
  let m;
  if (path === '/') return <Home />;
  if (path === '/recette/nouvelle') return <Editor key="new" />;
  if ((m = path.match(/^\/recette\/(\d+)\/modifier$/))) return <Editor key={'e' + m[1]} id={Number(m[1])} />;
  if ((m = path.match(/^\/recette\/(\d+)$/))) return <Detail key={m[1]} id={Number(m[1])} />;
  if (path === '/categories') return <Categories />;
  if (path === '/planning') return <Planning />;
  if (path === '/courses') return <Courses />;
  return <Redirect to="/" />;
}

function Redirect({ to }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

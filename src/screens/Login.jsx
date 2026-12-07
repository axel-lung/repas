import { useState } from 'react';
import { api } from '../lib.js';

export default function Login({ onDone }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true); setError('');
    try {
      await api('/login', { method: 'POST', body: { password } });
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="login" onSubmit={submit}>
      <div className="logo">
        <svg width="64" height="64" viewBox="0 0 120 120" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M44 34c0-6 5-8 5-14M60 30c0-6 5-8 5-14M76 34c0-6 5-8 5-14" stroke="#D9668A" strokeWidth="4" />
          <path d="M14 56h92a46 46 0 0 1-92 0z" fill="#FFFFFF" stroke="#B83E66" strokeWidth="4" />
          <ellipse cx="60" cy="56" rx="46" ry="9" fill="#F4A7BB" stroke="#B83E66" strokeWidth="4" />
        </svg>
      </div>
      <div>
        <h1 className="h1">Mes recettes</h1>
        <p className="lead">Entrez le mot de passe de la maison pour continuer.</p>
      </div>
      <div>
        <label className="label" htmlFor="pw">Mot de passe</label>
        <input id="pw" className="fld" type="password" autoComplete="current-password" autoFocus
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn block" disabled={!password || busy}>{busy ? 'Connexion…' : 'Entrer'}</button>
    </form>
  );
}

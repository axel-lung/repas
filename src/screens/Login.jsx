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
      <img className="logo" src="/logo-192.png" width="96" height="96" alt="" />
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

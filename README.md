# Mes recettes

Carnet de recettes de repas (mobile d'abord), d'après la maquette « Recettes — maquette mobile » :
liste avec recherche, filtres et tri, fiche recette (portions ajustables, ingrédients à cocher, mode cuisine pas à pas),
création et modification avec photo, catégories (couleur et icône), planning de la semaine et liste de courses.

- **Front** : React 18 + Vite (dossier `src/`), polices DM Sans et Playfair Display intégrées au build (aucun appel à Google Fonts).
- **API** : Node 22 + Express (dossier `server/`), base **PostgreSQL 16**. Les photos sont stockées en base : elles partent dans les sauvegardes `pg_dump`.
- **Accès** : un mot de passe partagé pour toute la maison (`APP_PASSWORD`). Chaque appareil reste connecté un an.

## Mise en ligne sur le serveur

Prérequis (les mêmes que pour cocktail) : Docker Engine 25+ avec Compose v2, et le Traefik déjà en place sur le réseau externe `traefik` (entrypoint `websecure`, résolveur ACME `myresolver`).

1. **DNS** : fais pointer le domaine choisi (ex. `repas.alng.fr`) vers le serveur.
2. **Copie le dossier** sur le serveur (sans `node_modules` ni `dist`), par exemple :
   ```sh
   rsync -av --exclude node_modules --exclude dist ./ serveur:/srv/repas/
   ```
3. **Crée le `.env`** à partir de l'exemple, avec un mot de passe de base aléatoire, puis choisis le mot de passe du site :
   ```sh
   cd /srv/repas
   cp .env.example .env
   sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
   nano .env   # APP_DOMAIN et APP_PASSWORD
   ```
4. **Lance** :
   ```sh
   docker compose up -d --build
   ```
5. **Vérifie** :
   ```sh
   docker compose ps                     # repas-migrate « exited (0) », repas-web « healthy »
   curl -s https://repas.alng.fr/api/health
   docker compose logs -f repas-web
   ```

Trois services : `repas-db` (Postgres), `repas-migrate` (crée/met à jour les tables puis s'arrête) et `repas-web` (site + API sur le port 3000, exposé uniquement via Traefik).

### Mettre à jour

Recopie les fichiers puis `docker compose up -d --build`. Les migrations n'appliquent que ce qui manque.

### Changer le mot de passe du site

Modifie `APP_PASSWORD` dans `.env` puis `docker compose up -d`. Pour déconnecter aussi tous les appareils :

```sh
docker exec repas-db psql -U repas -d repas -c "DELETE FROM sessions"
```

### Sauvegarder / restaurer à la main

```sh
# sauvegarde
docker exec repas-db pg_dump -U repas -Fc repas > repas-$(date +%F).dump
# restauration
docker exec -i repas-db pg_restore -U repas -d repas --clean --if-exists < repas-AAAA-MM-JJ.dump
```

## Développement local

Il faut un Postgres accessible (`DATABASE_URL`, ou les variables `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGPORT`).

```sh
npm install
export DATABASE_URL=postgres://repas:motdepasse@localhost:5432/repas
export APP_PASSWORD=test TRUST_PROXY=false
npm run migrate
npm run dev:api   # API sur http://localhost:3000
npm run dev       # site sur http://localhost:5173 (les appels /api sont relayés vers :3000)
```

## Ménage automatique (quotidien)

Sessions expirées, photos envoyées mais jamais enregistrées dans une recette, et repas planifiés de plus de 90 jours.

# Envoi immédiat des notifications (Cloudflare)

Le programme `worker.js` tourne chaque minute chez Cloudflare (offre gratuite). Il lance les tâches GitHub à l'heure : l'annonce d'un admin en 2 à 3 minutes (de 7 h à 23 h), les résultats FFVB à 7 h 45 et 8 h 15. Il ne connaît pas la clé Firebase.

## Installation (une seule fois, environ 10 minutes)

### 1. Le compte Cloudflare
1. Ouvrir https://dash.cloudflare.com/sign-up et créer un compte gratuit. Pas besoin de nom de domaine.
2. Valider l'e-mail reçu.

### 2. Le programme
1. Menu **Workers & Pages** (ou **Compute**) → **Create application** → **Create Worker** (ou « Hello World »).
2. Nom : `aslm-notifications` → **Deploy**.
3. **Edit code** → tout effacer → coller tout le contenu de `worker.js` → **Deploy**.

### 3. Le jeton GitHub
1. Ouvrir ce lien, connecté à GitHub avec le compte kreaty81 (les cases sont déjà remplies) :
   https://github.com/settings/personal-access-tokens/new?name=aslm-cloudflare&target_name=aslmvolleyball06&expires_in=366&actions=write
2. Vérifier **Resource owner** : `aslmvolleyball06`.
3. **Repository access** → **Only select repositories** → `aslmvolleyball06.github.io`.
4. **Permissions** : seulement **Actions : Read and write**. Rien d'autre à ajouter (GitHub met « Metadata » tout seul).
5. **Generate token**, puis copier le jeton. Ne l'envoyer à personne, ne le coller que dans Cloudflare.

GitHub limite la durée à 1 an environ : **le jeton actuel expire le 13 décembre 2027**. Refaire les étapes 3 et 4 avant cette date.

### 4. Coller le jeton dans Cloudflare
1. Le Worker `aslm-notifications` → **Settings** → **Variables and Secrets** → **Add**.
2. Type **Secret**, nom `GITHUB_TOKEN`, valeur : le jeton → **Deploy**.

### 5. Le réveil chaque minute
**Settings** → **Triggers** (ou **Trigger Events**) → **Cron Triggers** → ajouter `* * * * *`.
Cloudflare peut mettre jusqu'à 15 minutes à démarrer la première fois.

## En cas de panne
- L'espace admin affiche « La notification n'est pas partie » : le jeton a peut-être expiré. Refaire les étapes 3 et 4.
- Envoi à la main : GitHub → **Actions** → « Annonces en notification » → **Run workflow**.
- Détails : le Worker → **Settings** → **Trigger Events** → **View events**.
- Tout arrêter : supprimer le jeton sur https://github.com/settings/personal-access-tokens

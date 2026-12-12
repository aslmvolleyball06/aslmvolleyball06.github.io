# Planning ASLM Volley

Adresse : https://aslmvolleyball06.github.io

Application web du club (ASLM 1, 2 et 3) : matchs et classements FFVB, entraînements, présences.

| Fichier | Rôle | Qui le modifie |
|---|---|---|
| `index.html` | l'application | Claude |
| `data.json` | matchs et classements FFVB | automatique (GitHub Actions) |
| `creneaux.json` | entraînements (lundi, mardi, jeudi) | vous, à la main |
| `firebase-config.js` | connexion à la base des présences | une seule fois |
| `firestore.rules` | règles de sécurité de la base (le vrai code responsable n'est que dans la console Firebase) | à coller dans Firebase |
| `app.js` | le fonctionnement de l'appli | Claude |
| `sw.js` | hors ligne | Claude |
| `scripts/maj_ffvb.py` | lit le site FFVB | — |
| `scripts/notifier.py` | notification « résultats FFVB à jour » | — |
| `scripts/annonce.py` | notification « annonce du club » | — |
| `cloudflare/worker.js` | lance les tâches GitHub à l'heure | Claude |
| `.github/workflows/maj-ffvb.yml` | horaires de mise à jour | — |

## Mises à jour automatiques

- ASLM 1 : mardi, mercredi et vendredi à 7 h 45 (le lendemain des soirs de match).
- ASLM 2 et 3 : du mercredi au samedi à 8 h 15.
- C'est Cloudflare qui lance ces tâches à l'heure (voir `cloudflare/LISEZ-MOI.md`) ; les horaires de GitHub restent en secours.
- À la demande : onglet **Actions** → « Mise à jour FFVB » → **Run workflow**.

## Notifications

- **Résultats FFVB** (`scripts/notifier.py`) : envoyée par la mise à jour FFVB quand un nouveau résultat ASLM arrive.
- **Annonces des admins** (`scripts/annonce.py`, `.github/workflows/annonce-push.yml`) : espace admin → Annonce du club → « Envoyer aussi en notification ». Cloudflare regarde chaque minute, de 7 h à 23 h, et lance l'envoi sur GitHub. En panne ? Onglet **Actions** → « Annonces en notification » → **Run workflow**.

La clé publique Web Push est dans `firebase-config.js`. Le compte de service Firebase est dans le secret GitHub `FIREBASE_SERVICE_ACCOUNT` (jamais dans ce dépôt public).

Essai : onglet **Actions** → « Mise à jour FFVB » → **Run workflow** → cocher l'envoi d'essai.

## Ajouter des entraînements

Ouvrez `creneaux.json` sur GitHub, cliquez sur le crayon, ajoutez une ligne sur le modèle des autres, puis **Commit changes**.

© 2026 MGI — Tous droits réservés.

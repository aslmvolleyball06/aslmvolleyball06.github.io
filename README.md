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
| `sw.js` | hors ligne + notifications | Claude |
| `scripts/rappels.py` + `.github/workflows/rappels.yml` | rappels de la veille vers 18 h | automatique |
| `scripts/maj_ffvb.py` | lit le site FFVB | — |
| `.github/workflows/maj-ffvb.yml` | horaires de mise à jour | — |

## Mises à jour automatiques

- ASLM 1 : mardi, mercredi et vendredi vers 7 h 45 (le lendemain des soirs de match).
- ASLM 2 et 3 : du mercredi au samedi vers 8 h 15.
- À la demande : onglet **Actions** → « Mise à jour FFVB » → **Run workflow**.

## Ajouter des entraînements

Ouvrez `creneaux.json` sur GitHub, cliquez sur le crayon, ajoutez une ligne sur le modèle des autres, puis **Commit changes**.

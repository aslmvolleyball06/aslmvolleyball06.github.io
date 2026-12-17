# Serveur des lives

Onglet « Live » de l'appli : un joueur filme avec son téléphone, les autres regardent dans l'appli.
Rien n'est enregistré. Cloudflare installe ce dossier (programme `aslm-live`) à chaque envoi sur GitHub.

- `worker.js` : une « Salle » par live (elle renvoie les images à ceux qui regardent) et un « Tableau » (liste des lives).
- L'écran est dans `live.js`, à la racine.
- Filmer et tenir le score : joueurs inscrits (connexion Firebase vérifiée + fiche avec pseudo et charte).
- Couper un live : admins. La personne ne peut pas en relancer un pendant 1 heure.
- `/etat` : lives en cours et nombre d'applis ouvertes (numéro au hasard, sans nom). Affiché aux admins sous le cadenas.
- Limites : 4 lives en même temps, 100 spectateurs par live, 3 heures, un seul live par match.
- Offre gratuite, sans carte bancaire : si la limite du jour est dépassée, le live s'arrête, sans facture.
- Aucun secret : `LIVE_CODE` (premier essai) ne sert plus et peut être supprimé dans Cloudflare.

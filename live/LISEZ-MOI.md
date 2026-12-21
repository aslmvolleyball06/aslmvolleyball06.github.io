# Serveur des lives

Onglet « Live » de l'appli : un joueur filme avec son téléphone, les autres regardent dans l'appli.
Rien n'est enregistré ici. Cloudflare installe ce dossier (programme `aslm-live`) à chaque envoi sur GitHub.

- `worker.js` : une « Salle » par live (elle renvoie les images à ceux qui regardent) et un « Tableau » (liste des lives).
- L'écran est dans `live.js`, à la racine.
- Filmer et tenir le score : joueurs inscrits (connexion Firebase vérifiée + fiche avec pseudo et charte).
- Messages et emojis : tous ceux qui regardent (« invité » si la personne n'est pas inscrite). Gardés en mémoire le temps du live.
  La personne qui filme et les admins peuvent supprimer, bloquer ou fermer les messages.
- Arrêter un live : la personne qui filme ou le super admin. Il peut être relancé tout de suite (fin automatique ou au bout de 3 heures, après 1 minute sans elle, ou 2 minutes sans image).
- Score : la personne qui filme, ou un joueur inscrit qu'elle a accepté après sa demande.
- `/etat` : lives en cours et nombre d'applis ouvertes Affiché à tous sous le cadenas.
- `/stats` (super admin) : chiffres des 60 derniers jours (le plus de personnes en ligne en même temps, appareils et inscrits différents) et des 60 derniers lives (durée, spectateurs, messages, emojis, coupures, score), sans aucun nom.
- Score : pour un match, les noms viennent du calendrier ; pour un entraînement ou un autre live, la personne qui filme donne les noms des deux équipes (« Équipe A » et « Équipe B » par défaut).
- `/qui` : identifiants des personnes en ligne, de celles qui filment et de celles qui regardent, donnés seulement au super admin (connexion vérifiée). Oubliés après 100 secondes.
- `/sors` : déconnecter une ouverture de l'appli (super admin). La personne peut rouvrir l'appli ; pour l'empêcher d'être inscrite, supprimer sa fiche.
- `/actualise` : recharge l'appli sur tous les téléphones ouverts (super admin), en une minute environ, jamais pendant un live.
- Même personne qui relance un live : le nouveau remplace l'ancien et les spectateurs suivent.
- Limites : 4 lives en même temps, 100 spectateurs par live, 3 heures, un seul live par match.
- Offre gratuite, sans carte bancaire : si la limite du jour est dépassée, le live s'arrête, sans facture.
- `youtube.js` : au choix d'un admin qui filme, le live part aussi sur la chaîne YouTube du club (une case à cocher avant de filmer).
  Le score est alors dessiné sur l'image. Un seul live à la fois sur la chaîne. Si YouTube ne répond pas, le live continue dans l'appli.
- Secret `YOUTUBE_CLE` (Cloudflare) : la clé de flux de la chaîne, à ne donner à personne. Sans elle, la case n'apparaît pas.
- `ytapi.js` : le serveur crée lui-même le direct YouTube à chaque live (public, pas pour enfants, relié à la clé « ASLM appli (HLS) »,
  démarrage et fin automatiques). Accord donné une seule fois par le compte Google de la chaîne, à l'adresse `/yt/connexion`
  (seule la chaîne ASLM Volley-Ball est acceptée). Secrets Cloudflare `YT_CLIENT_ID` et `YT_CLIENT_SECRET` (projet Google Cloud du club).
  Sans accord, ou si YouTube refuse, le direct préparé par YouTube Studio sert comme avant.
- `LIVE_CODE` (premier essai) ne sert plus et peut être supprimé dans Cloudflare.

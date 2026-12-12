#!/usr/bin/env python3
"""Prévient les abonnés (notification push) quand de nouveaux résultats ASLM arrivent de la FFVB.

Utilisation :
    python scripts/notifier.py avant.json apres.json            # envoie s'il y a du nouveau
    python scripts/notifier.py avant.json apres.json --essai    # envoie une notification d'essai
    python scripts/notifier.py avant.json apres.json --montrer  # affiche le texte, n'envoie rien

Le compte de service Firebase est lu dans la variable FIREBASE_SERVICE_ACCOUNT
(secret GitHub). Il ne doit jamais être écrit dans ce dépôt public.
"""
import json
import os
import sys
import time
from pathlib import Path

SITE = "https://aslmvolleyball06.github.io/"
PORTEES = [
    "https://www.googleapis.com/auth/datastore",
    "https://www.googleapis.com/auth/firebase.messaging",
]


def resultats(data):
    return {
        (p, m["code"]): m
        for p, poule in data.get("poules", {}).items()
        for m in poule.get("matchs", [])
        if m.get("r")
    }


def phrase(m):
    """ASLM 3 gagne 3-1 contre COV 2 (score donné du côté du vainqueur)."""
    x, y = m["r"].split("-")
    gagnant, perdant, score = (m["a"], m["b"], f"{x}-{y}") if x > y else (m["b"], m["a"], f"{y}-{x}")
    if perdant.startswith("ASLM") and not gagnant.startswith("ASLM"):
        return f"{perdant} perd {score} contre {gagnant}"
    return f"{gagnant} gagne {score} contre {perdant}"


def nouveautes(avant, apres):
    vieux = resultats(avant)
    neufs = [m for k, m in resultats(apres).items() if vieux.get(k, {}).get("r") != m["r"]]
    return sorted(neufs, key=lambda m: (m["d"], m.get("h", "")))


def session():
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account

    infos = json.loads(os.environ["FIREBASE_SERVICE_ACCOUNT"])
    projet = infos["project_id"]
    return AuthorizedSession(service_account.Credentials.from_service_account_info(infos, scopes=PORTEES)), projet


def envoyer(titre, texte, lien="#resultats", tag="resultats-ffvb"):
    """Envoie à tous les abonnés ; renvoie (réussis, échecs)."""
    s, projet = session()
    base = f"https://firestore.googleapis.com/v1/projects/{projet}/databases/(default)/documents/tokens"
    docs, page = [], ""
    while True:
        r = s.get(base, params={"pageSize": 300, **({"pageToken": page} if page else {})}, timeout=30)
        r.raise_for_status()
        rep = r.json()
        docs += rep.get("documents", [])
        page = rep.get("nextPageToken", "")
        if not page:
            break
    jetons = {}
    for d in docs:
        tok = d.get("fields", {}).get("tok", {}).get("stringValue")
        if tok:
            jetons.setdefault(tok, []).append(d["name"])
    ok = rates = 0
    for tok, noms in jetons.items():
        r = s.post(
            f"https://fcm.googleapis.com/v1/projects/{projet}/messages:send",
            json={"message": {
                "token": tok,
                "notification": {"title": titre, "body": texte},
                "webpush": {
                    "headers": {"TTL": "86400"},
                    "notification": {"icon": SITE + "icons/icon-192.png", "tag": tag},
                    "fcm_options": {"link": SITE + lien},
                },
            }},
            timeout=30,
        )
        if r.ok:
            ok += 1
            continue
        rates += 1
        if r.status_code == 404:  # appli désinstallée ou notifications coupées : on oublie ce jeton
            for n in noms:
                s.delete(f"https://firestore.googleapis.com/v1/{n}", timeout=30)
    print(f"Notification envoyée à {ok} appareil(s), {rates} échec(s)")
    return ok, rates


def main(args):
    options = {a for a in args if a.startswith("--")}
    avant, apres = (json.loads(Path(f).read_text(encoding="utf-8")) for f in [a for a in args if not a.startswith("--")][:2])
    if "--essai" in options:
        titre, texte = "🏐 ASLM Volley", "Essai : les notifications de résultats fonctionnent !"
    else:
        neufs = nouveautes(avant, apres)
        if not neufs:
            print("Pas de nouveau résultat : pas de notification")
            return
        titre = "🏐 Résultats FFVB à jour"
        texte = "\n".join(phrase(m) for m in neufs[:4])
        if len(neufs) > 4:
            texte += f"\n… et {len(neufs) - 4} autre(s)"
    print(titre, texte, sep="\n")
    if "--montrer" in options:
        return
    if not os.environ.get("FIREBASE_SERVICE_ACCOUNT"):
        print("Secret FIREBASE_SERVICE_ACCOUNT absent : rien n'est envoyé")
        return
    if "--essai" not in options:
        time.sleep(90)  # le temps que GitHub mette en ligne les nouveaux résultats
    ok, rates = envoyer(titre, texte)
    if rates and not ok:
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv[1:])

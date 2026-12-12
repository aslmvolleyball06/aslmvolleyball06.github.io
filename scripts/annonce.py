#!/usr/bin/env python3
"""Envoie en notification push l'annonce d'un admin (case « Envoyer aussi en notification »).

L'appli écrit l'annonce et un numéro de demande dans config/annonce (champ push) : seuls les admins
peuvent le faire, d'après les règles Firestore. Ce script l'envoie une seule fois et note le résultat
dans config/push, que l'appli affiche à l'admin.

Utilisation :
    python scripts/annonce.py --voir   # y a-t-il une demande en attente ? (lecture publique, sans secret)
    python scripts/annonce.py          # envoie la demande en attente
"""
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

CONFIG = "https://firestore.googleapis.com/v1/projects/aslm-volley/databases/(default)/documents/config/"
VALABLE = timedelta(hours=12)  # une demande restée bloquée plus longtemps n'est plus d'actualité


def lire(doc):
    try:
        with urllib.request.urlopen(CONFIG + doc, timeout=30) as r:
            champs = json.load(r).get("fields", {})
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return {}
        raise
    return {k: next(iter(v.values())) for k, v in champs.items()}


def demande(annonce, envoi, maintenant):
    """La demande à envoyer maintenant, ou None."""
    num, texte = annonce.get("push"), str(annonce.get("txt") or "").strip()
    if not num or not texte or envoi.get("id") == num:
        return None
    t = datetime.fromisoformat(str(annonce["t"])[:19]).replace(tzinfo=timezone.utc)
    if maintenant - t > VALABLE:
        return None
    par = str(annonce.get("par") or "").strip()
    return {"id": str(num), "texte": texte[:400] + (f"\n— {par}" if par else "")}


def noter(s, num, etat, ok=0, rates=0):
    r = s.patch(
        CONFIG + "push",
        json={"fields": {
            "id": {"stringValue": num},
            "etat": {"stringValue": etat},
            "ok": {"integerValue": str(ok)},
            "rates": {"integerValue": str(rates)},
            "t": {"timestampValue": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
        }},
        timeout=30,
    )
    r.raise_for_status()


def main(args):
    d = demande(lire("annonce"), lire("push"), datetime.now(timezone.utc))
    print("Une annonce est à envoyer" if d else "Aucune annonce à envoyer")
    if "--voir" in args:
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
                f.write(f"attente={'oui' if d else 'non'}\n")
        return
    if not d:
        return
    import notifier

    s, _ = notifier.session()
    # Notée avant l'envoi : en cas de panne au milieu, personne ne la reçoit deux fois.
    noter(s, d["id"], "cours")
    try:
        ok, rates = notifier.envoyer("📢 ASLM Volley", d["texte"], "#agenda", "annonce-" + d["id"])
    except Exception:
        noter(s, d["id"], "echec")
        raise
    noter(s, d["id"], "ok" if ok else "echec" if rates else "vide", ok, rates)


if __name__ == "__main__":
    main(sys.argv[1:])

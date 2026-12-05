#!/usr/bin/env python3
"""Envoie les rappels de la veille (matchs et entraînements de demain) aux téléphones abonnés.

Lancé chaque soir par GitHub Actions (.github/workflows/rappels.yml).
Besoin : le secret GitHub FIREBASE_SA = contenu du fichier JSON du compte de service Firebase.
Test sans rien envoyer :  python scripts/rappels.py --essai [--date 2026-12-07]
"""
import json
import os
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

RACINE = Path(__file__).resolve().parent.parent
PROJET = "aslm-volley"
APPLI = "https://aslmvolleyball06.github.io/#agenda"
FS = f"https://firestore.googleapis.com/v1/projects/{PROJET}/databases/(default)/documents"


# ---------- Événements (même logique que app.js) ----------
def evenements(data, creneaux, extra):
    ev = []
    home_thu = set()
    for p in data.get("poules", {}).values():
        for m in p.get("matchs", []):
            a, b = m.get("a", ""), m.get("b", "")
            derby = a.startswith("ASLM") and b.startswith("ASLM")
            if derby:
                ev.append({"id": "mD" + m["d"], "d": m["d"], "equipes": [int(a[-1]), int(b[-1])],
                           "txt": f"🏐 Match {a} – {b} à {m.get('h', '')}".rstrip(" à")})
            for side in (a, b):
                if not side.startswith("ASLM ") or derby:
                    continue
                autre = b if side == a else a
                if autre == "xxxxx" or m.get("r"):
                    continue
                e = int(side[-1])
                lieu = f" ({m['l']})" if m.get("l") else ""
                ev.append({"id": f"m{e}-{m['j']}", "d": m["d"], "equipes": [e],
                           "txt": f"🏐 Match {a} – {b} à {m.get('h', '')}{lieu}"})
            if a.startswith("ASLM") and datetime.strptime(m["d"], "%Y-%m-%d").weekday() == 3 and "xxxxx" not in (a, b):
                home_thu.add(m["d"])
    tr = []
    for c in creneaux.get("rotation", []):
        if c.get("libre"):
            continue
        tr.append({"d": c["date"], "g": c.get("gymnase", ""), "q": c.get("equipes", []), "tag": "",
                   "txt": f"{c['tag']} : {c.get('note', '')} ({c.get('gymnase', '')})" if c.get("tag") else ""})
    j = creneaux.get("jeudis", {})
    if j.get("du") and j.get("au"):
        d = datetime.strptime(j["du"], "%Y-%m-%d").date()
        fin = datetime.strptime(j["au"], "%Y-%m-%d").date()
        sauf = set(j.get("sauf", []))
        while d <= fin:
            s = d.isoformat()
            if d.weekday() == 3 and s not in sauf:
                if j.get("capron"):
                    tr.append({"d": s, "g": "Capron", "q": [], "tag": "avec l’équipe Loisir"})
                if j.get("broussailles") and s not in home_thu:
                    tr.append({"d": s, "g": "Broussailles", "q": [1, 2, 3], "tag": "créneau au choix"})
            d += timedelta(days=7)
    for a in extra.get("ajouts", []):
        if a and a.get("date") and a.get("gymnase"):
            tr.append({"d": a["date"], "g": a["gymnase"], "q": a.get("equipes", []), "tag": a.get("heure", "")})
    suppr = set(extra.get("suppr", []))
    for t in tr:
        i = f"t{t['d']}-{t['g']}"
        if i in suppr:
            continue
        txt = t.get("txt") or (f"💪 Entraînement {t['g']}" + (f" ({t['tag']})" if t["tag"] else ""))
        ev.append({"id": i, "d": t["d"], "equipes": t["q"], "txt": txt})
    return ev


# ---------- Firestore REST ----------
def valeur(v):
    if "stringValue" in v:
        return v["stringValue"]
    if "integerValue" in v:
        return int(v["integerValue"])
    if "booleanValue" in v:
        return v["booleanValue"]
    if "mapValue" in v:
        return {k: valeur(x) for k, x in v["mapValue"].get("fields", {}).items()}
    if "arrayValue" in v:
        return [valeur(x) for x in v["arrayValue"].get("values", [])]
    return None


def lire_collection(s, nom):
    out, tok = {}, None
    while True:
        r = s.get(f"{FS}/{nom}", params={"pageSize": 300, **({"pageToken": tok} if tok else {})}, timeout=30)
        r.raise_for_status()
        j = r.json()
        for d in j.get("documents", []):
            out[d["name"].rsplit("/", 1)[1]] = {k: valeur(v) for k, v in d.get("fields", {}).items()}
        tok = j.get("nextPageToken")
        if not tok:
            return out


def main(args):
    essai = "--essai" in args
    jour = date.today()
    if "--date" in args:
        jour = datetime.strptime(args[args.index("--date") + 1], "%Y-%m-%d").date() - timedelta(days=1)
    else:
        jour = datetime.now(ZoneInfo("Europe/Paris")).date()
    demain = (jour + timedelta(days=1)).isoformat()

    data = json.loads((RACINE / "data.json").read_text())
    creneaux = json.loads((RACINE / "creneaux.json").read_text())

    sa = os.environ.get("FIREBASE_SA", "").strip()
    if not sa and not essai:
        print("Secret FIREBASE_SA absent : pas de rappels envoyés.")
        return
    session = None
    extra, tokens, pres = {}, {}, {}
    if sa:
        from google.oauth2 import service_account
        from google.auth.transport.requests import AuthorizedSession
        cred = service_account.Credentials.from_service_account_info(
            json.loads(sa), scopes=["https://www.googleapis.com/auth/datastore", "https://www.googleapis.com/auth/firebase.messaging"])
        session = AuthorizedSession(cred)
        cfg = lire_collection(session, "config")
        extra = cfg.get("creneaux", {})
        tokens = lire_collection(session, "tokens")
        pres = lire_collection(session, "pres")

    evs = [e for e in evenements(data, creneaux, extra) if e["d"] == demain]
    print(f"Demain {demain} : {len(evs)} rendez-vous")
    for e in evs:
        print("  -", e["id"], e["txt"], e["equipes"])
    if not evs:
        return

    envoyes = 0
    for uid, t in tokens.items():
        tok, eq = t.get("tok"), int(t.get("e") or 0)
        mes = [e for e in evs if not eq or not e["equipes"] or eq in e["equipes"]]
        if not tok or not mes:
            continue
        rep = (pres.get(uid) or {}).get("r") or {}
        sans = [e for e in mes if e["id"] not in rep]
        corps = "\n".join(e["txt"] for e in mes)
        if sans:
            corps += "\n👉 Dis si tu viens dans l’appli."
        msg = {"message": {"token": tok,
                           "notification": {"title": "Demain à l’ASLM 🏐", "body": corps},
                           "webpush": {"fcm_options": {"link": APPLI}, "notification": {"icon": "https://aslmvolleyball06.github.io/icons/icon-192.png"}}}}
        if essai or not session:
            print("[essai]", uid, corps.replace("\n", " | "))
            continue
        r = session.post(f"https://fcm.googleapis.com/v1/projects/{PROJET}/messages:send", json=msg, timeout=30)
        if r.status_code == 200:
            envoyes += 1
        elif r.status_code in (400, 404) and ("UNREGISTERED" in r.text or "INVALID_ARGUMENT" in r.text):
            session.delete(f"{FS}/tokens/{uid}", timeout=30)  # téléphone désabonné
        else:
            print("Échec", uid, r.status_code, r.text[:200])
    print(f"{envoyes} rappel(s) envoyé(s)")


if __name__ == "__main__":
    main(sys.argv[1:])

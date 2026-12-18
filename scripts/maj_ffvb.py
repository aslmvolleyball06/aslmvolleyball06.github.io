#!/usr/bin/env python3
"""Met à jour data.json à partir des calendriers officiels FFVB (comité 06).

Utilisation :
    python scripts/maj_ffvb.py APA          # poule d'ASLM 1
    python scripts/maj_ffvb.py HPB          # poule d'ASLM 2 et ASLM 3
    python scripts/maj_ffvb.py APA HPB      # les deux
    python scripts/maj_ffvb.py HPB --html tests/HPB.html   # test sur une page enregistrée

Seule la bibliothèque standard de Python est utilisée.
"""
import html
import json
import re
import sys
import urllib.request
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

SAISON = "2026/2027"
URL = "https://www.ffvbbeach.org/ffvbapp/resu/vbspo_calendrier.php?saison={s}&codent=PTCA06&poule={p}"
POULES = {
    "APA": "Élite / Accession — poule A",
    "HPB": "Honneur — poule B",
}
# Noms affichés dans l'appli (les autres sont gardés tels quels)
NOMS = {
    "MANDELIEU LA NAPOULE V.B.": "Mandelieu-La Napoule VB",
    "AS CANNES VOLLEY-BALL": "AS Cannes VB",
    "BIOT VOLLEY-BALL": "Biot VB",
    "ETOILE SPORTIVE DE VILLENEUVE": "ES Villeneuve",
    "US CAGNES 1": "US Cagnes 1",
}
DATA = Path(__file__).resolve().parent.parent / "data.json"


def nom(n):
    return NOMS.get(n, n)


def lieu(t):
    """GYMNASE EGANAUDE -> Gymnase Eganaude (les petits mots restent en minuscule)."""
    petits = {"de", "des", "du", "la", "le", "les", "d", "l", "et"}
    mots = re.split(r"(\s+|-|')", t.lower())
    out = []
    for i, m in enumerate(mots):
        if m.strip() and m not in "-'" and (i == 0 or m not in petits):
            m = m[0].upper() + m[1:]
        out.append(m)
    return "".join(out)


def telecharger(poule):
    req = urllib.request.Request(URL.format(s=SAISON, p=poule), headers={"User-Agent": "Mozilla/5.0 (planning ASLM)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("cp1252", errors="replace")


def texte(cell):
    cell = re.sub(r"<[^>]+>", " ", cell)
    return re.sub(r"\s+", " ", html.unescape(cell)).strip()


def lignes(page):
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", page, flags=re.I | re.S):
        yield [texte(td) for td in re.findall(r"<td[^>]*>(.*?)</td>", tr, flags=re.I | re.S)]


def date_iso(d):
    j, m, a = d.split("/")
    return f"20{a}-{m}-{j}"


def analyser(page):
    classement, matchs, journee = [], [], 0
    for c in lignes(page):
        if not c:
            continue
        if len(c) >= 15 and re.fullmatch(r"\d+\.?", c[0]) and c[1] and re.fullmatch(r"-?\d+", c[2] or "x"):
            # rang, équipe, points, joués, gagnés, perdus, forfaits, 3-0..0-3, sets pour, sets contre
            n = lambda v: int(v) if re.fullmatch(r"-?\d+", v or "") else 0
            classement.append([nom(c[1]), n(c[2]), n(c[3]), n(c[4]), n(c[5]), f"{n(c[13])}-{n(c[14])}"])
            continue
        m = re.fullmatch(r"Journ[ée]e\s+(\d+)", c[0])
        if m:
            journee = int(m.group(1))
            continue
        if not re.fullmatch(r"[A-Z]{3}[A-Z]\d{3}", c[0]) or len(c) < 6:
            continue
        code, d, h, a, b = c[0], c[1], c[2], c[3], c[5]
        if not re.fullmatch(r"\d\d/\d\d/\d\d", d):  # date pas encore fixée : on attend qu'elle le soit
            continue
        reste = [v for v in c[6:] if v]
        mt = {"code": code, "j": journee, "d": date_iso(d), "h": h, "a": nom(a), "b": nom(b)}
        if len(reste) >= 2 and re.fullmatch(r"\d|[FP]", reste[0]) and re.fullmatch(r"\d|[FP]", reste[1]):
            x, y = reste[0], reste[1]
            sets = next((v for v in reste[2:] if ":" in v), "")
            if y in "FP":  # forfait ou pénalité : victoire 3-0 de l'équipe qui a le 3
                mt["r"] = "3-0"
                mt["s"] = ("Forfait (F) : " if y == "F" else "Pénalité (P) : ") + sets
            elif x in "FP":
                mt["r"] = "0-3"
                mt["s"] = ("Forfait (F) : " if x == "F" else "Pénalité (P) : ") + sets
            else:
                mt["r"] = f"{x}-{y}"
                mt["s"] = sets
        elif reste and not re.search(r"\d", reste[0]):
            mt["l"] = lieu(reste[0])
        matchs.append(mt)
    return classement, matchs


def main(args):
    html_test = None
    if "--html" in args:
        i = args.index("--html")
        html_test = Path(args[i + 1]).read_text()
        args = args[:i] + args[i + 2 :]
    poules = [p for p in args if p in POULES] or list(POULES)
    data = json.loads(DATA.read_text()) if DATA.exists() else {}
    data.setdefault("poules", {})
    avant = json.dumps(data["poules"], sort_keys=True, ensure_ascii=False)
    for p in poules:
        page = html_test if html_test is not None else telecharger(p)
        classement, matchs = analyser(page)
        if not matchs or not classement:
            print(f"{p} : page FFVB illisible, rien n'est modifié", file=sys.stderr)
            sys.exit(1)
        data["poules"][p] = {
            "nom": POULES[p],
            "url": URL.format(s=SAISON, p=p),
            "classement": classement,
            "matchs": [m for m in matchs if m["a"].startswith("ASLM") or m["b"].startswith("ASLM")],
        }
        print(f"{p} : {len(data['poules'][p]['matchs'])} matchs ASLM, {len(classement)} équipes")
    change = json.dumps(data["poules"], sort_keys=True, ensure_ascii=False) != avant
    data["verifie"] = datetime.now(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%dT%H:%M")
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print("Changements trouvés" if change else "Aucun changement")


if __name__ == "__main__":
    main(sys.argv[1:])

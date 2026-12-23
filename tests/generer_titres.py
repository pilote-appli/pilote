"""
Fabrique src/titres_listes.py : les titres négociés en euros sur Euronext et
sur Xetra, avec leur ticker Yahoo vérifié. Complète le catalogue écrit à la
main (src/titres_connus.py) pour l'import des relevés (4.4.37) et la
recherche par nom (Simulateurs, « Ajouter une position », 4.4.94).

Sources, données publiques, téléchargées par le script :
  * Euronext, liste des actions (live.euronext.com, Produits, Actions,
    « Télécharger », CSV) : actions de Paris, Amsterdam, Bruxelles,
    Lisbonne, Milan et Dublin, sur leur place d'origine ;
  * Euronext, liste des ETF (Produits, ETF) : ceux cotés à Paris ;
  * Xetra, « All tradable instruments » (cashmarket.deutsche-boerse.com,
    t7-xetr-allTradableInstruments.csv) : actions allemandes, américaines
    et du monde entier, ETF, ETC et ETN, cotés en euros à Francfort (la
    cotation que suivent les CTO, Trade Republic en tête).

Chaque ticker est vérifié chez Yahoo, par lots : un cours en euros, échangé
dans les 60 derniers jours ; sinon (Euronext), la recherche de l'ISIN donne le
bon ticker sur la même place, ou le titre n'est pas gardé. Yahoo donne aussi le
nom complet (les bourses l'abrègent : « AMUETFNSDQXPAR ») et de quoi classer
les résultats d'une recherche (`poids`). Demande internet, quelques minutes :

    python tests/generer_titres.py [dossier où garder les listes téléchargées]
"""
import concurrent.futures
import csv
import datetime
import json
import math
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ICI, "..", "src"))
import server            # noqa: E402

# Place d'Euronext -> suffixe Yahoo (la première place citée quand le titre
# est coté sur plusieurs : « Euronext Paris, Brussels » -> Paris)
PLACES = {"Paris": ".PA", "Amsterdam": ".AS", "Brussels": ".BR", "Lisbon": ".LS",
          "Milan": ".MI", "Dublin": ".IR"}
# Marchés de cotation des sociétés (pas les titres étrangers recotés :
# Global Equity Market, EuroTLX, Trading After Hours, Expert Market)
MARCHES = ("Euronext ", "Euronext Growth ", "Euronext Access ")
EURONEXT = "https://live.euronext.com/en/pd_es/data/{}/download?mics={}"
XETRA_PAGE = "https://www.cashmarket.deutsche-boerse.com/cash-en/trading/Tradable-Instruments-Xetra/"
GENRES_XETRA = {"CS": "action", "ETF": "etf", "ETC": "etc", "ETN": "etn"}


def _telecharger(url, chemin):
    req = urllib.request.Request(url, headers={"User-Agent": server.USER_AGENT})
    with urllib.request.urlopen(req, timeout=60, context=server._SSL_CTX) as r:
        corps = r.read()
    with open(chemin, "wb") as f:
        f.write(corps)
    return chemin


def telecharger_listes(dossier):
    """(actions Euronext, ETF Euronext, Xetra). L'adresse du fichier de Xetra
    porte un code qui change : on la lit sur sa page."""
    chemin = lambda n: os.path.join(dossier, n)
    page = _telecharger(XETRA_PAGE, chemin("xetra.html"))
    with open(page, encoding="utf-8", errors="replace") as f:
        lien = re.search(r'[^"\s]*allTradableInstruments\.csv', f.read())
    if not lien:
        raise SystemExit("Xetra : lien du fichier introuvable sur " + XETRA_PAGE)
    return (_telecharger(EURONEXT.format("stocks", "dm_all_stock"), chemin("actions.csv")),
            _telecharger(EURONEXT.format("track", "XPAR"), chemin("etf.csv")),
            _telecharger(urllib.parse.urljoin(XETRA_PAGE, lien.group(0)), chemin("xetra.csv")))


def lire_euronext_etf(chemin):
    """Les ETF cotés à Paris, ticker de Paris même s'ils sont aussi à Amsterdam."""
    titres = {}
    with open(chemin, encoding="utf-8-sig") as f:
        for r in csv.reader(f, delimiter=";"):
            if len(r) >= 5 and r[4] == "EUR" and "Paris" in r[3] and r[2].strip() not in ("", "-"):
                titres.setdefault(r[1].strip(), (r[1].strip(), r[2].strip() + ".PA", r[0].strip(), "etf"))
    return list(titres.values())


def lire_euronext(chemin):
    titres = {}
    with open(chemin, encoding="utf-8-sig") as f:
        for r in csv.reader(f, delimiter=";"):
            if len(r) < 5 or r[4] != "EUR" or not r[2] or r[2] == "-":
                continue
            nom, isin, sym, marche = r[0].strip(), r[1].strip(), r[2].strip(), r[3].strip()
            premier = marche.split(",")[0].strip()
            for m in MARCHES:
                if premier.startswith(m) and premier[len(m):] in PLACES:
                    titres.setdefault(isin, (isin, sym + PLACES[premier[len(m):]], nom, "action"))
    return list(titres.values())


def lire_xetra(chemin):
    with open(chemin, encoding="utf-8", errors="replace") as f:
        lignes = list(csv.reader(f, delimiter=";"))
    i = next(k for k, l in enumerate(lignes) if "ISIN" in l and "Mnemonic" in l)
    h = lignes[i]
    c = {n: h.index(n) for n in ("Instrument", "ISIN", "Mnemonic", "Instrument Type", "Currency",
                                  "Instrument Status")}
    titres = {}
    for r in lignes[i + 1:]:
        if len(r) <= max(c.values()) or r[c["Currency"]] != "EUR" or r[c["Instrument Status"]] != "Active":
            continue
        genre = GENRES_XETRA.get(r[c["Instrument Type"]])
        if genre and r[c["Mnemonic"]].strip():
            isin = r[c["ISIN"]].strip()
            # « MICROSOFT    DL-,00000625 » : le nominal suit le nom, après des espaces
            nom = r[c["Instrument"]].split("   ")[0].strip()
            titres.setdefault(isin, (isin, r[c["Mnemonic"]].strip() + ".DE", nom, genre))
    return list(titres.values())


def _meta(sym):
    url = ("https://query2.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym)
           + "?interval=1d&range=3mo")
    req = urllib.request.Request(url, headers={"User-Agent": server.USER_AGENT, "Accept": "application/json"})
    for essai in range(4):
        try:
            with urllib.request.urlopen(req, timeout=10, context=server._SSL_CTX) as r:
                res = json.loads(r.read().decode())["chart"]["result"]
            return res[0]["meta"] if res else {}
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return {}
            time.sleep(3 + essai * 5)
        except Exception:
            time.sleep(3 + essai * 5)
    return None   # Yahoo injoignable : ni gardé ni écarté sans le dire


def _vivant(m):
    t = m.get("regularMarketTime") or 0
    return bool(m.get("regularMarketPrice") and m.get("currency") == "EUR"
                and time.time() - t < 60 * 86400)


def _lot(symboles):
    """{ticker: fiche} d'un lot de tickers, en une seule requête à Yahoo. Un
    ticker absent de la réponse est inconnu ; None si Yahoo ne répond pas."""
    for essai in range(4):
        opener, crumb = server._ensure_yahoo_session()
        if opener:
            url = ("https://query1.finance.yahoo.com/v7/finance/quote?symbols="
                   + urllib.parse.quote(",".join(symboles)) + "&crumb=" + urllib.parse.quote(crumb))
            try:
                with opener.open(url, timeout=20) as r:
                    return {q["symbol"]: q for q in json.loads(r.read().decode())["quoteResponse"]["result"]}
            except Exception:
                pass
        time.sleep(3 + essai * 5)
    return None


def nom_complet(q):
    """« BNP PARIBAS Easy ICAV - BNP Paribas Easy … UCITS ETF » -> le nom du fonds
    seul, sans celui de la société qui le porte."""
    n = " ".join((q.get("longName") or q.get("shortName") or "").replace("\x80", "€").split())
    if " - " in n:
        fin = n.split(" - ", 1)[1]
        if re.search(r"(?i)etf|etc\b", fin) and len(fin.split()) >= 4:
            n = fin
    return n


def poids(q, genre):
    """Pour ranger les résultats d'une recherche : la capitalisation d'une
    action, les échanges du jour d'un ETF (Yahoo n'a pas l'encours de tous),
    en dizaines de log10, ramenés à la même échelle (0 à 99)."""
    v = q.get("marketCap") if genre == "action" else \
        (q.get("averageDailyVolume3Month") or 0) * (q.get("regularMarketPrice") or 0)
    return max(0, min(99, round(10 * (math.log10(v) - (4 if genre == "action" else 0))))) if v and v > 1 else 0


def verifier(t):
    isin, sym = t[0], t[1]
    m = _meta(sym)
    if m is None:
        return t, None, "Yahoo injoignable"
    if m and _vivant(m):
        return t, sym, ""
    # Autre ticker chez Yahoo sur la même place : celui que rend son ISIN
    suf = "." + sym.rsplit(".", 1)[1]
    try:
        quotes = server._yahoo_search_brut(isin)
    except Exception:
        quotes = []
    for q in quotes:
        s = q.get("symbol") or ""
        if s.endswith(suf) and s != sym:
            m2 = _meta(s)
            if m2 and _vivant(m2):
                return t, s, ""
    return t, None, "pas de cours en euros récent chez Yahoo"


def main():
    dossier = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix="titres-")
    actions, etf, xetra = telecharger_listes(dossier)
    listes = lire_euronext(actions), lire_euronext_etf(etf), lire_xetra(xetra)
    print("%d actions Euronext, %d ETF de Paris, %d titres Xetra" % tuple(map(len, listes)), flush=True)
    titres = [t for l in listes for t in l]

    # Par lots, puis un par un ceux que le lot n'a pas trouvés vivants
    fiches, symboles = {}, sorted({t[1] for t in titres})
    lots = [symboles[i:i + 150] for i in range(0, len(symboles), 150)]
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for r in ex.map(_lot, lots):
            if r is None:
                print("Yahoo injoignable : relance plus tard, rien n'est écrit")
                return 1
            fiches.update(r)
    res = [(t, t[1], "") for t in titres if _vivant(fiches.get(t[1]) or {})]
    vus = {t[1] for t, _, _ in res}
    reste = [t for t in titres if t[1] not in vus]
    print(len(res), "vérifiés par lots,", len(reste), "à regarder un par un", flush=True)
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        res += list(ex.map(verifier, reste))
    injoignables = [t for t, s, why in res if why == "Yahoo injoignable"]
    if injoignables:
        print(len(injoignables), "titres sans réponse de Yahoo : relance plus tard, rien n'est écrit")
        return 1
    autres = sorted({s for t, s, _ in res if s and s not in fiches})
    for i in range(0, len(autres), 150):
        fiches.update(_lot(autres[i:i + 150]) or {})

    gardes = sorted(((t[0], s, t[2], t[3], nom_complet(fiches.get(s) or {}) or t[2], poids(fiches.get(s) or {}, t[3]))
                     for t, s, _ in res if s), key=lambda x: (x[2].lower(), x[1]))
    corriges = sum(1 for t, s, _ in res if s and s != t[1])
    par_genre = {}
    for g in gardes:
        par_genre[g[3]] = par_genre.get(g[3], 0) + 1
    jour = datetime.date.today().strftime("%d/%m/%Y")
    lignes = ['"""',
              "titres_listes.py — FICHIER FABRIQUÉ par tests/generer_titres.py, ne pas le",
              "modifier à la main (le relancer). Titres négociés en euros : actions",
              "d'Euronext sur leur place, ETF de Paris, et titres de Xetra (actions, ETF,",
              "ETC, ETN), listes officielles du " + jour + ", ticker Yahoo vérifié ce jour-là.",
              "Lu par titres_connus.py ; voir docs/import-releves.md.",
              '"""',
              "",
              "# (ISIN, ticker Yahoo, nom chez la bourse, genre : action, etf, etc, etn,",
              "#  nom complet chez Yahoo, poids pour ranger une recherche : 0 à 99)",
              "TITRES = ["]
    lignes += [f"    ({', '.join(map(repr, g))})," for g in gardes]
    lignes += ["]", ""]
    with open(os.path.join(ICI, "..", "src", "titres_listes.py"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lignes))
    print(f"{len(gardes)} gardés {par_genre} (dont {corriges} sous un autre ticker que celui de la "
          f"bourse), {len(res) - len(gardes)} écartés : pas de cours en euros récent chez Yahoo")
    return 0


if __name__ == "__main__":
    sys.exit(main())

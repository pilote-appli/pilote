"""Serveur local (src/server.py) : le changement de code PIN est freiné comme
la vérification (revue de sécurité du 09/11/2026). Un vrai serveur sur un
port libre, des données dans un dossier temporaire."""
import http.client
import json
import shutil
import sys
import tempfile
import threading
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "src"))

import storage  # noqa: E402
import server  # noqa: E402

_TMP = Path(tempfile.mkdtemp(prefix="pilote_serveur_"))


class PinFreine(unittest.TestCase):
    def setUp(self):
        self._get_app_dir = storage.get_app_dir
        storage.get_app_dir = lambda: _TMP           # jamais les vraies données
        self.addCleanup(setattr, storage, "get_app_dir", self._get_app_dir)
        shutil.rmtree(_TMP, ignore_errors=True)
        _TMP.mkdir(parents=True)
        storage.save_users_state({"active": "brice", "users": [
            {"slug": "brice", "label": "Brice", "emoji": "", "color": ""}]})
        server.pin_set("1234", "brice")
        self._delai = server.PIN_DELAY_SEC
        server.PIN_DELAY_SEC = 0
        self.addCleanup(setattr, server, "PIN_DELAY_SEC", self._delai)
        server._pin_fails.clear()
        self.httpd = server.http.server.ThreadingHTTPServer(("127.0.0.1", 0), server._Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)

    def _get(self, chemin, jeton=True):
        c = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=10)
        h = {"Host": "127.0.0.1"}
        if jeton:
            h[server.TOKEN_HEADER] = server._SESSION_TOKEN
        c.request("GET", chemin, headers=h)
        r = c.getresponse()
        corps = json.loads(r.read() or b"{}")
        c.close()
        return r.status, corps

    def test_ancien_code_freine_puis_bloque(self):
        for i in range(server.PIN_MAX_TRIES):
            st, _ = self._get("/pin/set?pin=0000&old=%04d" % i)
            self.assertEqual(st, 403)
        st, d = self._get("/pin/set?pin=0000&old=1234")      # même le bon : bloqué
        self.assertEqual(st, 429)
        self.assertTrue(server.pin_check("1234", "brice"))  # code inchangé

    def test_bon_ancien_code_change(self):
        st, d = self._get("/pin/set?pin=5678&old=1234")
        self.assertEqual(st, 200, d)
        self.assertTrue(server.pin_check("5678", "brice"))

    def test_sans_jeton_refuse(self):
        st, _ = self._get("/pin/set?pin=0000&old=1234", jeton=False)
        self.assertNotEqual(st, 200)
        self.assertTrue(server.pin_check("1234", "brice"))

    def test_page_servie_sans_le_jeton(self):
        """docs/securite.md, « c » : un programme qui lit `/` n'y trouve plus
        le jeton (la page le demande au pont, Api.jeton)."""
        page_ui = Path(__file__).resolve().parent.parent / "src" / "ui" / "index.html"
        self.addCleanup(setattr, server, "_html_file_path", server._html_file_path)
        server._html_file_path = str(page_ui)
        c = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=10)
        c.request("GET", "/", headers={"Host": "127.0.0.1"})
        r = c.getresponse()
        page = r.read().decode("utf-8", "replace")
        c.close()
        self.assertEqual(r.status, 200)
        self.assertIn("api.jeton", page)
        self.assertNotIn(server._SESSION_TOKEN, page)


class Simulateurs(unittest.TestCase):
    """/titres (recherche par nom) et /history avec les dividendes. Sans internet :
    Yahoo est remplacé par une réponse écrite ici."""
    _get = PinFreine._get

    def setUp(self):
        self.httpd = server.http.server.ThreadingHTTPServer(("127.0.0.1", 0), server._Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)
        self.addCleanup(server._history_cache.clear)
        server._history_cache.clear()

    def test_recherche_dans_le_catalogue(self):
        st, d = self._get("/titres?q=airbus")
        self.assertEqual(st, 200)
        self.assertEqual(d["results"][0]["symbol"], "AIR.PA")
        self.assertEqual(self._get("/titres?q=a")[1]["results"], [])
        self.assertNotEqual(self._get("/titres?q=airbus", jeton=False)[0], 200)

    def test_noms_de_tickers(self):
        _, d = self._get("/titres?noms=EPA:CW8,RIEN.PA")
        self.assertEqual(d["noms"], {"EPA:CW8": "Amundi MSCI World Swap UCITS ETF EUR Acc", "RIEN.PA": ""})

    def test_yahoo_complete_sans_doublon(self):
        self.addCleanup(setattr, server, "_yahoo_search_brut", server._yahoo_search_brut)
        server._yahoo_search_brut = lambda q: [
            {"symbol": "ZZZ.PA", "quoteType": "EQUITY", "longname": "Zzzz Fictif SA"},
            {"symbol": "ZZZ.VI", "quoteType": "EQUITY", "longname": "Zzzz Fictif"},      # la même société
            {"symbol": "ZZZ.L", "quoteType": "EQUITY", "longname": "Zzzz en livres"},     # pas en euros
            {"symbol": "ZZ=F", "quoteType": "FUTURE", "longname": "Zzzz à terme"}]
        self.assertEqual([r["symbol"] for r in server.chercher_titres("zzzz fictif", True)], ["ZZZ.PA"])
        server._yahoo_search_brut = lambda q: [
            {"symbol": "NVDA", "quoteType": "EQUITY", "longname": "NVIDIA Corporation"}]
        self.assertEqual(server.chercher_titres("NVDA", True)[0]["symbol"], "NVD.DE")

    def test_dividendes_gardes_a_part(self):
        vu = []

        def yahoo(ytk, range_param="max", interval="1d", since=None, ajuste=False):
            vu.append(ajuste)
            return {"dates": ["2026-01-02", "2026-01-05"], "closes": [9.0, 11.0] if ajuste else [10.0, 11.0]}
        self.addCleanup(setattr, server, "fetch_yahoo_history", server.fetch_yahoo_history)
        server.fetch_yahoo_history = yahoo
        for _ in range(2):         # la seconde fois : du cache, chacun le sien
            self.assertEqual(self._get("/history?tickers=CAC.PA&range=5y")[1]["history"]["CAC.PA"]["closes"][0], 10.0)
            self.assertEqual(self._get("/history?tickers=CAC.PA&range=5y&dividendes=1")[1]
                             ["history"]["CAC.PA"]["closes"][0], 9.0)
        self.assertEqual(vu, [False, True])
        # Ceux du comparateur ne partent pas dans pea_data.json (_cache)
        self.assertEqual(list(server.dump_cache()["history"]), ["CAC.PA::5y"])


def tearDownModule():
    shutil.rmtree(_TMP, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()

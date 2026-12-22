"""Interface découpée (docs/interface.md) : chaque fichier que charge index.html
existe, est servi par le serveur local sans jeton et sans cache, et part dans
l'app compilée. Un fichier oublié ne se verrait qu'une fois l'exe installé."""
import http.client
import re
import sys
import threading
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "src"))

import server  # noqa: E402

UI = RACINE / "src" / "ui"
PAGE = (UI / "index.html").read_text(encoding="utf-8-sig")
CHARGES = [a or b for a, b in re.findall(
    r'<script src="/([^"?]+)[^"]*"></script>|<link [^>]*href="/([^"?]+)[^"]*"', PAGE)]


class Interface(unittest.TestCase):
    def setUp(self):
        self.addCleanup(setattr, server, "_html_file_path", server._html_file_path)
        server._html_file_path = str(UI / "index.html")
        self.httpd = server._Serveur(("127.0.0.1", 0), server._Handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)

    def _get(self, chemin):
        c = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=10)
        c.request("GET", chemin, headers={"Host": "127.0.0.1"})
        r = c.getresponse()
        corps = r.read()
        c.close()
        return r, corps

    def test_chaque_fichier_de_la_page_est_servi(self):
        self.assertIn("css/pilote.css", CHARGES)
        for f in CHARGES:
            with self.subTest(f):
                r, corps = self._get("/" + f)
                self.assertEqual(r.status, 200)
                self.assertEqual(corps, (UI / f).read_bytes())
                attendu = "text/css" if f.endswith(".css") else "application/javascript"
                self.assertTrue(r.getheader("Content-Type").startswith(attendu + "; charset=utf-8"))
                if not f.startswith("vendor/"):
                    self.assertEqual(r.getheader("Cache-Control"), "no-store")

    def test_connexion_gardee_ouverte(self):
        """Tous les fichiers passent par une seule connexion (sans quoi la page
        s'ouvre bien plus lentement) ; les autres réponses la ferment."""
        c = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=10)
        self.addCleanup(c.close)
        c.connect()
        prise = c.sock
        for f in CHARGES + ["ping"]:
            c.request("GET", "/" + f, headers={"Host": "127.0.0.1"})
            r = c.getresponse()
            r.read()
            self.assertEqual(r.status, 200)
            self.assertEqual(r.version, 10 if f == "ping" else 11, f)
            self.assertIs(c.sock, None if f == "ping" else prise, f)

    def test_aucun_fichier_oublie(self):
        """Un fichier posé dans css/ ou js/ mais que la page ne charge pas."""
        poses = {p.relative_to(UI).as_posix() for d in ("css", "js") for p in (UI / d).glob("*")}
        self.assertEqual(poses, {f for f in CHARGES if not f.startswith("vendor/")})

    def test_scripts(self):
        """Mode strict partout, démarrage en dernier, et aucun nom défini deux
        fois au premier niveau : un « let » en double empêche tout le second
        fichier de se charger, une fonction en double remplace la première."""
        scripts = [f for f in CHARGES if f.startswith("js/")]
        self.assertEqual(scripts[-1], "js/demarrage.js")
        ou = {}
        for f in scripts:
            texte = (UI / f).read_text(encoding="utf-8")
            self.assertRegex(texte, r'\A/\*[^\n]*\*/\n"use strict";\n', f)
            for nom in re.findall(r"^(?:async function|function\*?|let|const|var|class) +([\w$]+)", texte, re.M):
                ou.setdefault(nom, []).append(f)
        self.assertGreater(len(ou), 1000)
        self.assertEqual({n: f for n, f in ou.items() if len(f) > 1}, {})

    def test_hors_de_ses_dossiers_rien_n_est_servi(self):
        for chemin in ("/css/../index.html", "/css/..%2findex.html", "/css/../../server.py",
                       "/css/", "/css/pilote.txt", "/ui/index.html"):
            with self.subTest(chemin):
                self.assertNotEqual(self._get(chemin)[0].status, 200)

    def test_dossiers_dans_les_apps_compilees(self):
        dossiers = {f.split("/", 1)[0] for f in CHARGES}
        self.assertEqual({d.strip("/") for d in server._UI_DIRS}, dossiers)
        for spec in ("pilote.spec", "pilote-mac.spec"):
            texte = (RACINE / "build" / spec).read_text(encoding="utf-8")
            for d in dossiers:
                self.assertRegex(texte, r'\(str\(SRC / "ui" / "%s"\), +"ui/%s"\)' % (d, d), spec)


if __name__ == "__main__":
    unittest.main()

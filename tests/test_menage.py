"""PDF du bilan (plateforme.html_vers_pdf) et menage du dossier temporaire au
demarrage (app._menage_webview_temp). Dossiers fictifs, aucun navigateur lance."""
import importlib.util
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src"))
import plateforme  # noqa: E402


class Menage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="pilote_tests_menage_")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        p = mock.patch.object(tempfile, "tempdir", self.tmp)
        p.start()
        self.addCleanup(p.stop)

    def test_pdf_ecrit_meme_si_le_navigateur_garde_un_fichier(self):
        ouverts = []

        def navigateur(cmd, **_):
            options = dict(c.split("=", 1) for c in cmd if c.startswith("--") and "=" in c)
            os.makedirs(options["--user-data-dir"])
            ouverts.append(open(os.path.join(options["--user-data-dir"], "verrou"), "w"))
            with open(options["--print-to-pdf"], "wb") as f:
                f.write(b"%PDF-" + b"x" * 2000)

        pdf = os.path.join(self.tmp, "bilan.pdf")
        with mock.patch.object(plateforme, "_chromium", return_value="navigateur"), \
                mock.patch.object(plateforme.subprocess, "run", navigateur):
            rendu = plateforme.html_vers_pdf("<body></body>", pdf)
        ouverts[0].close()
        self.assertTrue(rendu)
        self.assertTrue(os.path.isfile(pdf))

    @unittest.skipUnless(importlib.util.find_spec("webview"), "pywebview absent (Python 3.8 nu de build-windows.yml)")
    def test_menage_au_demarrage(self):
        import app
        vieux = time.time() - 3 * 86400
        for nom, contenu, date in (("pilote-pdf-vieux", "profil", vieux), ("pilote-pdf-en-cours", "profil", None),
                                   ("tmpvieux", "EBWebView", vieux), ("tmpautre", "important", vieux),
                                   ("autre", "EBWebView", vieux)):
            os.makedirs(os.path.join(self.tmp, nom, contenu))
            if date:
                os.utime(os.path.join(self.tmp, nom), (date, date))
        avant = set(threading.enumerate())
        app._menage_webview_temp()
        for t in set(threading.enumerate()) - avant:
            t.join(10)
        self.assertEqual(sorted(os.listdir(self.tmp)), ["autre", "pilote-pdf-en-cours", "tmpautre"])


if __name__ == "__main__":
    unittest.main()

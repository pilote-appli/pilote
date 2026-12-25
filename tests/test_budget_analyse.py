"""Onglet Analyse de Mes comptes (docs/modules/comptes.md) : la catégorie
d'épargne de Brice, et sa coche gardée quand finances.json est réécrit."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE / "src"))

import donnees_exemple  # noqa: E402
import finances  # noqa: E402
import storage  # noqa: E402


class Analyse(unittest.TestCase):
    def test_brice(self):
        d = donnees_exemple.finances()
        cats = {c["id"]: c for c in d["categories"]}
        self.assertEqual(len(cats), len(d["categories"]))
        self.assertEqual([c["name"] for c in cats.values() if c.get("epargne")], ["Épargne"])
        self.assertGreater(d["_nid"]["cat"], max(cats))
        for t in d["transactions"]:
            c = cats[t["categoryId"]]
            self.assertEqual(c["type"], t["type"], t["label"])
            self.assertIn(t["subcategoryId"], [s["id"] for s in c["subs"]], t["label"])
            self.assertGreater(t["amount"], 0)
        # sept mois complets avant le mois en cours : l'onglet compare aux six d'avant
        self.assertGreaterEqual(len({t["date"][:7] for t in d["transactions"]}), 7)

    def test_epargne_gardee(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(storage, "get_user_dir", lambda *a, **k: Path(tmp)):
            finances.save_data(donnees_exemple.finances())
            with open(os.path.join(tmp, "finances.json"), encoding="utf-8") as f:
                self.assertTrue(json.load(f)["categories"][-1]["epargne"])
            self.assertEqual([c["name"] for c in finances.load_data()["categories"] if c.get("epargne")], ["Épargne"])

    def test_pas_d_epargne_d_office(self):
        self.assertFalse([c for c in finances.default_data()["categories"] if c.get("epargne")])


if __name__ == "__main__":
    unittest.main()

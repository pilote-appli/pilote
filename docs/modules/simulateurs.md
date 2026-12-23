# Section Simulateurs (4.4.94)

Deux onglets, « Mon projet » (`sim`) et « Comparer » (`sim-cmp`), dans leur propre
section `sec-simu`, sous « Bourse » (décidé avec Arthur le 23/12/2026). Avant : un
seul onglet, dans le PEA jusqu'à la 4.4.1, dans Patrimoine jusqu'à la 4.4.93, où il
fallait taper des tickers et où « ma valeur » n'était que celle du PEA.

`smSectionAPart` (au démarrage, une fois, `S.uiPrefs.simuAPart`) : qui avait masqué
`sim` garde la section masquée, elle lui est proposée comme un nouveau module ; qui
le voyait n'est pas interrogé.

## Mon projet (`simulateurs.js`, `sm*`)

* **Départ** : PEA, chaque CTO, Crypto (modules affichés), « Autre montant ». Un
  compte est relu à sa valeur du jour (`_peaPv.total`, `ctoResume().valeur`), jamais
  recopié en euros : une simulation enregistrée bouge donc avec les cours.
* **Ensemble** : un versement, un rendement. **Séparés** : un versement et un
  rendement par compte, une courbe chacun, plus le total.
* `smProjeter` : taux mensuel équivalent, `(1 + taux)^(1/12) − 1` (7 % par an donnent
  7 % sur douze mois, FIN-13), versement en fin de mois. Objectif cherché jusqu'à 100
  ans. « Il faudrait verser X € par mois » : en Ensemble, si l'objectif tombe après la durée.
* `smResultat` est le seul calcul : l'onglet et les deux tuiles le lisent.
* Un cours manquant : « cours en attente », compté 0 € et dit dans la note ; les
  tuiles, elles, ne montrent alors rien.

## Comparer (`comparateur.js`, `cmp*`)

* Six actifs au plus (`CMP_COULEURS`, vérifiées en clair et en sombre, daltonisme
  compris) ; un actif garde sa couleur quand on en retire un autre.
* **Dividendes réinvestis** : `/history?…&dividendes=1` lit `adjclose` de Yahoo, gardé à
  part dans le cache (`::adj`) et exclu de `dump_cache` (16 ans par titre essayé
  gonfleraient `pea_data.json`). Contrôle du 23/12/2026 sur 5 ans : CAC.PA (distribue)
  18,7 % sans, 37,1 % avec, comme CACC.PA (capitalise) 37,1 %.
* **Départ commun** : début de la période, ou premier cours du plus jeune (dit à l'écran).
* **Versement mensuel** : même jour chaque mois, au dernier cours connu. « Performance »
  et « Par an » sont celles de l'actif ; valeur finale et gain comptent les versements.
* **Mes comptes en courbe** (`cmpIndice`) : rendement de chaque jour, versements
  neutralisés (entrées le matin, sorties le soir). Il diffère donc du % de la vue
  d'ensemble (Dietz, choix d'Arthur, `docs/modules/pea.md`) : la note le dit.

## Recherche par nom (`recherche-titres.js`, `rt*`)

Champ partagé avec les courbes du PEA et des CTO. `GET /titres?q=` : catalogue livré
(`titres_connus.chercher`, `docs/import-releves.md`), sans internet ; moins de cinq
réponses : `&web=1` ajoute Yahoo, places en euros seulement. Mots français compris
(« or », « monde », « émergents » : `_SYNONYMES`), ISIN et ticker aussi. Un titre par
ISIN : Paris, sauf si Xetra échange beaucoup plus. Les cryptos viennent de
`CRYPTO_CATALOGUE`. L'éligibilité au PEA n'est pas affichée : pas de source sûre.

## Réglages

`S.uiPrefs.simulators` = `{ v: 2, projet, comparer, enregistrees }` (format en tête de
`simulateurs.js`) ; `smPrefs` convertit l'ancien (`sim-dca-*`, `sim-goal-*`, `sim-cmp-*`).
« Remettre à zéro » garde les simulations enregistrées ; enregistrer sous un nom déjà
pris remplace.

Tuiles, éteintes par défaut : `sim-projet` et `sim-objectif`.

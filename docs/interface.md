# Interface : `index.html`, `css/pilote.css` et `js/`

Jusqu'à la 4.4.93, toute l'interface tenait dans `src/ui/index.html` (près de
34 000 lignes : page, style et script). Découpée le 22/12/2026, à la demande d'Arthur,
**sans changer une ligne** : remis bout à bout, les fichiers redonnent l'ancien.

```
src/ui/
├── index.html       # la page : barres, onglets (pane-…), fenêtres (.ov) ; à la fin, la liste des scripts
├── css/pilote.css   # tout le style, un seul fichier (docs/design-carnet.md)
├── js/*.js          # le script, un fichier par section
└── vendor/          # Chart.js, polices, icônes
```

Aucun outil de compilation : des `<link>` et des `<script src>` ordinaires, servis
par `server.py`. On modifie un fichier, on relance Pilote.

## Les scripts, dans leur ordre de chargement

| Fichier de `src/ui/js/` | Contenu |
|---|---|
| `socle.js` | Socle : journal du démarrage, système, état S et compte actif, lecture et écriture, enregistrements en attente, petites fonctions communes, PRU, bandeau du PEA |
| `pea-positions.js` | PEA : chiffres clés et tableau des positions |
| `pea-courbe.js` | PEA : historique Yahoo, courbe du capital, comparaisons, vue d'ensemble |
| `pea-mouvements.js` | PEA : dividendes reçus et prévus, plus-values réalisées, transactions |
| `expositions.js` | Onglet Expositions : pays, secteurs et entreprises, composition des ETF |
| `pea-envies-versements.js` | PEA : Wishlist et versements |
| `cours.js` | Cours de Yahoo par le serveur local, mini-courbes, PER et rendements |
| `recherche-titres.js` | Champ « trouver un titre par son nom » (Simulateurs, courbes du PEA et des CTO) |
| `simulateurs.js` | Simulateurs : « Mon projet », simulations enregistrées, tuiles |
| `comparateur.js` | Simulateurs : « Comparer » |
| `fenetres.js` | goTab d'origine (chaque module le complète), fenêtres (.ov), clavier et accessibilité |
| `pea-saisies.js` | PEA : saisie et suppression des positions, transactions, dividendes, envies et versements |
| `utilisateurs.js` | Utilisateurs : liste, création, suppression, données d'exemple |
| `rapport-annuel.js` | Rapport annuel du PEA, à imprimer |
| `pin.js` | Code PIN et écran de verrouillage |
| `premiers-pas.js` | Premiers pas : modules à cocher (NAV_MODULES) et par où commencer |
| `theme.js` | Thème, dessin de Pilou et ses tenues, couleur d'accent, taille de l'affichage |
| `parametres.js` | Fenêtre Paramètres : sections, modules, tuiles masquées, recherche |
| `sauvegarde.js` | Sauvegarde sur clé USB et son chiffrement (docs/sauvegarde-usb.md), puis ouverture et enregistrement des Paramètres (openSettings, saveConfig) |
| `strategie.js` | renderAll, puis l'onglet Plan d'épargne : stratégie et ses vérifications |
| `prochain-achat.js` | Prochain achat, courtiers et leurs frais, testsProchainAchat() |
| `simulateur-ordres.js` | Simulateur d'ordres, testsSimulateurOrdres() |
| `navigation.js` | Barre de titre, barre latérale (NAV_SECTIONS), fil d'Ariane, raccourcis, export et import d'un utilisateur |
| `hydratation.js` | Attente de pywebview et première lecture des données (_hydrationDone) |
| `nouveautes.js` | Fiche des nouveautés, nouveaux modules proposés, mise à jour |
| `comptes.js` | Mes comptes : état, calculs, écrans du mois et de l'année, saisie |
| `comptes-import.js` | Mes comptes : imports (JSON, CSV, relevé de banque) et abonnements repérés |
| `comptes-analyse.js` | Mes comptes : onglet Analyse (schéma des flux, écarts, « Et si ? »), choix de l'épargne |
| `comptes-reglages.js` | Mes comptes : catégories, changements en lot, sources, récurrents, ouverture du module |
| `sports.js` | Module Sports |
| `pret.js` | Module Prêt |
| `accueil.js` | Page d'accueil : salutation, boîte à suggestions, homeRender() |
| `sante.js` | Module Santé |
| `envoi-usb.js` | Accueil : bouton d'envoi vers la clé USB |
| `patrimoine.js` | Module Patrimoine |
| `actus.js` | Module Actus |
| `cto.js` | Modules CTO et Crypto, plans d'épargne programmés, testsPlans() |
| `tableau-de-bord.js` | Tableau de bord de l'accueil : catalogue des tuiles (DASH_WIDGETS) et rendu |
| `tuiles-bourse.js` | Tuiles : mini-graphiques et performances des comptes de bourse |
| `bilan-semaine.js` | Bilan de la semaine et son PDF |
| `tuiles-modules.js` | Tuiles : marchés du jour, agenda, pense-bête, objectif de patrimoine, puis dashRender() |
| `tuiles-choix.js` | Tuiles : choix d'une tuile et réglages de l'accueil |
| `agenda.js` | Module Agenda |
| `garmin.js` | Module Garmin |
| `montres.js` | Montres : Coros et fichiers .fit |
| `taches.js` | Module Pense-bête |
| `recherche.js` | Recherche globale, Ctrl+K |
| `bilan-annee.js` | Bilan de l'année avec Pilou, son image et sa vidéo |
| `pilou-guide.js` | Pilou guide : visite et astuces |
| `demarrage.js` | Chargement des modules puis boot(). À garder en dernier |

## Règles

* **L'ordre est celui des `<script src>` d'`index.html`, et il compte.** Les
  patchs de `goTab` s'enchaînent dans cet ordre (CLAUDE.md, « Navigation »).
  `socle.js` reste le premier, `demarrage.js` (qui appelle `boot()`) le dernier.
* **Tout est partagé** : une fonction, un `let` ou un `const` de premier niveau se
  lit depuis n'importe quel fichier, comme avant. Pas de `import`, pas de module.
* **Pendant le chargement, un fichier ne voit que ceux d'avant.** Dans un script
  unique, une fonction pouvait servir avant sa définition ; plus d'un fichier à
  l'autre. Le code exécuté tout de suite (hors fonctions) ne doit donc rien
  appeler d'un fichier suivant. Dans une fonction appelée plus tard, tout est permis.
* Chaque fichier commence par un commentaire d'une ligne puis `"use strict";` :
  sans cette ligne, il sortirait du mode strict que le script unique imposait.
* Un nom de premier niveau ne sert qu'une fois : un `let` en double empêche tout
  le second fichier de se charger.
* **Nouveau fichier** : le poser dans `js/`, l'ajouter à sa place dans
  `index.html`. C'est tout : les dossiers entiers partent dans l'exe, l'app Mac, le
  paquet Linux et la démo. Un nouveau **dossier**, lui, se déclare dans
  `server._UI_DIRS`, `build/pilote.spec` et `build/pilote-mac.spec`.

`tests/test_interface.py` vérifie tout cela sauf l'ordre des appels : chaque fichier
chargé existe, est servi, part dans l'app ; aucun fichier oublié, aucun nom en
double. Les workflows vérifient que `css/pilote.css` et `js/socle.js` sont dans les
paquets, puis lancent l'app : un appel vers un fichier pas encore chargé laisse
« ERREUR … (fichier, ligne) » dans le journal de démarrage (`window.__journal`), et
le test échoue.

## Côté serveur

`/css/` et `/js/` sont servis comme `/vendor/` : sans jeton (le navigateur les
charge lui-même, ils ne contiennent aucune donnée), extensions en liste blanche,
chemin confiné dans le dossier. Deux différences :

* **jamais gardés en cache** (`no-store`), comme la page : après une mise à jour, une
  page neuve avec d'anciens scripts serait en panne. `vendor/` reste gardé un jour ;
* **une seule connexion pour toute la série** (HTTP/1.1, `_serve_ui`), sans retenue
  des petits envois (`disable_nagle_algorithm`). Avec une connexion par fichier, le
  dernier script s'exécutait à 1,68 s au lieu de 0,74 s. Mesuré sur le PC d'Arthur le
  22/12/2026 (Edge neuf à chaque fois, médianes, versions alternées) : 0,82 s avant
  le découpage, 1,03 s après ; accueil affiché (vrai serveur, données de Brice) :
  1,35 s avant, 1,57 s après. Ne pas revenir à HTTP/1.0 pour ces fichiers.

## Ménage fait avant le découpage (22/12/2026)

Recherche du code que rien n'appelle, chaque candidat vérifié un par un : retirés
l'onglet Recommandations et sa route `/analysts` (`docs/modules/pea.md`), l'ancienne
barre d'onglets, la fenêtre « Mes sports » (sa liste vit dans les Paramètres), et de
petits restes (fonctions vides ou visant un élément disparu, classes CSS que rien
ne pose). **Ne sont pas du code mort**, même si une recherche rapide le croit :

* les fonctions des `onclick` écrits dans `index.html` ou dans du HTML fabriqué ;
* les classes composées : `ag-t-${type}`, `maj-${…}`, `"t-" + …` ;
* `testsProchainAchat()`, `testsSimulateurOrdres()`, `testsPlans()` : à lancer dans la
  console, pour vérifier les calculs sur des cas connus ;
* les migrations de `storage.py`, et le module Prêt.

/* PEA : historique Yahoo, courbe du capital, comparaisons, vue d'ensemble (docs/modules/pea.md). */
"use strict";

/* ─── Performance + camemberts ─── */

/* -- Variables globales graphique performance -- */
let _perfRange     = "MAX";
let _perfHistory   = null;
let _perfFullSeries = null;   /* serie complete mise en cache apres buildTwrSeries */
const LS_HIST      = "pea4_v4_hist";

/* ─────────────────────────────────────────────────────────────────────────
   HELPER : pour un ticker, retourne le dernier prix connu <= date
   en utilisant la liste triee des dates du ticker (bsearch).
   Evite de re-trier Object.keys() a chaque appel → O(log n) au lieu de O(n log n).
───────────────────────────────────────────────────────────────────────── */
function buildSortedPriceMap(h) {
  /* h = {dates: [...], closes: [...]}
     On normalise TOUTES les dates en YYYY-MM-DD ici pour que toutes les
     comparaisons aval (priceAt, filterByRange, buildTwrSeries) soient sures. */
  const sorted = h.dates.map((d, i) => ({d: normDate(d), c: h.closes[i]}))
                         .sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const dates  = sorted.map(x => x.d);
  const closes = sorted.map(x => x.c);
  return {dates, closes};
}

function priceAt(sortedMap, date) {
  /* Recherche du dernier prix <= date par dichotomie */
  let lo = 0, hi = sortedMap.dates.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sortedMap.dates[mid] <= date) { best = mid; lo = mid + 1; }
    else                               { hi  = mid - 1; }
  }
  return best >= 0 ? sortedMap.closes[best] : null;
}

/* ─────────────────────────────────────────────────────────────────────────
   CHARGEMENT HISTORIQUE (serveur + fallback localStorage)
───────────────────────────────────────────────────────────────────────── */
async function loadPerfHistory() {
  /* On telecharge aussi l'historique des titres VENDUS (closedPositions) :
     apres une vente totale, la position quitte S.positions, donc sans cela son
     historique n'est plus charge et buildTwrSeries ne peut plus valoriser les
     jours ou le titre etait detenu -> serie sous 2 points -> graphique vide. */
  const tickers = [...new Set([
    ...S.positions.map(p => p.ticker),
    ...(S.closedPositions || []).map(c => c.ticker),
  ].filter(Boolean))];
  if (!tickers.length) return null;
  // Copie locale propre à chaque compte (le PEA garde sa clé historique)
  const lsHist = _estCto() ? LS_HIST + "_" + _compteActif : LS_HIST;
  const gen = _cptGen;   // compte changé pendant l'attente : la réponse est jetée

  try {
    const tkParam = tickers.map(encodeURIComponent).join(",");
    const url     = LOCAL_HIST_URL + "?tickers=" + tkParam + _perfDepuisParam();
    const r       = await fetch(url, {cache: "no-store"});
    if (!r.ok) throw new Error("HTTP " + r.status);
    const data = await r.json();
    if (gen !== _cptGen) return null;
    if (!data.ok || !data.history) throw new Error("Reponse invalide");
    /* Rien du tout (Yahoo injoignable et aucun historique en cache côté
       serveur) : on garde la copie locale au lieu de l'écraser par du vide. */
    if (!Object.keys(data.history).length) throw new Error("historique vide");
    /* Historique rendu depuis le cache du serveur faute de Yahoo */
    const perime = (data.stale || []).length > 0;

    const ts      = new Date().toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"});
    const payload = {history: data.history, fetchedAt: ts};
    try { localStorage.setItem(lsHist, JSON.stringify(payload)); } catch(e) {}

    _perfHistory = data.history;
    if (perime) showCacheLabel(null);
    else hideCacheLabel();
    return data.history;
  } catch(e) {
    console.warn("[history]", e.message);
  }

  if (gen !== _cptGen) return null;
  try {
    const raw = localStorage.getItem(lsHist);
    if (raw) {
      const payload  = JSON.parse(raw);
      _perfHistory   = payload.history;
      showCacheLabel(payload.fetchedAt || "?");
      return _perfHistory;
    }
  } catch(e) {}

  return null;
}

/* « &since=… » : premier achat ou vente. L'historique « max » est journalier
   (le serveur ne demande plus range=max à Yahoo, qui le rendait par semaine
   ou par mois) ; il ne remonte que jusqu'au premier ordre, comme la courbe. */
function _perfDepuisParam() {
  const cutToday = todayISO();
  const dates = (S.transactions || [])
    .filter(t => (t.type === "Achat" || t.type === "Vente") && normDate(t.date) <= cutToday)
    .map(t => normDate(t.date)).filter(Boolean).sort();
  return dates.length ? "&since=" + dates[0] : "";
}

/* ts : heure de la copie locale ; null = derniers cours connus du serveur
   (Yahoo injoignable) */
function showCacheLabel(ts) {
  const el = document.getElementById("twr-cache-lbl");
  if (!el) return;
  el.textContent = ts ? "Données de " + ts + " (copie locale)"
                      : "Cours injoignables · derniers cours connus";
  el.style.display = "block";
}
function hideCacheLabel() {
  const el = document.getElementById("twr-cache-lbl");
  if (el) el.style.display = "none";
}

/* ─────────────────────────────────────────────────────────────────────────
   CONSTRUCTION DE LA SERIE JOURNALIERE
   La valeur tracee est la VALEUR TOTALE du portefeuille = titres + especes.
   Inclure le solde espece est essentiel : sans cela, une vente fait chuter la
   courbe alors que l'argent est seulement passe en liquidite (la valeur reelle
   ne bouge pas). Avec les especes, vendre ne cree aucune marche artificielle.

   Principe :
   - On part du premier achat (firstDate).
   - Les seules dates utilisees sont celles contenues dans l'historique Yahoo
     du/des ticker(s) DEJA ACHETES ce jour-la.
     → un ticker absent du portefeuille ce jour-la est simplement ignore,
       il n'influe pas sur la valeur et ne cree pas de chute artificielle.
   - Pour chaque ticker deja achete, on utilise priceAt() qui retourne le
     dernier prix connu <= date (forward-fill sur jours feries / weekends).
   - On n'emet un point que si TOUS les tickers detenus ont un prix connu
     (evite les jours partiels, ex: introduction en bourse d'un nouveau titre).
   - Especes(date) = depots − retraits + dividendes encaisses
                     − achats (qty*cours+frais) + ventes (qty*cours−frais),
     cumules jusqu'a la date. Clampe a >= 0 pour rester coherent avec le solde
     espece affiche ailleurs (computeCash).
───────────────────────────────────────────────────────────────────────── */
function buildTwrSeries(history) {
  if (!history) return null;

  const cutToday = todayISO();
  const txs = [...S.transactions]
    .filter(t => (t.type === "Achat" || t.type === "Vente") && normDate(t.date) <= cutToday)
    .sort((a, b) => normDate(a.date).localeCompare(normDate(b.date)));
  if (!txs.length) return null;

  const firstDate = normDate(txs[0].date);

  /* Precalculer les maps triees par ticker */
  const sortedMaps = {};
  S.positions.forEach(p => {
    if (history[p.ticker]) sortedMaps[p.ticker] = buildSortedPriceMap(history[p.ticker]);
  });
  /* Inclure aussi les tickers vendus (closedPositions) */
  (S.closedPositions || []).forEach(c => {
    if (history[c.ticker] && !sortedMaps[c.ticker])
      sortedMaps[c.ticker] = buildSortedPriceMap(history[c.ticker]);
  });

  /* Flux d'especes a rejouer (deposits/retraits, dividendes, achats/ventes).
     cash(date) = somme des deltas dont la date <= date. */
  const cashEvents = [];
  (S.depots || []).forEach(d => {
    if (d.date && d.amount) cashEvents.push({date: normDate(d.date), delta: d.amount});
  });
  (S.divReceived || []).forEach(d => {   // reçus seulement (FIN-04)
    if (d.date && d.montant && normDate(d.date) <= cutToday)
      cashEvents.push({date: normDate(d.date), delta: d.montant});
  });
  txs.forEach(t => {
    const flow = brutOrdre(t);   // comme computeCash : la courbe finit sur les mêmes espèces
    if (t.type === "Achat")      cashEvents.push({date: normDate(t.date), delta: -(flow + (t.frais || 0))});
    else if (t.type === "Vente") cashEvents.push({date: normDate(t.date), delta:  (flow - (t.frais || 0))});
  });
  cashEvents.sort((a, b) => a.date.localeCompare(b.date));

  /* Union des dates de trading de tous les tickers connus, depuis firstDate */
  const dateSet = new Set();
  Object.values(sortedMaps).forEach(sm => {
    sm.dates.forEach(d => { if (d >= firstDate) dateSet.add(d); });
  });
  const allDates = [...dateSet].sort();
  if (!allDates.length) return null;

  /* Jour d'une division (CTO importé) : Yahoo peut garder ce jour-là le cours
     d'avant, dix fois plus haut (3SIL.MI le 11/05/2026 : 183 € pour une part
     qui en valait 21,84), alors que les parts sont déjà dix fois plus
     nombreuses. Pas de point ce jour-là : ses flux passent au suivant. */
  const jourDivision = new Set(txs.filter(t => t.origine === "division" && t.type === "Achat")
    .map(t => t.asset + "|" + normDate(t.date)));

  /* Point d'aujourd'hui aux cours en direct (p.cours, 60 s), ceux des cartes :
     l'historique, gardé jusqu'à 1 h, donnait un dernier point de quelques
     centimes à quelques euros différent de « Rendement total » (04/11/2026). */
  const coursDirect = {};
  S.positions.forEach(p => { if (p.cours != null) coursDirect[p.ticker] = p.cours; });

  /* Repasse sur toutes les transactions pour construire l'etat du portefeuille */
  let txIdx = 0;
  let ceIdx = 0;
  let cash  = 0;                      /* solde espece cumule au fil des jours   */
  const qtys = {};                   /* {ticker: qty actuelle} */
  const dayValues = [];

  for (let di = 0; di < allDates.length; di++) {
    const date = allDates[di];

    /* Appliquer les transactions dont la date <= date courante */
    while (txIdx < txs.length && normDate(txs[txIdx].date) <= date) {
      const t = txs[txIdx];
      if (t.type === "Achat") {
        qtys[t.asset] = (qtys[t.asset] || 0) + t.qty;
      } else if (t.type === "Vente") {
        qtys[t.asset] = Math.max(0, (qtys[t.asset] || 0) - t.qty);
      }
      txIdx++;
    }

    /* Accumuler les flux d'especes (depots, dividendes, achats, ventes) <= date */
    while (ceIdx < cashEvents.length && cashEvents[ceIdx].date <= date) {
      cash += cashEvents[ceIdx].delta;
      ceIdx++;
    }

    /* Valeur des titres detenus.
       Pour chaque ticker avec qty>0, on exige un prix connu (priceAt).
       Si un ticker n'a AUCUN prix connu jusqu'a cette date → on saute ce jour
       (evite les points parasites lors de l'introduction d'un titre). */
    let equity = 0;
    let valid  = true;

    for (const [ticker, qty] of Object.entries(qtys)) {
      if (qty < 0.0001) continue;
      const sm = sortedMaps[ticker];
      if (!sm || jourDivision.has(ticker + "|" + date)) { valid = false; break; }
      const price = (date === cutToday && coursDirect[ticker] != null) ? coursDirect[ticker] : priceAt(sm, date);
      if (price == null) { valid = false; break; }
      equity += qty * price;
    }

    /* Valeur totale = titres + especes (clampe a >= 0, cf. computeCash).
       On emet meme les jours sans titre (apres une revente totale) : la valeur
       devient alors le seul solde espece, et la courbe reste continue. */
    if (valid) {
      const val = equity + Math.max(0, cash);
      dayValues.push({date, val: Math.round(val * 100) / 100});
    }
  }

  if (dayValues.length < 2) return null;
  return dayValues;
}

/* ─────────────────────────────────────────────────────────────────────────
   FILTRE PAR PLAGE TEMPORELLE
   Utilise des operations sur chaines ISO (YYYY-MM-DD) pour eviter
   tout decalage UTC/local.
───────────────────────────────────────────────────────────────────────── */
/* ─────────────────────────────────────────────────────────────────────────
   normDate : extrait YYYY-MM-DD depuis n'importe quel format Yahoo Finance
   "2026-04-10", "2026-04-10 00:00:00", "2026-04-10T00:00:00+02:00", etc.
──────────────────────────────────────────────────────────────────────── */
function normDate(s) {
  if (!s) return "";
  const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? (m[1] + "-" + m[2] + "-" + m[3]) : String(s).slice(0, 10);
}

/* ─────────────────────────────────────────────────────────────────────────
   todayISO : date du jour en heure LOCALE (pas UTC) au format YYYY-MM-DD
──────────────────────────────────────────────────────────────────────── */
/* Place de cotation : préfixe de Pilote (« EPA: ») -> suffixe Yahoo (« .PA »).
   Une seule table, au lieu de dix copies dans le fichier (ARC-09) ; la même
   que to_yahoo() dans server.py. */
const PLACES_YAHOO = { "EPA:": ".PA", "ETR:": ".DE", "AMS:": ".AS", "LON:": ".L" };
function versYahoo(ticker) {
  const t = String(ticker || "");
  for (const pre in PLACES_YAHOO) if (t.startsWith(pre)) return t.slice(pre.length) + PLACES_YAHOO[pre];
  return t;
}

/** « 2026-10-20 » -> « 20 oct. 2026 », pour les tableaux (UX-06) ; le tri reste sur l'ISO. */
function dateCourte(iso) {
  const d = new Date(normDate(iso || "") + "T00:00:00");
  return isNaN(d) ? (iso || "—") : d.toLocaleDateString("fr-FR", {day: "numeric", month: "short", year: "numeric"});
}

/** 8,5 % à la française (virgule, espace insécable, vrai signe moins) : UX-07. */
function pctFr(x, d = 1) {
  return (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("fr-FR", {minimumFractionDigits: d, maximumFractionDigits: d}) + " %";
}

function todayISO(n = new Date()) {
  // Date locale AAAA-MM-JJ d'un objet Date (aujourd'hui par défaut) : jamais
  // toISOString(), qui passe en UTC et donne la veille entre minuit et 2 h
  return n.getFullYear() + "-"
    + String(n.getMonth() + 1).padStart(2, "0") + "-"
    + String(n.getDate()).padStart(2, "0");
}

function isoDateMinus(isoDate, unit, n) {
  /* Retourne la date ISO = isoDate - n unites (days | months | years).
     Fonctionne aussi si isoDate contient un timestamp (normDate appele). */
  const clean = normDate(isoDate);
  const [y, m, d] = clean.split("-").map(Number);
  let ny = y, nm = m, nd = d;
  if (unit === "days")   { nd -= n; }
  if (unit === "months") { nm -= n; }
  if (unit === "years")  { ny -= n; }
  const dt = new Date(ny, nm - 1, nd);   /* JS normalise les debordements */
  return dt.getFullYear() + "-"
    + String(dt.getMonth() + 1).padStart(2, "0") + "-"
    + String(dt.getDate()).padStart(2, "0");
}

/* ─────────────────────────────────────────────────────────────────────────
   filterByRange
   Ancre = TODAY (heure locale), pas le dernier point de la serie.
   Raison : si le marche est ferme (weekend/ferie), le dernier point Yahoo
   est vendredi, mais "1 semaine" doit quand meme commencer il y a 7 jours
   calendaires depuis AUJOURD'HUI, pas depuis vendredi.
   Les dates de la serie sont normalisees (YYYY-MM-DD) avant comparaison.
──────────────────────────────────────────────────────────────────────── */
function filterByRange(series, range) {
  if (!series || !series.length) return series;
  const ref = todayISO();           /* ancre = aujourd'hui en heure locale */
  let cutoff;
  if      (range === "1W")  cutoff = isoDateMinus(ref, "days",   7);
  else if (range === "1M")  cutoff = isoDateMinus(ref, "months", 1);
  else if (range === "6M")  cutoff = isoDateMinus(ref, "months", 6);
  else if (range === "YTD") cutoff = ref.slice(0, 4) + "-01-01";
  else if (range === "1Y")  cutoff = isoDateMinus(ref, "years",  1);
  else                      return series;   /* MAX */
  /* Comparaison sur dates normalisees pour etre sur du format. La plage part
     du dernier point anterieur ou egal a la date de depart : la base d'un YTD
     est la cloture du 31 decembre, sinon la premiere seance de l'annee etait
     perdue (FIN-08) */
  const i = series.findIndex(p => normDate(p.date) >= cutoff);
  if (i < 0) return [];
  return series.slice(i > 0 && normDate(series[i].date) > cutoff ? i - 1 : i);
}

/* ─────────────────────────────────────────────────────────────────────────
   CALCUL P&L SUR LA PLAGE
   La serie `series` porte deja la VALEUR TOTALE (titres + especes), donc les
   achats, ventes et dividendes sont des mouvements INTERNES : ils ne changent
   pas la valeur totale et ne comptent pas comme flux. Les seuls flux externes
   sont les VERSEMENTS / RETRAITS (S.depots).

   MODE HISTORIQUE COMPLET (MAX, ou portefeuille plus jeune que la plage) :
     P&L € = valeur totale finale − total des versements nets
     P&L % = valeur finale / versements nets − 1
     → Coherent a l'euro pres avec l'onglet "Mes comptes".
     Repli si aucun versement saisi : capital net deploye via les transactions.

   MODE PLAGE PARTIELLE (1S, 1M, 6M, YTD) :
     P&L € = valeur finale − valeur debut − versements nets de la periode
     P&L % = P&L € ÷ argent engage (Dietz modifie) : valeur de debut + chaque
             versement/retrait pondere par la part de la plage restant a courir.
───────────────────────────────────────────────────────────────────────── */
function computePnl(series, range) {
  if (!series || series.length < 2) return {pnlEur: null, pnlPct: null};

  const cutToday  = todayISO();
  const startDate = normDate(series[0].date);
  const endDate   = normDate(series[series.length - 1].date);
  const vStart    = series[0].val;
  const vEnd      = series[series.length - 1].val;

  /* Versements / retraits (flux de capital externes), tries par date */
  const deps = (S.depots || [])
    .filter(d => d.date && (d.amount || 0) !== 0 && normDate(d.date) <= cutToday)
    .map(d => ({date: normDate(d.date), amount: d.amount || 0}))
    .sort((a, b) => a.date.localeCompare(b.date));

  /* Plage couvrant tout l'historique : MAX, aucun versement, ou serie
     commencant avant (ou avec) le premier versement */
  const isFullHistory = range === "MAX" || !deps.length || startDate <= deps[0].date;

  /* ── MODE HISTORIQUE COMPLET ─────────────────────────────────────────── */
  if (isFullHistory) {
    const netDeposits = deps.reduce((s, d) => s + d.amount, 0);
    if (netDeposits > 0) {
      return {
        pnlEur: Math.round((vEnd - netDeposits) * 100) / 100,
        pnlPct: Math.round((vEnd / netDeposits - 1) * 10000) / 100,
        engage: netDeposits,
      };
    }
    /* Repli : aucun versement saisi → capital net deploye via les transactions */
    const netCapital = (S.transactions || []).reduce((s, t) => {
      if (normDate(t.date) > cutToday) return s;
      if (t.type === "Achat") return s + brutOrdre(t) + (t.frais || 0);
      if (t.type === "Vente") return s - (brutOrdre(t) - (t.frais || 0));
      return s;
    }, 0);
    if (netCapital <= 0) return {pnlEur: null, pnlPct: null};
    return {
      pnlEur: Math.round((vEnd - netCapital) * 100) / 100,
      pnlPct: Math.round((vEnd / netCapital - 1) * 10000) / 100,
      engage: netCapital,
    };
  }

  /* ── MODE PLAGE PARTIELLE ────────────────────────────────────────────── */
  if (!vStart || vStart <= 0) return {pnlEur: null, pnlPct: null};

  /* Flux nets de la fenetre = versements/retraits APRES startDate (≤ endDate) */
  const windowDeps = deps.filter(d => d.date > startDate && d.date <= endDate);
  const fluxNet    = windowDeps.reduce((s, d) => s + d.amount, 0);

  /* P&L EUR = ΔValeur totale − flux de capital externes */
  const pnlEur = Math.round((vEnd - vStart - fluxNet) * 100) / 100;

  /* P&L % = gain ÷ argent engagé (méthode de Dietz modifiée) : valeur de
     départ + chaque flux pondéré par la part de la plage où il a travaillé
     (un versement la veille de la fin ne compte presque pas). Toujours du
     même signe que le gain en euros.
     Jusqu'à la 4.4.2 : un TWR coupé à chaque flux, qui repartait du premier
     point du jour du flux et perdait le rendement de ce jour-là. Peu visible
     sur le PEA (un versement par mois), faux sur un CTO où chaque ordre est
     un flux : « YTD » affichait un gain en % pour une perte en euros
     (12/10/2026). Choix d'Arthur : ce rendement plutôt qu'un TWR corrigé,
     qui peut être de signe opposé au gain. */
  const jour   = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5;
  const duree  = jour(endDate) - jour(startDate);
  const engage = vStart + windowDeps.reduce((s, d) => s + d.amount * (jour(endDate) - jour(d.date)) / duree, 0);
  if (!(duree > 0) || engage <= 0) return {pnlEur, pnlPct: null};

  // engage : le dénominateur du %, pour additionner plusieurs comptes
  // (tuile « Performance de toute ma bourse »)
  return {pnlEur, pnlPct: Math.round(pnlEur / engage * 10000) / 100, engage};
}

/* ─────────────────────────────────────────────────────────────────────────
   BOUTONS DE PLAGE
───────────────────────────────────────────────────────────────────────── */
/* ═════════════════════════════════════════════════════════════════════════
   BENCHMARKS : CAC 40, S&P 500, ETF World, et tout titre ajouté par son nom
   Chaque benchmark = "et si tous mes depots avaient achete cet indice ?"
   → meme axe EUR que la valeur portefeuille, comparaison directe.
═════════════════════════════════════════════════════════════════════════ */
// S&P 500 suivi par un ETF en euros qui réinvestit ses dividendes (ESE.PA, comme
// WPEA.PA pour le World) : l'indice ^GSPC, en dollars et sans dividendes, ne se
// comparait pas à un portefeuille en euros. Le CAC 40 reste l'indice de prix,
// et son nom le dit (audit du 20/10/2026, FIN-06).
const BENCH_TICKERS = { cac40: "^FCHI",  sp500: "ESE.PA",  world: "WPEA.PA" };
const BENCH_NAMES   = { cac40: "CAC 40 (hors dividendes)", sp500: "S&P 500 (ETF en euros)", world: "ETF World" };
const BENCH_COLORS  = { cac40: "#7c3aed", sp500: "#ea580c", world: "#0d9488" };  /* violet, orange, sarcelle */

let _benchHistory = {};
let _benchEnabled = { cac40: false, sp500: false, world: false };

/* Titres ajoutés (4.4.94) avec la recherche des Simulateurs, dividendes
   réinvestis : S.uiPrefs.benchTitres = [{ s, n, coul }], communs au PEA et aux
   CTO comme les trois cases. Leur clé ici : « t:CW8.PA ». */
const BENCH_COULEURS_TITRES = ["#2563eb", "#ca8a04", "#65a30d"];
const _benchTitres = () => (S.uiPrefs && Array.isArray(S.uiPrefs.benchTitres)) ? S.uiPrefs.benchTitres : [];
/** Les comparaisons à tracer : {cle, ticker, nom, couleur, dividendes}. */
function _benchActifs() {
  return Object.keys(_benchEnabled).filter(b => _benchEnabled[b])
    .map(b => ({ cle: b, ticker: BENCH_TICKERS[b], nom: BENCH_NAMES[b], couleur: BENCH_COLORS[b] }))
    .concat(_benchTitres().map(t => ({ cle: "t:" + t.s, ticker: t.s, nom: rtNomCourt(t.n), dividendes: true,
                                       couleur: BENCH_COULEURS_TITRES[t.coul] || BENCH_COULEURS_TITRES[0] })));
}
/** Les cases des trois raccourcis, puis une puce par titre ajouté. */
function _benchDessinerCases() {
  const box = document.getElementById("perf-bench-cases");
  if (!box) return;
  const lib = { cac40: ["CAC 40 (hors div.)", "Indice de prix : les dividendes n'y sont pas réinvestis"],
                sp500: ["S&P 500 (€)", "ETF BNP Paribas Easy S&P 500 en euros (ESE), dividendes réinvestis"], world: ["ETF World", ""] };
  const encre = c => `color:color-mix(in srgb, ${c} 60%, var(--txt))`;
  box.innerHTML = Object.keys(_benchEnabled).map(b => `<label><input type="checkbox" data-bench="${b}"${_benchEnabled[b] ? " checked" : ""}>
      <span style="${encre(BENCH_COLORS[b])}" title="${escHtml(lib[b][1])}">${escHtml(lib[b][0])}</span></label>`).join("")
    + _benchTitres().map((t, i) => `<span class="sim-puce on" title="${escHtml(t.n)}, dividendes réinvestis">
      <i class="sim-pt" style="background:${BENCH_COULEURS_TITRES[t.coul] || BENCH_COULEURS_TITRES[0]}"></i>${escHtml(rtNomCourt(t.n))}
      <button type="button" data-t="${i}" aria-label="Retirer ${escHtml(rtNomCourt(t.n))}"><i class="ph ph-x"></i></button></span>`).join("");
  box.querySelectorAll("input").forEach(cb => { cb.onchange = () => toggleBenchmark(cb.dataset.bench, cb.checked); });
  box.querySelectorAll("[data-t]").forEach(b => { b.onclick = () => _benchPoserTitres(_benchTitres().filter((_, i) => i !== +b.dataset.t)); });
  document.getElementById("perf-bench-plus").hidden = _benchTitres().length >= BENCH_COULEURS_TITRES.length;
}
function _benchPoserTitres(l) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.benchTitres = l;
  _benchDessinerCases();
  drawPerfChart();
  _enregistrerUiPrefs();
}
function benchOuvrirChamp(ouvrir) {
  const box = document.getElementById("perf-bench-champ"), plus = document.getElementById("perf-bench-plus");
  const oui = ouvrir === undefined ? box.hidden : ouvrir;
  box.hidden = !oui;
  plus.setAttribute("aria-expanded", String(oui));
  if (!oui) { box.innerHTML = ""; return; }
  rtChamp(box, { placeholder: "Comparer à… un nom suffit (Airbus, or, Nasdaq…)", choisir: async t => {
    benchOuvrirChamp(false);
    const l = _benchTitres();
    if (l.some(x => x.s === t.s)) { showToastModern("Déjà comparé", "warn"); return; }
    const coul = BENCH_COULEURS_TITRES.findIndex((_, i) => !l.some(x => x.coul === i));
    const h = await _loadBenchHistory({ cle: "t:" + t.s, ticker: t.s, dividendes: true });
    if (!h) { showToastModern("Pas d'historique pour ce titre", "warn"); return; }
    _benchPoserTitres(_benchTitres().concat({ s: t.s, n: t.n, coul }));
  } }).focus();
}

async function _loadBenchHistory(b) {
  const bench = b.cle, ticker = b.ticker;
  /* Le PEA et chaque CTO ne commencent pas le même jour : un historique chargé
     pour un compte ne sert à un autre que s'il remonte jusqu'à son premier
     ordre (même règle que le cache du serveur). Jusqu'à la 4.4.2, un indice
     chargé d'abord sur un CTO (depuis août 2025) restait tronqué sur le PEA
     (depuis janvier 2025) : CAC 40 très en dessous de sa vraie valeur (12/10/2026). */
  const depuis = _perfDepuisParam();   // "&since=AAAA-MM-JJ", "" = aucun ordre
  const deja   = _benchHistory[bench];
  if (deja && (!deja.depuis || !depuis || deja.depuis <= depuis)) return deja;
  if (!ticker) return null;
  try {
    const url = LOCAL_HIST_URL + "?tickers=" + encodeURIComponent(ticker) + depuis + (b.dividendes ? "&dividendes=1" : "");
    const r   = await fetch(url, {cache: "no-store"});
    if (!r.ok) return null;
    const data = await r.json();
    if (!data.ok || !data.history || !data.history[ticker]) return null;
    const h = data.history[ticker];
    // Un autre chargement a pu finir entre-temps : on garde celui qui remonte le plus loin
    const cur = _benchHistory[bench];
    if (!cur || h.dates[0] <= cur.dates[0]) _benchHistory[bench] = {dates: h.dates, closes: h.closes, depuis};
    return _benchHistory[bench];
  } catch (e) { console.warn("bench", bench, e); return null; }
}

function _benchPriceAt(benchHistory, dateIso) {
  const dates = benchHistory.dates;
  const closes = benchHistory.closes;
  let lo = 0, hi = dates.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] <= dateIso) { best = mid; lo = mid + 1; }
    else                       { hi = mid - 1; }
  }
  return best >= 0 ? closes[best] : null;
}

/* Construit la serie benchmark : « et si chaque versement avait achete cet indice ? »
   La courbe du portefeuille compte titres + especes : une vente n'y change rien,
   l'argent passe en especes. Les flux du benchmark sont donc les VERSEMENTS et
   RETRAITS (S.depots), comme pour computePnl, pas les achats et ventes. Jusqu'a
   la 4.3.15, une vente suivie d'un rachat faisait plonger les trois courbes de
   comparaison entre les deux dates : l'argent de la vente sortait de l'indice
   et ne revenait qu'au rachat (vu par Arthur le 03/10/2026).
   Aucun versement saisi : la courbe ne compte que les titres (especes a 0), les
   achats et ventes restent alors les flux.
   Si syntheticStart={date, amount} est fourni :
     - On "achete" amount EUR de benchmark a syntheticStart.date (= valeur portefeuille
       au debut de la plage visible)
     - On ignore toutes les transactions ANTERIEURES a cette date
     - Les transactions POSTERIEURES sont prises en compte normalement
   Resultat : la courbe benchmark part exactement de la valeur du portefeuille
   au debut de la plage (YTD ou MAX), pas en accumulant depuis le big bang. */
function _buildBenchSeries(benchHistory, dates, transactions, syntheticStart) {
  let events = _fluxCompte(transactions).map(f => ({
    date: f.date, amount: Math.abs(f.amount), type: f.amount > 0 ? "Achat" : "Vente" }));   // retrait = vente de l'indice

  if (syntheticStart && syntheticStart.amount > 0) {
    // On garde uniquement les transactions APRES la date synthetique
    events = events.filter(e => e.date > syntheticStart.date);
    // Et on ajoute l'achat synthetique du portefeuille a la date de depart
    events.push({date: syntheticStart.date, amount: syntheticStart.amount, type: "Achat"});
  }

  events.sort((a, b) => a.date.localeCompare(b.date));

  let cumShares = 0;
  let evIdx = 0;
  const result = [];

  for (const date of dates) {
    while (evIdx < events.length && events[evIdx].date <= date) {
      const ev = events[evIdx];
      const price = _benchPriceAt(benchHistory, ev.date);
      if (price && price > 0) {
        if (ev.type === "Achat")        cumShares += ev.amount / price;
        else if (ev.type === "Vente")   cumShares = Math.max(0, cumShares - ev.amount / price);
      }
      evIdx++;
    }
    const curPrice = _benchPriceAt(benchHistory, date);
    result.push((curPrice && cumShares > 0) ? Math.round(cumShares * curPrice * 100) / 100 : null);
  }
  return result;
}

/** L'argent entré (+) et sorti (-) du compte affiché : ses versements, sinon
    ses achats et ventes. Lu aussi par le comparateur (« Mon PEA »). */
function _fluxCompte(transactions) {
  const depots = (S.depots || []).filter(d => d.date && (d.amount || 0) !== 0);
  if (depots.length) return depots.map(d => ({ date: normDate(d.date), amount: d.amount }));
  return (transactions || [])
    .filter(t => (t.type === "Achat" || t.type === "Vente") && t.date && t.qty > 0 && t.cours > 0)
    // strict apples-to-apples (frais exclus)
    .map(t => ({ date: normDate(t.date), amount: t.qty * t.cours * (t.type === "Achat" ? 1 : -1) }));
}

let _benchUiReady = false;
async function _initBenchmarkUi() {
  if (_benchUiReady) {
    // Autre compte affiché : ses indices cochés remontent-ils assez loin ?
    const coches = _benchActifs();
    const avant  = coches.map(b => _benchHistory[b.cle]);
    await Promise.all(coches.map(_loadBenchHistory));
    if (_ch.perf && coches.some((b, i) => _benchHistory[b.cle] !== avant[i])) drawPerfChart();
    return;
  }
  // Restaure depuis prefs si dispo
  try {
    // S.uiPrefs d'abord (4.4.21), l'ancien ui.benchEnabled une dernière fois sinon (ARC-03)
    const saved = (S.uiPrefs && S.uiPrefs.benchEnabled)
               || (window.__appPrefs && window.__appPrefs.ui && window.__appPrefs.ui.benchEnabled);
    if (saved && typeof saved === "object") {
      Object.keys(_benchEnabled).forEach(k => {
        if (typeof saved[k] === "boolean") _benchEnabled[k] = saved[k];
      });
    }
  } catch(e) {}
  _benchDessinerCases();
  // Pre-charge les benchmarks deja actifs (sinon le 1er affichage est vide).
  // renderPerf() n'attend pas ce chargement : la courbe peut etre dessinee
  // avant qu'il finisse, et les comparaisons arrivees apres restaient
  // absentes jusqu'a un decochage (vu le 03/10/2026 : CAC 40 seul sur trois).
  await Promise.all(_benchActifs().map(_loadBenchHistory));
  _benchUiReady = true;
  if (_ch.perf) drawPerfChart();
}

async function toggleBenchmark(bench, enabled) {
  _benchEnabled[bench] = enabled;
  if (enabled) await _loadBenchHistory({ cle: bench, ticker: BENCH_TICKERS[bench] });
  drawPerfChart();
  // Rangé avec les autres réglages (S.uiPrefs), comme « Effacer » : avant, une
  // relecture puis réécriture de tout pea_data.json, hors du gel des
  // enregistrements, qui pouvait écraser une saisie (ARC-03)
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.benchEnabled = {..._benchEnabled};
  _enregistrerUiPrefs();
}

function setPerfRange(range) {
  _perfRange = range;
  ["1W", "1M", "6M", "YTD", "MAX"].forEach(r => {
    const id  = "prb-" + r.toLowerCase();
    const btn = document.getElementById(id);
    if (btn) btn.classList.toggle("btn-primary", r === range);
  });
  drawPerfChart();
  // Sauvegarde la plage choisie dans uiPrefs
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.perfRange = range;
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(()=>{});
  }
}

/* Reset Performance : enleve les benchmarks coches + remet plage MAX */
async function resetPerf() {
  if (!(await confirmer("Réinitialiser le graphique Performance ?", { texte: "Les comparaisons et la plage reviennent au réglage de départ.", ok: "Réinitialiser" }))) return;
  _benchEnabled = {cac40: false, sp500: false, world: false};
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.benchTitres = [];
  _benchDessinerCases();
  S.uiPrefs.benchEnabled = {..._benchEnabled};
  S.uiPrefs.perfRange = "MAX";
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    await window.pywebview.api.save_ui_prefs(S.uiPrefs);
  }
  setPerfRange("MAX");
  showToastModern("Graphique réinitialisé", "ok");
}

/* ─────────────────────────────────────────────────────────────────────────
   SERIE DES VERSEMENTS CUMULES
   Retourne un tableau de meme longueur que `dates` (YYYY-MM-DD ISO) ou
   chaque element = somme des depots effectues jusqu'a cette date incluse.
   Les versements sont pris dans S.depots {date, amount}.
   Si aucun depot n'est saisi, tous les elements valent 0 (courbe plate).
───────────────────────────────────────────────────────────────────────── */
function buildDepositSeries(dates) {
  // CTO : ses « versements » sont déduits de ses ordres ; une vente ou un
  // dividende en sort, la ligne descend (investi net). Le PEA ne trace que
  // ses versements, comme avant.
  const sorted = [...(S.depots || [])]
    .filter(d => d.date && (_estCto() ? d.amount !== 0 : d.amount > 0))
    .map(d => ({date: normDate(d.date), amount: d.amount || 0}))
    .sort((a, b) => a.date.localeCompare(b.date));

  const result = [];
  let cumul = 0;
  let di = 0;

  for (const date of dates) {
    /* Ajouter tous les depots dont la date est <= date courante */
    while (di < sorted.length && sorted[di].date <= date) {
      cumul += sorted[di].amount;
      di++;
    }
    result.push(Math.round(cumul * 100) / 100);
  }
  return result;
}

/* ─────────────────────────────────────────────────────────────────────────
   UNE COURBE PAR COMPTE
   Le PEA et chaque CTO ont leur propre <canvas> et leur propre graphique
   (c-perf pour le PEA, c-perf-<id> pour un CTO). Jusqu'à la 4.4.9, un seul
   graphique servait à tous : en passant du PEA à un CTO, la courbe et le gain
   du PEA restaient affichés sur le CTO le temps de charger son historique
   (2,8 s mesurées sur le vrai CTO d'Arthur).
───────────────────────────────────────────────────────────────────────── */
const _perfCharts = {};       // compte affiché ("pea" ou id du CTO) → Chart
let _perfCompteVu = "pea";    // compte de la dernière courbe montrée

/** Le canvas du compte affiché (créé à sa première courbe) ; les autres sont cachés. */
function _perfCanvas() {
  const pea = document.getElementById("c-perf");
  const id  = _estCto() ? "c-perf-" + _compteActif : "c-perf";
  let c = document.getElementById(id);
  if (!c) {
    c = document.createElement("canvas");
    c.id = id;
    pea.parentNode.appendChild(c);
  }
  pea.parentNode.querySelectorAll("canvas").forEach(x => { x.style.display = x === c ? "" : "none"; });
  return c;
}

/** Autre compte que la dernière fois : la courbe et les chiffres de l'ancien
    disparaissent tout de suite. Celle du nouveau se redessine sur son
    historique déjà chargé (retour sur un compte déjà vu), sinon l'écran reste
    vide sous « Chargement… » jusqu'à son historique. */
function _perfMontrerCompte() {
  if (_perfCompteVu === _compteActif) return;
  _perfCompteVu = _compteActif;
  _perfCanvas();
  _ch.perf = _perfCharts[_compteActif] || null;
  ["twr-summary", "twr-cache-lbl", "perf-nodata"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });
  if (_perfHistory) drawPerfChart();
}

/* ─────────────────────────────────────────────────────────────────────────
   DESSIN DU GRAPHIQUE
───────────────────────────────────────────────────────────────────────── */
/* Les cours en direct viennent de changer (renderMetrics) : le point
   d'aujourd'hui de la courbe suit la carte « Rendement total ». Redessinée
   seulement si sa dernière valeur bouge. */
function perfSuivreCours() {
  if (!_perfFullSeries || !_perfHistory || !_ch.perf) return;
  const s = buildTwrSeries(_perfHistory);
  if (!s || s.length < 2) return;
  if (s[s.length - 1].val === _perfFullSeries[_perfFullSeries.length - 1].val) return;
  _perfFullSeries = s;
  drawPerfChart();
}

function drawPerfChart() {
  if (!_perfHistory) return;

  /* Reconstruire la serie complete seulement si necessaire */
  if (!_perfFullSeries) {
    _perfFullSeries = buildTwrSeries(_perfHistory);
  }

  if (!_perfFullSeries || _perfFullSeries.length < 2) {
    document.getElementById("perf-nodata").style.display = "block";
    document.getElementById("perf-nodata").textContent =
      "Aucune donnée pour l'instant : ajoute une position, puis actualise les cours.";
    return;
  }
  document.getElementById("perf-nodata").style.display = "none";

  /* Filtrer par plage (YTD ou MAX) */
  let filtered = filterByRange(_perfFullSeries, _perfRange);
  let series   = (filtered && filtered.length >= 2) ? filtered : null;

  if (!series) {
    /* Pas assez de points pour la plage choisie → bascule sur MAX */
    const nd = document.getElementById("perf-nodata");
    nd.style.display = "block";
    nd.style.color   = "var(--a)";
    nd.textContent   = "Pas assez de données pour cette plage — affichage Max.";
    series = _perfFullSeries;
    _perfRange = "MAX";
    ["1W","1M","6M","YTD","MAX"].forEach(r => {
      const btn = document.getElementById("prb-" + r.toLowerCase());
      if (btn) btn.classList.toggle("btn-primary", r === "MAX");
    });
  } else {
    document.getElementById("perf-nodata").style.display = "none";
  }

  /* ── Series de donnees ─────────────────────────────────────────────────── */
  const dates    = series.map(p => p.date);
  const portVals = series.map(p => p.val);         /* valeur marche jour J   */
  const depVals  = buildDepositSeries(dates);       /* versements cumules J   */

  /* ── Calcul P&L pour la plage selectionnee (via computePnl)
     La serie porte la valeur totale (titres + especes) ; computePnl lit les
     versements (S.depots) directement pour mesurer le P&L vs capital injecte.
     - MAX : valeur finale − versements nets
     - Plage partielle : ΔValeur − versements de la plage ; % = TWR */
  const _pnl = computePnl(series, _perfRange);
  const pnlEur = _pnl.pnlEur;
  const pnlPct = _pnl.pnlPct;
  const isPos  = pnlEur == null ? true : pnlEur >= 0;

  /* ── Resume P&L ──────────────────────────────────────────────────────────── */
  const summaryEl = document.getElementById("twr-summary");
  if (summaryEl) summaryEl.style.display = "flex";

  const valEl = document.getElementById("twr-pnl-val");
  const pctEl = document.getElementById("twr-pnl-pct");
  if (valEl) {
    valEl.textContent = pnlEur != null
      ? (pnlEur >= 0 ? "+" : "\u2212") + Math.abs(pnlEur).toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " \u20AC"
      : "\u2014";
    valEl.style.color = pnlEur == null ? "var(--txt2)" : (isPos ? "var(--g)" : "var(--r)");
  }
  if (pctEl) {
    pctEl.textContent = pnlPct != null
      ? (pnlPct >= 0 ? "+" : "") + pnlPct.toFixed(2).replace(".", ",") + " %"
      : "\u2014";
    pctEl.style.color = isPos ? "var(--g)" : "var(--r)";
  }

  /* ── Label de plage reelle ───────────────────────────────────────────────── */
  const fmtShort = iso => {
    const [y, m, d] = normDate(iso).split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("fr-FR", {day: "2-digit", month: "short", year: "numeric"});
  };
  const rangeEl = document.getElementById("twr-range-lbl");
  if (rangeEl) {
    let note = "";
    const startD   = normDate(series[0].date);
    const cutToday = todayISO();
    // Le 1er janvier est férié : la plage YTD commence au mieux le 2. Le
    // portefeuille n'est « ouvert le » que si toute sa courbe commence cette année.
    if (_perfRange === "YTD" && normDate(_perfFullSeries[0].date) >= cutToday.slice(0, 4) + "-01-01") {
      note = " \u00B7 portefeuille ouvert le " + fmtShort(startD);
    }
    rangeEl.textContent  = "Du " + fmtShort(series[0].date) + " au " + fmtShort(series[series.length - 1].date) + note;
    rangeEl.style.display = "block";
  }

  /* ── Labels axe X ────────────────────────────────────────────────────────── */
  const fmtLabel = d => {
    const nd = normDate(d);
    const [y, m, dd] = nd.split("-").map(Number);
    const dt = new Date(y, m - 1, dd);
    if (_perfRange === "1W" || _perfRange === "1M" || _perfRange === "YTD")
      return dt.toLocaleDateString("fr-FR", {day: "2-digit", month: "short"});
    return dt.toLocaleDateString("fr-FR", {month: "short", year: "2-digit"});
  };

  const labels   = dates.map(fmtLabel);
  const maxTicks = (_perfRange === "1W") ? 7
                 : (_perfRange === "1M") ? 6
                 : (_perfRange === "YTD") ? 8
                 : 10;

  /* ── Couleurs (identité « Carnet ») ──────────────────────────────────────────
     La courbe prend l'accent et une surface en dégradé ; le gain ou la perte se
     lit dans le résumé au-dessus, en vert ou en rouge, pas dans la couleur du
     trait. Les versements restent un pointillé discret. */
  const col       = carnetChartColors();
  const portColor = col.accent;
  const portFill  = carnetAreaFill(col.accent);

  /* ── Construction du graphique ───────────────────────────────────────────── */
  const c = _perfCanvas();
  // Remplacer la courbe de CE compte (celle qui occupe ce canvas), pas _ch.perf :
  // de retour sur l'accueil après un CTO, le PEA est revenu dans S mais _ch.perf
  // visait encore la courbe du CTO. Un changement de thème ou d'accent détruisait
  // celle-ci et butait sur celle du PEA (« Canvas is already in use ») : courbe
  // restée aux anciennes couleurs, plus aucun redessin jusqu'à la vue d'ensemble.
  if (_perfCharts[_compteActif]) _perfCharts[_compteActif].destroy();
  _perfCompteVu = _compteActif;   // ce canvas est désormais celui qu'on voit
  _ch.perf = _perfCharts[_compteActif] = new Chart(c, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          /* Dataset 0 — Versements cumules (escalier en pointille discret) */
          label:            _estCto() ? "Investi net" : "Versements cumulés",
          data:             depVals,
          borderColor:      col.txt2,
          backgroundColor:  "transparent",
          fill:             false,
          stepped:          "before",
          tension:          0,
          pointRadius:      0,
          pointHoverRadius: 4,
          borderWidth:      1.3,
          borderDash:       [4, 4],
          order:            2
        },
        {
          /* Dataset 1 — Valeur portefeuille (accent + surface en degrade) */
          label:            "Valeur du portefeuille",
          data:             portVals,
          borderColor:      portColor,
          backgroundColor:  portFill,
          fill:             "start",
          tension:          0.2,
          pointRadius:      0,
          pointHoverRadius: 4,
          pointHoverBackgroundColor: portColor,
          borderWidth:      2,
          order:            1
        },
        ...(function(){
          /* Datasets benchmarks (CAC 40, S&P 500, World, titres ajoutés) si actifs */
          const out = [];
          _benchActifs().forEach(bench => {
            const hist = _benchHistory[bench.cle];
            if (!hist) return;
            // syntheticStart : "achat" virtuel d'un portefeuille de meme valeur au
            // 1er jour visible (sinon en YTD le benchmark demarre trop haut car il
            // a accumule depuis la 1ere transaction de l'historique)
            const synStart = (dates.length > 0 && portVals[0] != null && portVals[0] > 0)
              ? {date: dates[0], amount: portVals[0]}
              : null;
            const benchVals = _buildBenchSeries(hist, dates, S.transactions || [], synStart);
            out.push({
              label:            bench.nom,
              data:             benchVals,
              borderColor:      bench.couleur,
              backgroundColor:  "transparent",
              fill:             false,
              tension:          0.15,
              pointRadius:      0,
              pointHoverRadius: 4,
              borderWidth:      1.8,
              spanGaps:         true,
              order:            3
            });
          });
          return out;
        })()
      ]
    },
    options: {
      responsive:          true,
      maintainAspectRatio: false,
      interaction:         {mode: "index", intersect: false},
      plugins: {
        legend: {
          display: true,
          align:   "end",
          labels:  {
            font:      {size: 11, family: "Onest"},
            padding:   16
          }
        },
        tooltip: {
          callbacks: {
            /* Le jour exact du point (l'axe n'écrit que « nov. 25 » en 6M et Max) */
            title: items => {
              if (!items.length) return "";
              const [y, m, d] = normDate(dates[items[0].dataIndex]).split("-").map(Number);
              return new Date(y, m - 1, d).toLocaleDateString("fr-FR", {weekday: "short", day: "numeric", month: "short", year: "numeric"});
            },
            label: ctx => {
              const v   = ctx.raw;
              const idx = ctx.dataIndex;
              if (ctx.datasetIndex === 0) {
                return (_estCto() ? " Investi net : " : " Versements : ") + v.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " \u20AC";
              }
              if (ctx.datasetIndex > 1) return " " + ctx.dataset.label + " : " + v.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " \u20AC";
              /* Dataset 1 = valeur portfolio */
              const dep   = depVals[idx] || 0;
              const delta = v - dep;
              const dp    = dep > 0 ? ((delta / dep) * 100).toFixed(2).replace(".", ",") : "0,00";
              const sign  = delta >= 0 ? "+" : "\u2212";
              return [
                " Valeur    : " + v.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " \u20AC",
                " \u00C9cart     : " + sign + Math.abs(delta).toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " \u20AC (" + (delta >= 0 ? "+" : "") + dp + " %)"
              ];
            }
          }
        }
      },
      scales: {
        x: {
          ticks: {maxTicksLimit: maxTicks, maxRotation: 0, font: {size: 10.5, family: "Onest"}},
          grid:  {display: false}
        },
        y: {
          ticks: {maxTicksLimit: 6, callback: v => v.toLocaleString("fr-FR", {maximumFractionDigits: 0}) + "\u00A0\u20AC", font: {size: 10.5, family: "Onest"}}
        }
      }
    }
  });
}

/* ─────────────────────────────────────────────────────────────────────────
   VUE D'ENSEMBLE (pane-dash) : répartition + série partagée avec l'accueil
   La courbe « Évolution du capital » est celle de l'ex-onglet Performance
   (drawPerfChart). La répartition prend la même base que la colonne de
   l'onglet Positions (computePos, valeur des titres, hors espèces).
───────────────────────────────────────────────────────────────────────── */
let _perfHistPromise = null;     /* un seul chargement d'historique à la fois */

/** Série complète du PEA ; charge l'historique la première fois (même cache
    que l'onglet Performance). Promesse de la série, ou de null. */
function perfSeriesAsync() {
  if (_perfHistory) {
    if (!_perfFullSeries) _perfFullSeries = buildTwrSeries(_perfHistory);
    return Promise.resolve(_perfFullSeries);
  }
  if (!(S.transactions || []).some(t => t.type === "Achat")) return Promise.resolve(null);
  const gen = _cptGen;
  if (!_perfHistPromise) {
    _perfHistPromise = loadPerfHistory()
      .then(h => { if (h && gen === _cptGen) { _perfHistory = h; _perfFullSeries = null; } return h; })
      .catch(() => null)
      .finally(() => { _perfHistPromise = null; });
  }
  return _perfHistPromise.then(h => {
    if (!h || gen !== _cptGen) return null;
    if (!_perfFullSeries) _perfFullSeries = buildTwrSeries(_perfHistory);
    return _perfFullSeries;
  });
}

/** Ce qui est propre à la vue d'ensemble. La courbe et les plus/moins-values
    réalisées (ex-onglet Performance) sont dessinées par renderPerf(). */
function dashRenderOverview() {
  dashRenderRep();
}

function dashRenderRep() {
  const box = document.getElementById("dash-rep");
  if (!box) return;
  const eps = S.positions.map(p => ({ p, e: computePos(p) }));
  if (!eps.length) {
    box.innerHTML = `<div class="m-empty">Aucune ligne en portefeuille.</div>`;
    return;
  }
  // Même base que la colonne « Répartition » de l'onglet Positions
  const ti = eps.reduce((s, x) => s + x.e.inv, 0);
  const tv = eps.reduce((s, x) => x.e.val != null ? s + x.e.val : s, 0);
  const rows = eps.map(({ p, e }) => ({
    nom: p.name || p.ticker,
    r: (tv > 0 && e.val != null) ? e.val / tv * 100 : (ti > 0 ? e.inv / ti * 100 : 0),
  })).sort((a, b) => b.r - a.r);
  box.innerHTML = rows.map(x => `<div class="rep-row">
      <span class="rep-nm" title="${escHtml(x.nom)}">${escHtml(x.nom)}</span>
      <span class="rep-p">${x.r.toFixed(1).replace(".", ",")}&nbsp;%</span>
      <div class="rep-bar"><i style="width:${Math.max(0, Math.min(100, x.r)).toFixed(1)}%"></i></div>
    </div>`).join("");
}

/** Un <canvas> garde les couleurs du moment où il a été dessiné : on redessine
    la courbe du Carnet quand le thème ou la couleur d'accent change. */
function carnetRedrawCharts() {
  if (_ch.perf && typeof drawPerfChart === "function") drawPerfChart();
  if (typeof smRedessiner === "function") smRedessiner();
}
new MutationObserver(() => {
  clearTimeout(carnetRedrawCharts._t);
  carnetRedrawCharts._t = setTimeout(carnetRedrawCharts, 60);
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });

/* ─────────────────────────────────────────────────────────────────────────
   POINT D'ENTREE : appele par goTab("dash") (vue d'ensemble, ex-onglet Performance)
───────────────────────────────────────────────────────────────────────── */
async function renderPerf() {
  // La courbe de ce compte, jamais celle du compte affiché juste avant
  _perfMontrerCompte();
  // Restaure les prefs benchmarks et branche les checkboxes
  _initBenchmarkUi();
  // Restaure la plage YTD/MAX sauvegardee
  try {
    const savedRange = (S.uiPrefs && S.uiPrefs.perfRange) || "MAX";
    if (["1W","1M","6M","YTD","MAX"].includes(savedRange)) _perfRange = savedRange;
  } catch(e) {}

  // PV réalisées : données issues uniquement des transactions, rendu immédiat
  renderRealizedPnl();

  const cutToday = todayISO();
  const txs = S.transactions.filter(t =>
    (t.type === "Achat" || t.type === "Vente") && normDate(t.date) <= cutToday
  );
  if (!txs.length) {
    document.getElementById("perf-nodata").style.display = "block";
    return;
  }

  const loadEl  = document.getElementById("perf-loading");
  const loadTxt = document.getElementById("perf-loading-txt");
  if (loadEl)  loadEl.style.display  = "block";
  if (loadTxt) loadTxt.textContent   = "Chargement de l'historique…";

  const gen = _cptGen;
  const history = await loadPerfHistory();
  if (gen !== _cptGen) return;   // autre compte affiché entre-temps : il a lancé son propre rendu
  if (loadEl) loadEl.style.display = "none";

  _perfHistory    = history;
  _perfFullSeries = null;   /* forcer la reconstruction */

  if (!history) {
    document.getElementById("perf-nodata").style.display = "block";
    document.getElementById("perf-nodata").textContent =
      "Historique indisponible. Vérifie ta connexion à internet, puis clique sur Actualiser.";
  } else {
    document.getElementById("perf-nodata").style.display = "none";
    setPerfRange(_perfRange);
  }
}

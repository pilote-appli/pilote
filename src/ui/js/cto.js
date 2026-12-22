/* Modules CTO et Crypto, plans d'épargne programmés, testsPlans() (docs/modules/cto.md, crypto.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE CTO (comptes-titres ordinaires, 4.4.0)
   Plusieurs CTO par utilisateur, chacun avec son courtier (cto.py, cto.json).
   Aucun écran propre : chaque CTO a sa section dans la barre latérale
   (4.4.2, _navBlocs), qui montre les écrans du PEA sur lui (« Compte actif »,
   près de S). Ce bloc :
   * range et remet les données (_cptBasculer) quand on entre ou sort d'un
     onglet CTO, avec ses caches (historique Yahoo) ;
   * déduit les versements d'un CTO de ses ordres (ctoDepotsDeduits) : ses
     espèces ne sont pas suivies (le compte espèces de Trade Republic sert de
     compte courant), et le calcul du PEA (valeur, plus-value, courbe,
     comparaisons) reste juste avec des espèces à zéro ;
   * écrit cto.json (ctoPersist), jamais pea_data.json ;
   * importe l'export CSV de Trade Republic (ctoImport*), règle les plans
     d'investissement (ctoPlans*), alimente l'accueil et le Patrimoine.
   ══════════════════════════════════════════════════════════════════════════ */

let CTO = null;               // {comptes, actif, _nid} lu dans cto.json
let _ctoBootstrapped = false;
let _ctoSyncTimer = null, _ctoSyncBadge = false;
let _ctoVideVoulu = false;    // supprimer son dernier CTO : écriture d'un état vide voulue
const _ctoCaches = {};        // historique Yahoo par compte, gardé d'une bascule à l'autre
window._ctoPv = {};           // dernier résumé de chaque CTO affiché

function ctoApi() { return (window.pywebview && pywebview.api && pywebview.api.load_cto) ? pywebview.api : null; }
function ctoComptes() { return (CTO && CTO.comptes) || []; }
function ctoCompte(id) { return ctoComptes().find(c => c.id === id) || null; }
/* Nom de la section d'un CTO dans la barre latérale : « CTO » suivi de son
   nom, sauf s'il commence déjà par CTO (« CTO TR » reste « CTO TR ») */
function ctoNomSection(c) {
  const nom = String((c && c.nom) || "").trim();
  return /^cto\b/i.test(nom) ? nom : "CTO " + nom;
}
/* Le CTO que montre la section : le dernier choisi, sinon le premier */
function ctoActifId() {
  if (!CTO) return "";
  if (CTO.actif && ctoCompte(CTO.actif) && !ctoEstCrypto(ctoCompte(CTO.actif))) return CTO.actif;
  return ctoComptesTitres().length ? ctoComptesTitres()[0].id : "";
}
/* ── Crypto (31/10/2026) : un compte de cto.json marqué « crypto », montré
   dans sa propre section (onglets crypto-*), jamais parmi les CTO ── */
function ctoEstCrypto(c) { return !!(c && c.crypto); }
function cryptoCompte() { return ctoComptes().find(ctoEstCrypto) || null; }
function ctoComptesTitres() { return ctoComptes().filter(c => !ctoEstCrypto(c)); }
function _estCrypto() { return _estCto() && ctoEstCrypto(ctoCompte(_compteActif)); }
/* Cotations en euros vérifiées chez Yahoo le 31/10/2026. `y` : symbole Yahoo
   quand il diffère (Uniswap). Shiba Inu écarté : son cours (0,00001 €) est
   arrondi à 0 par le serveur. Une autre crypto se tape « XXX-EUR ». */
const CRYPTO_CATALOGUE = [
  ["BTC", "Bitcoin"], ["ETH", "Ethereum"], ["SOL", "Solana"], ["XRP", "XRP"], ["BNB", "BNB"],
  ["ADA", "Cardano"], ["DOGE", "Dogecoin"], ["TRX", "Tron"], ["LINK", "Chainlink"], ["AVAX", "Avalanche"],
  ["XLM", "Stellar"], ["BCH", "Bitcoin Cash"], ["LTC", "Litecoin"], ["DOT", "Polkadot"], ["HBAR", "Hedera"],
  ["UNI", "Uniswap", "UNI7083"], ["AAVE", "Aave"], ["ETC", "Ethereum Classic"], ["ATOM", "Cosmos"],
  ["ICP", "Internet Computer"], ["FIL", "Filecoin"], ["ALGO", "Algorand"], ["XTZ", "Tezos"],
].map(([sym, nom, y]) => ({ sym, nom, ticker: (y || sym) + "-EUR" }));
/* Cotation d'une crypto d'un relevé : faux ISIN de Trade Republic (« XF000 »
   + symbole : XF000BTC0017), sinon son nom ou son symbole (« BTC », comme
   l'écrivent Binance, Coinbase, Kraken… : releves_crypto.py) ; "" si inconnue */
function cryptoCatalogueDe(isin, nom) {
  const m = /^XF000([A-Z]{2,5}?)0/.exec(String(isin || "").toUpperCase());
  const n = String(nom || "").trim().toLowerCase();
  return CRYPTO_CATALOGUE.find(x => (m && x.sym === m[1]) || (n && (x.nom.toLowerCase() === n || x.sym.toLowerCase() === n))) || null;
}
function cryptoTickerDe(isin, nom) {
  const c = cryptoCatalogueDe(isin, nom);
  if (c) return c.ticker;
  const m = /^XF000([A-Z]{2,5}?)0/.exec(String(isin || "").toUpperCase());
  if (m) return m[1] + "-EUR";
  const sym = String(nom || "").trim().toUpperCase();
  return /^[A-Z0-9]{2,10}$/.test(sym) ? sym + "-EUR" : "";
}

/* Les données d'un CTO : celles de S s'il est affiché, sinon celles rangées */
function ctoEtat(id) { return (_estCto() && id === _compteActif) ? S : ctoCompte(id); }

/* Un compte lu ou créé : toutes les clés du PEA, sans versements (déduits) */
function ctoNormaliser(c) {
  CPT_CLES.forEach(k => { if (k !== "depots" && !Array.isArray(c[k])) c[k] = []; });
  delete c.depots;
  c.depotsPrevus = [];
  c.divHist = [];
  c.prefs = c.prefs || {};
  c._nid = Object.assign({ pos: 1, tx: 1, wish: 1, dep: 1, div: 1, divf: 1, rule: 1 }, c._nid || {});
  return c;
}

/* Une seule lecture même si la section CTO et la section Crypto la demandent
   ensemble au lancement */
let _ctoLecture = null;
function ctoBootstrap() {
  if (!_ctoLecture) _ctoLecture = _ctoLire().finally(() => { _ctoLecture = null; });
  return _ctoLecture;
}
async function _ctoLire() {
  if (_ctoBootstrapped) return;
  const api = ctoApi();
  if (!api) return;
  try {
    const r = await api.load_cto();
    if (!r || !r.ok || !r.data) throw new Error((r && r.error) || "lecture impossible");
    CTO = r.data;
    CTO.comptes = (CTO.comptes || []).map(ctoNormaliser);
    CTO._nid = Object.assign({ compte: 1 }, CTO._nid || {});
    _ctoBootstrapped = true;   // la lecture a réussi : l'écriture est permise
    ctoSyncWidgets();
    // Une section par CTO : la barre, dessinée avant cette lecture, n'en avait qu'une
    if (ctoComptes().length && document.getElementById("app-sidebar")) _reconstruireSidebar();
    else if (typeof peRenderBadges === "function") peRenderBadges();
  } catch (e) {
    console.warn("[cto] lecture KO:", e);
  }
}

/* ── Compte actif : bascule ─────────────────────────────────────────────── */

/* Met dans S le compte id (« pea » ou un CTO) et range celui qui y était.
   Synchrone : rien ne peut s'intercaler entre le rangement et l'installation. */
function _cptBasculer(id) {
  if (id === _compteActif) return;
  if (id !== "pea" && !ctoCompte(id)) return;
  _ctoCaches[_compteActif] = { h: _perfHistory };
  // 1. Ranger le compte affiché
  if (_estCto()) {
    const c = ctoCompte(_compteActif);
    if (c) { CPT_CLES.forEach(k => { if (k !== "depots") c[k] = S[k] || []; }); c._nid = { ...NID }; }
    delete S.depots;   // l'accesseur des versements déduits
  } else {
    _peaHorsEcran = {};
    CPT_CLES.forEach(k => { _peaHorsEcran[k] = S[k]; });
    _peaHorsEcran._nid = NID;
  }
  // 2. Installer l'autre
  if (id === "pea") {
    const P = _peaHorsEcran;
    CPT_CLES.forEach(k => { S[k] = P[k]; });
    NID = P._nid;
    _peaHorsEcran = null;
  } else {
    const c = ctoCompte(id);
    CPT_CLES.forEach(k => { if (k !== "depots") S[k] = c[k] || []; });
    S.depotsPrevus = [];
    S.divHist = [];
    NID = { ...c._nid };
  }
  _compteActif = id;
  _cptGen++;
  if (id !== "pea") ctoInstallerDepots();
  document.body.classList.toggle("cpt-crypto", _estCrypto());
  // 3. Caches et brouillons propres au compte
  _perfHistory = (_ctoCaches[id] && _ctoCaches[id].h) || null;
  _perfFullSeries = null;
  _perfHistPromise = null;
  _dashPerfAsked = false; _dashPerfDone = false;
  _pacBudget = null; _pacDernier = null;
  _soBudget = null; _soGratuit = null; _soPasser = null;
  _soEd = { id: null, nom: "", lignes: [] };
  document.body.classList.toggle("cpt-cto", id !== "pea");
  ctoLibelles();
  ctoCartesStrategie();
  // Tous les écrans du compte : plusieurs onglets (Positions, Transactions,
  // Wishlist) ne se redessinent pas à l'ouverture et montreraient l'autre compte
  renderAll();
}

/* S.depots d'un CTO affiché : déduits de ses ordres à chaque lecture, jamais
   enregistrés (une écriture est sans effet). Non énumérable : pushUndo ne le
   copie pas, undoLast le réinstalle. */
function ctoInstallerDepots() {
  Object.defineProperty(S, "depots", {
    configurable: true, enumerable: false,
    get: () => ctoDepotsDeduits(S), set: () => {},
  });
}
/* Un achat est un apport de son montant (frais compris), une vente et un
   dividende un retrait de ce qu'ils ont rapporté : les espèces du CTO restent à
   zéro et sa plus-value vaut valeur − (achats − ventes − dividendes). Mêmes
   montants que computeCash et buildTwrSeries (brutOrdre), dates passées. */
function ctoDepotsDeduits(e) {
  const cut = todayISO(), out = [];
  (e.transactions || []).forEach(t => {
    const d = normDate(t.date);
    if (!d || d > cut) return;
    if (t.type === "Achat") out.push({ id: "a" + t.id, date: d, amount: brutOrdre(t) + (t.frais || 0), note: "" });
    else if (t.type === "Vente") out.push({ id: "v" + t.id, date: d, amount: -(brutOrdre(t) - (t.frais || 0)), note: "" });
  });
  (e.divReceived || []).forEach(x => {   // reçus seulement (FIN-04)
    if (x.date && x.montant && normDate(x.date) <= cut)
      out.push({ id: "d" + x.id, date: normDate(x.date), amount: -x.montant, note: "" });
  });
  return out;
}

/* Libellés écrits pour le PEA ([data-cto] : le texte pour un CTO,
   [data-crypto] : pour le portefeuille crypto, s'il diffère) */
function ctoLibelles() {
  document.querySelectorAll("[data-cto]").forEach(el => {
    if (_estCto()) {
      if (el.dataset.pea == null) el.dataset.pea = el.textContent;
      el.textContent = (_estCrypto() && el.dataset.crypto) || el.dataset.cto;
    } else if (el.dataset.pea != null) {
      el.textContent = el.dataset.pea;
    }
  });
}

/* Avant d'afficher un onglet (goTab d'origine) : [pane à montrer, onglet].
   « cto-pos » (ou « cto-pos@c2 », tuile d'un CTO précis) met le CTO choisi
   dans S et montre pane-pos ; tout autre onglet remet le PEA. */
function ctoAvantOnglet(n) {
  const [base, id] = String(n).split("@");
  // Section Crypto : « crypto-pos » montre pane-pos sur le compte crypto
  if (base.startsWith("crypto-")) {
    const c = cryptoCompte();
    if (!c) {
      _cptBasculer("pea");
      const note = document.getElementById("crypto-vide-note");
      if (note) note.textContent = _ctoBootstrapped ? "" : "Fichier des comptes pas encore lu : réessaie dans un instant.";
      return ["crypto-vide", base];
    }
    _cptBasculer(c.id);
    return [base.slice(7), base];
  }
  if (!base.startsWith("cto-")) { _cptBasculer("pea"); return [n, n]; }
  if (id && CTO && ctoCompte(id)) CTO.actif = id;
  const actif = ctoActifId();
  if (!actif) {
    _cptBasculer("pea");
    const note = document.getElementById("cto-vide-note");
    if (note) note.textContent = _ctoBootstrapped ? "" : "Fichier des CTO pas encore lu : réessaie dans un instant.";
    return ["cto-vide", base];
  }
  _cptBasculer(actif);
  return [base.slice(4), base];
}

/* ── Enregistrement ─────────────────────────────────────────────────────── */

/* L'état complet à écrire : le CTO affiché vient de S */
function ctoInstantane() {
  const comptes = ctoComptes().map(c => {
    if (!(_estCto() && c.id === _compteActif)) return c;
    const x = { ...c };
    CPT_CLES.forEach(k => { if (k !== "depots") x[k] = S[k] || []; });
    x._nid = { ...NID };
    return x;
  }).map(c => { const x = { ...c }; delete x.depots; delete x.depotsPrevus; delete x.divHist; return x; });
  return { ...CTO, comptes };
}
function ctoPersist(badge) {
  if (!_ctoBootstrapped) {
    _alerteEnregistrement("CTO non enregistré : son fichier n'a pas pu être lu au démarrage. Relance Pilote.");
    return;
  }
  if (badge) _ctoSyncBadge = true;
  clearTimeout(_ctoSyncTimer);
  _ctoSyncTimer = setTimeout(ctoEcrire, 400);
  if (typeof peRenderBadges === "function") peRenderBadges();   // un import peut valider un achat programmé
}
async function ctoEcrire() {
  clearTimeout(_ctoSyncTimer);
  _ctoSyncTimer = null;
  const badge = _ctoSyncBadge;
  _ctoSyncBadge = false;
  const api = ctoApi();
  if (!api || !_ctoBootstrapped) return;
  try {
    const w = await api.save_cto(ctoInstantane(), _ctoVideVoulu);
    if (!w || !w.ok) throw new Error((w && w.error) || "écriture refusée");
    _ctoVideVoulu = false;
    if (badge && !w.gele) flash();
    // Réglages communs (corrections d'Expositions…) : dans le fichier du PEA
    if (typeof _enregistrerUiPrefs === "function") _enregistrerUiPrefs();
  } catch (e) {
    _alerteEnregistrement("Enregistrement du CTO impossible : " + ((e && e.message) || e));
  }
}
_vidangeurs.push(async () => { if (_ctoSyncTimer) await ctoEcrire(); });

/* ── Cours des comptes non affichés ──────────────────────────────────────── */

/* Tickers du PEA (s'il est rangé) et des CTO non affichés, pour fetchLocalCours */
function ctoAutresTickers() {
  const out = [];
  const ajoute = e => {
    (e.positions || []).forEach(p => p.ticker && out.push(p.ticker));
    (e.wishlist || []).forEach(w => w.ticker && out.push(w.ticker));
    tickersVendusAujourdhui(e).forEach(t => out.push(t));
  };
  if (_peaHorsEcran) ajoute(_peaHorsEcran);
  ctoComptes().forEach(c => { if (!(_estCto() && c.id === _compteActif)) ajoute(c); });
  return out;
}
/* Les cours reçus, recopiés sur les positions rangées (comme applyCoursData) */
function ctoAppliquerCours(prices) {
  const maj = e => (e.positions || []).forEach(p => {
    const dot = versYahoo(p.ticker);
    const v = prices[p.ticker] || prices[dot] || prices[p.ticker.includes(":") ? p.ticker.split(":")[1] : p.ticker];
    if (v > 0) p.cours = v;
    else if (_estHorsEuro(p.ticker)) p.cours = null;   // cours hors euro (FIN-05)
  });
  if (_peaHorsEcran) maj(_peaHorsEcran);
  ctoComptes().forEach(c => { if (!(_estCto() && c.id === _compteActif)) maj(c); });
}

/* ── Chiffres d'un CTO ──────────────────────────────────────────────────── */

/* Le seul calcul des chiffres d'un CTO : ses cartes, sa tuile d'accueil et
   sa ligne du Patrimoine le lisent. Mêmes fonctions que le PEA (computePos,
   versements déduits). valeur : titres seuls ; null tant qu'un cours manque. */
function ctoResume(id) {
  const e = ctoEtat(id);
  if (!e) return null;
  const cut = todayISO();
  let titres = 0, investi = 0, n = 0, complet = true;
  (e.positions || []).forEach(p => {
    const x = computePos(p, e.transactions || []);
    if (x.qty <= 0.0001) return;
    n++;
    investi += x.inv;
    if (x.val != null) titres += x.val; else complet = false;
  });
  let frais = 0, offert = 0;
  (e.transactions || []).forEach(t => {
    if (normDate(t.date) > cut) return;
    frais += t.frais || 0;
    if (t.type === "Achat" && (t.origine === "saveback" || t.origine === "offert")) offert += brutOrdre(t);
  });
  const dividendes = (e.divReceived || [])
    .filter(d => d.date && normDate(d.date) <= cut).reduce((s, d) => s + (d.montant || 0), 0);
  const investiNet = Math.round(ctoDepotsDeduits(e).reduce((s, d) => s + d.amount, 0) * 100) / 100;
  const valeur = complet ? Math.round(titres * 100) / 100 : null;
  const pv = valeur != null ? Math.round((valeur - investiNet) * 100) / 100 : null;
  // Le % se mesure sur tout ce qui a été acheté (frais compris), comme celui
  // du PEA sur tous les versements : sur l'« investi net », d'où chaque vente
  // est retirée, il gonflait après une vente (+28,57 % au lieu de +20 %)
  const achats = Math.round(ctoDepotsDeduits(e).filter(d => d.amount > 0).reduce((s, d) => s + d.amount, 0) * 100) / 100;
  // « Lignes actuelles » (façon Trade Republic) : valeur des lignes encore
  // détenues − leur prix de revient (frais d'achat compris) ; ventes et
  // dividendes n'y comptent pas
  const pvLignes = valeur != null ? Math.round((titres - investi) * 100) / 100 : null;
  return { valeur, titres, investi, investiNet, achats, pv, n, frais, dividendes, offert,
           pvPct: (pv != null && achats > 0) ? pv / achats * 100 : null,
           pvLignes, pvLignesPct: (pvLignes != null && investi > 0) ? pvLignes / investi * 100 : null };
}

/* ══ PLAN D'ÉPARGNE (4.4.40) : achats programmés du PEA et de chaque CTO ═══
   Un plan : { id, ticker, montant, rythme (hebdo|2sem|mois|trim), debut,
   faites: [échéances théoriques traitées], prochaine }. Une échéance passe le
   jour de bourse suivant si la bourse est fermée (Euronext : week-ends,
   1er janvier, Vendredi saint, lundi de Pâques, 1er mai, 25 et 26 décembre).
   Elle attend d'être validée au cours payé, ou « Pas passé ». Un achat du même
   titre entre la veille et 5 jours après la vaut validation (import du CSV).
   `prochaine` est écrite pour agenda.py, qui ne refait pas ce calcul. */
const PE_RYTHMES = { hebdo: "Chaque semaine", "2sem": "Toutes les 2 semaines", mois: "Chaque mois", trim: "Chaque trimestre" };

function _peIso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function _peDate(iso) { const [y, m, j] = iso.split("-").map(Number); return new Date(y, m - 1, j); }
function _pePaques(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mois - 1, jour);
}
function peJourDeBourse(d) {
  const y = d.getFullYear(), md = (d.getMonth() + 1) * 100 + d.getDate();
  if (d.getDay() === 0 || d.getDay() === 6) return false;
  if ([101, 501, 1225, 1226].includes(md)) return false;
  const p = _pePaques(y), t = d.getTime();
  return t !== new Date(y, p.getMonth(), p.getDate() - 2).getTime() && t !== new Date(y, p.getMonth(), p.getDate() + 1).getTime();
}
/* Le jour où l'achat passe : le jour prévu, ou le jour de bourse suivant */
function peJourEffectif(iso) {
  const d = _peDate(iso);
  while (!peJourDeBourse(d)) d.setDate(d.getDate() + 1);
  return _peIso(d);
}
/* Échéance n° k (théorique) : même jour du mois (ramené à la fin d'un mois court) */
function _peEcheance(plan, k) {
  const d = _peDate(plan.debut);
  if (plan.rythme === "hebdo" || plan.rythme === "2sem") {
    d.setDate(d.getDate() + k * (plan.rythme === "hebdo" ? 7 : 14));
    return _peIso(d);
  }
  const pas = plan.rythme === "trim" ? 3 : 1, jour = d.getDate();
  const x = new Date(d.getFullYear(), d.getMonth() + k * pas, 1);
  x.setDate(Math.min(jour, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
  return _peIso(x);
}
/* Un achat du titre déjà saisi autour de ce jour (validé, ou importé) */
function _peDejaAchete(etat, plan, theo, jour) {
  const d = _peDate(jour);
  const de = _peIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
  const a = _peIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 5));
  return (etat.transactions || []).some(t => t.type === "Achat" && t.asset === plan.ticker
    && ((t.planId === plan.id && t.planEch === theo) || (normDate(t.date) >= de && normDate(t.date) <= a)));
}
/* Échéances à valider d'un compte : [{ plan, theo, jour }], plus anciennes d'abord */
function peEnAttente(etat) {
  const auj = todayISO(), out = [];
  ((etat && etat.plansProg) || []).forEach(plan => {
    for (let k = 0; k < 400; k++) {
      const theo = _peEcheance(plan, k), jour = peJourEffectif(theo);
      if (jour > auj) break;
      if ((plan.faites || []).includes(theo) || _peDejaAchete(etat, plan, theo, jour)) continue;
      out.push({ plan, theo, jour });
    }
  });
  return out.sort((a, b) => a.jour.localeCompare(b.jour));
}
function peProchaine(plan) {
  const auj = todayISO();
  for (let k = 0; k < 400; k++) { const j = peJourEffectif(_peEcheance(plan, k)); if (j > auj) return j; }
  return null;
}
/* Tous les comptes : [{ id ("pea" ou id du CTO), nom, etat }] */
function peComptes() {
  const out = [];
  const pea = _etatPea();
  if (pea) out.push({ id: "pea", nom: "PEA", etat: pea });
  // Pas le portefeuille crypto : sa section n'a pas d'onglet Plan d'épargne
  if (typeof ctoComptesTitres === "function")
    ctoComptesTitres().forEach(c => out.push({ id: c.id, nom: ctoNomSection(c), etat: ctoEtat(c.id) }));
  return out;
}

/* Pastilles : en-tête de la section et onglet Plan d'épargne de chaque compte */
function peRenderBadges() {
  peComptes().forEach(({ id, etat }) => {
    ((etat && etat.plansProg) || []).forEach(p => { p.prochaine = peProchaine(p); });   // pour agenda.py, à la prochaine écriture
    const n = peEnAttente(etat).length;
    const sec = id === "pea" ? "sec-pea" : "sec-cto@" + id;
    const tab = id === "pea" ? "strat" : "cto-strat@" + id;
    [`.sb-sec-btn[data-sec-btn="${sec}"]`, `.sb-item[data-tab="${tab}"]`].forEach(sel => {
      const el = document.querySelector(sel);
      if (!el) return;
      let b = el.querySelector(".pe-sb-n");
      if (!b) { b = document.createElement("span"); b.className = "ac-sb-n pe-sb-n"; el.appendChild(b); }
      b.hidden = !n;
      b.textContent = n;
      b.title = n + (n > 1 ? " achats programmés à valider" : " achat programmé à valider");
    });
  });
}

function pePage(page) {
  const p = _cptPrefs();
  if (page) p.pePage = page;
  const prog = (p.pePage || "prog") === "prog";
  document.getElementById("pe-prog").style.display = prog ? "" : "none";
  document.getElementById("pe-equil").style.display = prog ? "none" : "";
  document.getElementById("pe-btn-prog").classList.toggle("active", prog);
  document.getElementById("pe-btn-equil").classList.toggle("active", !prog);
}

function _peNomDans(etat, ticker) {
  const p = ((etat && etat.positions) || []).find(x => x.ticker === ticker);
  return p ? (p.name || p.ticker) : ticker;
}
function _peNom(ticker) { return _peNomDans(S, ticker); }
function _peCours(ticker) {
  const p = (S.positions || []).find(x => x.ticker === ticker);
  return p && p.cours > 0 ? p.cours : null;
}
function _peFrais(montant) {
  const cfg = typeof pacCfg === "function" ? pacCfg() : null;
  const tarif = cfg && cfg.tarif;
  if (!tarif) return 0;
  return tarif.plan != null ? tarif.plan : courtageOrdre(montant, tarif, !_estCto());
}
const _peFd = iso => iso.split("-").reverse().join("/");

function peRender() {
  if (!document.getElementById("pe-prog")) return;
  pePage();
  const plans = S.plansProg || (S.plansProg = []);
  // Prochaine date, pour agenda.py
  plans.forEach(p => { p.prochaine = peProchaine(p); });
  const att = peEnAttente(S);
  const nb = document.getElementById("pe-btn-n");
  nb.hidden = !att.length; nb.textContent = att.length;
  document.getElementById("pe-attente-card").style.display = att.length ? "" : "none";
  document.getElementById("pe-attente").innerHTML = att.map(e => `
    <div class="pe-ligne">
      <div><b>${escHtml(_peNom(e.plan.ticker))}</b> · ${eur(e.plan.montant)}<br>
        <span class="pac-dim">${_peFd(e.jour)}${e.jour !== e.theo ? " (prévu le " + _peFd(e.theo) + ", bourse fermée)" : ""}</span></div>
      <div class="pe-acts">
        <button class="btn btn-sm btn-ghost" onclick="pePasPasse(${e.plan.id}, '${e.theo}')">Pas passé</button>
        <button class="btn btn-sm btn-primary" onclick="peOuvrirValider(${e.plan.id}, '${e.theo}', '${e.jour}')">Saisir le cours payé</button>
      </div>
    </div>`).join("");
  const liste = document.getElementById("pe-liste");
  if (!plans.length) {
    liste.innerHTML = `<div class="m-empty">${pilouVide("pensif", "costard")}Aucun achat programmé. Ajoute ton premier plan : Pilote te préviendra le jour de l'achat pour que tu saisisses le cours payé.</div>`;
  } else {
    const total = plans.reduce((s, p) => s + p.montant * ({ hebdo: 52, "2sem": 26, mois: 12, trim: 4 }[p.rythme] || 12) / 12, 0);
    liste.innerHTML = `<div class="tw"><table><thead><tr><th>Actif</th><th>Montant</th><th>Rythme</th><th>Parts prévues</th><th>Prochain achat</th><th></th></tr></thead><tbody>
      ${plans.map(p => {
        const c = _peCours(p.ticker);
        return `<tr><td>${escHtml(_peNom(p.ticker))}</td><td>${eur(p.montant)}</td><td>${PE_RYTHMES[p.rythme] || ""}</td>
          <td>${c ? "≈ " + fmtQte(p.montant / c) : "—"}</td><td>${p.prochaine ? _peFd(p.prochaine) : "—"}</td>
          <td class="m-acts"><button class="m-iconbtn" title="Modifier" onclick="peOuvrirPlan(${p.id})"><i class="ph ph-pencil-simple"></i></button>
          <button class="m-iconbtn" title="Supprimer" onclick="peSupprimer(${p.id})"><i class="ph ph-trash"></i></button></td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="m-note">Environ ${eur(total)} par mois. Rappel dans ton calendrier : <a href="#" onclick="goTab('ag-notifs');return false">Agenda › Notifications</a>.</p>`;
  }
  peRenderBadges();
}

let _peEdit = null;
function peOuvrirPlan(id) {
  const lignes = (S.positions || []).filter(p => p.ticker);
  if (!lignes.length) { showToastModern("Ajoute d'abord la ligne dans Positions : le plan achète un titre du compte.", "warn"); return; }
  _peEdit = id;
  const p = id ? S.plansProg.find(x => x.id === id) : null;
  document.getElementById("pe-plan-titre").textContent = p ? "Modifier l'achat programmé" : "Nouvel achat programmé";
  document.getElementById("pe-actif").innerHTML = lignes.map(x =>
    `<option value="${escHtml(x.ticker)}">${escHtml(x.name || x.ticker)}</option>`).join("");
  if (p) document.getElementById("pe-actif").value = p.ticker;
  document.getElementById("pe-montant").value = p ? p.montant : "";
  document.getElementById("pe-rythme").value = p ? p.rythme : "mois";
  document.getElementById("pe-debut").value = p ? p.debut : todayISO();
  peApercuParts();
  openOvTop("ov-pe-plan");
}
function peApercuParts() {
  const m = parseFloat(document.getElementById("pe-montant").value);
  const c = _peCours(document.getElementById("pe-actif").value);
  document.getElementById("pe-parts").textContent = m > 0 && c
    ? "Au cours actuel (" + eur3(c) + ") : ≈ " + fmtQte(m / c) + " part" + (m / c >= 2 ? "s" : "") + " à chaque achat." : "";
}
function peEnregistrerPlan() {
  const ticker = document.getElementById("pe-actif").value;
  const montant = Math.round(parseFloat(document.getElementById("pe-montant").value) * 100) / 100;
  const rythme = document.getElementById("pe-rythme").value;
  const debut = document.getElementById("pe-debut").value;
  if (!ticker || !(montant > 0) || !debut) { showToastModern("Indique l'actif, un montant et la date du premier achat.", "warn"); return; }
  pushUndo();
  S.plansProg = S.plansProg || [];
  const p = _peEdit ? S.plansProg.find(x => x.id === _peEdit) : null;
  if (p) {
    // Changer la date ou le rythme repart de zéro : les anciennes échéances ne comptent plus
    if (p.debut !== debut || p.rythme !== rythme) p.faites = [];
    Object.assign(p, { ticker, montant, rythme, debut });
  } else {
    const id = S.plansProg.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    // Un premier achat passé ne laisse pas en attente tout l'historique : seul
    // ce qui tombe à partir d'aujourd'hui est à valider
    const faites = [];
    const auj = todayISO(), x = { ticker, rythme, debut };
    for (let k = 0; k < 400; k++) { const th = _peEcheance(x, k); if (peJourEffectif(th) >= auj) break; faites.push(th); }
    S.plansProg.push({ id, ticker, montant, rythme, debut, faites });
  }
  closeOv("ov-pe-plan");
  persist();
  peRender();
  if (typeof dashRender === "function") dashRender();
}
async function peSupprimer(id) {
  if (!(await confirmer("Supprimer cet achat programmé ?", { texte: "Les achats déjà enregistrés restent dans les transactions.", ok: "Supprimer" }))) return;
  pushUndo();
  S.plansProg = (S.plansProg || []).filter(p => p.id !== id);
  persist();
  peRender();
  if (typeof dashRender === "function") dashRender();
}
function pePasPasse(id, theo) {
  const p = (S.plansProg || []).find(x => x.id === id);
  if (!p) return;
  pushUndo();
  p.faites = (p.faites || []).concat(theo);
  persist();
  peRender();
  if (typeof dashRender === "function") dashRender();
}

let _peVal = null;
function peOuvrirValider(id, theo, jour) {
  const p = (S.plansProg || []).find(x => x.id === id);
  if (!p) return;
  _peVal = { id, theo };
  document.getElementById("pe-val-titre").textContent = _peNom(p.ticker);
  document.getElementById("pe-val-date").value = jour;
  document.getElementById("pe-val-cours").value = _peCours(p.ticker) || "";
  document.getElementById("pe-val-montant").value = p.montant;
  document.getElementById("pe-val-frais").value = _peFrais(p.montant);
  peApercuValider();
  openOvTop("ov-pe-valider");
}
function peApercuValider() {
  const c = parseFloat(document.getElementById("pe-val-cours").value);
  const m = parseFloat(document.getElementById("pe-val-montant").value);
  document.getElementById("pe-val-parts").textContent = c > 0 && m > 0
    ? "Soit " + fmtQte(Math.floor(m / c * 1e6) / 1e6) + " parts." : "Le cours exact se trouve sur l'avis d'opéré ou dans l'appli de ta banque.";
}
function peValider() {
  const p = _peVal && (S.plansProg || []).find(x => x.id === _peVal.id);
  if (!p) return;
  const date = document.getElementById("pe-val-date").value;
  const cours = parseFloat(document.getElementById("pe-val-cours").value);
  const montant = parseFloat(document.getElementById("pe-val-montant").value);
  const frais = parseFloat(document.getElementById("pe-val-frais").value) || 0;
  if (!date || !(cours > 0) || !(montant > 0)) { showToastModern("Indique la date, le cours payé et le montant.", "warn"); return; }
  pushUndo();
  S.transactions.push({ id: NID.tx++, date, asset: p.ticker, type: "Achat", cours,
    qty: Math.floor(montant / cours * 1e6) / 1e6, frais, origine: "plan", planId: p.id, planEch: _peVal.theo });
  p.faites = (p.faites || []).concat(_peVal.theo);
  _peVal = null;
  closeOv("ov-pe-valider");
  persist();
  renderPositions(); renderTx();
  peRender();
  if (typeof dashRender === "function") dashRender();
  showToastModern("Achat enregistré", "ok");
}

/* Case Rendement : « Tout le compte » (défaut) ou « Lignes actuelles »,
   gardé dans les réglages du CTO affiché */
function ctoBasculerRendement() {
  const p = _cptPrefs();
  p.rendement = p.rendement === "lignes" ? "compte" : "lignes";
  ctoPersist();
  ctoRenderMetrics();
}

function ctoInfoRendement() {
  const r = ctoResume(_compteActif) || {};
  const l = (t, v) => `<p style="margin:.6rem 0"><b>${t}</b><br>${v}</p>`;
  const html = `<div class="ov open" id="ov-cto-rdt" onclick="if(event.target===this)this.remove()">
    <div class="modal" style="max-width:480px"><h2>Deux façons de compter</h2>
    ${l("Tout le compte", "Ce que le compte t'a rapporté depuis le premier achat : valeur des lignes − (achats − ventes − dividendes), en % de tout ce que tu as acheté. Les gains des lignes vendues et les dividendes comptent."
       + (r.pvPct != null ? `<br><span class="pac-dim">Ici : ${eur(r.pv, true)} (${pct(r.pvPct)})</span>` : ""))}
    ${l("Lignes actuelles", "Comme Trade Republic : valeur des lignes encore détenues − ce qu'elles t'ont coûté, en % de ce coût. Les lignes vendues et les dividendes ne comptent pas."
       + (r.pvLignesPct != null ? `<br><span class="pac-dim">Ici : ${eur(r.pvLignes, true)} (${pct(r.pvLignesPct)})</span>` : ""))}
    ${l("Et les frais ?", "Dans les deux cas, les frais d'achat s'ajoutent à ce que tu as payé : ils baissent le rendement. Les frais d'une vente sont retirés de ce qu'elle t'a rapporté.")}
    <p class="m-note">Un clic sur la case passe d'un calcul à l'autre.</p>
    <div class="mact"><button class="btn btn-primary" onclick="document.getElementById('ov-cto-rdt').remove()">Compris</button></div>
    </div></div>`;
  document.body.insertAdjacentHTML("beforeend", html);
}

/* Les cartes de la vue d'ensemble (renderMetrics, CTO affiché) */
function ctoRenderMetrics() {
  const r = ctoResume(_compteActif);
  if (!r) return;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  // Première carte : « Investi net » sur un CTO (pas de bandeau du haut), la
  // plus-value latente sur le PEA (renderMetrics) : couleurs remises ici
  set("m-dep", r.investiNet ? eur(r.investiNet) : "—");
  set("m-dep-sub", "achats − ventes − dividendes");
  const dep = document.getElementById("m-dep");
  if (dep) dep.className = "mc-val c-b";
  const depAcc = document.getElementById("m-dep-acc");
  if (depAcc) depAcc.style.background = "var(--b)";
  set("m-val", r.n ? eur(r.valeur != null ? r.valeur : r.titres) : "—");
  const sub = document.getElementById("m-val-sub");
  if (sub) sub.innerHTML = r.n && r.offert > 0 ? "dont offert (Saveback, actions offertes) : " + eur(r.offert) : "";
  const lignes = _cptPrefs().rendement === "lignes";
  const gain = lignes ? r.pvLignes : r.pv, gainPct = lignes ? r.pvLignesPct : r.pvPct;
  const pvEl = document.getElementById("m-pv");
  if (pvEl) {
    pvEl.textContent = gain != null ? eur(gain, true) : "—";
    pvEl.className = "mc-val " + (gain == null ? "" : gain >= 0 ? "c-g" : "c-r");
  }
  set("m-pv-sub", gainPct != null ? pct(gainPct) : "");
  const mode = document.getElementById("m-pv-mode");
  if (mode) mode.innerHTML = (lignes ? "Lignes actuelles" : "Tout le compte") + ' <i class="ph ph-arrows-left-right"></i>';
  const acc = document.getElementById("mc-pv-acc");
  if (acc) acc.style.background = gain == null ? "transparent" : gain >= 0 ? "var(--g)" : "var(--r)";
  set("m-fees", r.frais > 0 ? eur(r.frais) : "—");
  set("m-div", r.dividendes > 0 ? eur(r.dividendes) : "—");
  window._ctoPv[_compteActif] = r;
  const paneDash = document.getElementById("pane-dash");
  if (paneDash && paneDash.classList.contains("active") && typeof dashRenderOverview === "function") {
    dashRenderOverview();
    perfSuivreCours();
  }
  ctoRenderBarre();
}

/* Ligne du Patrimoine (paValeurAuto) : la valeur d'aujourd'hui. Un mois passé
   demande la courbe du CTO : connue seulement si c'est lui qui est affiché. */
function ctoValeurAuto(id, fin) {
  if (fin) {
    if (!(_estCto() && id === _compteActif && _perfHistory)) return null;
    if (!_perfFullSeries) _perfFullSeries = buildTwrSeries(_perfHistory);
    const pts = (_perfFullSeries || []).filter(p => p.date <= fin);
    return pts.length ? pts[pts.length - 1].val : null;
  }
  const r = ctoResume(id);
  return r ? r.valeur : null;
}

/* ── Barre du CTO ───────────────────────────────────────────────────────── */

function ctoRenderBarre() {
  const bar = document.getElementById("cto-bar");
  if (!bar || !_estCto()) return;
  const c = ctoCompte(_compteActif);
  if (!c) return;
  const k = courtierDe(c.courtier);
  // Ordres dont les frais ne collent pas à la grille du courtier (sauf ceux
  // marqués « pas une erreur ») : un clic montre le détail (ouvrirEcartsFrais)
  const ecarts = (S.transactions || []).filter(t => txFraisEcart(t) != null).length;
  // Plus de liste des CTO ici (4.4.2) : chacun a sa section dans la barre latérale
  bar.innerHTML = `<span class="cto-bar-courtier"><b>${escHtml(k ? k.nom : ctoEstCrypto(c) ? "Autre plateforme" : "Grille personnalisée")}</b>${k ? " · " + escHtml(k.resume) : ""}</span>
    ${ecarts ? `<button type="button" class="cto-bar-alerte" onclick="ouvrirEcartsFrais()" title="Voir le détail"><i class="ph ph-warning"></i>
      ${ecarts} ordre${ecarts > 1 ? "s" : ""} aux frais différents de la grille</button>` : ""}
    <span class="cto-bar-sp"></span>
    <button class="btn btn-sm btn-ghost" onclick="ctoOuvrirImport()"><i class="ph ph-file-arrow-down"></i> Importer des relevés</button>
    <button class="btn btn-sm btn-ghost" onclick="ctoOuvrirCompte('${escHtml(c.id)}')"><i class="ph ph-gear-six"></i> Réglages du compte</button>`;
}

/* ── Créer, régler, supprimer un CTO ───────────────────────────────────── */

let _ctoEdition = null;   // id du CTO réglé, null = création
let _ctoCreeCrypto = false;   // le compte créé ou réglé est le portefeuille crypto

function ctoOuvrirCompte(id, crypto) {
  if (!_ctoBootstrapped) { showToastModern("Le fichier des CTO n'est pas encore lu.", "warn"); return; }
  _ctoEdition = id || null;
  const c = id ? ctoCompte(id) : null;
  // Un seul portefeuille crypto : le bouton de création règle celui qui existe
  if (!c && crypto && cryptoCompte()) return ctoOuvrirCompte(cryptoCompte().id);
  _ctoCreeCrypto = c ? ctoEstCrypto(c) : !!crypto;
  document.getElementById("cto-cpt-titre").textContent = c ? "Réglages du compte"
    : _ctoCreeCrypto ? "Nouveau portefeuille crypto" : "Nouveau CTO";
  document.getElementById("cto-cpt-nom").placeholder = _ctoCreeCrypto ? "ex : Crypto" : "ex : CTO Trade Republic";
  document.getElementById("cto-cpt-suppr").innerHTML = `<i class="ph ph-trash"></i> Supprimer ${_ctoCreeCrypto ? "ce portefeuille" : "ce CTO"}`;
  document.getElementById("cto-cpt-nom").value = c ? c.nom : _ctoCreeCrypto ? "Crypto" : "";
  const sel = document.getElementById("cto-cpt-courtier");
  // Création : aucun courtier présélectionné (c'était Trade Republic, celui
  // d'Arthur, jusqu'à la 4.4.15) ; l'enregistrement demande d'en choisir un
  // Crypto : ses propres plateformes (Binance, Coinbase…), pas les courtiers
  document.getElementById("cto-cpt-courtier-lbl").textContent = _ctoCreeCrypto ? "Plateforme" : "Courtier";
  // Portefeuille crypto créé en 4.4.43 avec un courtier de CTO : à rechoisir
  const dispo = !c || !c.courtier || c.courtier === COURTIER_PERSO
    || COURTIERS.some(x => x.id === c.courtier && x.comptes.includes(_ctoCreeCrypto ? "crypto" : "cto"));
  sel.innerHTML = (dispo && c ? "" : `<option value="">${_ctoCreeCrypto ? "Choisis ta plateforme…" : "Choisis ton courtier…"}</option>`)
    + COURTIERS.filter(x => x.comptes.includes(_ctoCreeCrypto ? "crypto" : "cto"))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }))
    .map(x => `<option value="${x.id}">${escHtml(x.nom)}</option>`).join("")
    + `<option value="${COURTIER_PERSO}">${_ctoCreeCrypto ? "Autre plateforme" : "Autre : grille à saisir (Stratégie → Réglages)"}</option>`;
  sel.value = c && dispo ? (c.courtier || COURTIER_PERSO) : "";
  document.getElementById("cto-cpt-suppr").style.display = c ? "" : "none";
  ctoCompteResume();
  openOvTop("ov-cto-compte");
  setTimeout(() => document.getElementById("cto-cpt-nom").focus(), 50);
}
function ctoCompteResume() {
  const v = document.getElementById("cto-cpt-courtier").value;
  const k = courtierDe(v);
  const d = k ? new Date(k.verifie + "T00:00:00").toLocaleDateString("fr-FR") : "";
  document.getElementById("cto-cpt-resume").textContent = !v ? "" : k
    ? k.resume + (k.fractions && !_ctoCreeCrypto ? ". Parts fractionnées et plans programmés : la Stratégie proposera le réglage des plans." : ".")
      + " Tarif relevé le " + d + " (" + k.source + ")."
    : _ctoCreeCrypto ? "Plateforme hors liste : ses opérations s'importent quand même (CSV), ou se saisissent à la main."
    : "Tu saisiras la grille de frais dans Stratégie → Cibles et courtier.";
}
async function ctoEnregistrerCompte() {
  const nom = document.getElementById("cto-cpt-nom").value.trim();
  if (!nom) { showToastModern("Donne un nom au compte", "warn"); return; }
  const courtier = document.getElementById("cto-cpt-courtier").value;
  if (!courtier) { showToastModern(_ctoCreeCrypto ? "Choisis ta plateforme, ou « Autre plateforme » si elle n'est pas dans la liste"
    : "Choisis ton courtier, ou « Autre » s'il n'est pas dans la liste", "warn"); return; }
  const k = courtierDe(courtier);
  let cible = _ctoEdition;
  if (_ctoEdition) {
    const c = ctoCompte(_ctoEdition);
    if (!c) return;
    c.nom = nom;
    if (c.courtier !== courtier) ctoSetCourtier(c.id, courtier, k ? tarifCopie(k.tarif) : tarifCopie(c.tarif || TARIF_VIDE));
  } else {
    const id = "c" + (CTO._nid.compte++);
    CTO.comptes.push(ctoNormaliser({
      id, nom, courtier, tarif: tarifCopie(k ? k.tarif : TARIF_VIDE), cree: todayISO(),
      ...(_ctoCreeCrypto ? { crypto: true } : {}),
    }));
    if (!_ctoCreeCrypto) CTO.actif = id;
    cible = id;
    _navOuverte = _ctoCreeCrypto ? "sec-crypto" : "sec-cto@" + id;   // sa nouvelle section, dépliée
  }
  closeOv("ov-cto-compte");
  ctoSyncWidgets();
  await ctoLignesPatrimoine();
  // Nouveau compte (ou nouveau nom) : on l'affiche, et la barre latérale
  // lui donne sa section (ou son nouveau nom)
  const ouvert = (document.body.dataset.activeTab || "").split("@")[0];
  _ctoAEcrire();
  if (_ctoCreeCrypto) goTab(ouvert.startsWith("crypto-") ? ouvert : "crypto-pos");
  else goTab((ouvert.startsWith("cto-") ? ouvert : "cto-pos") + "@" + cible);
  _reconstruireSidebar();
  showToastModern(_ctoEdition ? "Compte enregistré"
    : _ctoCreeCrypto ? "Portefeuille crypto créé : importe ton historique ou ajoute tes cryptos"
    : "CTO créé : importe ton historique ou ajoute tes positions", "ok");
}
/* Écrit cto.json même si aucun CTO n'est affiché (création depuis l'écran vide) */
function _ctoAEcrire() {
  if (_estCto()) ctoPersist(false);
  else { _ctoSyncBadge = false; clearTimeout(_ctoSyncTimer); _ctoSyncTimer = setTimeout(ctoEcrire, 50); }
}
function ctoSetCourtier(id, courtier, tarif) {
  const c = ctoCompte(id);
  if (!c) return;
  c.courtier = courtier || COURTIER_PERSO;
  c.tarif = tarif || tarifCopie(TARIF_VIDE);
  _ctoAEcrire();
  ctoCartesStrategie();
  ctoRenderBarre();
}
async function ctoSupprimerCompte() {
  const c = ctoCompte(_ctoEdition);
  if (!c) return;
  const n = ((ctoEtat(c.id) || {}).transactions || []).length;
  const crypto = ctoEstCrypto(c);
  if (!(await confirmer(`Supprimer ${crypto ? "le portefeuille crypto" : "le CTO"} « ${c.nom} » ?`, { ok: "Supprimer", texte: n ? `Ses ${n} opération(s) seront effacées de Pilote (la sauvegarde du jour les garde).` : "" }))) return;
  closeOv("ov-cto-compte");
  // Le PEA d'abord dans S : on ne supprime pas le compte affiché sous ses pieds
  _cptBasculer("pea");
  CTO.comptes = CTO.comptes.filter(x => x.id !== c.id);
  delete _ctoCaches[c.id];
  if (CTO.actif === c.id) CTO.actif = ctoActifId();
  if (!CTO.comptes.length) _ctoVideVoulu = true;
  ctoSyncWidgets();
  _ctoAEcrire();
  goTab(crypto ? "crypto-dash" : "cto-dash");
  _reconstruireSidebar();   // sa section disparaît de la barre latérale
  showToastModern(crypto ? "Portefeuille crypto supprimé" : "CTO supprimé", "ok");
}

/* Une ligne automatique par CTO dans le Patrimoine (comme celle du PEA) */
async function ctoLignesPatrimoine() {
  if (typeof PA === "undefined" || !PA || !_paBootstrapped || typeof paSave !== "function") return;
  let ajout = false;
  ctoComptes().forEach(c => {
    if ((PA.comptes || []).some(x => x.auto === "cto:" + c.id)) return;
    // Le portefeuille crypto : une ligne de type « Cryptomonnaies »
    const type = ctoEstCrypto(c) ? "crypto" : "cto";
    PA.comptes.push({ id: paNextId("compte"), label: c.nom, type, note: "",
                      auto: "cto:" + c.id, icon: paType(type).icon || "📊", color: paType(type).color || "#0891b2", archived: false });
    ajout = true;
  });
  if (ajout) await paSave();
}

/* Une tuile d'accueil par CTO, éteinte tant qu'on ne l'ajoute pas */
function ctoSyncWidgets() {
  for (let i = DASH_WIDGETS.length - 1; i >= 0; i--)
    if (/^(cto(-perf)?|crypto(-pv|-courbe)?):/.test(String(DASH_WIDGETS[i].id))) DASH_WIDGETS.splice(i, 1);
  const crypto = cryptoCompte();
  if (crypto) cryptoWidgets(crypto.id);
  ctoComptesTitres().forEach(c => DASH_WIDGETS.push({
    id: "cto:" + c.id, label: "Valeur du CTO « " + c.nom + " »", module: "CTO", tab: "cto-dash@" + c.id,
    render() {
      const k = ctoCompte(c.id), r = k && ctoResume(c.id);
      if (!r || !r.n || r.valeur == null) return null;
      return { lbl: k.nom, val: eur(r.valeur), go: "Voir le CTO",
               cls: "", sub: r.pv != null ? eur(r.pv, true) + (r.pvPct != null ? " (" + pct(r.pvPct) + ")" : "") + " au total" : "" };
    },
  }, {
    // Performance, comme la tuile du PEA (périodes Jour à Max) : dashCtoPerf
    id: "cto-perf:" + c.id, label: "Performance du CTO « " + c.nom + " »", module: "CTO", tab: "cto-dash@" + c.id,
    render() { return dashCtoPerf(c.id); },
  }));
}

/* Les trois tuiles du portefeuille crypto (choisies par Arthur, 31/10/2026),
   éteintes tant qu'on ne les ajoute pas. Chiffres de ctoResume, courbe de
   dashCtoSerie : les mêmes calculs que la vue d'ensemble du compte. */
function cryptoWidgets(id) {
  const res = () => { const r = ctoCompte(id) && ctoResume(id); return r && r.n && r.valeur != null ? r : null; };
  DASH_WIDGETS.push({
    id: "crypto:" + id, label: "Valeur de mes cryptos", module: "Crypto", tab: "crypto-dash",
    render() {
      const r = res();
      if (!r) return null;
      const j = dashAvecCto(id, () => dashPeaDay(r.valeur));
      return { lbl: "Mes cryptos", val: eur(r.valeur), go: "Voir mes cryptos",
               sub: j ? eur(j.eur, true) + (j.pct != null ? " (" + pct(j.pct) + ")" : "") + " " + j.quand : "valeur du jour" };
    },
  }, {
    id: "crypto-pv:" + id, label: "Plus-value de mes cryptos", module: "Crypto", tab: "crypto-dash",
    render() {
      const r = res();
      if (!r || r.pv == null) return null;
      return { lbl: "Plus-value crypto", val: eur(r.pv, true), cls: r.pv >= 0 ? "c-g" : "c-r", go: "Voir mes cryptos",
               sub: (r.pvPct != null ? pct(r.pvPct) + " · " : "") + "depuis le premier achat" };
    },
  }, {
    id: "crypto-courbe:" + id, label: "Courbe de mes cryptos", module: "Crypto", tab: "crypto-dash",
    render() {
      const r = res();
      if (!r) return null;
      const full = dashCtoSerie(id);
      return { lbl: "Courbe crypto", val: eur(r.valeur), go: "Voir l'évolution",
               sub: full === undefined ? "Chargement de l'historique…" : full ? "valeur sur 6 mois" : "pas encore d'historique",
               viz: full ? dashAvecCto(id, () => dashPeaSpark("val", undefined, full)) : "" };
    },
  });
}

/* ── Stratégie : plans d'investissement ou ordres du mois ────────────────── */

/* Courtier à plans gratuits et parts fractionnées (Trade Republic) : la carte
   « Réglage des plans » remplace Prochain achat. Le panneau des réglages
   (cibles, courtier) suit la carte affichée. */
function ctoModePlans() {
  if (!_estCto()) return false;
  const c = ctoCompte(_compteActif), k = c && courtierDe(c.courtier);
  return !!(k && k.fractions && k.tarif.plan === 0);
}
function ctoCartesStrategie() {
  const plans = ctoModePlans();
  const cp = document.getElementById("card-plans"), ca = document.getElementById("card-pac");
  if (!cp || !ca) return;
  cp.style.display = plans ? "" : "none";
  ca.style.display = plans ? "none" : "";
  const cfgEl = document.getElementById("pac-cfg");
  const hote = (plans ? cp : ca).querySelector(".card-b");
  if (cfgEl && hote && cfgEl.parentNode !== hote) hote.appendChild(cfgEl);
}

/* Les montants à mettre sur chaque plan pour atteindre puis garder la cible,
   sans jamais vendre. Mêmes étapes que Prochain achat (pacCalcul) sans parts
   entières ni frais : le montant visé de chaque ligne est cible × (valeur +
   budget) − sa valeur ; une ligne en surpoids ne reçoit rien et le budget va
   aux autres au prorata de leur retard. Montants au centime, total = budget ;
   un plan sous le minimum du courtier est reporté sur la ligne la plus en retard.
   lignes : [{key, label, q (parts), p (cours), t (cible, fraction)}]
   o      : {budget, min}. Pur : testsPlans() le vérifie. */
function ctoPlansCalcul(lignes, o) {
  const B = pacR2(Math.max(0, o.budget || 0));
  const min = Math.max(0, o.min || 0);
  const L = lignes.map(l => ({ ...l, v: l.q * l.p }));
  const V = L.reduce((s, l) => s + l.v, 0);
  L.forEach(l => { l.a = l.t * (V + B) - l.v; });
  const retards = L.reduce((s, l) => s + Math.max(0, l.a), 0);
  L.forEach(l => { l.vise = retards > 0 ? B * Math.max(0, l.a) / retards : 0; l.m = 0; });
  // Au centime, en gardant le total : le reste des arrondis va aux plus gros restes
  let reste = Math.round(B * 100);
  L.forEach(l => { l.m = Math.floor(l.vise * 100 + 1e-6); reste -= l.m; });
  L.slice().sort((x, y) => (y.vise * 100 - y.m) - (x.vise * 100 - x.m)).forEach(l => {
    if (reste > 0 && l.vise > 0) { l.m++; reste--; }
  });
  // Plans trop petits pour le courtier : reportés sur la ligne la plus en retard
  for (;;) {
    const petit = L.filter(l => l.m > 0 && l.m < min * 100).sort((x, y) => x.m - y.m)[0];
    if (!petit) break;
    const cible = L.filter(l => l !== petit && l.m > 0).sort((x, y) => (y.a - y.m / 100) - (x.a - x.m / 100))[0];
    if (!cible) break;
    cible.m += petit.m;
    petit.m = 0;
  }
  const total = L.reduce((s, l) => s + l.m, 0) / 100;
  const apres = V + total;
  return {
    budget: B, total, reste: pacR2(B - total),
    lignes: L.map(l => ({
      key: l.key, label: l.label, cible: l.t * 100, montant: l.m / 100, croisiere: pacR2(l.t * B),
      avant: V > 0 ? l.v / V * 100 : null, apres: apres > 0 ? (l.v + l.m / 100) / apres * 100 : null,
      surpoids: l.a < -PAC_EPS,
    })),
  };
}

/* À lancer dans la console : testsPlans() */
function testsPlans() {
  const ecarts = [];
  const verif = (nom, obtenu, attendu) => {
    const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
    console.log((ok ? "✓ " : "✗ ") + nom + (ok ? "" : "\n  attendu " + JSON.stringify(attendu) + ", obtenu " + JSON.stringify(obtenu)));
    if (!ok) ecarts.push(nom);
  };
  const L = (q, p, t) => q.map((x, i) => ({ key: "L" + i, label: "L" + i, q: x, p: p[i], t: t[i] }));
  let r = ctoPlansCalcul(L([0, 0, 0], [100, 50, 20], [0.7, 0.2, 0.1]), { budget: 100 });
  verif("P1 Départ de zéro : la cible", r.lignes.map(l => l.montant), [70, 20, 10]);
  r = ctoPlansCalcul(L([7, 0, 0], [100, 50, 20], [0.7, 0.2, 0.1]), { budget: 300 });
  verif("P2 Rattrapage : le retard d'abord", [r.lignes.map(l => l.montant), r.total], [[0, 200, 100], 300]);
  r = ctoPlansCalcul(L([10, 0, 0], [100, 50, 20], [0.5, 0.3, 0.2]), { budget: 100 });
  verif("P3 Surpoids : rien pour lui", [r.lignes.map(l => l.montant), r.lignes[0].surpoids], [[0, 60, 40], true]);
  r = ctoPlansCalcul(L([0, 0, 0], [10, 10, 10], [1 / 3, 1 / 3, 1 / 3]), { budget: 100 });
  verif("P4 Arrondis : le total fait le budget", [r.total, r.reste], [100, 0]);
  r = ctoPlansCalcul(L([0, 0], [10, 10], [0.99, 0.01]), { budget: 100, min: 2 });
  verif("P5 Plan sous le minimum : reporté", r.lignes.map(l => l.montant), [100, 0]);
  console.log(ecarts.length ? "Plans : " + ecarts.length + " cas en échec" : "Plans : 5 cas sur 5 conformes");
  return { ok: !ecarts.length, ecarts };
}

function ctoPlansPrefs() { const p = _cptPrefs(); p.plans = p.plans || {}; return p.plans; }
function ctoPlansSetMin(v) {
  const n = pacNum(v);
  ctoPlansPrefs().min = n != null && n >= 0 ? n : 0;
  persist(false);
  ctoPlansRender();
}

let _ctoPlansDernier = null;
function ctoPlansRender() {
  ctoCartesStrategie();
  const res = document.getElementById("plans-res");
  if (!res || !ctoModePlans()) return;
  const cfg = pacCfg();
  const min = Number(ctoPlansPrefs().min) || 0;
  const b = document.getElementById("plans-budget");
  if (b && document.activeElement !== b) b.value = cfg.budget || "";
  const m = document.getElementById("plans-min");
  if (m && document.activeElement !== m) m.value = min || "";
  _ctoPlansDernier = null;
  const alerte = t => `<div class="pac-alerts"><div class="pac-alert err"><i class="ph ph-warning-octagon"></i><span>${escHtml(t)}</span></div></div>`;
  const somme = cfg.cibles.reduce((s, c) => s + (Number(c.pct) || 0), 0);
  if (!cfg.cibles.length) { res.innerHTML = alerte("Aucune ligne cible : ajoute-en avec « Cibles et courtier »."); return; }
  if (cfg.cibles.some(c => !c.ticker)) { res.innerHTML = alerte("Une ligne cible n'a pas de ticker : complète-la ou supprime-la."); return; }
  if (Math.abs(somme - 100) > 1e-6) { res.innerHTML = alerte("Les cibles font " + pacPct(somme) + " % au lieu de 100 %."); return; }
  if (!(cfg.budget > 0)) { res.innerHTML = `<p class="pac-dim">Indique ce que tu verses chaque mois dans tes plans : Pilote le répartit.</p>`; return; }
  const cours = cfg.cibles.map(c => {
    const v = getVar(c.ticker);
    if (v && v.cours > 0) return { p: v.cours, t: v.t || null };
    const pos = S.positions.find(x => x.ticker === c.ticker);
    return (pos && pos.cours > 0) ? { p: pos.cours, t: null } : null;
  });
  const manquants = cfg.cibles.filter((c, i) => !cours[i]).map(pacLabel);
  if (manquants.length) { res.innerHTML = alerte("Cours manquant pour " + manquants.join(", ") + " : vérifie le ticker ou la connexion."); return; }
  const ts = cours.map(c => c.t).filter(Boolean);
  const ci = pacCoursInfo(ts.length ? Math.min(...ts) : null);
  const coursEl = document.getElementById("plans-cours");
  if (coursEl) coursEl.textContent = ci.txt.charAt(0).toUpperCase() + ci.txt.slice(1);
  const qte = tk => { const p = S.positions.find(x => x.ticker === tk); return p ? computePos(p).qty : 0; };
  const r = ctoPlansCalcul(cfg.cibles.map((c, i) => ({ key: c.ticker, label: pacLabel(c), q: qte(c.ticker), p: cours[i].p, t: c.pct / 100 })),
                           { budget: cfg.budget, min });
  _ctoPlansDernier = r;
  const rattrape = r.lignes.some(l => Math.abs(l.montant - l.croisiere) >= 0.01);
  res.innerHTML = `<div class="tw"><table>
      <thead><tr><th style="text-align:left">Ligne</th><th>Cible</th><th>Poids actuel → après</th>
        <th title="Pour rattraper la cible ce mois-ci">Plan ce mois-ci</th><th title="Une fois la cible atteinte : cible × versement">Plan en croisière</th></tr></thead>
      <tbody>${r.lignes.map(l => `<tr${l.montant > 0 ? "" : ' class="pac-muted"'}>
        <td style="text-align:left;font-weight:600">${escHtml(l.label)}${l.surpoids ? ` <span class="m-tag neg">surpoids</span>` : ""}</td>
        <td>${pacPct(l.cible)} %</td>
        <td>${pacPct(l.avant)} → <b>${pacPct(l.apres)}</b> %</td>
        <td><b>${pacEur(l.montant)}</b></td><td>${pacEur(l.croisiere)}</td>
      </tr>`).join("")}</tbody></table></div>
    <div class="plans-tot">
      <span>Versé dans les plans<b>${pacEur(r.total)}</b></span>
      <span>Frais<b>0,00 €</b></span>
      ${r.reste >= 0.01 ? `<span>Non placé<b>${pacEur(r.reste)}</b></span>` : ""}
    </div>
    <p class="pac-dim" style="margin-top:8px">${rattrape
      ? "Ce mois-ci, les plans rattrapent la cible ; une fois atteinte, garde les montants « en croisière »."
      : "Tes lignes sont à leur cible : les montants « en croisière » la gardent."}
      Les achats des plans arrivent dans Pilote avec l'import du relevé CSV.</p>`;
}
async function ctoPlansCopier() {
  const r = _ctoPlansDernier;
  if (!r) { showToastModern("Aucun montant à copier", "warn"); return; }
  const txt = r.lignes.filter(l => l.montant > 0).map(l => l.label + " : " + pacEur(l.montant) + " par mois").join("\n");
  try { await navigator.clipboard.writeText(txt); showToastModern("Montants copiés", "ok"); }
  catch (e) { showToastModern("Copie refusée par le système", "warn"); }
}

/* ── Import des relevés de banque et de courtier (PEA et CTO) ─────────── */
/* Python lit les fichiers (releves.lire : PDF, CSV, Excel, XML ; banque
   reconnue seule, voir docs/import-releves.md) ; ici : la cotation en euros
   de chaque ISIN (/isin, vérifiée sur les prix payés), ce qui est déjà dans
   le compte affiché, puis l'aperçu. Rien n'est enregistré avant « Importer ».
   Sert au PEA comme aux CTO (le compte affiché, dans S) ; les noms ctoImport*
   datent de la 4.4.0, quand seul le CTO importait. */

let _ctoImp = null;   // {ops, titres: {isin: {nom, classe, ticker, candidats, prixPaye, secteur}}, ignores, inconnues, documents}
let _ctoImpFichiers = [];   // [{nom, b64, colonnes?}] : relus quand l'utilisateur indique des colonnes

/* Repère d'un titre dans l'aperçu : son ISIN, ou son nom quand le relevé n'en
   donne pas (CSV de Fortuneo, 4.4.5) */
function _ctoImpCle(o) { return o.isin || ("NOM:" + String(o.nom || "").trim().toUpperCase()); }

/* Secteur Yahoo d'une action -> secteur de Pilote (SECTORS), que les
   Expositions traduisent ensuite (EXPO_SECT_ACTION). Rien de reconnu : null,
   le secteur reste à choisir dans la fiche de la position. */
const CTO_SECTEURS_YAHOO = {
  "Technology": "tech", "Healthcare": "sante", "Financial Services": "finance",
  "Industrials": "industrie", "Consumer Cyclical": "luxe", "Consumer Defensive": "conso",
  "Energy": "energie", "Basic Materials": "materiaux", "Communication Services": "telecom",
  "Utilities": "utilities", "Real Estate": "immobilier",
};
function ctoSecteurYahoo(secteur, industrie) {
  if (/semiconductor/i.test(industrie || "")) return "semico";
  if (/^auto/i.test(industrie || "")) return "automobile";
  return CTO_SECTEURS_YAHOO[secteur] || null;
}

function ctoOuvrirImport() {
  _ctoImp = null;
  _ctoImpFichiers = [];
  const c = _estCto() ? ctoCompte(_compteActif) : null;
  document.getElementById("cto-imp-titre").textContent = "Importer des relevés · " + (c ? c.nom : "PEA");
  document.getElementById("cto-imp-etape1").style.display = "";
  document.getElementById("cto-imp-colonnes").style.display = "none";
  document.getElementById("cto-imp-etape2").style.display = "none";
  document.getElementById("cto-imp-ok").style.display = "none";
  document.getElementById("cto-imp-msg").textContent = "";
  const inp = document.getElementById("cto-imp-input");
  inp.value = "";
  // Mac : pywebview ne filtre le sélecteur que par les types MIME d'« accept »
  // (text/csv, application/pdf, application/zip), pas par les extensions : un
  // .xlsx, .xml ou .txt y était grisé. Sans type MIME, aucun filtre (docs/mac.md).
  if (EST_MAC || EST_LINUX) inp.accept = inp.accept.split(",").filter(a => a.startsWith(".")).join(",");
  openOvTop("ov-cto-import");
}

/* Contenu d'un fichier en base64, pour le pont pywebview (un PDF n'est pas du texte) */
async function _ctoImpBase64(f) {
  const octets = new Uint8Array(await f.arrayBuffer());
  let bin = "";
  for (let i = 0; i < octets.length; i += 0x8000) bin += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function ctoImportLire(input) {
  const fichiers = [...(input.files || [])];
  if (!fichiers.length) return;
  const msg = document.getElementById("cto-imp-msg");
  msg.textContent = "Lecture de " + fichiers.length + " fichier" + (fichiers.length > 1 ? "s" : "") + "…";
  try {
    _ctoImpFichiers = await Promise.all(fichiers.map(async f => ({ nom: f.name, b64: await _ctoImpBase64(f) })));
  } catch (e) { msg.textContent = "Fichier illisible : " + e; return; }
  await ctoImportLancer();
}

/* Envoie les fichiers à Python, puis : colonnes à indiquer, ou aperçu */
async function ctoImportLancer() {
  const msg = document.getElementById("cto-imp-msg");
  let r = null;
  try { r = await pywebview.api.releves_lire(_ctoImpFichiers); }
  catch (e) { r = { ok: false, erreur: String(e) }; }
  const erreurs = ((r && r.documents) || []).filter(d => d.erreur).map(d => d.nom + " : " + d.erreur);
  if (r && r.aChoisir) { ctoImportColonnesRender(r.aChoisir); return; }
  const autres = (r && r.ok) ? _ctoImpSeparer(r) : [];
  if (!r || !r.ok || (!r.operations.length && !autres.length)) {
    document.getElementById("cto-imp-etape1").style.display = "";
    document.getElementById("cto-imp-colonnes").style.display = "none";
    msg.textContent = (r && r.erreur) || (erreurs.length ? erreurs.join(" · ")
      : "Aucun achat, vente, dividende ni versement dans ce fichier.");
    return;
  }
  msg.textContent = "Recherche de la cotation en euros de chaque titre…";
  await ctoImportAnalyser(r);
  _ctoImp.autres = autres;
  msg.textContent = "";
  ctoImportRender();
}

/* Export Trade Republic qui mélange le PEA et le compte-titres (colonne
   account_type, lue par cto.lire_csv_tr : chaque opération porte son
   « compte ») : seules celles du compte ouvert restent dans l'aperçu. Les
   autres sont rendues à part : ctoImportRender les montre, avec un bouton qui
   rouvre l'import sur leur compte. Sans « compte » (autres banques, ancien
   export) : tout reste, comme avant. */
function _ctoImpCompteIci() { return _estCrypto() ? "CRYPTO" : _estCto() ? "CTO" : "PEA"; }
function _ctoImpSeparer(r) {
  const ici = _ctoImpCompteIci();
  // Section Crypto : les titres d'un relevé sans compte (actions, ETF d'une
  // banque) n'y entrent pas ; ils s'importent depuis le PEA ou un CTO
  if (ici === "CRYPTO") {
    const titres = r.operations.filter(o => !o.compte && ["Achat", "Vente", "Dividende", "Division"].includes(o.type) && o.classe !== "crypto");
    if (titres.length) {
      r.operations = r.operations.filter(o => !titres.includes(o));
      r.ignores = Object.assign({}, r.ignores, { titres_hors_crypto: titres.length });
    }
  }
  const autres = r.operations.filter(o => o.compte && o.compte !== ici);
  r.operations = r.operations.filter(o => !o.compte || o.compte === ici);
  r.inconnues = (r.inconnues || []).filter(x => !x.compte || x.compte === ici);
  return autres;
}

/* Les comptes où envoyer les opérations d'un autre compte (« PEA », « CTO »,
   « CRYPTO ») : le PEA, le CTO (celui de Trade Republic quand il y en a
   plusieurs), le portefeuille crypto. [] : ce compte n'existe pas encore. */
function _ctoImpCibles(compte) {
  if (compte === "PEA") return [{ id: "pea", nom: "le PEA" }];
  if (compte === "CRYPTO") { const c = cryptoCompte(); return c ? [{ id: c.id, nom: "la section Crypto" }] : []; }
  const tous = ctoComptesTitres();
  const tr = tous.filter(c => c.courtier === "trade-republic");
  return (tous.length > 1 && tr.length ? tr : tous).map(c => ({ id: c.id, nom: ctoNomSection(c) }));
}

/* Rouvre l'import sur ce compte, avec les fichiers déjà choisis */
async function ctoImportVersCompte(id) {
  const fichiers = _ctoImpFichiers;
  closeOv("ov-cto-import");
  goTab(id === "pea" ? "tx" : ctoEstCrypto(ctoCompte(id)) ? "crypto-tx" : "cto-tx@" + id);
  if (_compteActif !== id) { showToastModern("Ce compte n'a pas pu s'ouvrir", "err"); return; }
  ctoOuvrirImport();
  _ctoImpFichiers = fichiers;
  document.getElementById("cto-imp-msg").textContent = "Lecture…";
  await ctoImportLancer();
}

/* Tableau dont Pilote ne reconnaît pas les colonnes : l'utilisateur les indique */
const CTO_IMP_CHAMPS = [["date", "Date *"], ["sens", "Sens (achat, vente…)"], ["isin", "ISIN"], ["nom", "Nom du titre"],
  ["qty", "Quantité *"], ["cours", "Cours"], ["devise", "Devise"], ["montant", "Montant"], ["frais", "Frais"], ["ref", "Référence"]];
let _ctoImpTableau = null;
function ctoImportColonnesRender(a) {
  _ctoImpTableau = a;
  document.getElementById("cto-imp-etape1").style.display = "none";
  document.getElementById("cto-imp-colonnes").style.display = "";
  document.getElementById("cto-imp-col-nom").textContent = a.nom;
  const ent = a.entetes || [];
  const opts = sel => `<option value="-1">—</option>` + ent.map((e, i) =>
    `<option value="${i}"${sel === i ? " selected" : ""}>${escHtml(e || "colonne " + (i + 1))}</option>`).join("");
  document.getElementById("cto-imp-col-choix").innerHTML = CTO_IMP_CHAMPS.map(([k, l]) =>
    `<label class="cto-imp-col">${l}<select data-champ="${k}">${opts(a.proposition && a.proposition[k] != null ? a.proposition[k] : -1)}</select></label>`).join("");
  document.getElementById("cto-imp-col-apercu").innerHTML =
    `<thead><tr>${ent.map(e => `<th style="text-align:left">${escHtml(e)}</th>`).join("")}</tr></thead><tbody>`
    + (a.apercu || []).map(r => `<tr>${ent.map((_, i) => `<td style="text-align:left">${escHtml(r[i] || "")}</td>`).join("")}</tr>`).join("") + "</tbody>";
}
async function ctoImportColonnes() {
  const col = {};
  document.querySelectorAll("#cto-imp-col-choix select").forEach(s => { if (+s.value >= 0) col[s.dataset.champ] = +s.value; });
  if (col.date == null || col.qty == null || (col.isin == null && col.nom == null) || (col.cours == null && col.montant == null)) {
    showToastModern("Indique au moins la date, la quantité, l'ISIN ou le nom, et le cours ou le montant", "warn");
    return;
  }
  const f = _ctoImpFichiers.find(x => x.nom === (_ctoImpTableau && _ctoImpTableau.nom));
  if (f) f.colonnes = col;
  document.getElementById("cto-imp-colonnes").style.display = "none";
  document.getElementById("cto-imp-etape1").style.display = "";
  document.getElementById("cto-imp-msg").textContent = "Lecture avec ces colonnes…";
  await ctoImportLancer();
}

/* Ce qui est déjà dans le compte affiché : même identifiant (référence de la
   banque, transaction_id), ou même opération saisie à la main : même ligne,
   même jour, même sens, même quantité et cours à 0,5 % près (un cours tapé
   arrondi), même montant pour un dividende ou un versement. */
function ctoImportDeja(op, titres) {
  if (op.trId && ((S.transactions || []).some(t => t.trId === op.trId)
               || (S.divReceived || []).some(d => d.trId === op.trId)
               || (S.depots || []).some(d => d.trId === op.trId))) return true;
  if (op.type === "Versement" || op.type === "Retrait") {
    const m = op.type === "Retrait" ? -op.montant : op.montant;
    return !_estCto() && (S.depots || []).some(d => normDate(d.date) === op.date && Math.abs((d.amount || 0) - m) < 0.011);
  }
  if (op.type === "Division" || op.type === "Taxe") return false;
  const pos = op.isin ? (S.positions || []).find(p => p.isin === op.isin) : null;
  const tt = titres[_ctoImpCle(op)];
  const ticker = normalizeTicker((pos && pos.ticker) || (tt && tt.ticker) || "");
  if (!ticker) return false;
  if (op.type === "Dividende")
    return [...(S.divReceived || []), ...(S.divFuture || [])].some(d => normalizeTicker(d.ticker || "") === ticker && normDate(d.date) === op.date && Math.abs((d.montant || 0) - op.montant) < 0.011);
  return (S.transactions || []).some(t => normalizeTicker(t.asset || "") === ticker && t.type === op.type && normDate(t.date) === op.date
    && Math.abs(t.qty - op.qty) < 1e-6 && Math.abs(t.cours - (op.cours || 0)) <= 0.005 * (op.cours || 0) + 1e-4);
}

/* État de chaque ligne de l'aperçu : déjà là, et à quel ordre une taxe sur les
   transactions financières (avis à part chez Fortuneo et Bourse Direct) se
   rattache : le nouvel ordre du même titre, le même jour. */
function ctoImportMarquer() {
  const I = _ctoImp;
  I.ops.forEach(o => { o.deja = ctoImportDeja(o, I.titres); o.ordreTaxe = null; });
  I.ops.filter(o => o.type === "Taxe").forEach(o => {
    const ordre = I.ops.find(x => (x.type === "Achat" || x.type === "Vente") && x.isin === o.isin && x.date === o.date && !x._taxeLiee);
    if (ordre) { ordre._taxeLiee = true; o.ordreTaxe = ordre; o.deja = ordre.deja; }
  });
  I.ops.forEach(o => { delete o._taxeLiee; });
}

/* Une ligne qui sera enregistrée : ni déjà là, ni une taxe sans son ordre, ni
   un versement sur un CTO (ses versements se déduisent des ordres) */
function ctoImportAEnregistrer(o) {
  if (o.deja) return false;
  if (o.type === "Taxe") return !!o.ordreTaxe;
  if (o.type === "Versement" || o.type === "Retrait") return !_estCto();
  return true;
}

async function ctoImportAnalyser(r) {
  const titres = {};
  const titre = (isin, op, nom) => titres[isin] || (titres[isin] = { nom, classe: op.classe, ticker: "", candidats: [],
    prixPaye: null, date: "", depuis: op.date, nomLong: "", points: [] });
  r.operations.forEach(op => {
    if ((!op.isin && !op.nom) || !["Achat", "Vente", "Dividende", "Division"].includes(op.type)) return;
    // Une division concerne aussi l'ancienne ligne (ISIN d'avant)
    if (op.type === "Division") titre(op.isinAvant, op, op.nomAvant);
    const t = titre(_ctoImpCle(op), op, op.nom);
    if (!t.nom && op.nom) t.nom = op.nom;
    // Nom long de la description, bien écrit de préférence (« iShares Physical Gold ETC »
    // plutôt que « ISHARES PHYSICAL GOLD ») : la recherche de la cotation s'en sert
    if (op.nomLong && (!t.nomLong || (t.nomLong === t.nomLong.toUpperCase() && op.nomLong !== op.nomLong.toUpperCase())))
      t.nomLong = op.nomLong;
    if (op.type !== "Dividende" && op.cours > 0) {
      t.points.push(op.date + ":" + op.cours);
      if (op.date >= t.date) { t.prixPaye = op.cours; t.date = op.date; }
    }
  });
  // Déjà suivi dans ce compte (ISIN connu) : sa cotation ne change pas
  Object.entries(titres).forEach(([isin, t]) => {
    const p = isin.startsWith("NOM:") ? null : (S.positions || []).find(x => x.isin === isin);
    if (p) { t.ticker = p.ticker; t.connu = true; }
  });
  await Promise.all(Object.entries(titres).filter(([, t]) => !t.connu).map(async ([isin, t]) => {
    // Crypto : sa cotation en euros vient du catalogue (faux ISIN de Trade
    // Republic ou nom), pas de /isin qui ne cherche que des titres
    if (t.classe === "crypto") {
      t.ticker = cryptoTickerDe(isin, t.nom);
      const cat = cryptoCatalogueDe(isin, t.nom);
      if (cat) t.nom = cat.nom;   // « Bitcoin » plutôt que « BTC »
      t.candidats = t.ticker ? [{ symbol: t.ticker, place: "Crypto", prix: null, nom: t.nom }] : [];
      if (t.ticker && (S.positions || []).some(p => normalizeTicker(p.ticker) === t.ticker)) t.connu = true;
      return;
    }
    let d = null;
    try {
      // Prix payés (40 derniers) et premier ordre : le serveur vérifie chaque
      // cotation sur son historique (server.cotations_euro)
      const url = `http://127.0.0.1:${_PEA_PORT}/isin?isin=${encodeURIComponent(isin.startsWith("NOM:") ? "" : isin)}&nom=${encodeURIComponent(t.nom || "")}`
        + `&nom2=${encodeURIComponent(t.nomLong)}&points=${encodeURIComponent(t.points.slice(-40).join(","))}&depuis=${t.depuis}`
        + (_estCto() ? "" : "&compte=PEA");   // PEA : la cotation de Paris d'abord
      d = await (await fetch(url, { cache: "no-store" })).json();
      t.candidats = (d && d.ok && d.candidats) || [];
      if (d && d.principal) t.secteur = ctoSecteurYahoo(d.principal.secteur, d.principal.industrie);
    } catch (e) { t.candidats = []; }
    // La cotation vérifiée sur l'historique (le serveur la met en tête) ; sinon
    // la première dont le cours est à 20 % du dernier prix payé, sinon la première
    // Un ticker que ce compte utilise déjà (ligne ouverte, vendue, ou ordre)
    // passe devant s'il colle aux prix payés : sans ISIN, Saint-Gobain partait
    // sur GOB.DE quand le PEA le suit en EPA:SGO, et ses ventes auraient doublé
    const dejaUtilises = new Set([...(S.positions || []).map(p => p.ticker), ...(S.closedPositions || []).map(c => c.ticker),
      ...(S.transactions || []).map(x => x.asset)].filter(Boolean).map(normalizeTicker));
    const choix = t.candidats.find(c => c.ecart != null && dejaUtilises.has(normalizeTicker(c.symbol)))
      || t.candidats.find(c => c.ecart != null)
      || t.candidats.find(c => c.prix > 0 && t.prixPaye > 0 && Math.abs(c.prix / t.prixPaye - 1) < 0.2)
      || t.candidats[0];
    t.ticker = choix ? normalizeTicker(choix.symbol) : "";
    // Relevé sans nom lisible (Saxo, Interactive Brokers) : celui de Yahoo
    if (!t.nom || t.nom === isin) t.nom = (d && d.principal && d.principal.nom) || (choix && choix.nom) || isin;
    // Ligne déjà suivie sous ce ticker, sans ISIN (PEA saisi à la main)
    if (t.ticker && (S.positions || []).some(p => normalizeTicker(p.ticker) === t.ticker)) t.connu = true;
  }));
  _ctoImp = {
    titres, ops: r.operations.map(op => ({ ...op })),
    ignores: r.ignores || {}, inconnues: r.inconnues || [], documents: r.documents || [],
  };
  ctoImportMarquer();
}

function ctoImportRender() {
  const I = _ctoImp;
  if (!I) return;
  document.getElementById("cto-imp-etape1").style.display = "none";
  document.getElementById("cto-imp-etape2").style.display = "";
  const nouvelles = I.ops.filter(o => ctoImportAEnregistrer(o) && o.type !== "Taxe");
  const btn = document.getElementById("cto-imp-ok");
  btn.style.display = nouvelles.length ? "" : "none";
  btn.textContent = "Importer " + nouvelles.length + " opération" + (nouvelles.length > 1 ? "s" : "");
  const compte = (f, l) => I.ops.filter(f).length + " " + l;
  const inc = I.inconnues.length
    ? `<span title="${escHtml(I.inconnues.map(x => x.date + " " + x.type + " " + x.nom).join("\n"))}"><b>${I.inconnues.length}</b> ligne(s) d'un type que Pilote ne connaît pas, laissée(s) de côté (survole pour le détail)</span>` : "";
  const versements = I.ops.filter(o => o.type === "Versement" || o.type === "Retrait").length;
  const docs = I.documents.map(d => d.erreur ? `<span class="cto-ecart" title="${escHtml(d.erreur)}"><i class="ph ph-warning"></i> ${escHtml(d.nom)} : non lu</span>`
    : `<span>${escHtml(d.nom)} (${escHtml(d.banque || "?")}) : ${d.operations} op.</span>`);
  // Opérations de l'autre compte (export Trade Republic du PEA et du CTO, _ctoImpSeparer)
  const autres = I.autres || [];
  const boite = document.getElementById("cto-imp-autre");
  boite.style.display = autres.length ? "" : "none";
  if (autres.length) {
    const det = ops => [["Achat", "achat"], ["Vente", "vente"], ["Dividende", "dividende"], ["Division", "division"],
                 ["Versement", "versement"], ["Retrait", "retrait"]].map(([t, l]) => {
      const k = ops.filter(o => o.type === t).length;
      return k ? k + " " + l + (k > 1 ? "s" : "") : "";
    }).filter(Boolean).join(", ");
    // Identifiants de la banque déjà enregistrés dans un compte
    const trIds = e => new Set([...(e.transactions || []), ...(e.divReceived || []),
      ...(Array.isArray(e.depots) ? e.depots : [])].map(x => x.trId).filter(Boolean));
    // Déjà dans ce compte : importées avant que Pilote sépare les comptes
    const ici = trIds(S);
    const deja = autres.filter(o => ici.has(o.trId)).length;
    // Un groupe par autre compte du fichier (PEA, compte-titres, crypto)
    const NOMS = { PEA: ["du PEA", "Crée d'abord ton PEA"],
      CTO: ["du compte-titres", "Crée d'abord ton CTO (le + à côté de « Bourse », dans la barre de gauche), puis importe ce fichier depuis lui."],
      CRYPTO: ["de cryptos", "Crée d'abord ton portefeuille crypto (section Crypto, dans la barre de gauche), puis importe ce fichier depuis lui."] };
    const groupes = ["PEA", "CTO", "CRYPTO"].map(k => ({ k, ops: autres.filter(o => o.compte === k) })).filter(g => g.ops.length);
    let reste = false;
    const ici_nom = _estCrypto() ? "la section Crypto" : _estCto() ? "ce CTO" : "le PEA";
    boite.innerHTML = `<i class="ph ph-arrows-split"></i><span class="cto-imp-autre-txt">` + groupes.map(g => {
      // Déjà toutes dans l'autre compte : plus de bouton
      const cibles = _ctoImpCibles(g.k).map(c => {
        const la = trIds((c.id === "pea" ? _etatPea() : ctoEtat(c.id)) || {});
        return { ...c, fait: g.ops.every(o => la.has(o.trId)) };
      });
      if (cibles.some(c => !c.fait)) reste = true;
      const plus = g.ops.length > 1;
      return `<span>Ce fichier contient aussi <b>${g.ops.length} opération${plus ? "s" : ""} ${NOMS[g.k][0]}</b>
        (${det(g.ops)}) : ${plus ? "elles ne vont" : "elle ne va"} pas dans ${ici_nom}.${cibles.length ? "" : " " + NOMS[g.k][1]}</span>
        ${cibles.map(c => c.fait ? `<span class="cto-imp-autre-fait"><i class="ph ph-check"></i> Déjà dans ${escHtml(c.nom)}</span>`
          : `<button class="btn btn-sm ${nouvelles.length ? "btn-ghost" : "btn-primary"}" data-id="${escHtml(c.id)}"
          onclick="ctoImportVersCompte(this.dataset.id)">${plus ? "Les importer" : "L'importer"} dans ${escHtml(c.nom)}</button>`).join("")}`;
    }).join("<br>")
      + (deja ? ` <span class="cto-ecart"><i class="ph ph-warning"></i> ${deja} de ces opérations ${deja > 1 ? "sont" : "est"} pourtant déjà dans ce compte (import fait avant que Pilote sépare les comptes) : à supprimer à la main.</span>` : "")
      + `</span>`;
    I.resteAilleurs = reste;
  }
  document.getElementById("cto-imp-resume").innerHTML = `
    <span><b>${nouvelles.length}</b> nouvelle(s)</span>
    <span>${compte(o => o.deja && o.type !== "Taxe", "déjà dans Pilote")}</span>
    <span>${compte(o => o.type === "Achat", "achat(s)")}, ${compte(o => o.type === "Vente", "vente(s)")}, ${compte(o => o.type === "Dividende", "dividende(s)")}${I.ops.some(o => o.type === "Division") ? ", " + compte(o => o.type === "Division", "division(s)") : ""}${versements ? ", " + versements + " versement(s) ou retrait(s)" + (_estCto() ? " ignoré(s) : le CTO les déduit des ordres" : "") : ""}</span>
    ${I.ignores.especes ? `<span>${I.ignores.especes} ligne(s) d'espèces ignorée(s) (carte, virements, intérêts)</span>` : ""}
    ${I.ignores.classe ? `<span>${I.ignores.classe} ligne(s) ${_estCrypto() ? "hors cryptos (marge, contrats à terme, actions ou métaux de la plateforme)" : "hors actions et ETF"} ignorée(s)</span>` : ""}
    ${I.ignores.transferts_crypto ? `<span>${I.ignores.transferts_crypto} envoi(s) ou réception(s) de crypto ignoré(s) : la crypto a été achetée ailleurs, importe aussi l'export de cette plateforme</span>` : ""}
    ${I.ignores.titres_hors_crypto ? `<span>${I.ignores.titres_hors_crypto} opération(s) sur des actions ou des ETF laissée(s) de côté : importe ce fichier depuis ton PEA ou ton CTO</span>` : ""}
    ${I.ignores.transferts ? `<span>${I.ignores.transferts} transfert(s) de titres depuis une autre banque ignoré(s) : leur achat d'origine vient de l'ancienne banque</span>` : ""}
    ${I.ignores.detachements ? `<span>${I.ignores.detachements} détachement(s) de coupon ignoré(s) : le dividende est sur la ligne d'encaissement</span>` : ""}
    ${I.ignores.conversion ? `<span>${I.ignores.conversion} ligne(s) en devise non reprise(s) : pas de cours de change ce jour-là, saisis-les à la main</span>` : ""}
    ${I.ignores.dates_ambigues ? `<span>Dates lues jour/mois (03/04 = 3 avril) : le fichier ne permet pas de trancher, vérifie-les</span>` : ""}
    ${inc}
    ${docs.length > 1 || I.documents.some(d => d.erreur) ? `<span>Fichiers : ${docs.join(" · ")}</span>` : ""}`;
  document.getElementById("cto-imp-titres").innerHTML = Object.entries(I.titres).map(([isin, t]) => {
    const cours = t.ticker ? (getVar(t.ticker) || {}).cours : null;
    const c = t.candidats.find(x => normalizeTicker(x.symbol) === t.ticker);
    const prixActuel = (c && c.prix) || cours || null;
    const ecart = (prixActuel && t.prixPaye) ? prixActuel / t.prixPaye - 1 : null;
    const sel = t.connu ? `<b>${escHtml(t.ticker)}</b> <span class="pac-dim">(déjà suivi)</span>`
      : `<span class="cto-imp-titres-sel">
          <select data-cle="${escHtml(isin)}" onchange="ctoImportTicker(this.dataset.cle, this.value)">
            ${t.candidats.map(x => { const tk = normalizeTicker(x.symbol);
              return `<option value="${escHtml(tk)}"${tk === t.ticker ? " selected" : ""}>${escHtml(x.symbol)} · ${escHtml(x.place)}${x.prix ? " · " + eur(x.prix) : ""}${x.ecart != null ? " · vérifiée" : ""}</option>`; }).join("")}
            <option value=""${t.ticker && !t.candidats.some(x => normalizeTicker(x.symbol) === t.ticker) ? " selected" : ""}>Autre ticker…</option>
          </select>
          <input placeholder="${t.classe === "crypto" ? "ex : BTC-EUR" : "ex : VWCE.DE"}" value="${t.candidats.some(x => normalizeTicker(x.symbol) === t.ticker) ? "" : escHtml(t.ticker)}"
                 data-cle="${escHtml(isin)}" onchange="ctoImportTicker(this.dataset.cle, this.value)" style="width:110px">
        </span>`;
    return `<tr><td style="text-align:left;font-weight:600">${escHtml(t.nom)} <span class="badge ${t.classe === "etf" ? "be" : "ba"}">${t.classe === "etf" ? "ETF" : t.classe === "crypto" ? "Crypto" : "Action"}</span></td>
      <td style="text-align:left;font-family:var(--mono);font-size:11px">${isin.startsWith("NOM:") ? "—" : escHtml(isin)}</td>
      <td style="text-align:left">${sel}${!t.ticker ? ` <span class="cto-ecart">à choisir</span>` : ""}</td>
      <td>${t.prixPaye ? eur(t.prixPaye) : "—"}</td>
      <td>${prixActuel ? eur(prixActuel) : "—"}${ecart != null && Math.abs(ecart) > 0.2 && !(c && c.ecart != null) ? ` <span class="cto-ecart" title="Loin du dernier prix payé : vérifie que c'est le bon titre">${ecart > 0 ? "+" : "−"}${Math.round(Math.abs(ecart) * 100)} %</span>` : ""}</td></tr>`;
  }).join("");
  const ORIG = { ordre: "", plan: "plan", saveback: "Saveback", arrondi: "arrondi", offert: "offert", recu: "reçu", dividende: "", division: "", especes: "", taxe: "" };
  const LIB = { Taxe: "Taxe (TTF)" };
  const etat = o => o.type === "Taxe" ? (o.ordreTaxe ? (o.deja ? "ordre déjà dans Pilote" : "ajoutée aux frais de l'ordre") : "ordre absent : non reprise")
    : (o.type === "Versement" || o.type === "Retrait") && _estCto() ? "ignoré (CTO)"
    : o.deja ? "déjà dans Pilote"
    : o.alerte ? `<span class="cto-ecart" title="${escHtml(o.alerte)}"><i class="ph ph-warning"></i> ${escHtml(o.alerte)}</span>` : "nouvelle";
  // Colonne « Prêt » : PEA d'un utilisateur qui a réglé son prêt, comme la case
  // des fenêtres d'ordre (_pretParametre) ; absente pour tous les autres
  const avecPret = _ctoImpPret();
  const pretCochable = o => ctoImportAEnregistrer(o) && (o.type === "Achat" || o.type === "Vente");
  document.getElementById("cto-imp-pret-th").style.display = avecPret ? "" : "none";
  const cochables = I.ops.filter(pretCochable);
  document.getElementById("cto-imp-pret-tout").checked = avecPret && cochables.length > 0 && cochables.every(o => o.pret);
  document.getElementById("cto-imp-ops").innerHTML = I.ops.slice().reverse().map(o => `<tr class="${ctoImportAEnregistrer(o) ? "" : "cto-dup"}">
      <td style="text-align:left;font-family:var(--mono);font-size:11px">${escHtml(o.date)}</td>
      <td style="text-align:left">${LIB[o.type] || o.type}${ORIG[o.origine] ? " · " + ORIG[o.origine] : ""}</td>
      <td style="text-align:left">${o.type === "Division" ? escHtml(o.nomAvant) + " → " : ""}${escHtml(o.nom || (I.titres[_ctoImpCle(o)] || {}).nom || (o.type === "Versement" || o.type === "Retrait" ? "Espèces" : ""))}</td>
      <td>${o.type === "Division" ? fmtQte(o.qtyAvant) + " → " + fmtQte(o.qty) : o.qty ? fmtQte(o.qty) : "—"}</td>
      <td>${o.cours ? eur3(o.cours) : "—"}</td>
      <td${o.taxe ? ` title="dont ${eur(o.taxe)} de taxe sur les transactions financières"` : ""}>${o.frais || o.taxe ? eur((o.frais || 0) + (o.taxe || 0)) : "—"}</td>
      <td>${o.montant ? eur(o.montant) : "—"}</td>
      <td style="text-align:left">${etat(o)}</td>
      ${avecPret ? `<td>${pretCochable(o) ? `<input type="checkbox" data-i="${I.ops.indexOf(o)}"${o.pret ? " checked" : ""} onchange="ctoImportPret(+this.dataset.i, this.checked)" aria-label="Payé avec l'argent du prêt">` : ""}</td>` : ""}
    </tr>`).join("");
}
function _ctoImpPret() { return !_estCto() && _pretParametre(); }
function ctoImportPret(i, v) {
  const o = _ctoImp && _ctoImp.ops[i];
  if (o) o.pret = v;
  ctoImportRender();
}
function ctoImportPretTout(v) {
  if (!_ctoImp) return;
  _ctoImp.ops.forEach(o => { if (ctoImportAEnregistrer(o) && (o.type === "Achat" || o.type === "Vente")) o.pret = v; });
  ctoImportRender();
}
function ctoImportTicker(isin, v) {
  const t = _ctoImp && _ctoImp.titres[isin];
  if (!t) return;
  t.ticker = normalizeTicker(String(v || "").trim());
  ctoImportMarquer();
  ctoImportRender();
}

function ctoImportValider() {
  const I = _ctoImp;
  if (!I) return;
  const nouvelles = I.ops.filter(ctoImportAEnregistrer);
  const isins = nouvelles.flatMap(o => o.type === "Division" ? [o.isinAvant, o.isin] : ["Achat", "Vente", "Dividende"].includes(o.type) ? [_ctoImpCle(o)] : []);
  const sansTicker = [...new Set(isins.filter(i => !I.titres[i] || !I.titres[i].ticker).map(i => (I.titres[i] || {}).nom || i))];
  if (sansTicker.length) { showToastModern("Choisis la cotation de : " + sansTicker.join(", "), "warn"); return; }
  // Ventes cochées « prêt » : pas plus de parts que le prêt n'en détient, achats
  // cochés de ce même import compris (même règle que prVentePretOk)
  const avecPret = _ctoImpPret();
  if (avecPret && nouvelles.some(o => o.pret && o.type === "Vente")) {
    const po = prPeaOrdres(), parts = {};
    po.achats.forEach(a => { parts[a.ticker] = (parts[a.ticker] || 0) + prN(a.quantite); });
    po.ventes.forEach(v => { parts[v.ticker] = (parts[v.ticker] || 0) - prN(v.quantite); });
    nouvelles.filter(o => o.pret && (o.type === "Achat" || o.type === "Vente")).forEach(o => {
      const t = prYahoo(I.titres[_ctoImpCle(o)].ticker);
      parts[t] = (parts[t] || 0) + (o.type === "Achat" ? o.qty : -o.qty);
    });
    const trop = Object.keys(parts).filter(t => parts[t] < -0.00001);
    if (trop.length) { showToastModern("Vente cochée « prêt » au-delà des parts achetées avec le prêt : " + trop.join(", "), "err"); return; }
  }
  pushUndo();
  const posDe = isin => {
    const t = I.titres[isin];
    const parNom = isin.startsWith("NOM:");
    let p = (!parNom && S.positions.find(x => x.isin === isin)) || S.positions.find(x => normalizeTicker(x.ticker) === t.ticker);
    if (!p) {
      const c = t.candidats.find(x => normalizeTicker(x.symbol) === t.ticker);
      p = { id: NID.pos++, ticker: t.ticker, name: t.nom, type: t.classe === "etf" || t.classe === "crypto" ? t.classe : "action",
            sector: t.classe === "etf" ? "etf" : t.classe === "crypto" ? null : (t.secteur || null), cours: (c && c.prix) || null, dividende: 0, exdiv: null, ...(parNom ? {} : { isin }) };
      S.positions.push(p);
    } else if (!p.isin && !parNom) p.isin = isin;
    return p;
  };
  let n = 0, nTaxes = 0;
  const sautees = [];
  const txDe = new Map();   // ordre importé -> sa transaction (pour y ajouter sa taxe)
  nouvelles.filter(o => o.type !== "Taxe").forEach(o => {
    if (o.type === "Versement" || o.type === "Retrait") {
      // PEA seulement (ctoImportAEnregistrer) : les versements du compte espèces
      if (!NID.dep) NID.dep = 1;
      S.depots.push({ id: NID.dep++, date: o.date, amount: o.type === "Retrait" ? -o.montant : o.montant,
                      note: "Import " + (o.banque || "relevé"), trId: o.trId || undefined });
      n++;
      return;
    }
    const p = o.type === "Division" ? null : posDe(_ctoImpCle(o));
    if (o.type === "Division") {
      /* Les parts d'avant deviennent les nouvelles, au même coût : une vente
         au PRU (plus-value nulle) puis un achat du même montant, sans frais.
         Les versements déduits s'annulent le même jour. Les opérations
         passent dans l'ordre : le PRU est celui d'avant la division. */
      const pa = S.positions.find(x => x.isin === o.isinAvant) || S.positions.find(x => x.ticker === I.titres[o.isinAvant].ticker);
      const avant = pa ? computePos(pa, S.transactions.filter(t => normDate(t.date) <= o.date)) : {};
      if (!(avant.qty > 0) || !(o.qtyAvant > 0)) { sautees.push(o.nomAvant); return; }
      const pn = posDe(o.isin);
      const cout = avant.pru * o.qtyAvant;
      const base = { date: o.date, frais: 0, origine: "division" };
      S.transactions.push({ id: NID.tx++, ...base, asset: pa.ticker, type: "Vente", cours: cout / o.qtyAvant, qty: o.qtyAvant,
                            ...(o.trIdAvant ? { trId: o.trIdAvant } : {}) });
      S.transactions.push({ id: NID.tx++, ...base, asset: pn.ticker, type: "Achat", cours: cout / o.qty, qty: o.qty,
                            ...(o.trId ? { trId: o.trId } : {}) });
    } else if (o.type === "Dividende") {
      if (!NID.div) NID.div = 1;
      S.divReceived.push({ id: NID.div++, date: o.date, ticker: p.ticker, qty: o.qty || null,
                           ppa: o.qty ? Math.round(o.montant / o.qty * 10000) / 10000 : null,
                           montant: o.montant, note: "Import " + (o.banque || "relevé"), trId: o.trId || undefined });
    } else {
      // La taxe sur les transactions financières (actions françaises) est un
      // coût de l'ordre comme les frais : elle compte dans le PRU et l'investi.
      // `taxe` la garde à part pour la comparaison à la grille (txFraisBadge).
      const tx = { id: NID.tx++, date: o.date, asset: p.ticker, type: o.type, cours: o.cours, qty: o.qty,
                   frais: Math.round(((o.frais || 0) + (o.taxe || 0)) * 100) / 100 };
      if (o.taxe) tx.taxe = o.taxe;
      if (o.origine && o.origine !== "ordre") tx.origine = o.origine;
      if (o.trId) tx.trId = o.trId;
      if (avecPret && o.pret) tx.pret = true;   // l'ordre entier ; une part se règle ensuite au crayon
      S.transactions.push(tx);
      txDe.set(o, tx);
    }
    n++;
  });
  // Taxe envoyée à part (avis récapitulatif) : ajoutée aux frais de son ordre
  nouvelles.filter(o => o.type === "Taxe").forEach(o => {
    const tx = txDe.get(o.ordreTaxe);
    if (!tx) return;
    tx.taxe = Math.round(((tx.taxe || 0) + o.montant) * 100) / 100;
    tx.frais = Math.round(((tx.frais || 0) + o.montant) * 100) / 100;
    nTaxes++;
  });
  persist();
  // Le fichier contient aussi des opérations de l'autre compte, pas encore
  // importées là-bas : la fenêtre reste ouverte et se relit (celles d'ici
  // « déjà dans Pilote »), avec son bouton vers l'autre compte
  const fichiers = I.resteAilleurs ? _ctoImpFichiers : null;
  if (!fichiers) closeOv("ov-cto-import");
  _ctoImp = null;
  _ctoImpFichiers = [];
  renderAll();
  if (document.getElementById("pane-dash")?.classList.contains("active")) renderPerf();
  if (document.getElementById("pane-sector")?.classList.contains("active")) renderSectors();
  expoChercherInconnus();
  applyCoursData();
  fetchSparklines();
  fetchKeystats();
  showToastModern(n + " opération" + (n > 1 ? "s" : "") + " importée" + (n > 1 ? "s" : "")
    + (nTaxes ? ", " + nTaxes + " taxe" + (nTaxes > 1 ? "s" : "") + " ajoutée" + (nTaxes > 1 ? "s" : "") + " aux frais" : "")
    + " (Retour pour annuler)", "ok");
  if (sautees.length) showToastModern("Division laissée de côté, ancienne ligne absente du compte : " + sautees.join(", "), "warn");
  if (fichiers) {
    document.getElementById("cto-imp-ok").style.display = "none";
    _ctoImpFichiers = fichiers;
    ctoImportLancer();
  }
}

/* ── Navigation ────────────────────────────────────────────────────────── */

(function patchGoTabCto() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (!/^(cto|crypto)-/.test(String(n)) || !_estCto()) return;
    ctoRenderBarre();
    if (String(n).split("@")[0] === "cto-strat") ctoPlansRender();
  };
})();

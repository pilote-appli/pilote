/* Socle : journal du démarrage, système, état S et compte actif, lecture et écriture, enregistrements en attente, petites fonctions communes, PRU, bandeau du PEA. */
"use strict";

/* Journal du démarrage : étapes de boot() et erreurs JavaScript, avec leur
   instant (ms depuis l'ouverture de la page). Le test du build Mac le relit
   (PILOTE_DIAG dans app.py) : sans outils de développement sur la machine de
   GitHub, c'est le seul moyen de savoir où la page s'arrête. */
window.__journal = [];
function _jn(m) { try { window.__journal.push(Math.round(performance.now()) + " " + m); } catch (e) {} }
window.addEventListener("error", e => _jn("ERREUR " + e.message + " (" + (e.filename || "").split("/").pop() + ", ligne " + e.lineno + ")"));
window.addEventListener("unhandledrejection", e => _jn("REJET " + ((e.reason && e.reason.message) || e.reason)));
_jn("script principal : debut");

/* Mac (WebKit) : barre de titre du système, ⌘ au lieu de Ctrl, textes « ce
   Mac ». Tout passe par EST_MAC ou la classe html.os-mac (docs/mac.md) ;
   sous Windows rien ne change. */
const EST_MAC = /Macintosh|Mac OS X/.test(navigator.userAgent);
if (EST_MAC) document.documentElement.classList.add("os-mac");
/* Linux (WebKitGTK, docs/linux.md) : barre de titre du système comme sur Mac,
   mais Ctrl et « ce PC » comme sous Windows */
const EST_LINUX = !EST_MAC && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
if (EST_LINUX) document.documentElement.classList.add("os-linux");

/* ─── Graphiques : la police et le gris du texte courant (identité « Carnet ») ───
   Les graphiques sont dessinés dans un <canvas> : ils n'héritent pas du CSS.
   #8b8072 reste lisible sur le fond clair comme sur le fond sombre. */
if (window.Chart) {
  Chart.defaults.font.family = getComputedStyle(document.documentElement).getPropertyValue("--font").trim() || '"Onest", system-ui, sans-serif';
  Chart.defaults.color = "#8b8072";
  // Style commun : grille fine et chaude, pas de cadre, barres arrondies,
  // légendes en pastilles, infobulle sombre lisible sur les deux fonds.
  Chart.defaults.scale.grid.color = "rgba(139,128,114,0.16)";
  Chart.defaults.scale.border.display = false;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) Chart.defaults.animation = false;
  Chart.defaults.elements.bar.borderRadius = 5;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.legend.labels.boxHeight = 8;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: "rgba(42,35,27,0.94)", titleColor: "#efe7d9", bodyColor: "#efe7d9",
    borderColor: "rgba(255,230,200,0.16)", borderWidth: 1,
    cornerRadius: 10, padding: 10, boxPadding: 4,
  });
}

/** Couleurs du thème courant, lues au moment de dessiner : un <canvas> ne suit
    pas les variables CSS tout seul (voir carnetRedrawCharts). */
function carnetChartColors() {
  const cs = getComputedStyle(document.documentElement);
  const v  = n => cs.getPropertyValue(n).trim();
  return { accent: v("--accent") || "#c026d3", txt: v("--txt") || "#2a231b",
           txt2: v("--txt2") || "#6a5e4d", bg2: v("--bg2") || "#fbf8f1" };
}
/** "#rrggbb" + opacité -> "rgba(...)" */
function carnetAlpha(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
/** Dégradé vertical sous une courbe (la surface de la maquette « Carnet »). */
function carnetAreaFill(hex) {
  return ctx => {
    const area = ctx.chart.chartArea;
    if (!area) return carnetAlpha(hex, 0.12);
    const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    g.addColorStop(0, carnetAlpha(hex, 0.26));
    g.addColorStop(1, carnetAlpha(hex, 0));
    return g;
  };
}

/* ─── Données par défaut ─── */
const DEF = {
  positions:       [],
  transactions:    [],
  depots:          [],
  divHist:         [],
  divReceived:     [],
  divFuture:       [],
  wishlist:        [],
  closedPositions: [],
  strategies:      [],
  plansProg:       [],
  cashSolde:   0,
  lastUpdate:  null,
  banque:      "Ma banque",
  prenom:      "",
  ouverture:   null,
  _nid: {pos:1, tx:1, wish:1, dep:1, div:1, divf:1}
};
/* ─── State ─── */
/* Le PEA lu au démarrage (pea_data.json de l'utilisateur actif), passé à
   loadState. Jusqu'à la 4.4.41, il transitait par le localStorage de la
   fenêtre, sous une clé commune à tous les utilisateurs : une copie de plus
   des données sur le disque, et, si la lecture échouait, l'écran montrait le
   PEA du dernier utilisateur ouvert. L'ancienne clé est effacée au démarrage. */
const LS      = "pea4_v4";
let _peaLu    = null;
try { localStorage.removeItem(LS); } catch(e) {}
const LS_VAR  = "pea4_v4_var";
let S   = {};
let NID = {pos:1, tx:1, wish:1, dep:1, div:1, divf:1, rule:1};
let _ch = {};

/* ─── Compte actif (4.4.0) ───
   Les écrans du PEA servent aussi aux comptes-titres (section CTO) : ouvrir un
   onglet CTO range les données du PEA de côté et met celles du CTO affiché
   dans S (mêmes clés, même forme), puis tout le code du PEA s'applique tel
   quel. Revenir ailleurs remet le PEA. Bascule : _cptBasculer (bloc CTO).
   * Ce que le PEA écrit sur le disque vient toujours de _etatPea(), jamais de
     S directement : une écriture partie juste avant la bascule (0,4 s de
     délai) ne peut pas déposer le CTO dans pea_data.json.
   * persist() d'un CTO n'écrit que cto.json.
   * _cptGen change à chaque bascule : une réponse attendue (historique Yahoo)
     arrivée après la bascule est jetée au lieu d'être rangée dans l'autre compte.
   * Réglages propres au compte (Prochain achat, simulateur d'ordres) : _cptPrefs(). */
const CPT_CLES = ["positions", "transactions", "depots", "depotsPrevus", "divHist", "divReceived",
                  "divFuture", "wishlist", "closedPositions", "strategies", "plansProg"];
let _compteActif = "pea";    // "pea", ou l'id du CTO affiché
let _cptGen = 0;
let _peaHorsEcran = null;    // données du PEA mises de côté pendant qu'un CTO est affiché
function _estCto() { return _compteActif !== "pea"; }
function _etatPea() { return _estCto() ? _peaHorsEcran : S; }
function _nidPea()  { return _estCto() ? _peaHorsEcran._nid : NID; }
function _cptPrefs() {
  if (_estCto() && typeof ctoCompte === "function") {
    const c = ctoCompte(_compteActif);
    if (c) { c.prefs = c.prefs || {}; return c.prefs; }
  }
  S.uiPrefs = S.uiPrefs || {};
  return S.uiPrefs;
}

/* ─── Référentiel des secteurs ─── */
const SECTORS = [
  { id: "tech",            label: "Technologie",          icon: "💻", color: "#2563eb" },
  { id: "semico",          label: "Semi-conducteurs",     icon: "🔌", color: "#8b5cf6" },
  { id: "sante",           label: "Santé & Pharma",       icon: "⚕",  color: "#16a34a" },
  { id: "finance",         label: "Finance & Banque",     icon: "🏦", color: "#7c3aed" },
  { id: "industrie",       label: "Industrie & Défense",  icon: "⚙",  color: "#d97706" },
  { id: "automobile",      label: "Automobile",           icon: "🚗", color: "#f97316" },
  { id: "construction",    label: "Construction & BTP",   icon: "🏗", color: "#92400e" },
  { id: "conso",           label: "Conso. courante",      icon: "🛒", color: "#0891b2" },
  { id: "agroalimentaire", label: "Agroalimentaire",      icon: "🌾", color: "#65a30d" },
  { id: "luxe",            label: "Luxe & Discr.",        icon: "💎", color: "#db2777" },
  { id: "energie",         label: "Énergie",              icon: "⚡", color: "#ca8a04" },
  { id: "materiaux",       label: "Matériaux",            icon: "🔩", color: "#71717a" },
  { id: "telecom",         label: "Télécoms",             icon: "📡", color: "#0284c7" },
  { id: "utilities",       label: "Services collect.",    icon: "💧", color: "#059669" },
  { id: "immobilier",      label: "Immobilier",           icon: "🏢", color: "#dc2626" },
  { id: "transport",       label: "Transport & Logistique",icon: "🚢",color: "#9333ea" },
  { id: "media",           label: "Médias & Divert.",     icon: "🎬", color: "#ea580c" },
  { id: "etf",             label: "ETF / Fonds",          icon: "📊", color: "#6366f1" },
  { id: "autre",           label: "Autre",                icon: "○",  color: "#a1a1aa" },
];
function sectorById(id) {
  return SECTORS.find(s => s.id === id) || { id: "autre", label: "Autre", icon: "○", color: "#a1a1aa" };
}
function sectorBadgeHtml(id) {
  if (!id) return '<span style="color:var(--txt3);font-size:10px">—</span>';
  const s = sectorById(id);
  const bg = s.color + "22";
  return `<span class="sector-badge" style="background:${bg};color:color-mix(in srgb, ${s.color} 45%, var(--txt))">${s.icon} ${s.label}</span>`;
}

let _coursTimer  = null;
let _wsVar    = {};
let _wsSpark    = {};   // {ticker: [closes 30j]}
let _wsKey      = {};   // {ticker: {trailingPE, divYield, ...}}

/* ─── Undo stack (max 20 snaps) ─── */
const _undoStack = [];
const UNDO_MAX   = 20;

function pushUndo() {
  // cpt en tête : _undoModule le lit sans tout analyser (« pea » ou l'id du CTO)
  _undoStack.push(JSON.stringify({cpt: _compteActif, S: JSON.parse(JSON.stringify(S)), NID: {...NID}}));
  if (_undoStack.length > UNDO_MAX) _undoStack.shift();
  _majBoutonRetour();
}

/* Retour n'agit que sur ce que montre l'onglet ouvert (4.3.14). Avant, il
   annulait la dernière action du PEA ou du Prêt depuis n'importe quel onglet :
   depuis Mes comptes, il défaisait sans le montrer une saisie du PEA.
   * section PEA : ses actions ;
   * section Prêt étudiant : les siennes et celles du PEA (elle affiche les
     ordres payés avec le prêt, saisis par les fenêtres du PEA) ;
   * section CTO : les actions du CTO affiché, et de lui seul ;
   * ailleurs : rien à annuler, bouton grisé. */
function _undoModulesOuverts() {
  const sec = _navSectionOf(document.body.dataset.activeTab || "");
  if (sec && sec.id === "sec-pea")  return ["pea"];
  if (sec && sec.id === "sec-pret") return ["pea", "pret"];
  if (sec && (sec.id === "sec-cto" || sec.id === "sec-crypto") && _estCto()) return ["cto:" + _compteActif];
  return [];
}
/* Instantané du prêt : JSON de {PR} (prPushUndo) ; du PEA ou d'un CTO : JSON
   de {cpt, S, NID} (sans cpt avant la 4.4.0 : le PEA) */
function _undoModule(snapTxt) {
  if (snapTxt.startsWith('{"PR"')) return "pret";
  const m = snapTxt.match(/^\{"cpt":"([^"]*)"/);
  return (m && m[1] !== "pea") ? "cto:" + m[1] : "pea";
}
function _undoIndex() {
  const mods = _undoModulesOuverts();
  for (let i = _undoStack.length - 1; i >= 0; i--)
    if (mods.includes(_undoModule(_undoStack[i]))) return i;
  return -1;
}
function _majBoutonRetour() {
  const btn = document.getElementById("btn-undo");
  if (!btn) return;
  btn.disabled = _undoIndex() < 0;
  btn.title = _undoModulesOuverts().length
    ? "Annuler la dernière action"
    : "Retour annule les actions du PEA et du prêt, depuis leurs onglets";
}

function undoLast() {
  const i = _undoIndex();
  if (i < 0) return;
  const snap = JSON.parse(_undoStack.splice(i, 1)[0]);
  if (snap.PR) {   // action du module Prêt (prPushUndo) : on ne touche pas au PEA
    PR = snap.PR;
    prPersist();
    prRenderAll();
    _majBoutonRetour();
    showToast("↩ Action du prêt annulée", "warn");
    return;
  }
  S   = snap.S;
  NID = snap.NID;
  // Un CTO (le seul possible ici : voir _undoModulesOuverts) : ses versements
  // se déduisent de ses ordres, l'instantané ne les contient pas
  if (_estCto()) ctoInstallerDepots();
  else _peaVideVoulu = true;   // annuler la toute première saisie revient à un PEA vide : voulu
  persist(false);
  renderAll();
  _majBoutonRetour();
  showToast("\u21A9 Action " + (_estCto() ? "du CTO" : "du PEA") + " annulée", "warn");
}

/* ─── Load / persist ─── */
async function _hydrateFromPython() {
  if (!window.pywebview || !window.pywebview.api) return false;
  try {
    const r = await window.pywebview.api.load_data();
    if (!r || !r.ok || !r.data) return false;
    const d = r.data;
    // Recompose le shape attendu par le code historique
    const legacy = {
      positions:       d.positions       || [],
      transactions:    d.transactions    || [],
      depots:          d.depots          || [],
      depotsPrevus:    d.depotsPrevus    || [],
      divHist:         [],
      divReceived:     d.divReceived     || [],
      divFuture:       d.divFuture       || [],
      wishlist:        d.wishlist        || [],
      closedPositions: d.closedPositions || [],
      strategies:      d.strategies      || [],
      plansProg:       d.plansProg       || [],
      cashSolde:       d.cashSolde       || 0,
      lastUpdate:      null,
      banque:          (d.config && d.config.banque)    || "Ma banque",
      prenom:          (d.config && d.config.prenom)    || "",
      ouverture:       (d.config && d.config.ouverture) || null,
      _nid:            d._nid || {pos:1, tx:1, wish:1, dep:1, div:1, divf:1, rule:1},
      uiPrefs:         d.uiPrefs || {},
    };
    _peaLu = legacy;
    if (d._cache && d._cache.prices) {
      try { localStorage.setItem(LS_VAR, JSON.stringify(d._cache.prices)); } catch(e) {}
    }
    if (d._cache && d._cache.history) {
      try {
        localStorage.setItem(LS_HIST, JSON.stringify({history: d._cache.history, fetchedAt: ""}));
      } catch(e) {}
    }
    // Memorise les prefs UI/notifs pour le bootstrap shell
    window.__appPrefs = { ui: d.ui || {}, notifs: d.notifs || {} };
    // La lecture a reussi : l'ecriture est autorisee, meme si le PEA est vide
    // (cas d'un utilisateur qui vient d'etre cree).
    // Lecture ratée côté Python (backup ou valeurs par défaut) : on n'écrit pas
    _hydrationDone = !r.loadError;
    return true;
  } catch(e) {
    console.warn("Hydratation Python KO:", e);
    return false;
  }
}

function loadState() {
  try {
    if (_peaLu) {
      const p = _peaLu;
      if (!Array.isArray(p.positions)) throw new Error("format invalide");
      S = p;
      NID = S._nid || NID;
      ["depots","depotsPrevus","divHist","wishlist","divReceived","divFuture","closedPositions","strategies","plansProg"].forEach(k => { if (!S[k]) S[k] = []; });
      if (S.cashSolde == null) S.cashSolde = 0;
      if (!S.banque) S.banque = "Ma banque";
      if (S.prenom == null) S.prenom = "";
      if (!S.ouverture) S.ouverture = null;
    } else { resetDef(false); }
  } catch(e) { resetDef(false); }
  try { const v = localStorage.getItem(LS_VAR); if (v) _wsVar = JSON.parse(v); } catch(e) {}
}

function persist(badge) {
  // Un CTO est affiché : seul cto.json s'écrit (voir « Compte actif »)
  if (_estCto()) { ctoPersist(badge !== false); return; }
  S._nid = NID;
  try { localStorage.setItem(LS_VAR, JSON.stringify(_wsVar)); } catch(e) {}
  // Sync vers le backend Python (debounce 400 ms). Le badge « Sauvegardé »
  // ne s'affiche qu'une fois le fichier réellement écrit (_syncToPythonNow).
  _syncToPython(badge !== false);
  if (typeof peRenderBadges === "function") peRenderBadges();
  // Les ordres payés avec le prêt vivent ici : l'onglet Prêt ouvert suit
  // (saisie depuis ses boutons, bouton Retour)
  if (typeof prRefreshIfVisible === "function") prRefreshIfVisible();
}

let _pySyncTimer = null;
let _pySyncBadge = false;
let _hydrationDone = false;   // <- gardien : tant qu'on n'a pas charge les donnees, ON N'ECRIT PAS
// Posé par une action qui vide volontairement le PEA (Réinitialiser, Retour) :
// lève, pour une écriture, la défense « PEA vierge » de _syncToPythonNow.
let _peaVideVoulu = false;

function _syncToPython(badge) {
  if (!window.pywebview || !window.pywebview.api) return;
  if (!_hydrationDone) {
    // Bug-shield : si l'hydratation n'a pas reussi, on n'ecrase JAMAIS le fichier
    console.warn("[sync] hydratation pas finie, ecriture refusee");
    _alerteEnregistrement("PEA non enregistré : le fichier n'a pas pu être lu au démarrage (voir le bandeau en haut).");
    return;
  }
  if (badge) _pySyncBadge = true;
  if (_pySyncTimer) clearTimeout(_pySyncTimer);
  _pySyncTimer = setTimeout(_syncToPythonNow, 400);
}

/* Nombre d'éléments saisis dans un état du PEA (mémoire ou fichier) */
function _peaContenu(o) {
  return ["positions", "transactions", "depots", "closedPositions", "wishlist",
          "divReceived", "divFuture", "strategies"]
    .reduce((n, k) => n + (Array.isArray(o && o[k]) ? o[k].length : 0), 0);
}

async function _syncToPythonNow() {
  if (_pySyncTimer) { clearTimeout(_pySyncTimer); _pySyncTimer = null; }
  const badge = _pySyncBadge;
  _pySyncBadge = false;
  try {
    const r = await window.pywebview.api.load_data();
    if (!r || !r.ok || !r.data) throw new Error("relecture du fichier impossible");
    const d = r.data;
    // Defense : un PEA resté entièrement vierge (lecture ratée, état par défaut)
    // n'écrase jamais un fichier rempli. Jusqu'à la 4.3.13 la règle portait sur
    // les seules positions : vendre ou supprimer sa dernière ligne bloquait
    // alors tout enregistrement, sans rien dire (le badge affichait même
    // « Sauvegardé »). Une vente laisse des transactions : elle passe.
    // Les données du PEA, même si un CTO est affiché entre-temps (_etatPea)
    const P = _etatPea();
    if (_peaContenu(P) === 0 && _peaContenu(d) > 0 && !_peaVideVoulu) {
      console.warn("[sync] PEA vierge mais disque rempli, ecriture refusee");
      _alerteEnregistrement("PEA non enregistré : l'état en mémoire est vide alors que le fichier contient des données. Relance Pilote.");
      return;
    }
    d.positions       = P.positions       || [];
    d.transactions    = P.transactions    || [];
    d.depots          = P.depots          || [];
    d.depotsPrevus    = P.depotsPrevus    || [];
    d.divReceived     = P.divReceived     || [];
    d.divFuture       = P.divFuture       || [];
    d.wishlist        = P.wishlist        || [];
    d.strategies      = P.strategies      || [];
    d.plansProg       = P.plansProg       || [];
    d.closedPositions = P.closedPositions || [];
    d.cashSolde       = S.cashSolde || 0;
    d._nid            = _nidPea();
    d.config = d.config || {};
    d.config.prenom    = S.prenom    || "";
    d.config.banque    = S.banque    || "";
    d.config.ouverture = S.ouverture || "";
    // Preferences UI (accent, PIN hash, etc.) — sinon perdues au prochain boot
    d.uiPrefs = S.uiPrefs || {};
    const w = await window.pywebview.api.save_data(d);
    if (!w || !w.ok) throw new Error((w && w.error) || "écriture refusée");
    _peaVideVoulu = false;
    if (badge && !w.gele) flash();
  } catch(e) {
    console.warn("Sync Python KO:", e);
    _alerteEnregistrement("Enregistrement du PEA impossible : " + ((e && e.message) || e));
  }
}

/* Échec d'enregistrement : toujours le dire (jusqu'à la 4.3.13, le PEA et
   Mes comptes n'écrivaient que dans la console). Un même message au plus une
   fois toutes les 10 s : la sauvegarde est retentée à chaque modification. */
let _alerteEnregDernier = {msg: "", t: 0};
function _alerteEnregistrement(msg) {
  if (_ecrituresGelees) return;
  const now = Date.now();
  if (msg === _alerteEnregDernier.msg && now - _alerteEnregDernier.t < 10000) return;
  _alerteEnregDernier = {msg, t: now};
  showToastModern(msg, "err");
}

/* ─── Enregistrements en attente ou en cours ───
   Le PEA et Mes comptes attendent 0,4 s avant d'écrire (une rafale de saisies
   = une écriture). Avant la 4.3.14, fermer la fenêtre pendant ce délai perdait
   la modification ; changer d'utilisateur, restaurer ou importer pendant ce
   délai pouvait l'écrire APRÈS le changement, donc par-dessus les données
   restaurées, ou dans le dossier de l'autre utilisateur (le fichier visé est
   choisi côté Python au moment d'écrire). D'où :
   * _vidangeurs : par module, une fonction qui écrit tout de suite ce qui
     attend (PEA ici, Mes comptes dans son bloc) ;
   * _surveillerEcritures() : enveloppe les méthodes save_* du pont pywebview
     pour connaître les écritures en cours, et les ignorer une fois gelées ;
   * _viderEnregistrements() avant de fermer, _gelerEnregistrements() avant
     de changer les données sous les pieds de la page (puis rechargement). */
const _vidangeurs = [async () => { if (_pySyncTimer) await _syncToPythonNow(); }];
const _ecrituresEnCours = new Set();
let _ecrituresGelees = false;

function _surveillerEcritures() {
  const api = window.pywebview && window.pywebview.api;
  if (!api || api.__surveille) return;
  Object.keys(api).forEach(nom => {
    if (!/^save_/.test(nom) || typeof api[nom] !== "function") return;
    const brut = api[nom];
    api[nom] = function () {
      // Gelé : la page va être rechargée sur d'autres données, cette écriture
      // viendrait d'un état périmé. Rien n'est écrit, sans alerte.
      if (_ecrituresGelees) return Promise.resolve({ok: true, gele: true});
      const p = Promise.resolve(brut.apply(api, arguments));
      // Les réglages (save_ui_prefs, appelé d'une vingtaine d'endroits qui ne
      // lisent pas la réponse) : un échec s'affiche ici, une seule fois (ARC-05)
      if (nom === "save_ui_prefs")
        p.then(r => { if (r && r.ok === false) _alerteEnregistrement("Réglage non enregistré : " + (r.error || "erreur d'écriture")); },
               e => _alerteEnregistrement("Réglage non enregistré : " + (e && e.message || e)));
      _ecrituresEnCours.add(p);
      const fin = () => _ecrituresEnCours.delete(p);
      p.then(fin, fin);
      return p;
    };
  });
  api.__surveille = true;
}

async function _viderEnregistrements() {
  for (const vider of _vidangeurs) {
    try { await vider(); } catch (e) { console.warn("[vidange]", e); }
  }
  await Promise.allSettled([..._ecrituresEnCours]);
}

/* À appeler juste avant de changer d'utilisateur, de restaurer ou d'importer.
   En cas d'échec de l'opération : _degelerEnregistrements(). */
async function _gelerEnregistrements() {
  await Promise.race([_viderEnregistrements(), new Promise(r => setTimeout(r, 5000))]);
  _ecrituresGelees = true;
}
function _degelerEnregistrements() { _ecrituresGelees = false; }

function flash() {
  const b = document.getElementById("sbadge");
  if (b.classList.contains("show")) return; // don't interrupt an active toast
  b.textContent = "\u2713 Sauvegardé";
  b.style.background = "var(--g)";
  b.classList.add("show");
  setTimeout(() => b.classList.remove("show"), 1600);
}

async function resetDef(ask) {
  if (ask && !(await confirmer("Tout réinitialiser ?", { texte: "Toutes les données seront effacées.", ok: "Réinitialiser" }))) return;
  pushUndo();   // Retour peut annuler la réinitialisation
  // Les réglages (thème, tuiles, pense-bête, compositions d'ETF saisies à la
  // main, ordre de la barre latérale…) vivent dans S.uiPrefs : ils ne font pas
  // partie des données du PEA et survivent à la réinitialisation (DAT-06)
  const reglages = S.uiPrefs;
  S = JSON.parse(JSON.stringify(DEF));
  if (reglages) S.uiPrefs = reglages;
  NID = {pos:1, tx:1, wish:1, dep:1, div:1, divf:1};
  _perfHistory    = null;
  _perfFullSeries = null;
  persist(false);
  renderAll();
}



/* ─── Helpers ─── */
function eur(n, sign) {
  if (n == null || isNaN(n)) return "—";
  const a = Math.abs(n).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2}) + " €";
  if (sign) return (n >= 0 ? "+" : "−") + a;
  return n < 0 ? "−" + a : a;
}
/* PRU et cours au millième (demande d'Arthur, 12/10/2026) : les ETF du PEA
   cotent à trois décimales (7,297 €), un PRU de 6,9657 € se lisait 6,97 € et
   un ordre à 6,789 € se lisait 6,79 €. Positions (PEA et CTO), Transactions,
   aperçu d'import, onglet PEA du Prêt, bilan annuel. Les montants restent au
   centime (eur). */
function eur3(n) {
  if (n == null || isNaN(n)) return "—";
  return n.toLocaleString("fr-FR", {minimumFractionDigits: 3, maximumFractionDigits: 3}) + " €";
}
function pct(n) {
  if (n == null || isNaN(n)) return "—";
  return (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(2).replace(".",",") + " %";
}
function pcls(n)  { return n == null ? "neu" : n >= 0 ? "pos" : "neg"; }
function vcls(n)  { return n == null ? "vz"  : n >  0 ? "vp"  : n < 0 ? "vn" : "vz"; }
function vfmt(n)  {
  if (n == null || isNaN(n)) return '<span class="vz">—</span>';
  return `<span class="${vcls(n)}">${n > 0 ? "+" : ""}${n.toFixed(2).replace(".",",")}&nbsp;%</span>`;
}
function dbtn(fn, id) {
  return `<button onclick="${fn}(${id})" style="background:none;border:none;color:var(--txt3);cursor:pointer;font-size:13px;padding:2px 5px" onmouseover="this.style.color='var(--r)'" onmouseout="this.style.color='var(--txt3)'" title="Supprimer" aria-label="Supprimer"><i class="ph ph-trash"></i></button>`;
}
function ebtn(fn, id) {
  return `<button onclick="${fn}(${id})" style="background:none;border:none;color:var(--txt3);cursor:pointer;font-size:12px;padding:2px 5px" onmouseover="this.style.color='var(--b)'" onmouseout="this.style.color='var(--txt3)'" title="Modifier" aria-label="Modifier"><i class="ph ph-pencil-simple"></i></button>`;
}

/* Convert .PA ticker to EPA: form and vice-versa */
function toDotKey(ticker) {
  if (ticker.startsWith("EPA:") || ticker.startsWith("ETR:") || ticker.startsWith("AMS:") || ticker.startsWith("LON:")) return ticker;
  if (ticker.endsWith(".PA")) return "EPA:" + ticker.replace(".PA","");
  if (ticker.endsWith(".DE")) return "ETR:" + ticker.replace(".DE","");
  if (ticker.endsWith(".AS")) return "AMS:" + ticker.replace(".AS","");
  if (ticker.endsWith(".L"))  return "LON:" + ticker.replace(".L","");
  return ticker;
}

/* Normalize ticker saisie utilisateur → toujours format EPA:SGO */
function normalizeTicker(raw) {
  const t = raw.trim().toUpperCase();
  if (!t) return "";
  // Already GS-format
  if (t.startsWith("EPA:") || t.startsWith("ETR:") || t.startsWith("AMS:") || t.startsWith("LON:")) return t;
  // .PA/.DE/.AS/.L → convert
  if (t.endsWith(".PA")) return "EPA:" + t.replace(".PA","");
  if (t.endsWith(".DE")) return "ETR:" + t.replace(".DE","");
  if (t.endsWith(".AS")) return "AMS:" + t.replace(".AS","");
  if (t.endsWith(".L"))  return "LON:" + t.replace(".L","");
  // Autre place au format Yahoo (APC.F, CSSPX.MI : CTO) : telle quelle, le
  // serveur la passe à Yahoo sans conversion. Elle devenait « EPA:APC.F ».
  if (/^[A-Z0-9-]+\.[A-Z]{1,3}$/.test(t)) return t;
  // Crypto en euros (BTC-EUR, UNI7083-EUR : section Crypto) : telle quelle
  if (/^[A-Z0-9]+-EUR$/.test(t)) return t;
  // Bare ticker like "SGO" — assume EPA (PEA context, mostly French equities)
  return "EPA:" + t;
}

/* Palette des séries sans couleur propre (camemberts du PEA) : tons sourds de
   l'identité « Carnet », accordés au fond papier. Les couleurs portées par les
   données (secteurs, catégories, sports, domaines) restent celles choisies. */
const CLRS = ["#c026d3","#3a6a9a","#6b7d3a","#b8862b","#3f7f7a","#b5552e","#7a5c8f","#8f6b4a","#2f4a6b","#7f9a74","#a86a6a","#4f6b3a","#c07a4f","#5e5a8a"];

/* ─── PRU auto ─── */
/* toutes : les transactions du compte (celles de S par défaut). Un CTO qui
   n'est pas affiché (tuile d'accueil, ligne du Patrimoine) passe les siennes. */
function computePos(p, toutes) {
  const cut = todayISO();
  const txs = (toutes || S.transactions).filter(t => t.asset === p.ticker && (t.type === "Achat" || t.type === "Vente") && normDate(t.date) <= cut)
                             .sort((a,b) => normDate(a.date).localeCompare(normDate(b.date)));
  let qty = 0, cost = 0, realised = 0, totalCost = 0;
  // Montant de chaque ordre arrondi au centime, comme la banque (brutOrdre) :
  // sans ça, des fractions de crypto donnaient un prix de revient de quelques
  // centimes sous ce qui a été payé (« Lignes actuelles » ≠ « Tout le compte »)
  txs.forEach(t => {
    if (t.type === "Achat") {
      qty       += t.qty;
      cost      += brutOrdre(t) + (t.frais||0);
      totalCost += brutOrdre(t) + (t.frais||0);
    } else if (t.type === "Vente") {
      if (qty > 0) {
        const r        = Math.min(t.qty, qty) / qty;
        const sold     = cost * r;
        const proceeds = brutOrdre(t) - (t.frais||0);
        realised      += proceeds - sold;
        cost          -= sold;
        qty           -= t.qty;
        if (qty < 0.0001) { qty = 0; cost = 0; }
      }
    }
  });
  const pru = qty > 0 ? cost/qty : 0;
  const val = p.cours != null && qty > 0 ? qty * p.cours : (qty === 0 ? 0 : null);
  const inv = qty * pru;
  // P&L total = latente + réalisée
  const pv  = val != null ? val - inv + realised : null;
  // % sur coût total historique (tous achats, frais inclus)
  const pvP = (pv != null && totalCost > 0) ? (pv / totalCost) * 100 : null;
  return {...p, qty, pru, val, inv, pv, pvP, realised, totalCost};
}

/* ─── PEA info bar ─── */
/** Date de l'avantage fiscal : 5 ans après l'ouverture (null sans date
    d'ouverture). Lue aussi par la tuile d'accueil « Cap des 5 ans ». */
function peaDateFiscale() {
  if (!S.ouverture) return null;
  const target = new Date(S.ouverture + "T00:00:00");
  target.setFullYear(target.getFullYear() + 5);
  return target;
}
/** Total versé sur le PEA (versements − retraits), compté pour le plafond de
    150 000 € : la barre d'infos et la tuile « Plafond du PEA ». */
function peaTotalVerse() {
  return (S.depots||[]).reduce((s,d)=>s+(d.amount||0),0);
}
/** Ce qui compte pour le plafond de 150 000 € : la somme des versements, sans
    déduire les retraits (le plafond porte sur les versements, service-public
    F2385 ; qu'un retrait ne libère pas de place est la lecture la plus prudente,
    non écrite noir sur blanc dans les sources consultées le 21/10/2026, FIN-18). */
function peaVersePlafond() {
  return (S.depots||[]).reduce((s,d)=>s+Math.max(0, d.amount||0),0);
}

function renderPeaInfo() {
  const ouv = S.ouverture ? new Date(S.ouverture + "T00:00:00") : null;
  const target = peaDateFiscale();
  const now = new Date();
  const fdays = document.getElementById("f-days");
  if (target) {
    const diffMs   = target - now;
    if (diffMs <= 0) {
      fdays.textContent = "🎉 Avantage fiscal atteint !";
    } else {
      // Decoupe annees / mois / jours pour un compteur precis
      const totalDays = Math.floor(diffMs / 86400000);
      let years = target.getFullYear() - now.getFullYear();
      let months = target.getMonth() - now.getMonth();
      let days   = target.getDate()  - now.getDate();
      if (days < 0) {
        const prevMonth = new Date(target.getFullYear(), target.getMonth(), 0).getDate();
        days   += prevMonth;
        months -= 1;
      }
      if (months < 0) { months += 12; years -= 1; }
      const parts = [];
      if (years  > 0) parts.push(years  + " an"  + (years  > 1 ? "s" : ""));
      if (months > 0) parts.push(months + " mois");
      if (days   > 0 || parts.length === 0) parts.push(days + " jour" + (days > 1 ? "s" : ""));
      fdays.innerHTML = parts.join(" · ") +
        ' <span style="font-size:11px;color:var(--txt2);font-weight:500">(' + totalDays + " jours)</span>";
    }
  } else {
    fdays.textContent = "Date d'ouverture non configurée";
  }
  // Update topbar subtitle
  const banque = S.banque || "Ma banque";
  const ouvStr = ouv ? ouv.toLocaleDateString("fr-FR", {day:"2-digit", month:"long", year:"numeric"}) : "—";
  const fiscStr = target ? target.toLocaleDateString("fr-FR", {day:"2-digit", month:"long", year:"numeric"}) : "—";
  const sub = document.getElementById("pea-bank-line");
  if (sub) sub.textContent = banque + " · Ouvert " + ouvStr + " · Avantage fiscal " + fiscStr;
  const depSum  = peaVersePlafond();
  const fillPct = Math.min(100, depSum/150000*100);
  document.getElementById("f-fill").style.width = fillPct.toFixed(2)+"%";
  document.getElementById("fill-pct").textContent = pctFr(fillPct, 2);
  document.getElementById("fill-info").textContent = eur(depSum) + " déposés sur 150 000 € — reste " + eur(150000-depSum);
}

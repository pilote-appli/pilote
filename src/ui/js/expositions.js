/* Onglet Expositions : pays, secteurs et entreprises, composition des ETF (docs/modules/pea.md). */
"use strict";

/* ─── Expositions : pays, secteurs et entreprises ───
   Chaque ETF est décomposé selon l'INDICE qu'il suit (src/expositions.py : données
   livrées avec l'app, remplacées ETF par ETF par le bouton « Mettre à jour les
   données »). Un ETF que Pilote ne suit pas est cherché sur internet
   (expoChercherInconnus). Une action compte pour son pays de cotation et son secteur. Une
   correction à la main (« Modifier la composition ») vit dans
   S.uiPrefs.expoPerso[ticker] et l'emporte sur tout le reste.
   Base : les titres détenus, hors espèces (même base que la répartition de la vue
   d'ensemble). Aucune limite ni alerte : Arthur lit les chiffres et les interprète. */

const EXPO_ZONES = {
  am_nord:   "Amérique du Nord",
  europe:    "Europe",
  pacifique: "Asie-Pacifique développée",
  emergents: "Pays émergents",
  autres:    "Autres pays",
};
/* code : [nom, zone (classement MSCI), autres noms acceptés dans l'éditeur] */
const EXPO_PAYS = {
  US:["États-Unis","am_nord","united states|usa|etats unis d amerique"], CA:["Canada","am_nord",""],
  GB:["Royaume-Uni","europe","united kingdom|uk|grande bretagne|angleterre"], FR:["France","europe",""],
  DE:["Allemagne","europe","germany"], CH:["Suisse","europe","switzerland"],
  NL:["Pays-Bas","europe","netherlands|hollande"], SE:["Suède","europe","sweden"],
  DK:["Danemark","europe","denmark"], IT:["Italie","europe","italy"], ES:["Espagne","europe","spain"],
  FI:["Finlande","europe","finland"], BE:["Belgique","europe","belgium"], NO:["Norvège","europe","norway"],
  IE:["Irlande","europe","ireland"], AT:["Autriche","europe","austria"], PT:["Portugal","europe",""],
  LU:["Luxembourg","europe",""], IS:["Islande","europe","iceland"], MT:["Malte","europe","malta"],
  CY:["Chypre","europe","cyprus"], JE:["Jersey","europe",""], GG:["Guernesey","europe","guernsey"],
  IM:["Île de Man","europe","isle of man"], MC:["Monaco","europe",""], GI:["Gibraltar","europe",""],
  JP:["Japon","pacifique","japan"], AU:["Australie","pacifique","australia"], HK:["Hong Kong","pacifique",""],
  SG:["Singapour","pacifique","singapore"], NZ:["Nouvelle-Zélande","pacifique","new zealand"],
  MO:["Macao","pacifique","macau"],
  CN:["Chine","emergents","china"], TW:["Taïwan","emergents","taiwan"], IN:["Inde","emergents","india"],
  KR:["Corée du Sud","emergents","south korea|korea|coree"], BR:["Brésil","emergents","brazil"],
  ZA:["Afrique du Sud","emergents","south africa"], SA:["Arabie saoudite","emergents","saudi arabia"],
  MX:["Mexique","emergents","mexico"], AE:["Émirats arabes unis","emergents","united arab emirates|uae|emirats"],
  PL:["Pologne","emergents","poland"], MY:["Malaisie","emergents","malaysia"],
  TH:["Thaïlande","emergents","thailand"], GR:["Grèce","emergents","greece"], KW:["Koweït","emergents","kuwait"],
  PE:["Pérou","emergents","peru"], ID:["Indonésie","emergents","indonesia"], QA:["Qatar","emergents",""],
  CL:["Chili","emergents","chile"], TR:["Turquie","emergents","turkey|turkiye"],
  HU:["Hongrie","emergents","hungary"], PH:["Philippines","emergents",""], CO:["Colombie","emergents","colombia"],
  CZ:["République tchèque","emergents","czech republic|tchequie"], EG:["Égypte","emergents","egypt"],
  RU:["Russie","emergents","russia|russian federation"], AR:["Argentine","emergents","argentina"],
  VN:["Viêt Nam","emergents","vietnam"], PK:["Pakistan","emergents",""], KZ:["Kazakhstan","emergents",""],
  IL:["Israël","autres","israel"], KY:["Îles Caïmans","autres","cayman islands|caimans"],
  BM:["Bermudes","autres","bermuda"], PA:["Panama","autres",""], PR:["Porto Rico","autres","puerto rico"],
  UY:["Uruguay","autres",""],
};
/* Secteurs GICS : [nom, nom court, icône Phosphor, autres noms acceptés dans l'éditeur] */
const EXPO_SECT = {
  it:      ["Technologies de l'information", "Tech", "cpu", "technologie|technologies|tech|information technology|informatique"],
  fin:     ["Finance", "Finance", "bank", "financials|services financiers|banque|banques"],
  ind:     ["Industrie", "Industrie", "factory", "industrials|industriels"],
  sante:   ["Santé", "Santé", "first-aid", "health care|healthcare|soins de sante"],
  discr:   ["Consommation discrétionnaire", "Conso. discrétionnaire", "shopping-bag", "consumer discretionary|consommation cyclique|biens de consommation cycliques"],
  comm:    ["Services de communication", "Communication", "broadcast", "communication|communication services|telecommunications|telecoms|medias"],
  base:    ["Consommation de base", "Conso. de base", "basket", "consumer staples|consommation non cyclique|biens de consommation de base"],
  energie: ["Énergie", "Énergie", "lightning", "energy"],
  mat:     ["Matériaux", "Matériaux", "cube", "materials|matieres premieres|basic materials"],
  util:    ["Services aux collectivités", "Services publics", "drop", "utilities|services publics"],
  immo:    ["Immobilier", "Immobilier", "buildings", "real estate"],
  autres:  ["Autres secteurs", "Autres", "dots-three", "autre|other|others|divers"],
};
/* Secteur d'une action (liste SECTORS de la fenêtre Position) -> secteur GICS */
const EXPO_SECT_ACTION = {
  tech: "it", semico: "it", sante: "sante", finance: "fin", industrie: "ind", automobile: "discr",
  construction: "ind", conso: "base", agroalimentaire: "base", luxe: "discr", energie: "energie",
  materiaux: "mat", telecom: "comm", utilities: "util", immobilier: "immo", transport: "ind", media: "comm",
};
/* Place de cotation -> pays (préfixe « EPA: » ou suffixe Yahoo « .PA ») */
const EXPO_BOURSE = {
  EPA:"FR", PAR:"FR", PA:"FR", AMS:"NL", EAM:"NL", AS:"NL", EBR:"BE", BRU:"BE", BR:"BE",
  ELI:"PT", LIS:"PT", LS:"PT", ETR:"DE", FRA:"DE", GER:"DE", XETRA:"DE", DE:"DE", F:"DE",
  BIT:"IT", MIL:"IT", MI:"IT", BME:"ES", MCE:"ES", MAD:"ES", MC:"ES", VIE:"AT", WBO:"AT", VI:"AT",
  HEL:"FI", HE:"FI", DUB:"IE", ISE:"IE", IR:"IE", LON:"GB", LSE:"GB", L:"GB", SWX:"CH", VTX:"CH",
  EBS:"CH", SW:"CH", STO:"SE", ST:"SE", CPH:"DK", CO:"DK", OSL:"NO", OL:"NO",
  NYSE:"US", NASDAQ:"US", NMS:"US", NYQ:"US", PCX:"US", TSE:"CA", TOR:"CA", CVE:"CA", TO:"CA",
  TYO:"JP", TKS:"JP", T:"JP", HKG:"HK", HK:"HK",
};

let EXPO = null;               // {etfs: {WPEA: {...}}, maj, suivis} renvoyé par load_expositions
let _expoChargement = null;
let _expoMaj = null;           // {pct, etape} pendant une mise à jour
let _expoMajTimer = null;
const _expoTout = { pays: false, ent: false };
let _expoEdTicker = null;

function expoNorm(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
/* « EPA:WPEA » ou « WPEA.PA » -> « WPEA » */
function expoCle(ticker) {
  return String(ticker || "").toUpperCase().replace(/^[A-Z]+\s*:\s*/, "").replace(/\.[A-Z]{1,3}$/, "");
}
function expoPaysAction(ticker) {
  const t = String(ticker || "").toUpperCase();
  const m = t.match(/^([A-Z]+)\s*:/) || t.match(/\.([A-Z]{1,3})$/);
  return (m && EXPO_BOURSE[m[1]]) || "FR";
}
/* Pays d'une action d'après son ISIN (positions importées d'un CTO) : Apple,
   suivie en euros à Xetra (APC.DE), compterait sinon pour l'Allemagne. */
function expoPaysIsin(isin) {
  const c = String(isin || "").slice(0, 2).toUpperCase();
  return EXPO_PAYS[c] ? c : null;
}
/* ETF d'un CTO qui suivent le même indice qu'un ETF dont Pilote a la
   composition : par ISIN, sinon par ticker. Mêmes sources que expositions.py :
   WPEA y est décomposé avec les lignes d'iShares Core MSCI World (IWDA, SWDA,
   EUNL : le même fonds), ESE avec celles de CSPX, PNAS avec celles de CNDX,
   ETZ avec celles de MEUD. */
const EXPO_MEME_INDICE = {
  IE00B4L5Y983: "WPEA", IWDA: "WPEA", SWDA: "WPEA", EUNL: "WPEA",
  IE00B5BMR087: "ESE",  CSPX: "ESE",  SXR8: "ESE",  CSSPX: "ESE",
  IE00B53SZB19: "PNAS", CNDX: "PNAS", SXRV: "PNAS", CSNDX: "PNAS",
  LU0908500753: "ETZ",  MEUD: "ETZ",
};
/* « _mp » : or, argent… (ETC), sans pays ni secteur : une ligne à part */
const EXPO_NOM_MP = "Or et matières premières";
function expoNomPays(code) {
  if (code === "_nd") return "Non détaillé";
  if (code === "_inconnu") return "Composition inconnue";
  if (code === "_mp") return EXPO_NOM_MP;
  return EXPO_PAYS[code] ? EXPO_PAYS[code][0] : code;
}
/* Drapeau d'un pays (code ISO à deux lettres) : l'emoji drapeau, que la police
   « Twemoji Country Flags » (vendor/fonts.css) dessine. Rien pour _nd, _inconnu. */
function expoDrapeau(code) {
  if (!/^[A-Z]{2}$/.test(code || "")) return "";
  const emoji = String.fromCodePoint(...[...code].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
  return `<span class="expo-drap" aria-hidden="true">${emoji}</span>`;
}
/* Lignes rangées en bas de liste : ce qui n'est pas connu. L'or, lui, se range
   selon son poids (16 % en bas d'une liste de 40 pays passait inaperçu). */
function expoEnBas(code) {
  return code === "_nd" || code === "_inconnu";
}
function expoZone(code) {
  if (code === "_nd" || code === "_inconnu" || code === "_mp") return code;
  return EXPO_PAYS[code] ? EXPO_PAYS[code][1] : "autres";
}
function expoNomSect(id, court) {
  if (id === "_nd") return "Non détaillé";
  if (id === "_inconnu") return "Composition inconnue";
  if (id === "_mp") return EXPO_NOM_MP;
  const s = EXPO_SECT[id];
  return s ? s[court ? 1 : 0] : id;
}
/* Clé de rapprochement d'une entreprise d'après son nom (saisie à la main,
   action détenue en direct) : « Airbus SE » et « Airbus » se rejoignent. */
function expoCleNom(nom) {
  return expoNorm(String(nom || "").replace(/\(.*?\)/g, " "))
    .split(" ").filter(m => !["se","sa","nv","inc","corp","plc","ag","ltd","group","groupe","holding","holdings","co","the"].includes(m))
    .join(" ");
}
function expoPct(x) {
  if (!x) return "0 %";
  if (x > 0 && x < 0.01) return "< 0,01 %";
  return x.toLocaleString("fr-FR", { minimumFractionDigits: x < 1 ? 2 : 1, maximumFractionDigits: x < 1 ? 2 : 1 }) + " %";
}
function expoEur(x) {
  return Math.round(x).toLocaleString("fr-FR") + " €";
}
function expoDate(iso) {
  if (!iso) return "";
  const d = new Date(String(iso).slice(0, 10) + "T12:00:00");
  return isNaN(d) ? String(iso) : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

/* Composition d'une position : correction à la main, sinon données de l'ETF,
   sinon action (pays de cotation + secteur). null = ETF inconnu de Pilote. */
function expoCompo(p) {
  const perso = S.uiPrefs && S.uiPrefs.expoPerso && S.uiPrefs.expoPerso[p.ticker];
  if (perso) return Object.assign({}, perso, { statut: "perso" });
  const etfs = (EXPO && EXPO.etfs) || {};
  const etf = etfs[expoCle(p.ticker)]
           || etfs[EXPO_MEME_INDICE[p.isin] || EXPO_MEME_INDICE[expoCle(p.ticker)] || ""];
  if (etf) return Object.assign({}, etf, { statut: etf.origine || "integre" });
  if (p.type === "etf") return null;
  const pays = expoPaysIsin(p.isin) || expoPaysAction(p.ticker);
  const sect = EXPO_SECT_ACTION[p.sector] || null;
  return {
    statut: "action", pays: { [pays]: 100 }, secteurs: sect ? { [sect]: 100 } : {},
    entreprises: [{ id: "", nom: p.name || expoCle(p.ticker), pct: 100, pays, secteur: sect || "" }],
  };
}

/* Tout le calcul de l'onglet. Chaque ligne garde le détail de ce qui vient de
   chaque position (« part de chaque ETF »). */
function expoCalcul() {
  const lignes = (S.positions || []).map(p => {
    const e = computePos(p);
    return { p, val: e.val != null ? e.val : (e.inv || 0) };
  }).filter(l => l.val > 0).sort((a, b) => b.val - a.val);
  const total = lignes.reduce((s, l) => s + l.val, 0);
  const pays = {}, secteurs = {}, ents = {}, parNom = {};
  const ajoute = (map, cle, pctEtf, l, extra) => {
    const x = map[cle] || (map[cle] = Object.assign({ cle, pct: 0, par: [] }, extra || {}));
    const pct = l.poids * pctEtf / 100;
    x.pct += pct;
    x.par.push({ l, pct, pctEtf });
    return x;
  };
  const inconnus = [];
  lignes.forEach((l, i) => {
    l.poids   = total > 0 ? l.val / total * 100 : 0;
    l.couleur = CLRS[i % CLRS.length];
    l.cle     = expoCle(l.p.ticker);
    l.compo   = expoCompo(l.p);
    const c = l.compo;
    if (!c) {
      inconnus.push(l);
      ajoute(pays, "_inconnu", 100, l);
      ajoute(secteurs, "_inconnu", 100, l);
      return;
    }
    let sp = 0, ss = 0;
    Object.entries(c.pays || {}).forEach(([k, v]) => { if (v > 0) { ajoute(pays, k, v, l); sp += v; } });
    Object.entries(c.secteurs || {}).forEach(([k, v]) => { if (v > 0) { ajoute(secteurs, k, v, l); ss += v; } });
    if (sp < 99.95) ajoute(pays, "_nd", 100 - sp, l);
    if (ss < 99.95) ajoute(secteurs, "_nd", 100 - ss, l);
    (c.entreprises || []).forEach(e => {
      if (!(e.pct > 0)) return;
      // Même entreprise d'un ETF à l'autre : même ISIN, sinon même nom
      const cn  = expoCleNom(e.nom);
      const cle = e.id || parNom[cn] || ("n:" + cn);
      if (e.id && cn && !parNom[cn]) parNom[cn] = e.id;
      const x = ajoute(ents, cle, e.pct, l, { nom: e.nom, pays: e.pays || "", secteur: e.secteur || "" });
      if (!x.pays && e.pays) x.pays = e.pays;
      if (!x.secteur && e.secteur) x.secteur = e.secteur;
    });
  });
  // Une entreprise saisie à la main sous un nom connu rejoint la ligne de l'ISIN
  Object.keys(ents).filter(k => k.startsWith("n:")).forEach(k => {
    const cible = parNom[k.slice(2)];
    if (cible && ents[cible]) {
      ents[cible].pct += ents[k].pct;
      ents[cible].par = ents[cible].par.concat(ents[k].par);
      delete ents[k];
    }
  });
  const zones = {};
  Object.values(pays).forEach(x => {
    const z = expoZone(x.cle);
    const y = zones[z] || (zones[z] = { cle: z, pct: 0, par: [] });
    y.pct += x.pct;
    x.par.forEach(pp => {
      const q = y.par.find(r => r.l === pp.l);
      if (q) { q.pct += pp.pct; q.pctEtf += pp.pctEtf; } else y.par.push(Object.assign({}, pp));
    });
  });
  const trie = map => Object.values(map).sort((a, b) =>
    (expoEnBas(a.cle) - expoEnBas(b.cle)) || (b.pct - a.pct));
  const entreprises = Object.values(ents).sort((a, b) => b.pct - a.pct);
  return {
    lignes, total, inconnus,
    pays: trie(pays), zones: trie(zones), secteurs: trie(secteurs), entreprises,
    couverture: entreprises.reduce((s, e) => s + e.pct, 0),
  };
}

/* Une ligne cliquable : barre découpée par position, détail au clic.
   echelle : le % qui remplit la barre (100 %, ou la première entreprise). */
function expoRowHtml(o, calc, echelle) {
  const k = 100 / (echelle || 100);
  const barre = o.par.map(pp =>
    `<i style="width:${Math.min(100, pp.pct * k).toFixed(3)}%;background:${pp.l.couleur}"></i>`).join("");
  const det = o.par.map(pp => {
    const qui = escHtml(pp.l.cle);
    const dansEtf = pp.l.compo && pp.l.compo.statut === "action"
      ? "action détenue en direct"
      : (o.cle === "_inconnu" ? "composition non renseignée"
        : expoPct(pp.pctEtf) + (pp.l.p.type === "etf" ? " de l'ETF" : " de la position"));
    return `<span><i class="expo-pt" style="background:${pp.l.couleur}"></i>${qui} : ${expoEur(pp.pct * calc.total / 100)} · ${dansEtf}</span>`;
  }).join("") || "<span>Aucun de tes titres n'y est exposé pour l'instant.</span>";
  const gris = o.cle === "_nd" || o.cle === "_inconnu";
  const vide = !o.par.length;
  return `<div class="expo-row${gris ? " gris" : ""}${vide ? " vide" : ""}" role="button" tabindex="0" aria-expanded="false"
      onclick="expoToggle(this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();expoToggle(this)}">
    <span class="expo-nm">${o.rang ? `<span class="expo-rang">${o.rang}</span>` : ""}${o.ico ? `<i class="ph ph-${o.ico}"></i>` : ""}${o.drap ? expoDrapeau(o.drap) : ""}<b>${escHtml(o.nom)}</b>${o.meta ? `<span class="expo-meta">${o.metaDrap ? expoDrapeau(o.metaDrap) : ""}${escHtml(o.meta)}</span>` : ""}</span>
    <span class="expo-eur">${expoEur(o.pct * calc.total / 100)}</span>
    <span class="expo-pct">${expoPct(o.pct)}</span>
    <div class="expo-bar">${barre}</div>
    <div class="expo-det">${det}</div>
  </div>`;
}
function expoToggle(el) {
  const ouvert = el.classList.toggle("open");
  el.setAttribute("aria-expanded", ouvert ? "true" : "false");
}
function expoVoirTout(quoi) {
  _expoTout[quoi] = !_expoTout[quoi];
  expoRender();
}
function expoSetGeo(v) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.expoGeo = v;
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs)
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(() => {});
  expoRender();
}

function expoCharger(force) {
  if (EXPO && !force) return Promise.resolve(EXPO);
  if (_expoChargement) return _expoChargement;
  const api = window.pywebview && window.pywebview.api;
  if (!api || !api.load_expositions) {
    EXPO = EXPO || { etfs: {}, erreur: "Les compositions ne se lisent que dans l'application." };
    return Promise.resolve(EXPO);
  }
  const premier = !EXPO;
  _expoChargement = api.load_expositions().then(r => {
    if (r && r.ok) EXPO = r;
    else EXPO = EXPO || { etfs: {}, erreur: (r && r.error) || "lecture impossible" };
    // Une mise à jour lancée avant un rechargement de la page tourne peut-être encore
    if (premier && api.expositions_status) {
      api.expositions_status().then(s => { if (s && s.ok && s.enCours) expoSuivre(s); }).catch(() => {});
    }
    return EXPO;
  }).catch(e => {
    EXPO = EXPO || { etfs: {}, erreur: String(e) };
    return EXPO;
  }).finally(() => { _expoChargement = null; });
  return _expoChargement;
}

/* ETF dont Pilote n'a pas la composition (ajouté à la main, importé d'un CTO) :
   Python la cherche sur internet (expositions.chercher : ISIN, indice d'après
   justETF, puis la meilleure source) et la garde dans etf_compositions.json,
   d'où elle sert ensuite hors ligne. Une tentative par ETF et par lancement. */
const _expoRecherche = {};     // clé -> {enCours} | {ok} | {erreur, isin}
function expoPeutChercher() {
  const api = window.pywebview && window.pywebview.api;
  return !!(api && api.expositions_chercher);
}
/* Une recherche (EXPO déjà chargé). annoncer : un message à la fin, pour un
   ETF qu'on vient d'ajouter sans ouvrir l'onglet. */
function expoChercher(cle, isin, annoncer) {
  _expoRecherche[cle] = { enCours: true };
  return window.pywebview.api.expositions_chercher(cle, isin || "").then(r => {
    if (r && r.ok && r.composition) {
      EXPO.etfs[cle] = r.composition;
      _expoRecherche[cle] = { ok: true };
      if (annoncer) showToastModern(`Composition de ${cle} trouvée${r.composition.indice ? " : indice " + r.composition.indice : ""}`, "ok");
    } else {
      _expoRecherche[cle] = { erreur: (r && r.error) || "composition introuvable", isin: (r && r.isin) || isin || "" };
      if (annoncer) showToastModern(`Composition de ${cle} introuvable : Expositions propose d'ouvrir sa fiche justETF`, "warn");
    }
  }).catch(e => {
    _expoRecherche[cle] = { erreur: String((e && e.message) || e), isin: isin || "" };
  }).finally(() => {
    if (document.getElementById("pane-sector")?.classList.contains("active")) expoRender();
    if (document.getElementById("ov-pos")?.classList.contains("open")) posCompoMaj();
  });
}
function expoChercherInconnus(annoncer) {
  if (!expoPeutChercher()) return;
  if (!EXPO) { expoCharger().then(() => { if (EXPO) expoChercherInconnus(annoncer); }); return; }
  if (EXPO.erreur) return;     // compositions illisibles : tout paraîtrait inconnu
  (S.positions || []).forEach(p => {
    const cle = expoCle(p.ticker);
    if (p.type !== "etf" || _expoRecherche[cle] || expoCompo(p)) return;
    expoChercher(cle, p.isin, annoncer);
  });
}
/* « Chercher à nouveau » (après un échec : pas de connexion, site muet…) */
function expoRelancer(id) {
  const p = (S.positions || []).find(x => x.id === id);
  if (!p || !expoPeutChercher() || !EXPO) return;
  const cle = expoCle(p.ticker);
  expoChercher(cle, p.isin || (_expoRecherche[cle] || {}).isin);
  expoRender();
}
/* Quand Pilote ne trouve pas : la fiche justETF de l'ETF (par son ISIN), sinon
   la recherche de justETF sur son ticker, dans le navigateur de l'utilisateur.
   On y recopie pays et secteurs dans « Renseigner la composition ». */
function expoJustetfPos(id) {
  const p = (S.positions || []).find(x => x.id === id);
  if (p) expoOuvrirJustetf(expoCle(p.ticker), p.isin, p.name);
}
function expoOuvrirJustetf(cle, isin, nom) {
  const p = (S.positions || []).find(x => expoCle(x.ticker) === cle);
  isin = isin || (p && p.isin) || (_expoRecherche[cle] || {}).isin || "";
  const url = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)
    ? "https://www.justetf.com/fr/etf-profile.html?isin=" + isin
    : "https://www.justetf.com/fr/search.html?search=ETFS&query=" + encodeURIComponent(cle || nom || "");
  const api = window.pywebview && window.pywebview.api;
  if (api && api.open_url) api.open_url(url);
  else window.open(url, "_blank", "noopener");
}

/* Point d'entrée de l'onglet (goTab("sector"), persist(), fenêtres Position) */
function renderSectors() {
  expoRenderBouton();
  if (!EXPO) {
    const sq = '<div class="expo-skel"><span class="dash-skel-bar"></span><span class="dash-skel-bar"></span><span class="dash-skel-bar"></span></div>';
    ["expo-resume", "expo-geo", "expo-sect", "expo-ent", "expo-pos"].forEach(id => {
      const el = document.getElementById(id); if (el) el.innerHTML = sq;
    });
    expoCharger().then(() => expoRender());
    return;
  }
  expoRender();
}

function expoRender() {
  if (!document.getElementById("expo-resume")) return;
  expoChercherInconnus();      // avant le calcul : « Recherche… » plutôt que « inconnue »
  expoRenderBouton();
  const calc = expoCalcul();
  const vide = '<div class="m-empty">Aucune position : ajoute des titres dans <a href="#" onclick="goTab(\'pos\');return false">Positions</a> pour voir leur exposition.</div>';
  if (!calc.lignes.length) {
    document.getElementById("expo-resume").innerHTML = vide;
    ["expo-geo", "expo-sect", "expo-ent", "expo-pos"].forEach(id => { document.getElementById(id).innerHTML = ""; });
    return;
  }
  expoRenderResume(calc);
  expoRenderGeo(calc);
  expoRenderSect(calc);
  expoRenderEnt(calc);
  expoRenderPos(calc);
}

function expoRenderResume(calc) {
  const reel = t => t.filter(x => !x.cle.startsWith("_"));
  const p1 = reel(calc.pays)[0], s1 = reel(calc.secteurs)[0], e1 = calc.entreprises[0];
  const top10 = calc.entreprises.slice(0, 10).reduce((s, e) => s + e.pct, 0);
  const nbPays = reel(calc.pays).length;
  const kpi = (lbl, val, sub) => `<div class="mkpi"><div class="mkpi-lbl">${lbl}</div><div class="mkpi-val">${val}</div><div class="mkpi-sub">${sub}</div></div>`;
  let h = `<p class="expo-intro">Ce que contiennent vraiment tes titres (${expoEur(calc.total)}, hors espèces) :
    chaque ETF est décomposé selon l'indice qu'il suit. Clique sur une ligne pour voir d'où elle vient.</p>
    <div class="mkpis">
      ${p1 ? kpi("Premier pays", expoPct(p1.pct), escHtml(expoNomPays(p1.cle)) + " · " + nbPays + " pays") : ""}
      ${s1 ? kpi("Premier secteur", expoPct(s1.pct), escHtml(expoNomSect(s1.cle))) : ""}
      ${e1 ? kpi("Première entreprise", expoPct(e1.pct), escHtml(e1.nom)) : ""}
      ${calc.entreprises.length >= 10 ? kpi("10 premières entreprises", expoPct(top10), "du portefeuille") : ""}
    </div>`;
  if (calc.lignes.length > 1) {
    h += `<div class="expo-leg">${calc.lignes.map(l =>
      `<span><i class="expo-pt" style="background:${l.couleur}"></i>${escHtml(l.cle)} · ${expoPct(l.poids)}</span>`).join("")}</div>`;
  }
  const enRecherche = calc.inconnus.filter(l => (_expoRecherche[l.cle] || {}).enCours);
  const inconnus = calc.inconnus.filter(l => !enRecherche.includes(l));
  if (enRecherche.length) {
    h += `<div class="expo-alerte"><i class="ph ph-magnifying-glass"></i>
      Recherche de la composition de ${enRecherche.map(l => escHtml(l.cle)).join(", ")} sur internet…</div>`;
  }
  if (inconnus.length && expoPeutChercher()) {
    // Pilote a cherché sans trouver : la fiche justETF, à recopier à la main
    h += `<div class="expo-alerte"><i class="ph ph-warning-circle"></i>
      <span>Pilote n'a pas trouvé la composition de ${inconnus.map(l => escHtml(l.cle)).join(", ")} :
      ouvre ${inconnus.length > 1 ? "leur" : "sa"} fiche justETF, puis recopie-la avec « Renseigner la composition », en bas de l'onglet.</span>
      ${inconnus.map(l => `<button class="btn btn-sm btn-ghost" onclick="expoJustetfPos(${Number(l.p.id)})"><i class="ph ph-arrow-square-out"></i> ${escHtml(l.cle)} sur justETF</button>`).join("")}</div>`;
  } else if (inconnus.length) {
    h += `<div class="expo-alerte"><i class="ph ph-warning-circle"></i>
      Composition inconnue pour ${inconnus.map(l => escHtml(l.cle)).join(", ")} :
      renseigne-la dans « Détail par position », en bas de l'onglet.</div>`;
  }
  if (EXPO && EXPO.erreur) {
    h += `<div class="expo-alerte"><i class="ph ph-warning-circle"></i>${escHtml(EXPO.erreur)}</div>`;
  }
  document.getElementById("expo-resume").innerHTML = h;
}

function expoRenderGeo(calc) {
  const mode = (S.uiPrefs && S.uiPrefs.expoGeo) === "zones" ? "zones" : "pays";
  document.querySelectorAll("#expo-geo-rng button").forEach(b =>
    b.setAttribute("aria-pressed", b.dataset.v === mode ? "true" : "false"));
  let h;
  if (mode === "zones") {
    // Les cinq zones toujours affichées, même à 0 % : une zone absente se voit
    // (sinon « Pays émergents » disparaissait et semblait oublié)
    const zones = calc.zones.slice();
    Object.keys(EXPO_ZONES).forEach(z => { if (!zones.some(x => x.cle === z)) zones.push({ cle: z, pct: 0, par: [] }); });
    zones.sort((a, b) => (expoEnBas(a.cle) - expoEnBas(b.cle)) || (b.pct - a.pct));
    h = zones.map(z => expoRowHtml(Object.assign({}, z,
      { nom: EXPO_ZONES[z.cle] || expoNomPays(z.cle) }), calc)).join("");
    h += `<p class="expo-note">Zones au sens de MSCI : la Corée du Sud, Taïwan, la Pologne ou la Grèce comptent parmi les pays émergents.</p>`;
  } else {
    const MAX = 12;
    const liste = _expoTout.pays ? calc.pays : calc.pays.slice(0, MAX);
    h = liste.map(x => expoRowHtml(Object.assign({}, x, { nom: expoNomPays(x.cle), drap: x.cle }), calc)).join("");
    if (calc.pays.length > MAX) {
      h += `<button class="btn btn-sm btn-ghost expo-plus" onclick="expoVoirTout('pays')">${_expoTout.pays
        ? '<i class="ph ph-caret-up"></i> Réduire'
        : `<i class="ph ph-caret-down"></i> Afficher les ${calc.pays.length - MAX} autres pays`}</button>`;
    }
  }
  document.getElementById("expo-geo").innerHTML = h;
}

function expoRenderSect(calc) {
  const autres = calc.secteurs.find(x => x.cle === "autres");
  document.getElementById("expo-sect").innerHTML = calc.secteurs.map(x =>
    expoRowHtml(Object.assign({}, x, { nom: expoNomSect(x.cle), ico: EXPO_SECT[x.cle] ? EXPO_SECT[x.cle][2] : x.cle === "_mp" ? "coins" : "" }), calc)
  ).join("") + `<p class="expo-note">Secteurs de la classification GICS, celle de MSCI, S&amp;P et des émetteurs.
    Une action détenue en direct prend le secteur choisi dans sa fiche Position.
    ${autres && autres.pct >= 0.1 ? "« Autres secteurs » : ce que la source ne détaille pas. Amundi y réunit ses deux plus petits secteurs, en général services aux collectivités et immobilier." : ""}</p>`;
}

function expoRenderEnt(calc) {
  const MAX = 15;
  const liste = _expoTout.ent ? calc.entreprises.slice(0, 60) : calc.entreprises.slice(0, MAX);
  // Barres à l'échelle de la première entreprise : sur 100 %, 5 % ne se verrait pas
  const echelle = calc.entreprises.length ? calc.entreprises[0].pct : 100;
  let h = liste.map((e, i) => expoRowHtml(Object.assign({}, e, {
    rang: i + 1,
    metaDrap: e.pays,
    meta: [e.pays ? expoNomPays(e.pays) : "", e.secteur ? expoNomSect(e.secteur, true) : ""].filter(Boolean).join(" · "),
  }), calc, echelle)).join("");
  if (calc.entreprises.length > MAX) {
    const n = Math.min(60, calc.entreprises.length);
    h += `<button class="btn btn-sm btn-ghost expo-plus" onclick="expoVoirTout('ent')">${_expoTout.ent
      ? '<i class="ph ph-caret-up"></i> Réduire'
      : `<i class="ph ph-caret-down"></i> Afficher les ${n} premières`}</button>`;
  }
  const partiels = calc.lignes.filter(l => l.compo && l.compo.statut !== "action" && !l.compo.lignes
    && (l.compo.entreprises || []).length).map(l => l.cle);
  h += `<p class="expo-note">Les lignes connues couvrent ${expoPct(calc.couverture)} du portefeuille : au-delà,
    des centaines d'entreprises pèsent chacune trop peu pour être listées.
    ${partiels.length ? `Pour ${partiels.map(escHtml).join(", ")}, seules les 10 premières lignes de l'indice sont publiées.` : ""}</p>`;
  document.getElementById("expo-ent").innerHTML = calc.entreprises.length ? h
    : '<div class="m-empty">Aucune entreprise connue pour ces positions.</div>';
}

function expoRenderPos(calc) {
  const top = (map, nom, drap) => Object.entries(map || {}).filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${drap ? expoDrapeau(k) : ""}${escHtml(nom(k))} ${expoPct(v)}`).join(" · ");
  document.getElementById("expo-pos").innerHTML = calc.lignes.map(l => {
    const c = l.compo, id = Number(l.p.id);
    let src, badge = "";
    const rech = _expoRecherche[l.cle] || {};
    if (!c && rech.enCours) {
      src = "Recherche de sa composition sur internet…";
    } else if (!c && rech.erreur) {
      src = `Pilote n'a pas trouvé sa composition (${escHtml(rech.erreur)}). Ouvre sa fiche justETF, puis recopie ses pays et secteurs avec « Renseigner la composition ».`;
    } else if (!c) {
      src = "Composition inconnue : Pilote ne suit pas cet ETF. Renseigne-la d'après sa fiche justETF ou celle de l'émetteur.";
    } else if (c.statut === "action") {
      src = `Action : pays de cotation (${escHtml(expoNomPays(Object.keys(c.pays)[0]))}), secteur ${
        c.secteurs && Object.keys(c.secteurs).length ? "« " + escHtml(expoNomSect(Object.keys(c.secteurs)[0])) + " », d'après sa fiche Position" : "non renseigné dans sa fiche Position"}.`;
    } else {
      const bits = [];
      if (c.indice) bits.push("Indice " + escHtml(c.indice));
      if (c.lignes) bits.push(c.lignes.toLocaleString("fr-FR") + " lignes");
      if (c.source) bits.push(escHtml(c.source));
      if (c.date) bits.push("données du " + expoDate(c.date));
      src = bits.join(" · ");
      badge = c.statut === "perso" ? '<span class="m-tag accent">Modifiée à la main</span>'
            : c.statut === "maj"   ? '<span class="m-tag">Mise à jour le ' + expoDate(c.releve) + '</span>'
            : c.statut === "auto"  ? '<span class="m-tag">Trouvée sur internet le ' + expoDate(c.releve) + '</span>'
            : '<span class="m-tag">Livrée avec Pilote</span>';
    }
    const perso = c && c.statut === "perso";
    return `<div class="expo-pos">
      <div class="expo-pos-h">
        <i class="expo-pt" style="background:${l.couleur}"></i>
        <span class="expo-pos-nm">${escHtml(l.cle)}<small>${escHtml(l.p.name || "")}</small></span>
        ${badge}
        <span class="expo-pos-v">${expoEur(l.val)} · ${expoPct(l.poids)}</span>
      </div>
      <div class="expo-pos-src">${src}</div>
      ${c ? `<div class="expo-pos-top">
        <div><b>Pays</b>${top(c.pays, expoNomPays, true) || "—"}</div>
        <div><b>Secteurs</b>${top(c.secteurs, k => expoNomSect(k, true)) || "—"}</div>
      </div>` : ""}
      <div class="expo-pos-acts">
        ${!c && rech.erreur ? `<button class="btn btn-sm btn-ghost" onclick="expoJustetfPos(${id})"><i class="ph ph-arrow-square-out"></i> Ouvrir justETF</button>
        <button class="btn btn-sm btn-ghost" onclick="expoRelancer(${id})"><i class="ph ph-magnifying-glass"></i> Chercher à nouveau</button>` : ""}
        <button class="btn btn-sm btn-ghost" onclick="expoOuvrirEdition(${id})"><i class="ph ph-pencil-simple"></i> ${c ? "Modifier la composition" : "Renseigner la composition"}</button>
        ${perso ? `<button class="btn btn-sm btn-ghost" onclick="expoAnnulerPerso(${id})"><i class="ph ph-arrow-counter-clockwise"></i> Revenir aux données ${l.p.type === "etf" ? "de l'ETF" : "automatiques"}</button>` : ""}
      </div>
    </div>`;
  }).join("");
}

/* ─── Bouton « Mettre à jour les données » ───
   Python lit les sites d'iShares et d'Amundi dans un thread ; on suit sa
   progression toutes les 400 ms. Rien n'est bloqué : on peut changer d'onglet,
   le bouton retrouve son état au retour. */
function expoRenderBouton() {
  const btn = document.getElementById("expo-maj-btn");
  if (!btn) return;
  const lbl = document.getElementById("expo-maj-lbl"), fill = document.getElementById("expo-maj-fill");
  const date = document.getElementById("expo-date");
  if (_expoMaj) {
    btn.setAttribute("aria-busy", "true");
    lbl.innerHTML = `<i class="ph ph-arrows-clockwise"></i> Mise à jour… ${Math.round(_expoMaj.pct)} %`;
    fill.style.width = Math.max(2, Math.min(100, _expoMaj.pct)) + "%";
    if (date) { date.textContent = _expoMaj.etape ? "Lecture de " + _expoMaj.etape : ""; date.classList.remove("vieux"); }
    return;
  }
  btn.removeAttribute("aria-busy");
  lbl.innerHTML = '<i class="ph ph-arrows-clockwise"></i> Mettre à jour les données';
  fill.style.width = "0";
  if (!date) return;
  // Date des données effectivement utilisées : la plus ancienne des positions
  const dates = (S.positions || []).map(p => { const c = EXPO && expoCompo(p); return c && c.statut !== "action" && c.date; })
    .filter(Boolean).sort();
  const plusVieille = dates[0];
  const age = plusVieille ? (Date.now() - new Date(plusVieille + "T12:00:00")) / 864e5 : 0;
  date.textContent = plusVieille ? "Données du " + expoDate(plusVieille) + (age > 120 ? " : à rafraîchir" : "") : "";
  date.classList.toggle("vieux", age > 120);
}

async function expoMettreAJour() {
  if (_expoMaj) return;
  const api = window.pywebview && window.pywebview.api;
  if (!api || !api.expositions_update) {
    showToastModern("La mise à jour ne fonctionne que dans l'application", "warn");
    return;
  }
  _expoMaj = { pct: 1, etape: "" };
  expoRenderBouton();
  try {
    const r = await api.expositions_update();
    if (!r || !r.ok) throw new Error((r && r.error) || "échec du lancement");
    expoSuivre();
  } catch (e) {
    _expoMaj = null;
    expoRenderBouton();
    showToastModern("Mise à jour impossible : " + e.message, "err");
  }
}
function expoSuivre(s) {
  if (s) _expoMaj = { pct: s.pct, etape: s.etape };
  expoRenderBouton();
  if (_expoMajTimer) return;
  _expoMajTimer = setInterval(async () => {
    let s;
    try { s = await window.pywebview.api.expositions_status(); } catch (e) { return; }
    if (!s || !s.ok) return;
    if (s.enCours) { _expoMaj = { pct: s.pct, etape: s.etape }; expoRenderBouton(); return; }
    clearInterval(_expoMajTimer);
    _expoMajTimer = null;
    _expoMaj = { pct: 100, etape: "" };
    expoRenderBouton();
    await expoCharger(true);
    _expoMaj = null;
    if (document.getElementById("pane-sector")?.classList.contains("active")) expoRender();
    else expoRenderBouton();
    const nOk = (s.ok || []).length, nKo = (s.erreurs || []).length;
    if (!nKo) showToastModern(`Compositions à jour : ${nOk} ETF relus sur les sites des émetteurs`, "ok");
    else if (nOk) showToastModern(`${nOk} ETF mis à jour, ${nKo} en échec (${s.erreurs.map(x => x.etf).join(", ")}) : leurs données précédentes restent`, "warn");
    else showToastModern("Aucun site n'a répondu : les données précédentes restent. Vérifie la connexion.", "err");
  }, 400);
}

/* ─── Fenêtre « Modifier la composition » ───
   Trois zones de texte, une ligne par élément « nom = pourcentage ». Ce qui
   manque pour atteindre 100 % compte comme « non détaillé ». */
function expoOuvrirEdition(id) {
  const p = (S.positions || []).find(x => x.id === id);
  if (!p) return;
  const ticker = _expoEdTicker = p.ticker;
  const c = expoCompo(p) || {};
  const nb = v => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 3, useGrouping: false });
  const txt = (map, nom) => Object.entries(map || {}).filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]).map(([k, v]) => `${nom(k)} = ${nb(v)}`).join("\n");
  document.getElementById("expo-ed-titre").textContent = "Composition de " + expoCle(ticker);
  document.getElementById("expo-ed-indice").value = c.indice || "";
  document.getElementById("expo-ed-source").value = c.statut === "action" ? "" : (c.source || "");
  document.getElementById("expo-ed-date").value = c.date || todayISO();
  document.getElementById("expo-ed-pays").value = txt(c.pays, expoNomPays);
  document.getElementById("expo-ed-sect").value = txt(c.secteurs, k => expoNomSect(k));
  document.getElementById("expo-ed-ent").value = (c.entreprises || []).filter(e => e.pct > 0)
    .map(e => `${e.nom} = ${nb(e.pct)}`).join("\n");
  document.getElementById("expo-ed-reset").style.display =
    (S.uiPrefs && S.uiPrefs.expoPerso && S.uiPrefs.expoPerso[ticker]) ? "" : "none";
  expoEdTotaux();
  document.getElementById("ov-expo-edit").classList.add("open");
}

/* Lit une zone de texte. genre : "pays" | "sect" | "ent". */
function expoEdLire(genre) {
  const id = { pays: "expo-ed-pays", sect: "expo-ed-sect", ent: "expo-ed-ent" }[genre];
  const res = { map: {}, liste: [], erreurs: [], avertis: [], total: 0 };
  let index = null;
  if (genre === "pays") {
    index = { autre: "_nd", autres: "_nd", other: "_nd", others: "_nd", reste: "_nd", divers: "_nd" };
    Object.entries(EXPO_PAYS).forEach(([code, v]) => {
      index[expoNorm(code)] = code; index[expoNorm(v[0])] = code;
      v[2].split("|").filter(Boolean).forEach(a => { index[expoNorm(a)] = code; });
    });
  } else if (genre === "sect") {
    index = {};
    Object.entries(EXPO_SECT).forEach(([sid, v]) => {
      index[expoNorm(sid)] = sid; index[expoNorm(v[0])] = sid; index[expoNorm(v[1])] = sid;
      v[3].split("|").filter(Boolean).forEach(a => { index[expoNorm(a)] = sid; });
    });
  }
  if (index) { index[expoNorm(EXPO_NOM_MP)] = "_mp"; index.or = "_mp"; }
  document.getElementById(id).value.split("\n").forEach((brut, i) => {
    const ligne = brut.trim();
    if (!ligne) return;
    const m = ligne.match(/^(.+?)\s*(?:=|:|;|\t)?\s*(\d+(?:[.,]\d+)?)\s*%?\s*$/);
    if (!m) { res.erreurs.push(`ligne ${i + 1} : pas de pourcentage`); return; }
    const nom = m[1].replace(/[=:;\s]+$/, "").trim(), v = parseFloat(m[2].replace(",", "."));
    if (!(v > 0)) return;
    res.total += v;
    if (genre === "ent") { res.liste.push({ id: "", nom, pct: v, pays: "", secteur: "" }); return; }
    let cle = index[expoNorm(nom)];
    if (!cle) {
      if (genre === "sect") { res.erreurs.push(`« ${nom} » n'est pas un secteur connu`); return; }
      cle = nom;   // pays hors liste : gardé tel quel, rangé dans « Autres pays »
      res.avertis.push(`« ${nom} » inconnu, rangé dans « Autres pays »`);
    }
    res.map[cle] = (res.map[cle] || 0) + v;
  });
  delete res.map._nd;    // « Autre = 17 % » : c'est la part non détaillée, recalculée
  return res;
}
function expoEdTotaux() {
  let ok = true;
  [["pays", "expo-ed-pays-tot"], ["sect", "expo-ed-sect-tot"], ["ent", "expo-ed-ent-tot"]].forEach(([g, id]) => {
    const r = expoEdLire(g), el = document.getElementById(id);
    let msg = "Total : " + expoPct(r.total);
    const trop = r.total > 100.5;
    if (trop) msg += " : dépasse 100 %";
    else if (g !== "ent" && r.total < 99.95) msg += " · " + expoPct(100 - r.total) + " non détaillé";
    if (r.erreurs.length) msg = r.erreurs.join(" · ");
    else if (r.avertis.length) msg += " · " + r.avertis.join(" · ");
    el.textContent = msg;
    el.classList.toggle("err", trop || r.erreurs.length > 0);
    if (trop || r.erreurs.length) ok = false;
  });
  return ok;
}
function expoEdSave() {
  if (!_expoEdTicker) return;
  if (!expoEdTotaux()) { showToastModern("Corrige les lignes en rouge avant d'enregistrer", "warn"); return; }
  const pays = expoEdLire("pays"), sect = expoEdLire("sect"), ent = expoEdLire("ent");
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.expoPerso = S.uiPrefs.expoPerso || {};
  S.uiPrefs.expoPerso[_expoEdTicker] = {
    indice: document.getElementById("expo-ed-indice").value.trim(),
    source: document.getElementById("expo-ed-source").value.trim() || "Saisie à la main",
    date:   document.getElementById("expo-ed-date").value || todayISO(),
    pays: pays.map, secteurs: sect.map,
    entreprises: ent.liste.sort((a, b) => b.pct - a.pct),
    modifieLe: todayISO(),
  };
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs)
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(() => {});
  closeOv("ov-expo-edit");
  expoRender();
  showToastModern("Composition de " + expoCle(_expoEdTicker) + " enregistrée", "ok");
}
async function expoAnnulerPerso(id) {
  const p = (S.positions || []).find(x => x.id === id);
  const ticker = p ? p.ticker : _expoEdTicker;
  if (!ticker || !(S.uiPrefs && S.uiPrefs.expoPerso && S.uiPrefs.expoPerso[ticker])) return;
  if (!(await confirmer("Effacer ta composition de " + expoCle(ticker) + " ?", { texte: "Pilote reprendra les données téléchargées.", ok: "Effacer" }))) return;
  delete S.uiPrefs.expoPerso[ticker];
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs)
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(() => {});
  closeOv("ov-expo-edit");
  expoRender();
}

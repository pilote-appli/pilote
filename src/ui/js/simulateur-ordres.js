/* Simulateur d'ordres, testsSimulateurOrdres(). */
"use strict";

/* ═══════════════════════════════════════════════════════════════════════
   SIMULATEUR D'ORDRES (onglet Stratégie, sous Prochain achat)
   On compose ses ordres à la main (en parts ou en euros) : Pilote en calcule
   les frais et la répartition après achat, sans rien proposer. Les scénarios
   s'enregistrent et se comparent entre eux et au plan de Prochain achat.
   Un bac à sable : rien n'est jamais saisi dans le PEA.
   Tarif, seuil de l'ordre gratuit et cibles sont ceux
   de Prochain achat (pacCfg), lus au même endroit : un même ordre a partout
   les mêmes frais. soCalcul ne lit ni l'écran ni S : testsSimulateurOrdres()
   le vérifie, et vérifie qu'il redonne au centime les six cas de Prochain achat.
   Scénarios dans S.uiPrefs.simOrdres ; le brouillon ne vit qu'en mémoire.
═══════════════════════════════════════════════════════════════════════ */

let _soEd = { id: null, nom: "", lignes: [] };   // ligne : {ticker, mode "parts"|"eur", val, prix (null = auto)}
let _soBudget  = null;    // null = les espèces du PEA, comme Prochain achat
let _soGratuit = null;    // null = ce que Prochain achat détecte pour le mois
let _soComparer = false;
const _soHorsComparaison = new Set();   // cartes décochées (« plan » = le plan proposé)

/* Frais d'une liste d'ordres, DANS L'ORDRE où on les passe. Fortuneo écrit
   « 0 € le 1er ordre inférieur ou égal à 500 € chaque mois, sinon 0,35 % » :
   le premier ordre de la liste qui tient sous le seuil est gratuit, même
   après un ordre plus gros (c'est aussi ce que cherche pacGratuitDetecte).
   Arrondis de pacCalcul : frais au centime ordre par ordre, reste arrondi,
   débité = budget − reste.
   ordres : [{key, label, n, pl}] ; o : {budget, taux (fraction), seuil, gratuitUtilise} */
function soCalcul(ordres, o) {
  let pris = !!o.gratuitUtilise;
  const res = ordres.map(od => {
    const r = {...od, montant: od.n > 0 ? od.n * od.pl : 0, frais: 0, gratuit: false};
    if (!(od.n > 0)) return r;
    if (!pris && r.montant <= o.seuil + PAC_EPS) { r.gratuit = true; pris = true; }
    else r.frais = pacFraisOrdre(r.montant, o);
    return r;
  });
  const B = Math.max(0, o.budget || 0);
  const investi = res.reduce((s, r) => s + r.montant, 0);
  const frais = pacR2(res.reduce((s, r) => s + r.frais, 0));
  const reste = pacR2(B - (investi + frais));
  return { ordres: res, budget: B, investi, frais, reste, debite: pacR2(B - reste),
           nb: res.filter(r => r.n > 0).length };
}

/* Parts entières d'une ligne : un montant en euros s'arrondit à la part inférieure. */
function soParts(l, pl, fractions) {
  const v = Number(l.val) || 0;
  if (!(pl > 0) || v <= 0) return 0;
  // Parts fractionnées (CTO chez Trade Republic) : « pour 50 € » achète
  // 50 / prix parts, tronquées au millionième
  if (fractions) return Math.floor((l.mode === "eur" ? v / pl : v) * 1e6 + PAC_EPS) / 1e6;
  return Math.floor((l.mode === "eur" ? v / pl : v) + PAC_EPS);
}

/* À lancer dans la console : testsSimulateurOrdres() */
function testsSimulateurOrdres() {
  const P = { WPEA: 7.068, PEMS: 7.675, PNAS: 7.053 };
  const opt = x => ({ budget: 500, taux: 0.0035, seuil: 500, gratuitUtilise: false, ...x });
  const od = (k, n) => ({ key: k, label: k, n, pl: P[k] });
  const ecarts = [];
  const verif = (nom, obtenu, attendu) => {
    const ok = JSON.stringify(obtenu) === JSON.stringify(attendu);
    console.log((ok ? "✓ " : "✗ ") + nom + (ok ? "" : "\n  attendu " + JSON.stringify(attendu) + ", obtenu " + JSON.stringify(obtenu)));
    if (!ok) ecarts.push(nom);
  };
  let r = soCalcul([od("WPEA", 49), od("PEMS", 13), od("PNAS", 7)], opt());
  verif("S1 Trois ordres, le premier est le gratuit", [r.ordres.map(x => x.gratuit ? null : x.frais), r.frais, r.debite, r.reste], [[null, 0.35, 0.17], 0.52, 496, 4]);
  r = soCalcul([od("WPEA", 85), od("PEMS", 13)], opt({ budget: 1000 }));
  verif("S2 Premier ordre au-dessus de 500 € : le suivant est le gratuit", r.ordres.map(x => x.gratuit ? null : x.frais), [2.1, null]);
  r = soCalcul([od("WPEA", 49), od("PEMS", 13), od("PNAS", 7)], opt({ gratuitUtilise: true }));
  verif("S3 Ordre gratuit déjà utilisé", [r.frais, r.debite, r.reste], [1.73, 497.21, 2.79]);
  verif("S4 350 € de WPEA à 7,068 €", soParts({ mode: "eur", val: 350 }, 7.068), 49);
  // Les six cas de Prochain achat (mêmes entrées que testsProchainAchat) :
  // leurs ordres, repris tels quels, doivent donner les mêmes frais au centime.
  const T = { WPEA: 0.7, PEMS: 0.2, PNAS: 0.1 }, noms = ["WPEA", "PEMS", "PNAS"];
  [[[127, 0, 0], 500], [[138, 36, 20], 500], [[683, 144, 98], 500], [[683, 144, 200], 500],
   [[138, 36, 20], 500, true], [[138, 36, 20], 1000]].forEach(([q, B, gu], i) => {
    const p = pacCalcul(noms.map((k, j) => ({ key: k, label: k, q: q[j], p: P[k], t: T[k] })),
      { budget: B, seuil: 500, taux: 0.0035, gratuitUtilise: !!gu });
    const s = soCalcul(p.ordres.map(x => ({ key: x.key, label: x.label, n: x.n, pl: x.pl })), opt({ budget: B, gratuitUtilise: !!gu }));
    verif("T" + (i + 1) + " Plan de Prochain achat repris à la main",
      [s.frais, s.debite, s.reste, s.ordres.map(x => x.gratuit)],
      [pacR2(p.frais), p.total, p.reliquat, p.ordres.map(x => x.gratuit)]);
  });
  console.log(ecarts.length ? "Simulateur d'ordres : " + ecarts.length + " cas en échec" : "Simulateur d'ordres : 10 cas sur 10 conformes");
  return { ok: !ecarts.length, ecarts };
}

/* ── Données ── */
function soTarif() {
  const cfg = pacCfg();
  return { cfg, taux: Math.min(cfg.taux, PAC_TAUX_MAX) / 100, seuil: cfg.seuilGratuit,
           tarif: cfg.tarif, pea: !_estCto() };
}
/* Parts fractionnées : seulement sur le CTO d'un courtier qui les permet
   (Trade Republic). Un PEA n'en a jamais. */
function soFractions() {
  if (!_estCto() || typeof ctoCompte !== "function") return false;
  const c = ctoCompte(_compteActif), k = c && courtierDe(c.courtier);
  return !!(k && k.fractions);
}
function soBudget() { return _soBudget != null ? _soBudget : _pacBudget != null ? _pacBudget : pacBudgetAuto(); }
function soGratuitDispo() { return _soGratuit != null ? _soGratuit : !pacGratuitEtat(pacCfg()).utilise; }
function soLabel(tk) {
  const c = pacCfg().cibles.find(x => x.ticker === tk);
  return c ? pacLabel(c) : String(tk || "").replace(/^[A-Z]+:/, "");
}
function soCours(tk) {
  const v = getVar(tk);
  if (v && v.cours > 0) return v.cours;
  const p = S.positions.find(x => x.ticker === tk);
  return (p && p.cours > 0) ? p.cours : null;
}
/* Prix par défaut : celui de Prochain achat (le dernier cours). */
function soPrixAuto(tk) { const c = soCours(tk); return c ? pacR3(c) : null; }

/* Ce qu'on peut acheter : lignes cibles, positions détenues, wishlist du PEA. */
function soTitres() {
  const m = new Map();
  const add = (tk, nom) => { if (tk && !m.has(tk)) m.set(tk, { ticker: tk, label: soLabel(tk), nom: nom || "" }); };
  pacCfg().cibles.forEach(c => add(c.ticker, ""));
  S.positions.forEach(p => { if (computePos(p).qty > 0) add(p.ticker, p.name); });
  (S.wishlist || []).filter(w => w.list === "pea").forEach(w => add(w.ticker, w.name));
  return [...m.values()];
}

/* Poids après achat, au cours du jour comme Prochain achat, sur les lignes
   cibles et les titres du scénario (les autres positions n'y entrent pas). */
function soRepartition(ordres, cfg) {
  const achat = {};
  ordres.forEach(o => { if (o.n > 0) achat[o.key] = (achat[o.key] || 0) + o.n; });
  const keys = [...new Set([...cfg.cibles.map(c => c.ticker).filter(Boolean), ...Object.keys(achat)])];
  const qte = tk => { const p = S.positions.find(x => x.ticker === tk); return p ? computePos(p).qty : 0; };
  const L = keys.map(k => {
    const c = cfg.cibles.find(x => x.ticker === k), p = soCours(k);
    return { key: k, label: soLabel(k), cible: c ? Number(c.pct) || 0 : 0,
             v: p ? (qte(k) + (achat[k] || 0)) * p : null };
  });
  if (!L.length || L.some(l => l.v == null)) return null;
  const tot = L.reduce((s, l) => s + l.v, 0);
  if (!(tot > 0)) return null;
  L.forEach(l => { l.apres = l.v / tot * 100; l.ecart = l.apres - l.cible; });
  const somme = cfg.cibles.reduce((s, c) => s + (Number(c.pct) || 0), 0);
  return { lignes: L, ecartMax: Math.abs(somme - 100) > 1e-6 ? null : Math.max(...L.map(l => Math.abs(l.ecart))) };
}

function soEvaluer(lignes, budget) {
  const t = soTarif();
  const ordres = lignes.map(l => {
    const pl = l.prix > 0 ? pacR3(l.prix) : soPrixAuto(l.ticker);
    return { key: l.ticker || "", label: soLabel(l.ticker), n: soParts(l, pl, soFractions()), pl: pl || 0, sansPrix: !!l.ticker && !pl };
  });
  const r = soCalcul(ordres, { budget: budget != null ? budget : soBudget(), taux: t.taux, seuil: t.seuil,
                               tarif: t.tarif, pea: t.pea, gratuitUtilise: !soGratuitDispo() });
  r.repart = soRepartition(r.ordres, t.cfg);
  return r;
}

function soScenarios() {
  const c = _cptPrefs().simOrdres;
  return (c && Array.isArray(c.scenarios)) ? c.scenarios : [];
}
function soSaveScenarios(liste) {
  const pr = _cptPrefs();
  pr.simOrdres = { ...(pr.simOrdres || {}), scenarios: liste };
  persist(false);
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs)
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(() => {});
}

/* Le plan de Prochain achat, calculé avec le budget et l'ordre gratuit d'ici. */
function soPlanLignes() {
  const r = pacPlanCourant({ budget: soBudget(), gratuitUtilise: !soGratuitDispo() });
  if (!r) return { erreur: "PEA en cours de chargement" };
  if (r.bloque) return { erreur: r.bloque };
  return { lignes: r.plan.ordres.map(od => ({ ticker: od.key, mode: "parts", val: od.n, prix: null })) };
}

/* Les trois scénarios proposés d'office, recalculés avec le budget ci-dessus :
   « Stratégie à la lettre » est le plan de Prochain achat ; « Frais minimum »
   ne passe qu'un ordre, le gratuit (sous le seuil), sur la ligne la plus en
   retard ; « Équilibre » passe deux ordres au plus, sur les deux lignes les plus
   en retard, au prorata de leur retard. Le courtage étant proportionnel, c'est
   le nombre de lignes achetées qui fait varier frais et précision. */
function soAuto(nbMax, gratuitSeul) {
  const r = pacPlanCourant({ budget: soBudget(), gratuitUtilise: !soGratuitDispo() });
  if (!r || r.bloque) return null;
  const t = soTarif(), B = soBudget();
  const qte = tk => { const p = S.positions.find(x => x.ticker === tk); return p ? computePos(p).qty : 0; };
  const L = r.plan.lignes.map(l => ({ key: l.key, label: l.label, pl: l.pl, v: qte(l.key) * l.p, t: l.cible / 100 }));
  const V = L.reduce((s, l) => s + l.v, 0);
  L.forEach(l => { l.a = l.t * (V + B) - l.v; });
  const choix = L.filter(l => l.a > PAC_EPS).sort((x, y) => y.a - x.a).slice(0, nbMax);
  if (!choix.length) return [];
  const enveloppe = (gratuitSeul && soGratuitDispo()) ? Math.min(B, t.seuil) : B;
  const sa = choix.reduce((s, l) => s + l.a, 0);
  choix.forEach(l => { l.n = Math.floor(enveloppe * l.a / sa / l.pl + PAC_EPS); });
  // Le plus gros ordre sous le seuil en premier : c'est lui le gratuit. Un
  // ordre au-dessus du seuil est scindé comme dans Prochain achat : sa
  // première partie, juste sous le seuil, passe gratuitement.
  const ordre = () => {
    const L = choix.filter(l => l.n > 0).map(l => ({ key: l.key, label: l.label, n: l.n, pl: l.pl }));
    const gros = L.reduce((m, o) => (!m || o.n * o.pl > m.n * m.pl) ? o : m, null);
    if (gros && soGratuitDispo() && gros.n * gros.pl > t.seuil + PAC_EPS) {
      const nf = Math.floor(t.seuil / gros.pl + PAC_EPS);
      if (nf > 0) { L.splice(L.indexOf(gros), 1, { ...gros, n: nf }, { ...gros, n: gros.n - nf }); }
    }
    return L.sort((x, y) => {
      const ex = x.n * x.pl <= t.seuil + PAC_EPS, ey = y.n * y.pl <= t.seuil + PAC_EPS;
      return (ey - ex) || (y.n * y.pl - x.n * x.pl);
    });
  };
  const calc = () => soCalcul(ordre(), { budget: B, taux: t.taux, seuil: t.seuil, gratuitUtilise: !soGratuitDispo() });
  while (calc().reste < 0) {
    const c = choix.filter(l => l.n > 0);
    if (!c.length) break;
    c.reduce((m, l) => l.n * l.pl > m.n * m.pl ? l : m).n--;
  }
  // Compléter, ligne la plus en retard d'abord, sans sortir de l'enveloppe
  for (let ajoute = true; ajoute;) {
    ajoute = false;
    for (const l of choix) {
      l.n++;
      const c = calc();
      if (c.reste >= 0 && c.investi <= enveloppe + PAC_EPS) { ajoute = true; break; }
      l.n--;
    }
  }
  return ordre().map(l => ({ ticker: l.key, mode: "parts", val: l.n, prix: null }));
}
const SO_AUTO = [
  { id: "auto-min", nom: "Frais minimum", sous: "un seul ordre, le gratuit", f: () => soAuto(1, true) },
  { id: "auto-mid", nom: "Équilibre", sous: "deux ordres au plus", f: () => soAuto(2, false) },
];

/* Le brouillon diffère-t-il de ce qui est enregistré ? (pour ne demander
   confirmation que s'il y a vraiment quelque chose à perdre) */
function soNet(lignes) {
  return JSON.stringify(lignes.filter(l => l.ticker && Number(l.val) > 0)
    .map(l => [l.ticker, l.mode === "eur" ? "eur" : "parts", Number(l.val), l.prix > 0 ? l.prix : null]));
}
function soModifie() {
  if (!_soEd.lignes.some(l => Number(l.val) > 0)) return false;
  const s = soScenarios().find(x => x.id === _soEd.id);
  return !s || soNet(s.lignes) !== soNet(_soEd.lignes) || s.nom !== (_soEd.nom || "").trim();
}
function soCharger(ed) {
  _soEd = ed;
  soRender(true);
}

/* ── Actions ── */
function soAjouter() {
  const titres = soTitres();
  if (!titres.length) { showToastModern("Aucun titre : ajoute une position ou un ETF à la wishlist", "warn"); return; }
  const pris = new Set(_soEd.lignes.map(l => l.ticker));
  const t = titres.find(x => !pris.has(x.ticker)) || titres[0];
  _soEd.lignes.push({ ticker: t.ticker, mode: "parts", val: "", prix: null });
  soRender(true);
  const inp = document.getElementById("so-val-" + (_soEd.lignes.length - 1));
  if (inp) inp.focus();
}
function soSuppr(i) { _soEd.lignes.splice(i, 1); soRender(true); }
function soDeplacer(i, d) {
  const L = _soEd.lignes, j = i + d;
  if (j < 0 || j >= L.length) return;
  [L[i], L[j]] = [L[j], L[i]];
  soRender(true);
}
function soSetTicker(i, v) { _soEd.lignes[i].ticker = v; _soEd.lignes[i].prix = null; soRender(true); }
/* Changer d'unité garde la même quantité : 13 parts → 99,78 € → 13 parts */
function soSetMode(i, m) {
  const l = _soEd.lignes[i];
  if (!l || l.mode === m) return;
  const pl = l.prix > 0 ? pacR3(l.prix) : soPrixAuto(l.ticker);
  const n = soParts(l, pl, soFractions());
  l.mode = m;
  l.val = n > 0 ? (m === "eur" ? pacR2(n * pl) : n) : "";
  soRender(true);
}
function soSetVal(i, v)  { _soEd.lignes[i].val = v; soMaj(); }
function soSetPrix(i, v) { const n = pacNum(v); _soEd.lignes[i].prix = n > 0 ? n : null; soMaj(); }
function soSetNom(v)     { _soEd.nom = v; }
function soSetBudget(v)  { _soBudget = (v === "" || v == null) ? null : Math.max(0, pacNum(v) || 0); soRender(); }
function soSetGratuit(c) { _soGratuit = !!c; soRender(); }

async function soNouveau() {
  if (soModifie() && !(await confirmer("Effacer les ordres en cours ?", { texte: "Ils ne sont pas enregistrés.", ok: "Effacer" }))) return;
  soCharger({ id: null, nom: "", lignes: [] });
}
async function soDepuisPlan() {
  const p = soPlanLignes();
  if (p.erreur) { showToastModern(p.erreur, "warn"); return; }
  if (!p.lignes.length) { showToastModern("Le plan proposé ne contient aucun ordre avec ce budget", "warn"); return; }
  if (soModifie() && !(await confirmer("Remplacer les ordres en cours par le plan proposé ?", { ok: "Remplacer" }))) return;
  soCharger({ id: null, nom: "", lignes: p.lignes });
  showToastModern("Plan proposé chargé : modifie-le, puis donne-lui un nom pour l'enregistrer", "info");
}
async function soOuvrir(id) {
  if (id === "plan") { soDepuisPlan(); return; }
  const a = SO_AUTO.find(x => x.id === id);
  if (a) {
    const lignes = a.f();
    if (!lignes || !lignes.length) { showToastModern("Aucun ordre possible avec ce budget", "warn"); return; }
    if (soModifie() && !(await confirmer("Remplacer les ordres en cours par « " + a.nom + " » ?", { ok: "Remplacer" }))) return;
    soCharger({ id: null, nom: "", lignes });
    return;
  }
  const s = soScenarios().find(x => x.id === id);
  if (!s) return;
  if (s.budget != null) _soBudget = s.budget;
  if (_soEd.id !== id && soModifie() && !(await confirmer("Remplacer les ordres en cours par « " + s.nom + " » ?", { ok: "Remplacer" }))) return;
  soCharger({ id: s.id, nom: s.nom, lignes: s.lignes.map(l => ({...l})) });
}
async function soEnregistrer() {
  const nom = (_soEd.nom || "").trim();
  if (!nom) {
    showToastModern("Donne un nom au scénario", "warn");
    const inp = document.getElementById("so-nom");
    if (inp) inp.focus();
    return;
  }
  const lignes = _soEd.lignes.filter(l => l.ticker && Number(l.val) > 0).map(l => ({
    ticker: l.ticker, mode: l.mode === "eur" ? "eur" : "parts", val: Number(l.val), prix: l.prix > 0 ? l.prix : null,
  }));
  if (!lignes.length) { showToastModern("Aucun ordre à enregistrer : saisis au moins une quantité", "warn"); return; }
  const liste = soScenarios().slice();
  const homonyme = liste.find(s => s.nom.toLowerCase() === nom.toLowerCase() && s.id !== _soEd.id);
  if (homonyme && !(await confirmer("Remplacer le scénario « " + homonyme.nom + " » ?", { texte: "Un scénario porte déjà ce nom.", ok: "Remplacer" }))) return;
  const id = homonyme ? homonyme.id : (liste.some(s => s.id === _soEd.id) ? _soEd.id : "so" + Date.now());
  const i = liste.findIndex(s => s.id === id);
  const sc = { id, nom, lignes, budget: soBudget() };
  if (i >= 0) liste[i] = sc; else liste.push(sc);
  _soEd.id = id;
  _soEd.nom = nom;
  soSaveScenarios(liste);
  showToastModern("Scénario « " + nom + " » enregistré", "ok");
  soRender();
}
async function soSupprScen(id) {
  const s = soScenarios().find(x => x.id === id);
  if (!s || !(await confirmer("Supprimer le scénario « " + s.nom + " » ?", { ok: "Supprimer" }))) return;
  soSaveScenarios(soScenarios().filter(x => x.id !== id));
  if (_soEd.id === id) _soEd.id = null;
  _soHorsComparaison.delete(id);
  soRender();
}
function soSetCompare(id, coche) {
  if (coche) _soHorsComparaison.delete(id); else _soHorsComparaison.add(id);
  soRenderScen();
}
function soToggleComparer() { _soComparer = !_soComparer; soRenderScen(); }

/* ── Affichage ── */
function soRender(force) {
  if (!document.getElementById("card-sim-ordres") || typeof S === "undefined" || !S || !S.positions) return;
  const b = document.getElementById("so-budget");
  if (b && document.activeElement !== b) b.value = soBudget();
  const nom = document.getElementById("so-nom");
  if (nom && document.activeElement !== nom) nom.value = _soEd.nom || "";
  document.getElementById("so-especes").innerHTML = _soBudget != null
    ? `<button class="btn btn-sm btn-ghost" onclick="soSetBudget('')"><i class="ph ph-arrow-counter-clockwise"></i> Revenir au budget de Prochain achat</button>`
    : _estCto() ? "le budget du mois de ce CTO"
    : "celui de Prochain achat (" + (_pacBudget != null ? "saisi à la main" : pacCfg().budgetMode === "reel" ? "réel" : "prévisionnel") + ")";
  document.getElementById("so-gratuit").checked = soGratuitDispo();
  // Sans ordre gratuit chez le courtier (Trade Republic…), la case n'a rien à dire
  document.getElementById("so-gratuit").closest("label").style.display = pacCfg().seuilGratuit > 0 ? "" : "none";
  // Les cours arrivent toutes les 3 minutes (pacRender) : pendant qu'on
  // tape dans un ordre, on recalcule sans redessiner les champs.
  const ed = document.getElementById("so-ed");
  if (force || !(ed && ed.contains(document.activeElement))) soRenderEd();
  soMaj();
  soRenderHist();
}

function soRenderEd() {
  const el = document.getElementById("so-ed");
  if (!el) return;
  const t = soTarif();
  if (!_soEd.lignes.length) {
    el.innerHTML = `<div class="so-vide">Aucun ordre pour l'instant.
      <button class="btn btn-sm btn-ghost" onclick="soAjouter()"><i class="ph ph-plus"></i> Ajouter un ordre</button>
      <button class="btn btn-sm btn-ghost" onclick="soDepuisPlan()"><i class="ph ph-magic-wand"></i> Partir du plan proposé</button></div>`;
    return;
  }
  const titres = soTitres();
  const options = tk => {
    const liste = titres.some(x => x.ticker === tk) ? titres : [{ ticker: tk, label: soLabel(tk), nom: "" }, ...titres];
    return liste.map(x => `<option value="${escHtml(x.ticker)}"${x.ticker === tk ? " selected" : ""}>`
      + escHtml(x.label + (x.nom && x.nom !== x.label ? " · " + x.nom : "")) + `</option>`).join("");
  };
  const n = _soEd.lignes.length;
  const fleche = (i, d, ico, lbl) => `<button class="m-iconbtn" title="${lbl}" aria-label="${lbl}" onclick="soDeplacer(${i}, ${d})"${(i + d < 0 || i + d >= n) ? " disabled" : ""}><i class="ph ph-${ico}"></i></button>`;
  el.innerHTML = `<div class="tw"><table class="so-table">
    <thead><tr><th style="text-align:left">N°</th><th style="text-align:left">Titre</th><th style="text-align:left">Saisie</th>
      <th>Quantité</th><th title="Vide : le dernier cours">Prix</th>
      <th>Parts</th><th>Montant</th><th>Frais</th><th></th></tr></thead>
    <tbody>${_soEd.lignes.map((l, i) => {
      const auto = soPrixAuto(l.ticker);
      const eur = l.mode === "eur";
      return `<tr>
        <td style="text-align:left">${i + 1}</td>
        <td style="text-align:left"><select aria-label="Titre de l'ordre ${i + 1}" onchange="soSetTicker(${i}, this.value)">${options(l.ticker)}</select></td>
        <td style="text-align:left"><span class="so-tog" role="group" aria-label="Saisie en parts ou en euros">`
        + `<button type="button" aria-pressed="${!eur}" onclick="soSetMode(${i}, 'parts')">parts</button>`
        + `<button type="button" aria-pressed="${eur}" onclick="soSetMode(${i}, 'eur')">€</button></span></td>
        <td><input id="so-val-${i}" type="number" min="0" step="${eur ? "0.01" : "1"}" value="${escHtml(String(l.val ?? ""))}"
          placeholder="${eur ? "montant" : "parts"}" aria-label="${eur ? "Montant en euros" : "Nombre de parts"}, ordre ${i + 1}" oninput="soSetVal(${i}, this.value)"></td>
        <td><input type="number" min="0" step="0.001" value="${l.prix > 0 ? l.prix : ""}" aria-label="Prix, ordre ${i + 1}"
          placeholder="${auto ? auto.toLocaleString("fr-FR", {minimumFractionDigits: 3, maximumFractionDigits: 3}) : "à saisir"}" oninput="soSetPrix(${i}, this.value)"></td>
        <td id="so-n-${i}"></td><td id="so-m-${i}"></td><td id="so-f-${i}"></td>
        <td class="so-acts">${fleche(i, -1, "arrow-up", "Passer cet ordre plus tôt")}${fleche(i, 1, "arrow-down", "Passer cet ordre plus tard")}`
        + `<button class="m-iconbtn danger" title="Retirer cet ordre" aria-label="Retirer cet ordre" onclick="soSuppr(${i})"><i class="ph ph-x"></i></button></td>
      </tr>`;
    }).join("")}</tbody></table></div>
    <div class="so-sous">
      <button class="btn btn-sm btn-ghost" onclick="soAjouter()"><i class="ph ph-plus"></i> Ajouter un ordre</button>
      <span class="pac-dim">Les ordres se passent dans cet ordre : le premier de ${pacEur(t.seuil)} ou moins est le gratuit du mois.
        Prix vide : le dernier cours, comme Prochain achat.</span>
    </div>`;
}

/* Recalcule sans redessiner les champs : on peut taper sans perdre le curseur. */
function soMaj() {
  const r = soEvaluer(_soEd.lignes);
  const set = (id, html) => { const e = document.getElementById(id); if (e) e.innerHTML = html; };
  r.ordres.forEach((o, i) => {
    set("so-n-" + i, !o.pl ? "—" : o.n > 0 ? o.n.toLocaleString("fr-FR") : `<span class="pac-dim">0</span>`);
    set("so-m-" + i, o.n > 0 ? pacEur(o.montant) : "—");
    set("so-f-" + i, o.n > 0 ? (o.gratuit ? `<span class="m-tag pos">gratuit</span>` : pacEur(o.frais)) : "—");
  });
  const res = document.getElementById("so-res");
  if (res) {
    const ic = { info: "info", warn: "warning", err: "warning-octagon" };
    const A = [];
    const sansPrix = [...new Set(r.ordres.filter(o => o.sansPrix).map(o => o.label))];
    if (sansPrix.length) A.push(["err", "Cours inconnu pour " + sansPrix.join(", ") + " : tape un prix."]);
    r.ordres.forEach((o, i) => {
      if (o.pl && !o.n && Number(_soEd.lignes[i].val) > 0)
        A.push(["warn", "Ordre " + (i + 1) + " : ce montant ne paie pas une part de " + o.label + " (" + pacPrix(o.pl) + ")."]);
    });
    if (r.nb && r.reste < 0) A.push(["warn", "Ces ordres dépassent le budget de " + pacEur(-r.reste) + "."]);
    if (r.nb && r.repart && r.repart.ecartMax == null)
      A.push(["info", "Les cibles de Prochain achat ne font pas 100 % : écart à la cible non calculé."]);
    const alertes = A.length ? `<div class="pac-alerts">${A.map(a => `<div class="pac-alert ${a[0]}"><i class="ph ph-${ic[a[0]]}"></i><span>${escHtml(a[1])}</span></div>`).join("")}</div>` : "";
    const pctFrais = r.investi > 0 ? (r.frais / r.investi * 100).toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " % de l'investi" : "";
    const kpis = !r.nb ? "" : `<div class="so-kpis">
      <div class="so-kpi"><span>Investi</span><b>${pacEur(r.investi)}</b></div>
      <div class="so-kpi"><span>Frais</span><b>${pacEur(r.frais)}</b><small>${pctFrais}</small></div>
      <div class="so-kpi"><span>Débité</span><b>${pacEur(r.debite)}</b><small>${r.nb} ordre${r.nb > 1 ? "s" : ""}</small></div>
      <div class="so-kpi${r.reste < 0 ? " neg" : ""}"><span>Reste</span><b>${pacEur(r.reste)}</b><small>sur ${pacEur(r.budget)}</small></div>
    </div>`;
    const rep = (!r.nb || !r.repart) ? "" : `<div class="so-rep-t">Répartition après achat <span class="pac-dim">(trait : cible)</span></div>
      <div class="so-rep">${r.repart.lignes.map(l => `<span>${escHtml(l.label)}</span>
        <div class="so-bar"><i style="width:${Math.min(100, l.apres).toFixed(2)}%"></i>${l.cible > 0 ? `<b style="left:${Math.min(100, l.cible)}%"></b>` : ""}</div>
        <span class="so-num">${pacPct(l.apres)} %${l.cible > 0 ? " · cible " + pacPct(l.cible) + " %" : " · hors cible"}</span>`).join("")}</div>`;
    res.innerHTML = alertes + kpis + rep;
  }
  soRenderScen();
}

function soRenderScen() {
  const el = document.getElementById("so-scen");
  if (!el) return;
  const plan = soPlanLignes();
  const cartes = [];
  if (plan.lignes && plan.lignes.length) cartes.push({ id: "plan", nom: "Stratégie à la lettre", sous: "le plan de Prochain achat", plan: true, r: soEvaluer(plan.lignes) });
  SO_AUTO.forEach(a => { const l = a.f(); if (l && l.length) cartes.push({ id: a.id, nom: a.nom, sous: a.sous, plan: true, r: soEvaluer(l) }); });
  // Un scénario enregistré garde le budget avec lequel il a été composé
  soScenarios().forEach(s => cartes.push({ id: s.id, nom: s.nom, sous: s.budget != null ? "budget " + pacEur(s.budget) : "", r: soEvaluer(s.lignes, s.budget) }));
  // Les meilleurs, seulement s'il y a de quoi comparer
  const pleins = cartes.filter(c => c.r.nb > 0);
  const minFrais = pleins.length > 1 ? Math.min(...pleins.map(c => c.r.frais)) : null;
  const ecarts = pleins.map(c => c.r.repart && c.r.repart.ecartMax).filter(e => e != null);
  const minEcart = ecarts.length > 1 ? Math.min(...ecarts) : null;
  const meilleurFrais = c => minFrais != null && c.r.nb > 0 && c.r.frais <= minFrais + PAC_EPS;
  const meilleurEcart = c => minEcart != null && c.r.repart && c.r.repart.ecartMax != null && c.r.repart.ecartMax <= minEcart + 0.05;
  const ecartTxt = c => (c.r.repart && c.r.repart.ecartMax != null) ? pacPct(c.r.repart.ecartMax) + " pt" + (c.r.repart.ecartMax >= 1.95 ? "s" : "") : "—";
  const choisies = cartes.filter(c => !_soHorsComparaison.has(c.id));

  const carte = c => `<div class="so-carte${c.plan ? " plan" : ""}${c.id === _soEd.id ? " edit" : ""}">
      <div class="so-carte-h"><b>${escHtml(c.nom)}</b>${c.sous ? `<span class="pac-dim">${escHtml(c.sous)}</span>` : ""}
        ${meilleurFrais(c) ? `<span class="so-badge">frais les plus bas</span>` : ""}
        ${meilleurEcart(c) ? `<span class="so-badge">plus proche de la cible</span>` : ""}</div>
      <div class="so-l"><span>Ordres</span><span>${c.r.nb}</span></div>
      <div class="so-l"><span>Frais</span><span>${pacEur(c.r.frais)}</span></div>
      <div class="so-l"><span>Débité</span><span>${pacEur(c.r.debite)}</span></div>
      <div class="so-l"><span>Reste</span><span${c.r.reste < 0 ? ` class="c-r"` : ""}>${pacEur(c.r.reste)}</span></div>
      <div class="so-l"><span>Écart max à la cible</span><span>${ecartTxt(c)}</span></div>
      <div class="so-carte-b">
        <label class="so-cmp"><input type="checkbox"${_soHorsComparaison.has(c.id) ? "" : " checked"} onchange="soSetCompare('${c.id}', this.checked)"> Comparer</label>
        <span style="flex:1"></span>
        <button class="m-iconbtn" title="Ouvrir dans l'éditeur" aria-label="Ouvrir ${escHtml(c.nom)} dans l'éditeur" onclick="soOuvrir('${c.id}')"><i class="ph ph-folder-open"></i></button>
        ${c.r.nb > 0 ? `<button class="m-iconbtn" title="Ordres passés : les saisir dans Transactions" aria-label="Passer ${escHtml(c.nom)}" onclick="soPasser('${c.id}')"><i class="ph ph-check-square-offset"></i></button>` : ""}
        ${c.plan ? "" : `<button class="m-iconbtn danger" title="Supprimer" aria-label="Supprimer ${escHtml(c.nom)}" onclick="soSupprScen('${c.id}')"><i class="ph ph-trash"></i></button>`}
      </div>
    </div>`;

  const vide = soScenarios().length ? "" : `<div class="pac-dim so-note">Aucun scénario enregistré : compose des ordres, donne-leur un nom, puis Enregistrer.
    Le brouillon s'efface à la fermeture de Pilote.</div>`;
  el.innerHTML = `<div class="so-scen-h">
      <span class="so-scen-t">Scénarios</span>
      <span class="pac-dim">recalculés aux cours du jour ; les trois premiers avec le budget ci-dessus, les tiens avec leur propre budget</span>
      <span style="flex:1"></span>
      <button class="btn btn-sm btn-ghost" onclick="soToggleComparer()" aria-pressed="${_soComparer}"><i class="ph ph-columns"></i> ${_soComparer ? "Masquer la comparaison" : "Comparer (" + choisies.length + ")"}</button>
    </div>
    ${plan.erreur ? `<div class="pac-dim so-note">Plan proposé indisponible : ${escHtml(plan.erreur)}</div>` : ""}
    <div class="so-cards">${cartes.map(carte).join("")}</div>${vide}
    ${soNuageHtml(cartes)}
    ${_soComparer ? soComparaisonHtml(choisies, meilleurFrais, meilleurEcart) : ""}`;
}

/* Coût ou précision : chaque carte placée selon ses frais (→) et son écart
   max à la cible (↑). En bas à gauche : moins cher et plus près de la cible.
   Deux cartes au même point partagent l'étiquette ; une carte qui laisse une
   bonne part du budget en espèces le dit (« Frais minimum » au-delà de 500 €).
   En SVG : suit le thème et l'accent sans redessin, et ne coûte rien à
   recalculer à chaque frappe. */
function soNuageHtml(cartes) {
  const pts = [];
  cartes.forEach(c => {
    if (!(c.r.nb > 0) || !c.r.repart || c.r.repart.ecartMax == null) return;
    const x = pacR2(c.r.frais), y = Math.round(c.r.repart.ecartMax * 10) / 10;
    const nom = c.nom + (c.r.reste > Math.max(20, c.r.budget * 0.1) ? " (" + pacEur(c.r.reste) + " non investis)" : "");
    const q = pts.find(o => o.x === x && o.y === y);
    if (q) q.noms.push(nom); else pts.push({ x, y, noms: [nom] });
  });
  if (pts.length === 1 && pts[0].noms.length > 1)
    return `<div class="pac-dim so-note">Coût ou précision : ${escHtml(pts[0].noms.join(", "))} reviennent au même,
      ${pacEur(pts[0].x)} de frais et ${pacPct(pts[0].y)} pt d'écart à la cible.</div>`;
  if (pts.length < 2) return "";
  const W = 640, H = 230, g = { l: 46, r: 34, t: 22, b: 30 };
  // Les frais des scénarios ne diffèrent souvent que de quelques centimes :
  // l'axe se resserre autour d'eux (graduations en euros), l'écart part de 0.
  const fx = pts.map(o => o.x), lo = Math.min(...fx), hi = Math.max(...fx);
  const pad = Math.max(hi - lo, 0.4) * 0.25;
  const xMin = Math.max(0, lo - pad), xMax = hi + pad;
  const yMax = Math.max(...pts.map(o => o.y)) * 1.2 || 1;
  const X = v => g.l + (v - xMin) / (xMax - xMin) * (W - g.l - g.r), Y = v => H - g.b - v / yMax * (H - g.t - g.b);
  const nf = (v, d) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
  let svg = "";
  for (let i = 0; i <= 4; i++) {
    const vx = xMin + (xMax - xMin) * i / 4, vy = yMax * i / 4;
    svg += `<line class="gr" x1="${X(vx)}" y1="${g.t}" x2="${X(vx)}" y2="${H - g.b}"/>`
         + `<text x="${X(vx)}" y="${H - g.b + 16}" text-anchor="middle">${nf(vx, 2)} €</text>`
         + `<line class="gr" x1="${g.l}" y1="${Y(vy)}" x2="${W - g.r}" y2="${Y(vy)}"/>`
         + `<text x="${g.l - 6}" y="${Y(vy) + 4}" text-anchor="end">${nf(vy, 1)}</text>`;
  }
  svg += `<line class="ax" x1="${g.l}" y1="${H - g.b}" x2="${W - g.r}" y2="${H - g.b}"/><line class="ax" x1="${g.l}" y1="${g.t}" x2="${g.l}" y2="${H - g.b}"/>`
       + `<text x="${g.l}" y="${g.t - 8}">écart max à la cible (points)</text>`
       + `<text x="${W - g.r}" y="${g.t - 8}" text-anchor="end">frais →</text>`;
  pts.forEach(o => {
    const cx = X(o.x), cy = Y(o.y), droite = cx > W * 0.62;
    svg += `<circle cx="${cx}" cy="${cy}" r="5.5"><title>${escHtml(o.noms.join(", "))} : ${pacEur(o.x)} de frais, ${nf(o.y, 1)} pt d'écart</title></circle>`;
    // Plusieurs noms au même point : empilés vers le haut dans la moitié basse
    const haut = cy > H / 2, nb = o.noms.length;
    o.noms.forEach((n, k) => {
      const dy = haut ? (k - nb + 1) * 14 : k * 14;
      svg += `<text class="nom" x="${droite ? cx - 10 : cx + 10}" y="${cy + 4 + dy}" text-anchor="${droite ? "end" : "start"}">${escHtml(n)}</text>`;
    });
  });
  return `<div class="so-nuage-w"><div class="so-rep-t">Coût ou précision <span class="pac-dim">en bas à gauche : moins de frais et plus près de la cible</span></div>
    <svg class="so-nuage" viewBox="0 0 ${W} ${H}" role="img" aria-label="Frais et écart à la cible de chaque scénario">${svg}</svg></div>`;
}

/* ── Passer un scénario : les ordres exécutés deviennent des achats ──
   La fenêtre reprend les ordres de la carte ; on y corrige parts, cours et
   frais d'après les avis d'opéré. Chaque ligne cochée devient une transaction
   « Achat » (et la position si on ne la détient pas encore), comme « Saisir »
   dans Prochain achat. Le passage s'inscrit dans l'historique. Un seul
   pushUndo : Retour défait les achats et l'historique ensemble. */
let _soPasser = null;   // {nom, budget, ordres, fraisLettre}

function soCarteSource(id) {
  if (id === "plan") {
    const p = soPlanLignes();
    return p.lignes && p.lignes.length ? { nom: "Stratégie à la lettre", lignes: p.lignes, budget: null } : null;
  }
  const a = SO_AUTO.find(x => x.id === id);
  if (a) { const l = a.f(); return l && l.length ? { nom: a.nom, lignes: l, budget: null } : null; }
  const sc = soScenarios().find(x => x.id === id);
  return sc ? { nom: sc.nom, lignes: sc.lignes, budget: sc.budget } : null;
}

function soPasser(id) {
  const src = soCarteSource(id);
  if (!src) return;
  const budget = src.budget != null ? src.budget : soBudget();
  const r = soEvaluer(src.lignes, budget);
  const ordres = r.ordres.filter(o => o.n > 0 && o.pl > 0);
  if (!ordres.length) { showToastModern("Aucun ordre à passer dans ce scénario", "warn"); return; }
  const lettre = pacPlanCourant({ budget, gratuitUtilise: !soGratuitDispo() });
  _soPasser = { nom: src.nom, budget, ordres, fraisLettre: lettre && lettre.plan ? pacR2(lettre.plan.frais) : null };

  let ov = document.getElementById("ov-so-passer");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "ov-so-passer";
    ov.className = "ov";
    ov.onclick = e => { if (e.target === ov) closeOv("ov-so-passer"); };
    document.body.appendChild(ov);
  }
  const especes = pacR2(computeCash());
  const total = ordres.reduce((x, o) => x + o.montant + o.frais, 0);
  ov.innerHTML = `<div class="modal" style="max-width:720px">
    <h2>Passer « ${escHtml(src.nom)} »</h2>
    <div class="m-note">Une fois les ordres exécutés : corrige les parts, le cours et les frais d'après les avis d'opéré.
      Chaque ligne cochée devient un achat dans Transactions.</div>
    ${total > especes + 0.005 ? `<div class="pac-alerts"><div class="pac-alert warn"><i class="ph ph-warning"></i><span>Les espèces du PEA (${pacEur(especes)}) ne couvrent pas ces achats.
      Si le versement est arrivé, confirme-le d'abord dans Dépôts (bouton Arrivé).</span></div></div>` : ""}
    <div class="sop-opts">
      <label class="pac-check">Date d'exécution <input id="sop-date" type="date" value="${todayISO()}"></label>
      <label class="pac-check"><input type="checkbox" id="sop-pret"> Payé avec le prêt</label>
      <span class="pr-part">dont <input id="sop-pret-mt" type="number" step="0.01" min="0" placeholder="tout" aria-label="Montant pris sur le prêt"> € pris sur le prêt
        <small>vide : tout · sinon réparti entre les ordres au prorata</small></span>
    </div>
    <div class="tw"><table class="so-table sop-table">
      <thead><tr><th></th><th style="text-align:left">Titre</th><th>Parts</th><th>Cours exécuté</th><th>Frais</th><th>Montant</th></tr></thead>
      <tbody>${ordres.map((o, i) => `<tr>
        <td><input type="checkbox" id="sop-on-${i}" checked onchange="soPasserTotal()" aria-label="Enregistrer l'ordre ${i + 1}"></td>
        <td style="text-align:left;font-weight:600">${escHtml(o.label)}${o.gratuit ? ` <span class="m-tag pos">gratuit</span>` : ""}</td>
        <td><input id="sop-n-${i}" type="number" min="1" step="1" value="${o.n}" oninput="soPasserTotal()" aria-label="Parts, ordre ${i + 1}"></td>
        <td><input id="sop-c-${i}" type="number" min="0" step="0.001" value="${pacR3(o.pl)}" oninput="soPasserTotal()" aria-label="Cours exécuté, ordre ${i + 1}"></td>
        <td><input id="sop-f-${i}" type="number" min="0" step="0.01" value="${o.gratuit ? 0 : pacR2(o.frais)}" oninput="soPasserTotal()" aria-label="Frais, ordre ${i + 1}"></td>
        <td id="sop-m-${i}" style="font-family:var(--mono)"></td>
      </tr>`).join("")}</tbody></table></div>
    <div class="pac-tot" id="sop-tot"></div>
    <div class="mact">
      <button class="btn btn-ghost" onclick="closeOv('ov-so-passer')">Annuler</button>
      <button class="btn btn-primary" onclick="soPasserValider()"><i class="ph ph-check"></i> Enregistrer les achats</button>
    </div>
  </div>`;
  soPasserTotal();
  ov.classList.add("open");
}

function soPasserLignes() {
  return _soPasser.ordres.map((o, i) => ({
    o, on: document.getElementById("sop-on-" + i).checked,
    n: pacNum(document.getElementById("sop-n-" + i).value),
    c: pacNum(document.getElementById("sop-c-" + i).value),
    f: pacNum(document.getElementById("sop-f-" + i).value),
  }));
}
function soPasserTotal() {
  if (!_soPasser) return;
  let inv = 0, fr = 0;
  soPasserLignes().forEach((l, i) => {
    const m = brutOrdre({ qty: l.n, cours: l.c });   // au centime, comme le relevé
    document.getElementById("sop-m-" + i).textContent = l.on && m > 0 ? pacEur(m) : "—";
    if (l.on) { inv += m; fr += l.f || 0; }
  });
  document.getElementById("sop-tot").innerHTML = `<span>Investi<b>${pacEur(inv)}</b></span>`
    + `<span>Frais<b>${pacEur(fr)}</b></span><span>Débité<b>${pacEur(inv + fr)}</b></span>`;
}

function soPasserValider() {
  if (!_soPasser) return;
  const date = document.getElementById("sop-date").value;
  if (!date) { showToastModern("Date d'exécution requise", "warn"); return; }
  const L = soPasserLignes().filter(l => l.on);
  if (!L.length) { showToastModern("Coche au moins un ordre", "warn"); return; }
  const bad = L.find(l => !(l.n > 0) || Math.floor(l.n) !== l.n || !(l.c > 0) || l.f == null || l.f < 0);
  if (bad) { showToastModern(bad.o.label + " : parts entières, cours et frais (0 si gratuit) requis", "warn"); return; }
  // Écart à la cible après ces achats, mesuré avant de les écrire
  const rep = soRepartition(L.map(l => ({ key: l.o.key, n: l.n })), pacCfg());
  const pret = document.getElementById("sop-pret").checked;
  // Prêt en partie : le montant saisi se répartit entre les ordres au prorata,
  // le dernier prend le reste pour que la somme tombe juste au centime
  const totaux = L.map(l => prTotalOrdre({ type: "Achat", qty: l.n, cours: l.c, frais: pacR2(l.f) }));
  const somme = totaux.reduce((x, y) => x + y, 0);
  const pretMt = pret ? prLireMontantPret("sop-pret-mt", somme) : undefined;
  if (pretMt === null) return;
  let reste = pretMt;
  const parts = pretMt === undefined ? null : totaux.map((t, i) => {
    const p = i === totaux.length - 1 ? pacR2(reste) : pacR2(pretMt * t / somme);
    reste -= p;
    return p;
  });
  pushUndo();
  const txIds = [];
  L.forEach((l, i) => {
    if (!S.positions.some(x => x.ticker === l.o.key)) {
      const w = (S.wishlist || []).find(x => x.ticker === l.o.key);
      S.positions.push({ id: NID.pos++, ticker: l.o.key, name: w ? w.name : l.o.label,
        type: w && w.wtype === "action" ? "action" : "etf", sector: (w && w.sector) || "etf",
        cours: null, dividende: 0, exdiv: null });
    }
    const tx = { id: NID.tx++, date, asset: l.o.key, type: "Achat", cours: l.c, qty: l.n, frais: pacR2(l.f) };
    if (pret && (!parts || parts[i] > 0.005)) {
      tx.pret = true;
      if (parts && parts[i] < totaux[i] - 0.005) tx.pretMontant = parts[i];
    }
    S.transactions.push(tx);
    txIds.push(tx.id);
  });
  const investi = L.reduce((x, l) => x + l.n * l.c, 0), frais = L.reduce((x, l) => x + l.f, 0);
  const pr = _cptPrefs();
  const so = pr.simOrdres || {};
  pr.simOrdres = { ...so, historique: [...(so.historique || []), {
    id: "h" + Date.now(), date, nom: _soPasser.nom, budget: _soPasser.budget,
    ordres: L.map(l => ({ ticker: l.o.key, label: l.o.label, n: l.n, cours: l.c, frais: pacR2(l.f) })),
    investi: pacR2(investi), frais: pacR2(frais), fraisLettre: _soPasser.fraisLettre,
    ecartMax: rep && rep.ecartMax != null ? Math.round(rep.ecartMax * 10) / 10 : null, txIds,
  }] };
  persist();
  closeOv("ov-so-passer");
  _soPasser = null;
  renderPositions(); renderTx();
  if (typeof applyCoursData === "function") applyCoursData();
  if (typeof fetchSparklines === "function") fetchSparklines();
  pacRender();
  showToastModern(L.length + " achat" + (L.length > 1 ? "s" : "") + " enregistré" + (L.length > 1 ? "s" : "") + " dans Transactions", "ok");
}

/* ── Historique des scénarios passés ──
   Ce que chaque passage a coûté (frais, et l'écart à « Stratégie à la lettre »
   au même budget, calculé le jour même) et ce que ses parts valent aujourd'hui. */
function soHistorique() {
  const c = _cptPrefs().simOrdres;
  return (c && Array.isArray(c.historique)) ? c.historique : [];
}
async function soSupprHist(id) {
  if (!(await confirmer("Retirer ce passage de l'historique ?", { texte: "Les achats restent dans Transactions.", ok: "Retirer" }))) return;
  pushUndo();
  const pr = _cptPrefs();
  const so = pr.simOrdres || {};
  pr.simOrdres = { ...so, historique: soHistorique().filter(h => h.id !== id) };
  persist();
  soRenderHist();
}
function soRenderHist() {
  const el = document.getElementById("so-hist");
  if (!el) return;
  const H = soHistorique().slice().sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  if (!H.length) {
    el.innerHTML = `<div class="so-scen-h"><span class="so-scen-t">Historique</span></div>
      <div class="pac-dim">Rien pour l'instant : une fois les ordres d'un scénario exécutés, son bouton
      <i class="ph ph-check-square-offset"></i> les saisit dans Transactions et les inscrit ici.</div>`;
    return;
  }
  const signe = (v, f) => v == null ? "—" : `<span class="${v > 0.004 ? "c-g" : v < -0.004 ? "c-r" : ""}">${v > 0.004 ? "+" : v < -0.004 ? "−" : ""}${f(Math.abs(v))}</span>`;
  let tFrais = 0, tEco = 0, tPv = 0, pvOk = true;
  const rows = H.map(h => {
    const vals = h.ordres.map(o => { const c = soCours(o.ticker); return c ? o.n * c : null; });
    const valeur = vals.some(v => v == null) ? null : vals.reduce((x, v) => x + v, 0);
    const pv = valeur == null ? null : valeur - h.investi - h.frais;
    const eco = h.fraisLettre != null ? h.fraisLettre - h.frais : null;
    tFrais += h.frais; if (eco != null) tEco += eco;
    if (pv == null) pvOk = false; else tPv += pv;
    const pct = pv == null ? "" : `<small>${pacPct(pv / (h.investi + h.frais) * 100, true)} %</small>`;
    return `<tr>
      <td style="text-align:left">${depDateFr(h.date)}</td>
      <td style="text-align:left;font-weight:600" class="so-hist-l">${escHtml(h.nom)}</td>
      <td style="text-align:left" class="so-hist-l">${h.ordres.map(o => escHtml(o.label) + " × " + o.n).join(", ")}</td>
      <td>${pacEur(h.investi)}</td><td>${pacEur(h.frais)}</td>
      <td title="Frais de « Stratégie à la lettre » au même budget, moins les frais payés">${signe(eco, pacEur)}</td>
      <td>${h.ecartMax != null ? pacPct(h.ecartMax) + " pt" : "—"}</td>
      <td>${valeur == null ? "—" : pacEur(valeur)}</td>
      <td>${signe(pv, pacEur)}${pct}</td>
      <td><button class="m-iconbtn danger" title="Retirer de l'historique" aria-label="Retirer ce passage de l'historique" onclick="soSupprHist('${h.id}')"><i class="ph ph-x"></i></button></td>
    </tr>`;
  }).join("");
  el.innerHTML = `<div class="so-scen-h"><span class="so-scen-t">Historique</span>
      <span class="pac-dim">scénarios passés ; la valeur suit les cours du jour</span></div>
    <div class="tw so-hist"><table>
      <thead><tr><th style="text-align:left">Date</th><th style="text-align:left">Scénario</th><th style="text-align:left">Ordres</th>
        <th>Investi</th><th>Frais</th><th title="Frais économisés par rapport à « Stratégie à la lettre » au même budget">Économie</th>
        <th title="Écart max à la cible juste après ces achats">Écart</th><th title="Valeur des parts achetées, au cours du jour">Valeur</th><th>Plus-value</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
      ${H.length > 1 ? `<tfoot><tr><td style="text-align:left" colspan="4">Total, ${H.length} passages</td><td>${pacEur(tFrais)}</td>
        <td>${signe(tEco, pacEur)}</td><td></td><td></td><td>${pvOk ? signe(tPv, pacEur) : "—"}</td><td></td></tr></tfoot>` : ""}
    </table></div>`;
}

function soComparaisonHtml(cols, meilleurFrais, meilleurEcart) {
  if (cols.length < 2) return `<div class="pac-dim so-note">Coche au moins deux cartes pour les comparer.</div>`;
  const cellule = (c, html, best) => `<td${best ? ` class="so-best"` : ""}>${html}</td>`;
  const ligne = (lbl, f, best) => `<tr><th style="text-align:left">${lbl}</th>${cols.map(c => cellule(c, f(c), best && best(c))).join("")}</tr>`;
  const ordres = c => `<div class="so-ord">${c.r.ordres.filter(o => o.n > 0).map((o, i) =>
    `${i + 1}. ${escHtml(o.label)} × ${o.n}${o.gratuit ? ` <span class="m-tag pos">gratuit</span>` : ""}`).join("<br>") || "—"}</div>`;
  const cibles = [];
  cols.forEach(c => (c.r.repart ? c.r.repart.lignes : []).forEach(l => { if (!cibles.some(x => x.key === l.key)) cibles.push(l); }));
  const poids = (c, key) => { const l = c.r.repart && c.r.repart.lignes.find(x => x.key === key); return l ? pacPct(l.apres) + " %" : "—"; };
  return `<div class="tw so-cmp-t"><table>
    <thead><tr><th></th>${cols.map(c => `<th>${escHtml(c.nom)}</th>`).join("")}</tr></thead>
    <tbody>
      ${ligne("Ordres, dans l'ordre", ordres)}
      ${ligne("Investi", c => pacEur(c.r.investi))}
      ${ligne("Frais", c => pacEur(c.r.frais), meilleurFrais)}
      ${ligne("Frais / investi", c => c.r.investi > 0 ? (c.r.frais / c.r.investi * 100).toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " %" : "—")}
      ${ligne("Débité", c => pacEur(c.r.debite))}
      ${ligne("Reste", c => pacEur(c.r.reste))}
      ${cibles.map(l => ligne("Poids " + escHtml(l.label) + (l.cible > 0 ? " (cible " + pacPct(l.cible) + " %)" : ""), c => poids(c, l.key))).join("")}
      ${ligne("Écart max à la cible", c => (c.r.repart && c.r.repart.ecartMax != null) ? pacPct(c.r.repart.ecartMax) + " pt" + (c.r.repart.ecartMax >= 1.95 ? "s" : "") : "—", meilleurEcart)}
    </tbody></table></div>`;
}

// Wire up live PRU preview after DOM ready
document.addEventListener("DOMContentLoaded", ()=>{
  ["f-prix","f-qty","f-frais"].forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.addEventListener("input",updatePosRecap);
  });
  // Fermer la modale active avec Escape
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    // La fenêtre du dessus (deux peuvent être ouvertes), pas la première du DOM (A11Y-15)
    const open = _ovDuDessus() || document.querySelector(".ov.open");
    if (open && !open.id) { open.classList.remove("open"); return; }
    if (open) {
      const id = open.id;
      closeOv(id);
      // reset bouton save div si en mode édition
      if (id === "ov-div") {
        const btn = document.querySelector("#ov-div .btn-primary");
        if (btn) { btn.textContent = "Enregistrer"; btn.onclick = saveDiv; }
      }
    }
  });
});

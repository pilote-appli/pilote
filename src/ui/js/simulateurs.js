/* Section Simulateurs : « Mon projet », simulations enregistrées, tuiles (docs/modules/simulateurs.md). */
"use strict";

/* ═══ Réglages : S.uiPrefs.simulators (format 2, 4.4.94) ═══
   { v: 2,
     projet:   { comptes: ["pea", "c2", "autre"], autre, separes, versement, taux,
                 lignes: { pea: {versement, taux} }, duree, objectif },
     comparer: { actifs: [{ s, n, coul } | { c: "pea", coul }], capital, versement, periode },
     enregistrees: [{ id, type: "projet" | "comparer", nom, etat }] }
   Un compte n'est jamais recopié en euros : il est relu à sa valeur du jour. */
function smProjetDefaut() {
  return { comptes: null, autre: 0, separes: false, versement: 200, taux: 7, lignes: {}, duree: 20, objectif: 100000 };
}
function smComparerDefaut() {
  return { actifs: [{ s: "CW8.PA", n: "Amundi MSCI World Swap UCITS ETF EUR Acc", coul: 0 },
                    { s: "ESE.PA", n: "BNP Paribas Easy S&P 500 UCITS ETF EUR", coul: 1 },
                    { s: "CAC.PA", n: "Amundi CAC 40 UCITS ETF Dist", coul: 2 }],
           capital: 10000, versement: 0, periode: "5y" };
}

/** Les réglages, créés ou convertis depuis l'ancien format (un champ = une clé). */
function smPrefs() {
  S.uiPrefs = S.uiPrefs || {};
  const p = S.uiPrefs.simulators;
  if (p && p.v === 2) return p;
  const projet = smProjetDefaut(), comparer = smComparerDefaut(), a = p || {};
  const num = (k, d) => (a[k] != null && a[k] !== "" && isFinite(+a[k])) ? +a[k] : d;
  projet.versement = num("sim-dca-amt", projet.versement);
  projet.taux      = num("sim-dca-rate", projet.taux);
  projet.duree     = Math.min(60, Math.max(1, Math.round(num("sim-dca-years", projet.duree))));
  projet.objectif  = num("sim-goal-amt", projet.objectif);
  projet.autre     = Math.max(0, num("sim-dca-start", 0));
  if (projet.autre > 0) projet.comptes = ["autre"];
  comparer.capital = num("sim-cmp-start", comparer.capital);
  const anciens = [1, 2, 3, 4, 5].map(i => String(a["sim-cmp-" + i] || "").trim()).filter(Boolean);
  if (anciens.length) comparer.actifs = anciens.map((t, i) => {
    const s = versYahoo(t.toUpperCase());
    const connu = smComparerDefaut().actifs.find(x => x.s === s);
    return { s, n: connu ? connu.n : s, coul: i };
  });
  if (["1mo", "6mo", "ytd", "3y", "5y", "15y"].includes(a._cmpRange)) comparer.periode = a._cmpRange;
  return (S.uiPrefs.simulators = { v: 2, projet, comparer, enregistrees: [] });
}

let _smMinuteur = null;
function smSauver() {
  clearTimeout(_smMinuteur);
  _smMinuteur = setTimeout(_smEcrire, 500);
}
function _smEcrire() {
  if (!_smMinuteur) return;
  clearTimeout(_smMinuteur);
  _smMinuteur = null;
  return _enregistrerUiPrefs();
}
_vidangeurs.push(async () => { await _smEcrire(); });     // fermer juste après une saisie ne la perd pas

/** Au démarrage, une fois : les Simulateurs sortent de Patrimoine. Qui avait
    masqué l'onglet garde la section masquée (elle lui est proposée comme un
    nouveau module) ; qui le voyait l'a déjà. */
function smSectionAPart() {
  if (!S.uiPrefs || S.uiPrefs.simuAPart) return;
  S.uiPrefs.simuAPart = true;
  if ((S.uiPrefs.hiddenSidebar || []).includes("sim")) _afficherModule("sec-simu", false);
  else if (Array.isArray(S.uiPrefs.modulesConnus) && !S.uiPrefs.modulesConnus.includes("sec-simu"))
    S.uiPrefs.modulesConnus.push("sec-simu");
  _enregistrerUiPrefs();
}

/* ═══ Les comptes de Pilote ═══ */
/** PEA, CTO et Crypto des modules affichés. valeur : null tant qu'un cours
    manque. Mêmes chiffres que leurs vues d'ensemble (_peaPv, ctoResume). */
function smComptes() {
  const vis = _modulesVisibles(), l = [];
  if (vis.has("sec-pea") && ((S.positions || []).length || (S.depots || []).length))
    l.push({ id: "pea", nom: "PEA", valeur: window._peaPv ? window._peaPv.total : null });
  const cto = c => { const r = ctoResume(c.id); if (r && r.n) l.push({ id: c.id, nom: c.crypto ? "Crypto" : ctoNomSection(c), valeur: r.valeur }); };
  if (vis.has("sec-cto")) ctoComptesTitres().forEach(cto);
  if (vis.has("sec-crypto") && cryptoCompte()) cto(cryptoCompte());
  return l;
}
/** Les fichiers des comptes sont-ils lus ? (sinon la tuile attend) */
function smComptesLus() {
  const vis = _modulesVisibles();
  return !!window._peaPv && (_ctoBootstrapped || !(vis.has("sec-cto") || vis.has("sec-crypto")));
}

/* ═══ Calcul de « Mon projet » ═══ */
/** Capital au bout de 0, 1, 2… mois. Taux mensuel équivalent : 7 % par an
    donnent bien 7 % sur douze mois (taux / 12 donnait 7,23 %, FIN-13). */
function smProjeter(depart, versement, taux, mois) {
  const r = Math.pow(1 + Math.max(-99, taux) / 100, 1 / 12) - 1;
  const v = [depart];
  for (let i = 1; i <= mois; i++) v.push(v[i - 1] * (1 + r) + versement);
  return v;
}
const SM_PLAFOND = 1200;    // 100 ans

/** Tout le résultat d'un projet : une part par compte (Séparés) ou une seule. */
function smResultat(p) {
  const dispo = smComptes().concat({ id: "autre", nom: "Autre montant", valeur: +p.autre || 0 });
  let choix = dispo.filter(c => (p.comptes || []).includes(c.id));
  if (!p.comptes) choix = dispo.slice(0, 1);             // jamais choisi : le premier compte
  const attente = choix.filter(c => c.valeur == null);
  const depart = choix.reduce((s, c) => s + (c.valeur || 0), 0);
  const separes = !!p.separes && choix.length > 1;
  const parts = separes
    ? choix.map(c => { const l = smLigne(p, c.id); return { id: c.id, nom: c.nom, depart: c.valeur || 0, versement: l.versement, taux: l.taux }; })
    : [{ id: "tout", nom: "Capital", depart, versement: +p.versement || 0, taux: +p.taux || 0 }];
  const mois = Math.min(60, Math.max(1, Math.round(+p.duree || 1))) * 12;
  const longues = parts.map(x => smProjeter(x.depart, x.versement, x.taux, SM_PLAFOND));
  const somme = i => longues.reduce((s, v) => s + v[i], 0);
  const total = Array.from({ length: mois + 1 }, (_, i) => somme(i));
  const parMois = parts.reduce((s, x) => s + x.versement, 0);
  const objectif = +p.objectif > 0 ? +p.objectif : null;
  let atteint = null;
  if (objectif) for (let i = 0; i <= SM_PLAFOND; i++) if (somme(i) >= objectif) { atteint = i; break; }
  // Ce qu'il faudrait verser pour y être à la fin de la durée (un seul taux)
  let ilFaut = null;
  if (objectif && !separes && (atteint == null || atteint > mois)) {
    const r = Math.pow(1 + Math.max(-99, parts[0].taux) / 100, 1 / 12) - 1, f = Math.pow(1 + r, mois);
    ilFaut = Math.ceil(Math.abs(r) < 1e-9 ? (objectif - depart) / mois : (objectif - depart * f) * r / (f - 1));
  }
  return { choix, attente, depart, separes, parts, mois, total, parMois, objectif, atteint, ilFaut,
           series: longues.map(v => v.slice(0, mois + 1)), final: total[mois], verse: depart + parMois * mois };
}
/** Versement et rendement propres à un compte (Séparés) ; au départ, le
    versement commun va au premier compte et rien aux autres. */
function smLigne(p, id) {
  const l = (p.lignes || {})[id] || {};
  return { versement: l.versement != null ? +l.versement || 0 : (id === (p.comptes || [])[0] ? +p.versement || 0 : 0),
           taux: l.taux != null ? +l.taux || 0 : +p.taux || 0 };
}
function smDate(mois) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + mois, 1);
}
function smDuree(mois) {
  const a = Math.floor(mois / 12), m = mois % 12;
  return [a ? a + (a > 1 ? " ans" : " an") : "", m ? m + " mois" : ""].filter(Boolean).join(" et ") || "ce mois-ci";
}
const smEur = n => (isFinite(n) ? Math.round(n).toLocaleString("fr-FR") : "—") + " €";
const smMoisAn = (d, court) => d.toLocaleDateString("fr-FR", { month: court ? "short" : "long", year: "numeric" });

/* ═══ Onglet « Mon projet » ═══ */
let _smChart = null;
function _smActif() {
  const el = document.getElementById("pane-sim");
  return !!el && el.classList.contains("active");
}
function smOuvrir() {
  smRemplir();
  if (!smComptesLus()) setTimeout(() => { if (_smActif()) smDessiner(); }, 1500);
}
/** Les cours viennent de changer (renderMetrics) : les valeurs de départ suivent. */
function smSuivreCours() {
  if (_smActif() && !document.querySelector("#sim-lignes input:focus")) smDessiner();
}

/** Remplit les champs, puis dessine. */
function smRemplir() {
  const p = smPrefs().projet;
  [["sim-autre", "autre"], ["sim-versement", "versement"], ["sim-taux", "taux"], ["sim-duree", "duree"], ["sim-objectif", "objectif"]]
    .forEach(([id, k]) => {
      const el = document.getElementById(id);
      el.value = p[k] || (k === "objectif" ? "" : p[k]);
      el.oninput = () => { p[k] = el.value === "" ? 0 : +el.value || 0; smCalculer(); smSauver(); };
    });
  document.querySelectorAll("#sim-mode button").forEach(b => {
    b.onclick = () => { p.separes = b.dataset.mode === "1"; smDessiner(); smSauver(); };
  });
  smDessiner();
}

/** Puces des comptes, lignes de « Séparés », puis le calcul. */
function smDessiner() {
  const p = smPrefs().projet, r = smResultat(p);
  const ids = r.choix.map(c => c.id);
  const puce = c => `<button type="button" class="sim-puce" data-id="${escHtml(c.id)}" aria-pressed="${ids.includes(c.id)}">
      <i class="ph ph-${ids.includes(c.id) ? "check" : "plus"}"></i>${escHtml(c.nom)}${c.id === "autre" ? "" :
        ` <b>${c.valeur == null ? "cours en attente" : smEur(c.valeur)}</b>`}</button>`;
  const box = document.getElementById("sim-comptes");
  box.innerHTML = smComptes().concat({ id: "autre", nom: "Autre montant" }).map(puce).join("");
  box.querySelectorAll("button").forEach(b => {
    b.onclick = () => {
      const id = b.dataset.id, suite = ids.includes(id) ? ids.filter(x => x !== id) : ids.concat(id);
      p.comptes = suite;
      smDessiner(); smSauver();
      const moi = [...box.querySelectorAll("button")].find(x => x.dataset.id === id);
      if (moi) moi.focus();
    };
  });
  document.getElementById("sim-mode").hidden = ids.length < 2;
  document.querySelectorAll("#sim-mode button").forEach(b =>
    b.setAttribute("aria-pressed", String((b.dataset.mode === "1") === r.separes)));
  document.getElementById("sim-fg-autre").hidden = !ids.includes("autre");
  document.getElementById("sim-fg-versement").hidden = r.separes;
  document.getElementById("sim-fg-taux").hidden = r.separes;

  const lignes = document.getElementById("sim-lignes");
  lignes.innerHTML = !r.separes ? "" : `<table class="sim-table sim-table-saisie"><thead><tr>
      <th>Compte</th><th>Aujourd'hui</th><th>Versement par mois (€)</th><th>Rendement par an (%)</th><th>À la fin</th></tr></thead><tbody>
      ${r.parts.map((x, i) => `<tr data-id="${escHtml(x.id)}"><td><i class="sim-pt" style="background:${CMP_COULEURS[i % 6]}"></i>${escHtml(x.nom)}</td>
        <td>${smEur(x.depart)}</td>
        <td><input type="number" step="10" data-k="versement" value="${x.versement}" aria-label="Versement par mois, ${escHtml(x.nom)}"></td>
        <td><input type="number" step="0.5" data-k="taux" value="${x.taux}" aria-label="Rendement par an, ${escHtml(x.nom)}"></td>
        <td data-fin></td></tr>`).join("")}</tbody></table>`;
  lignes.querySelectorAll("input").forEach(inp => {
    inp.oninput = () => {
      const id = inp.closest("tr").dataset.id;
      p.lignes = p.lignes || {};
      p.lignes[id] = Object.assign(smLigne(p, id), { [inp.dataset.k]: +inp.value || 0 });
      smCalculer(); smSauver();
    };
  });
  smCalculer();
  smBarre("projet");
}

function smCalculer() {
  const r = smResultat(smPrefs().projet);
  document.querySelectorAll("#sim-lignes tbody tr").forEach((tr, i) => {
    tr.querySelector("[data-fin]").textContent = smEur(r.series[i][r.mois]);
  });
  const ans = r.mois / 12, gain = r.final - r.verse;
  const kpi = (l, v, s, c = "") => `<div class="mkpi ${c}"><div class="mkpi-lbl">${l}</div><div class="mkpi-val">${v}</div><div class="mkpi-sub">${s}</div></div>`;
  let obj;
  if (!r.objectif) obj = kpi("Objectif", "—", "fixe un montant à atteindre");
  else if (r.atteint === 0) obj = kpi("Objectif de " + smEur(r.objectif), "Atteint", "tu y es déjà", "pos");
  else if (r.atteint == null) obj = kpi("Objectif de " + smEur(r.objectif), "Hors d'atteinte", "même en 100 ans à ce rythme");
  else obj = kpi("Objectif de " + smEur(r.objectif), smMoisAn(smDate(r.atteint), true),
                 "dans " + smDuree(r.atteint) + (r.atteint > r.mois ? ", après la durée choisie" : ""));
  document.getElementById("sim-kpis").innerHTML =
    kpi("Dans " + ans + (ans > 1 ? " ans" : " an"), smEur(r.final), "en " + smMoisAn(smDate(r.mois)), "accent")
    + kpi("Versé en tout", smEur(r.verse), "dont " + smEur(r.depart) + " au départ")
    + kpi("Gain", (gain > 0 ? "+" : "") + smEur(gain), "intérêts composés", gain > 0 ? "pos" : gain < 0 ? "neg" : "")
    + obj;
  const notes = [];
  if (r.attente.length) notes.push(`Cours en attente pour ${r.attente.map(c => c.nom).join(" et ")} : compté à 0 € pour l'instant.`);
  if (!r.choix.length) notes.push("Aucun compte choisi : tu pars de 0 €.");
  if (r.ilFaut > 0) notes.push(`Pour atteindre ${smEur(r.objectif)} en ${ans} ${ans > 1 ? "ans" : "an"}, il faudrait verser ${smEur(r.ilFaut)} par mois.`);
  notes.push("Estimation à rendement constant, sans inflation, frais ni impôts : les marchés montent et baissent.");
  document.getElementById("sim-note").textContent = notes.join(" ");
  _smTracer(r);
}

function _smTracer(r) {
  const col = carnetChartColors(), ds = [];
  const verses = r.total.map((_, i) => r.depart + r.parMois * i);
  const ligne = o => Object.assign({ backgroundColor: "transparent", fill: false, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2, tension: 0 }, o);
  ds.push(ligne({ label: r.separes ? "Total" : "Capital", data: r.total, borderColor: col.accent, backgroundColor: carnetAreaFill(col.accent), fill: "start" }));
  if (r.separes) r.parts.forEach((x, i) => ds.push(ligne({ label: x.nom, data: r.series[i], borderColor: CMP_COULEURS[i % 6] })));
  ds.push(ligne({ label: "Versé", data: verses, borderColor: col.txt2, borderDash: [4, 4], borderWidth: 1.3 }));
  if (r.objectif) ds.push(ligne({ label: "Objectif", data: r.total.map(() => r.objectif), borderColor: col.txt, borderDash: [8, 5], borderWidth: 1.3,
    pointRadius: c => c.dataIndex === r.atteint ? 5 : 0, pointBackgroundColor: col.txt, pointHoverRadius: 0 }));
  const annees = r.mois > 36;
  if (_smChart) _smChart.destroy();
  _smChart = new Chart(document.getElementById("sim-chart"), {
    type: "line",
    data: { labels: r.total.map((_, i) => i), datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: true, align: "end", labels: { font: { size: 11 }, padding: 16 } },
        tooltip: { callbacks: {
          title: it => it.length ? smMoisAn(smDate(it[0].dataIndex)) : "",
          label: c => ` ${c.dataset.label} : ${smEur(c.raw)}`,
        } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 11, font: { size: 10.5 },
             callback: (v, i) => annees ? String(smDate(i).getFullYear()) : smMoisAn(smDate(i), true) },
             afterBuildTicks: a => { if (annees) a.ticks = a.ticks.filter(t => t.value % 12 === 0); } },
        y: { beginAtZero: true, ticks: { maxTicksLimit: 6, font: { size: 10.5 }, callback: v => smEur(v) } },
      },
    },
  });
}

/** Thème ou accent changé : un canvas garde ses anciennes couleurs. */
function smRedessiner() {
  if (_smChart && _smActif()) smCalculer();
  if (typeof cmpRedessiner === "function") cmpRedessiner();
}

/* ═══ Simulations enregistrées (les deux onglets) ═══ */
let _smOuverte = { projet: null, comparer: null };     // id de la simulation reprise
function _smRendre(type) { if (type === "projet") smRemplir(); else cmpRemplir(); }

function smBarre(type) {
  const box = document.getElementById("sim-enr-" + type), p = smPrefs();
  const l = p.enregistrees.filter(x => x.type === type);
  box.innerHTML = `<div class="sim-puces">${l.map(x => `<span class="sim-puce sim-puce-enr${_smOuverte[type] === x.id ? " on" : ""}">
        <button type="button" data-ouvrir="${escHtml(x.id)}" title="Reprendre cette simulation"><i class="ph ph-bookmark-simple"></i>${escHtml(x.nom)}</button>
        <button type="button" data-suppr="${escHtml(x.id)}" aria-label="Supprimer ${escHtml(x.nom)}"><i class="ph ph-x"></i></button></span>`).join("")}</div>
    <div class="sim-barre-act">
      <button type="button" class="btn btn-ghost btn-sm" data-zero><i class="ph ph-arrow-counter-clockwise"></i> Remettre à zéro</button>
      <button type="button" class="btn btn-sm" data-enr><i class="ph ph-floppy-disk"></i> Enregistrer</button></div>`;
  box.querySelector("[data-enr]").onclick = () => smEnregistrer(type);
  box.querySelector("[data-zero]").onclick = () => smRemettreAZero(type);
  box.querySelectorAll("[data-ouvrir]").forEach(b => { b.onclick = () => smReprendre(type, b.dataset.ouvrir); });
  box.querySelectorAll("[data-suppr]").forEach(b => { b.onclick = () => smSupprimer(type, b.dataset.suppr); });
}
const _smCopie = o => JSON.parse(JSON.stringify(o));

async function smEnregistrer(type) {
  const p = smPrefs(), ouverte = p.enregistrees.find(x => x.id === _smOuverte[type]);
  const rep = await demander("Enregistrer cette simulation", ouverte ? ouverte.nom : "",
    { ok: "Enregistrer", texte: "Donne-lui un nom. Un nom déjà pris remplace l'ancienne simulation.", attrs: 'maxlength="40"' });
  const nom = String(rep || "").trim();
  if (!nom) return;
  const deja = p.enregistrees.find(x => x.type === type && x.nom.toLowerCase() === nom.toLowerCase());
  const etat = _smCopie(p[type]);
  // Le compte pris par défaut est noté : il ne changera pas avec un nouveau compte
  if (type === "projet" && !etat.comptes) etat.comptes = smResultat(etat).choix.map(c => c.id);
  if (deja) { deja.nom = nom; deja.etat = etat; _smOuverte[type] = deja.id; }
  else {
    const id = "s" + Date.now().toString(36);
    p.enregistrees.push({ id, type, nom, etat });
    _smOuverte[type] = id;
  }
  _enregistrerUiPrefs();
  smBarre(type);
  showToastModern(`« ${nom} » enregistrée`, "ok");
}
function smReprendre(type, id) {
  const p = smPrefs(), x = p.enregistrees.find(e => e.id === id);
  if (!x) return;
  p[type] = Object.assign(type === "projet" ? smProjetDefaut() : smComparerDefaut(), _smCopie(x.etat));
  _smOuverte[type] = id;
  _enregistrerUiPrefs();
  _smRendre(type);
}
async function smSupprimer(type, id) {
  const p = smPrefs(), x = p.enregistrees.find(e => e.id === id);
  if (!x || !(await confirmer(`Supprimer « ${x.nom} » ?`, { ok: "Supprimer" }))) return;
  p.enregistrees = p.enregistrees.filter(e => e.id !== id);
  if (_smOuverte[type] === id) _smOuverte[type] = null;
  _enregistrerUiPrefs();
  smBarre(type);
}
async function smRemettreAZero(type) {
  if (!(await confirmer("Remettre cette page à zéro ?", { texte: "Tes simulations enregistrées restent.", ok: "Remettre à zéro" }))) return;
  smPrefs()[type] = type === "projet" ? smProjetDefaut() : smComparerDefaut();
  _smOuverte[type] = null;
  _enregistrerUiPrefs();
  _smRendre(type);
}

/* ═══ Tuiles de l'accueil ═══ */
function _smTuile() {
  const r = smResultat(smPrefs().projet);
  // Un cours manque, ou rien à projeter : pas de chiffre faux
  return r.attente.length || !(r.depart > 0 || r.parMois > 0) ? null : r;
}
function smTuileProjet() {
  const r = _smTuile();
  if (!r) return null;
  const ans = r.mois / 12, pas = Math.max(1, Math.floor(r.mois / 60));
  return { lbl: "Mon projet dans " + ans + (ans > 1 ? " ans" : " an"), val: smEur(r.final),
           sub: smEur(r.parMois) + " par mois" + (r.separes ? "" : " à " + String(r.parts[0].taux).replace(".", ",") + " % par an"),
           go: "Voir mon projet", viz: dashSpark(r.total.filter((_, i) => i % pas === 0 || i === r.mois)) };
}
function smTuileObjectif() {
  const r = _smTuile();
  if (!r || !r.objectif) return null;
  const val = r.atteint === 0 ? "Atteint" : r.atteint == null ? "Hors d'atteinte" : smMoisAn(smDate(r.atteint), true);
  const pc = r.depart / r.objectif * 100;
  return { lbl: "Objectif : " + smEur(r.objectif), val, cls: r.atteint === 0 ? "c-g" : "",
           sub: r.atteint == null ? "même en 100 ans à ce rythme" : r.atteint === 0 ? "tu y es déjà" : "dans " + smDuree(r.atteint),
           go: "Voir mon projet", viz: dashProgress(pc, "aujourd'hui : " + smEur(r.depart), Math.floor(Math.min(100, pc)) + " %") };
}

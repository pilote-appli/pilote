/* Module Patrimoine (docs/modules/patrimoine.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE PATRIMOINE
   Données : <app_dir>/users/<slug>/patrimoine.json (load_patrimoine / save_patrimoine)

   Saisie manuelle une fois par mois — il n'existe pas d'agrégation bancaire
   accessible à une app locale. Le PEA et le prêt, eux, sont déjà dans l'app :
   leurs lignes sont pré-remplies, jamais saisies deux fois.
   ══════════════════════════════════════════════════════════════════════════ */

let PA = null;
let PA_TYPES = [];
let _paBootstrapped = false;
let _paCharts = {};
let _paNet = null;
let _paSerie = [];
let _paMois = "";
let _paEditCpt = null;

function paType(id) { return PA_TYPES.find(t => t.id === id) || PA_TYPES[PA_TYPES.length - 1] || {}; }
function paComptes() {
  if (!PA || !PA.comptes) return [];
  const cs = PA.comptes.filter(c => !c.archived && paCompteVisible(c));
  // Le crédit d'un bien immobilier (champ `bien`, 4.4.18) suit toujours son bien :
  // dans la liste, le relevé du mois et le tableau des relevés
  const ids = new Set(cs.map(c => c.id));
  const out = [];
  cs.filter(c => !ids.has(c.bien)).forEach(c => {
    out.push(c);
    cs.forEach(x => { if (x.bien === c.id) out.push(x); });
  });
  return out;
}
function paReleves() { return (PA && PA.releves) ? PA.releves : []; }

/** La ligne auto du prêt n'apparaît qu'une fois le prêt paramétré (montant
    emprunté saisi dans Prêt › Paramètres, même règle que la tuile d'accueil) :
    sans prêt, elle ne fait qu'encombrer. Une ligne qui a déjà des relevés reste
    visible, puisqu'ils comptent dans le total calculé côté Python. Même règle
    pour celle du PEA (4.4.16) : rien tant qu'il est vide, pour qui ne s'en sert pas. */
function paCompteVisible(c) {
  // Ligne d'un CTO : tant qu'il existe, ou qu'elle a des relevés à montrer
  if (String(c.auto || "").startsWith("cto:"))
    return !!(typeof ctoCompte === "function" && ctoCompte(c.auto.slice(4)))
        || paReleves().some(r => r.compteId === c.id);
  if (c.auto === "pea") {
    const p = (typeof _etatPea === "function" && _etatPea()) || {};
    if ((p.positions || []).length || (p.transactions || []).length
        || (p.depots || []).length || Number(p.cashSolde)) return true;
    return paReleves().some(r => r.compteId === c.id);
  }
  if (c.auto !== "pret") return true;
  if (typeof PR !== "undefined" && PR && PR.pret && Number(PR.pret.montant)) return true;
  return paReleves().some(r => r.compteId === c.id);
}

/** Nom affiché d'un compte : la ligne auto du prêt porte le nom donné au prêt
    (paramètres du prêt), pour qu'il n'y ait qu'un endroit où le changer. */
function paLabel(c) {
  if (String(c.auto || "").startsWith("cto:") && typeof ctoCompte === "function") {
    const k = ctoCompte(c.auto.slice(4));
    if (k) return k.nom;   // renommer le CTO renomme sa ligne
  }
  return (c.auto === "pret" && typeof PR !== "undefined" && PR) ? prNom() : c.label;
}

function paEur(v) {
  if (v === null || v === undefined || isNaN(v)) return "—";
  return Math.round(v).toLocaleString("fr-FR") + " €";
}

function paNextId(kind) {
  if (!PA._nid) PA._nid = {};
  const n = PA._nid[kind] || 1;
  PA._nid[kind] = n + 1;
  return `${kind}${n}`;
}

/** Premier jour du mois, format ISO — l'ancrage de tous les relevés. */
function paMoisIso(d) {
  const x = d ? new Date(d) : new Date();
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-01`;
}

/* « octobre 2026 » ; court (axes des graphiques) : « oct. 26 ». Le format court
   partout se lisait comme un jour (« Oct. 26 », UX-11). */
function paMoisLabel(iso, court) {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d)) return iso;
  return court ? d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" })
               : d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}
/* « d'octobre 2026 », « de mars 2026 » */
function paDeMois(iso) {
  const m = paMoisLabel(iso);
  return (/^[aeiouyh]/i.test(m) ? "d'" : "de ") + m;
}

/** Dernier relevé connu d'un compte, à une date donnée ou avant. */
function paDernier(compteId, dateIso) {
  const rs = paReleves()
    .filter(r => r.compteId === compteId && (!dateIso || r.date <= dateIso))
    .sort((a, b) => a.date.localeCompare(b.date));
  return rs.length ? rs[rs.length - 1] : null;
}

/* ── Chargement ────────────────────────────────────────────────────────── */

async function paLoad() {
  if (!window.pywebview || !pywebview.api) return false;
  try {
    const r = await pywebview.api.load_patrimoine();
    if (!r || !r.ok) return false;
    PA = r.data || {};
    PA_TYPES = r.types || [];
    _paNet = r.net || null;
    _paSerie = r.serie || [];
    _paMois = r.moisCourant || paMoisIso();
    if (!Array.isArray(PA.comptes)) PA.comptes = [];
    if (!Array.isArray(PA.releves)) PA.releves = [];
    return true;
  } catch (e) { return false; }
}

async function paSave() {
  if (!PA || !window.pywebview || !pywebview.api) return false;
  try {
    const r = await pywebview.api.save_patrimoine(PA);
    if (!r || !r.ok) { showToastModern((r && r.error) || "Enregistrement impossible", "err"); return false; }
    _paNet = r.net || _paNet;
    _paSerie = r.serie || _paSerie;
    return true;
  } catch (e) { showToastModern("Erreur : " + e, "err"); return false; }
}

/** @param {boolean} [discret] Voir saBootstrap : donnees seules au demarrage. */
async function paBootstrap(discret) {
  if (_paBootstrapped) return;
  const ok = await paLoad();
  if (!ok || !PA) return;
  _paBootstrapped = true;
  if (!discret) paRenderAll();
}

function paRenderAll() {
  paRenderRappel();
  paRenderKpis();
  paRenderChart();
  paRenderRepartition();
  paRenderComptes();
  paRenderReleves();
  if (typeof homeRender === "function") homeRender();
}

/* ── Vue d'ensemble ────────────────────────────────────────────────────── */

function paMoisSaisi(iso) {
  return paReleves().some(r => r.date === (iso || _paMois));
}

function paRenderRappel() {
  const box = document.getElementById("pa-rappel");
  if (!box) return;
  if (paMoisSaisi()) { box.innerHTML = ""; return; }
  box.innerHTML = `<div class="pa-rappel">
    <span style="font-size:18px">📝</span>
    <div style="flex:1">
      <b>Relevé ${escHtml(paDeMois(_paMois))} pas encore fait.</b>
      <div class="m-note" style="margin:2px 0 0">Quelques chiffres suffisent, les lignes sont pré-remplies.</div>
    </div>
    <button class="btn btn-primary btn-sm" onclick="paOpenSaisie()">Le faire maintenant</button>
  </div>`;
}

function paRenderKpis() {
  const box = document.getElementById("pa-kpis");
  if (!box) return;
  if (!_paNet || !paReleves().length) {
    box.innerHTML = `<div class="m-empty" style="grid-column:1/-1">${pilouVide("endormi", "peignoir")}
      Aucun relevé. Commence par « Relevé du mois » : tu ne le feras qu'une fois par mois.</div>`;
    return;
  }
  // Variation depuis le mois précédent
  let sub = "premier relevé";
  if (_paSerie.length > 1) {
    const cur = _paSerie[_paSerie.length - 1].net;
    const prv = _paSerie[_paSerie.length - 2].net;
    const d = cur - prv;
    sub = (d >= 0 ? "+" : "−") + paEur(Math.abs(d)) + " vs " + paMoisLabel(_paSerie[_paSerie.length - 2].date);
  }
  box.innerHTML = `
    <div class="mkpi accent"><span class="mkpi-lbl">Patrimoine net</span>
      <span class="mkpi-val">${paEur(_paNet.net)}</span>
      <span class="mkpi-sub">${escHtml(sub)}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Actifs</span>
      <span class="mkpi-val">${paEur(_paNet.actifs)}</span>
      <span class="mkpi-sub">${_paNet.detail.filter(d => d.type !== "dette").length} compte(s)</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Dettes</span>
      <span class="mkpi-val" style="color:var(--r)">${paEur(_paNet.dettes)}</span>
      <span class="mkpi-sub">déduites du net</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Dernier relevé</span>
      <span class="mkpi-val">${escHtml(paMoisLabel(_paNet.date))}</span>
      <span class="mkpi-sub">${paMoisSaisi() ? "à jour" : "à faire"}</span></div>`;
}

function paRenderChart() {
  const cv = document.getElementById("pa-chart");
  if (!cv || !window.Chart) return;
  if (_paCharts.net) _paCharts.net.destroy();
  const grid = saCssVar("--brd", "rgba(128,128,128,.2)");
  const txt  = saCssVar("--txt2", "#888");
  const acc  = saCssVar("--accent", "#e07a2f");
  _paCharts.net = new Chart(cv, {
    type: "line",
    data: {
      labels: _paSerie.map(p => paMoisLabel(p.date, true)),
      datasets: [
        { label: "Net", data: _paSerie.map(p => p.net), borderColor: acc,
          backgroundColor: acc + "22", borderWidth: 2.5, tension: .25, fill: true, pointRadius: 3 },
        { label: "Actifs", data: _paSerie.map(p => p.actifs), borderColor: "#16a34a",
          backgroundColor: "transparent", borderWidth: 1.5, tension: .25, pointRadius: 0, borderDash: [5, 4] },
        { label: "Dettes", data: _paSerie.map(p => p.dettes), borderColor: "#dc2626",
          backgroundColor: "transparent", borderWidth: 1.5, tension: .25, pointRadius: 0, borderDash: [5, 4] },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: txt, boxWidth: 12, font: { size: 11 } } },
        tooltip: { callbacks: { label: c => c.dataset.label + " : " + paEur(c.parsed.y) } },
      },
      scales: {
        x: { grid: { color: grid }, ticks: { color: txt, font: { size: 10 } } },
        y: { grid: { color: grid },
             ticks: { color: txt, font: { size: 10 },
                      callback: v => Math.round(v / 1000) + "k" } },
      },
    },
  });
}

function paRenderRepartition() {
  const when = document.getElementById("pa-repart-when");
  const leg  = document.getElementById("pa-legend");
  const cv   = document.getElementById("pa-chart-pie");
  if (!leg || !cv) return;
  if (when) when.textContent = _paNet ? "relevé " + paDeMois(_paNet.date) : "";

  const actifs = (_paNet ? _paNet.detail : []).filter(d => d.type !== "dette" && d.montant > 0);
  if (!actifs.length) {
    leg.innerHTML = `<div class="m-empty">—</div>`;
    if (_paCharts.pie) { _paCharts.pie.destroy(); _paCharts.pie = null; }
    return;
  }
  const total = actifs.reduce((s, d) => s + d.montant, 0);
  const cols = actifs.map(d => paType(d.type).color || "#888");

  if (_paCharts.pie) _paCharts.pie.destroy();
  _paCharts.pie = new Chart(cv, {
    type: "doughnut",
    data: { labels: actifs.map(d => d.label),
            datasets: [{ data: actifs.map(d => d.montant), backgroundColor: cols, borderWidth: 0 }] },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: "58%",
      plugins: { legend: { display: false },
                 tooltip: { callbacks: { label: c => c.label + " : " + paEur(c.parsed) } } },
    },
  });

  leg.innerHTML = actifs.sort((a, b) => b.montant - a.montant).map(d => `
    <div class="pa-leg">
      <span class="pa-leg-dot" style="background:${paType(d.type).color || "#888"}"></span>
      <span>${escHtml(paType(d.type).icon || "")} ${escHtml(d.label)}</span>
      <span class="pa-leg-val">${paEur(d.montant)}</span>
      <span class="pa-leg-pct">${(d.montant / total * 100).toFixed(0)} %</span>
    </div>`).join("");
}

/* ── Comptes ───────────────────────────────────────────────────────────── */

function paRenderComptes() {
  const box = document.getElementById("pa-comptes-list");
  if (!box) return;
  const cs = paComptes();
  if (!cs.length) { box.innerHTML = `<div class="m-empty">Aucun compte.</div>`; return; }
  box.innerHTML = cs.map((c, i) => {
    const t = paType(c.type);
    const last = paDernier(c.id);
    const lie = c.bien && cs.some(x => x.id === c.bien);
    // Après le dernier crédit d'un bien : sa valeur nette
    const fin = lie && (cs[i + 1] || {}).bien !== c.bien;
    return `<div class="pa-cpt${t.dette ? " dette" : ""}${lie ? " pa-cpt-lie" : ""}">
      <span class="pa-cpt-ico">${escHtml(c.icon || t.icon || "📦")}</span>
      <span>
        <span class="pa-cpt-name">${escHtml(paLabel(c))}</span>
        ${c.auto ? `<span class="pa-cpt-auto">auto</span>` : ""}
        <div class="pa-cpt-type">${escHtml(t.label)}${last ? " · relevé " + escHtml(paDeMois(last.date)) : " · jamais relevé"}</div>
      </span>
      <span class="pa-cpt-val">${last ? (t.dette ? "− " : "") + paEur(Math.abs(last.montant)) : "—"}</span>
      <button class="btn btn-ghost btn-sm" style="font-size:10px;padding:2px 7px"
              onclick="paOpenCompte('${escHtml(c.id)}')" aria-label="Modifier"><i class="ph ph-pencil-simple"></i></button>
    </div>${fin ? paBienNet(c.bien, cs) : ""}`;
  }).join("");
}

/** Valeur nette d'un bien immobilier : son dernier relevé moins celui de ses
    crédits. Rien tant qu'une des lignes n'a jamais été relevée. */
function paBienNet(bienId, cs) {
  const v = paDernier(bienId);
  const ds = cs.filter(x => x.bien === bienId).map(x => paDernier(x.id));
  if (!v || ds.some(d => !d)) return "";
  const net = v.montant - ds.reduce((s, d) => s + Math.abs(d.montant), 0);
  return `<div class="pa-bien-net"><span>Valeur nette du bien</span><b>${paEur(net)}</b></div>`;
}

/* ── Bien immobilier (4.4.18) ──────────────────────────────────────────────
   Deux lignes saisies à la main, créées d'un coup : le bien (type immo) et,
   s'il reste un crédit, sa dette (type dette, champ `bien` = id du bien).
   Aucun calcul de prêt : chaque mois, le relevé reprend la valeur estimée et
   le capital restant dû lu sur le relevé de la banque. */

function paOpenBien() {
  if (!PA) return;
  ["pa-bien-nom", "pa-bien-val", "pa-bien-crd"].forEach(id => { document.getElementById(id).value = ""; });
  document.getElementById("ov-pa-bien").classList.add("open");
  setTimeout(() => document.getElementById("pa-bien-nom").focus(), 50);
}

async function paSaveBien() {
  const nom = (document.getElementById("pa-bien-nom").value || "").trim();
  if (!nom) { showToastModern("Donne un nom au bien", "warn"); return; }
  const lire = id => {
    const raw = (document.getElementById(id).value || "").trim();
    const v = Math.abs(parseFloat(raw.replace(",", ".")));
    return raw === "" || isNaN(v) ? null : v;
  };
  const val = lire("pa-bien-val"), crd = lire("pa-bien-crd");
  // Les montants saisis sont le relevé de ce mois pour ces deux lignes
  const iso = paMoisIso();
  const ligne = (label, type, extra) => {
    const c = Object.assign({ id: paNextId("compte"), label, type, note: "", auto: "",
      icon: paType(type).icon || "📦", color: paType(type).color || "#888", archived: false }, extra);
    PA.comptes.push(c);
    return c;
  };
  const bien = ligne(nom, "immo");
  if (val !== null) PA.releves.push({ id: paNextId("releve"), compteId: bien.id, date: iso, montant: val });
  if (crd) {
    const credit = ligne("Crédit · " + nom, "dette", { bien: bien.id });
    PA.releves.push({ id: paNextId("releve"), compteId: credit.id, date: iso, montant: crd });
  }
  if (await paSave()) {
    closeOv("ov-pa-bien");
    showToastModern(crd ? "Bien et crédit ajoutés" : "Bien ajouté", "ok");
    paRenderAll();
  }
}

function paRenderReleves() {
  const head = document.getElementById("pa-rel-head");
  const body = document.getElementById("pa-rel-body");
  if (!head || !body) return;
  const cs = paComptes();
  const mois = [...new Set(paReleves().map(r => r.date))].sort().reverse();
  head.innerHTML = `<tr><th>Mois</th>${cs.map(c => `<th>${escHtml(paLabel(c))}</th>`).join("")}<th>Net</th></tr>`;
  if (!mois.length) {
    body.innerHTML = `<tr><td colspan="${cs.length + 2}" class="m-empty">Aucun relevé.</td></tr>`;
    return;
  }
  body.innerHTML = mois.map(m => {
    const pt = _paSerie.find(p => p.date === m);
    return `<tr>
      <td><b>${escHtml(paMoisLabel(m))}</b></td>
      ${cs.map(c => {
        const r = paReleves().find(x => x.compteId === c.id && x.date === m);
        return `<td>${r ? paEur(r.montant) : `<span style="color:var(--txt3)">—</span>`}</td>`;
      }).join("")}
      <td><b>${pt ? paEur(pt.net) : "—"}</b></td>
    </tr>`;
  }).join("");
}

function paOpenCompte(id) {
  if (!PA) return;
  _paEditCpt = id;
  const c = id ? paComptes().find(x => x.id === id) : null;
  const sel = document.getElementById("pa-cpt-type");
  sel.innerHTML = PA_TYPES.map(t =>
    `<option value="${escHtml(t.id)}">${escHtml(t.icon)} ${escHtml(t.label)}</option>`).join("");
  sel.value = c ? c.type : "livret";
  document.getElementById("pa-cpt-title").textContent = c ? "Modifier le compte" : "Nouveau compte";
  const lbl = document.getElementById("pa-cpt-label");
  lbl.value = c ? paLabel(c) : "";
  // Le nom de la ligne du prêt (d'un CTO) se change dans les paramètres du prêt (du CTO)
  const cto = !!(c && String(c.auto || "").startsWith("cto:"));
  lbl.readOnly = !!(c && c.auto === "pret") || cto;
  lbl.title = lbl.readOnly ? (cto ? "Se change dans les réglages du CTO" : "Se change dans les paramètres du prêt") : "";
  document.getElementById("pa-cpt-note").value  = c ? (c.note || "") : "";
  // Montant demandé à la création seulement : ensuite, il se change par le relevé du mois
  document.getElementById("pa-cpt-montant").value = "";
  document.getElementById("pa-cpt-montant-fg").style.display = c ? "none" : "";
  document.getElementById("pa-cpt-auto").style.display = (c && c.auto) ? "" : "none";
  // Un compte auto ne se supprime pas : il serait recréé au prochain chargement
  document.getElementById("pa-cpt-del").style.display = (c && !c.auto) ? "" : "none";
  document.getElementById("ov-pa-compte").classList.add("open");
}

async function paSaveCompte() {
  const label = (document.getElementById("pa-cpt-label").value || "").trim();
  if (!label) { showToastModern("Donne un nom au compte", "warn"); return; }
  const type = document.getElementById("pa-cpt-type").value;
  const note = document.getElementById("pa-cpt-note").value || "";
  if (_paEditCpt) {
    const i = PA.comptes.findIndex(x => x.id === _paEditCpt);
    if (i >= 0) PA.comptes[i] = Object.assign({}, PA.comptes[i], { label, type, note });
  } else {
    const c = { id: paNextId("compte"), label, type, note,
                auto: "", icon: paType(type).icon || "📦",
                color: paType(type).color || "#888", archived: false };
    PA.comptes.push(c);
    // Le montant saisi devient le relevé de ce mois, comme pour un bien immobilier
    const raw = (document.getElementById("pa-cpt-montant").value || "").trim();
    const v = Math.abs(parseFloat(raw.replace(",", ".")));
    if (raw !== "" && !isNaN(v))
      PA.releves.push({ id: paNextId("releve"), compteId: c.id, date: paMoisIso(), montant: v });
  }
  if (await paSave()) {
    closeOv("ov-pa-compte");
    showToastModern("Compte enregistré", "ok");
    paRenderAll();
  }
}

async function paDeleteCompte() {
  if (!_paEditCpt) return;
  const n = paReleves().filter(r => r.compteId === _paEditCpt).length;
  const credit = PA.comptes.some(x => x.bien === _paEditCpt);
  // Clôturer garde l'historique : supprimer efface aussi les relevés passés et
  // change toute la courbe du patrimoine (FIN-16)
  if (n && await confirmer("Clôturer ce compte plutôt que le supprimer ?", { ok: "Clôturer", annuler: "Supprimer quand même",
      texte: "Clôturer garde ses " + n
      + " relevé(s) et note 0 € ce mois-ci : ta courbe reste juste. Supprimer efface tout son historique." })) {
    const iso = paMoisIso();
    const c = PA.comptes.find(x => x.id === _paEditCpt);
    const r = PA.releves.find(x => x.compteId === _paEditCpt && x.date === iso);
    if (r) r.montant = 0; else PA.releves.push({ id: paNextId("releve"), compteId: _paEditCpt, date: iso, montant: 0 });
    if (c) c.archived = true;
    if (await paSave()) { closeOv("ov-pa-compte"); showToastModern("Compte clôturé, historique gardé", "ok"); paRenderAll(); }
    return;
  }
  if (!(await confirmer("Supprimer ce compte ?", { ok: "Supprimer", texte: (n ? `Ses ${n} relevé(s) seront également supprimés.` : "")
    + (n && credit ? "\n\n" : "") + (credit ? "La ligne de son crédit reste dans tes dettes : supprime-la aussi s'il est remboursé." : "") }))) return;
  PA.comptes = PA.comptes.filter(x => x.id !== _paEditCpt);
  PA.releves = PA.releves.filter(r => r.compteId !== _paEditCpt);
  // Le crédit d'un bien supprimé reste, en ligne ordinaire
  PA.comptes.forEach(x => { if (x.bien === _paEditCpt) delete x.bien; });
  if (await paSave()) {
    closeOv("ov-pa-compte");
    showToastModern("Compte supprimé", "ok");
    paRenderAll();
  }
}

/* ── Relevé du mois ────────────────────────────────────────────────────── */

/**
 * Valeur proposée pour un compte auto : on va la chercher dans le module
 * concerné plutôt que de demander à Arthur de la recopier.
 * @param {string} [iso] Mois du relevé. Mois passé : la valeur à la fin de ce
 *   mois-là, pas celle d'aujourd'hui (rouvrir septembre proposait sinon la
 *   dette d'octobre). Absent, mois en cours ou à venir : aujourd'hui.
 */
function paValeurAuto(compte, iso) {
  let fin = null;
  if (iso) {
    const d = new Date(iso + "T00:00:00");
    const f = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const finIso = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
    if (finIso < todayISO()) fin = finIso;
  }
  if (compte.auto === "pea" && fin) {
    // Dernier point du mois sur la courbe du capital du PEA (titres + espèces,
    // jour par jour). Pas encore chargée : rien, la ligne reprend son dernier relevé.
    if (!_perfFullSeries && _perfHistory) _perfFullSeries = buildTwrSeries(_perfHistory);
    const pts = (_perfFullSeries || []).filter(p => p.date <= fin);
    return pts.length ? pts[pts.length - 1].val : null;
  }
  if (compte.auto === "pea") {
    // Valorisation courante du PEA, celle qu'affiche la vue d'ensemble
    const pv = window._peaPv || {};
    if (pv.total != null) return pv.total;
    return null;
  }
  if (String(compte.auto || "").startsWith("cto:")) {
    // Un CTO : la valeur de ses titres, calculée par le module CTO (ctoResume,
    // la même que sa vue d'ensemble). Mois passé : le dernier point du mois de
    // sa courbe si elle a déjà été chargée, sinon rien (la ligne reprend son
    // dernier relevé), comme le PEA.
    return typeof ctoValeurAuto === "function" ? ctoValeurAuto(compte.auto.slice(4), fin) : null;
  }
  if (compte.auto === "pret") {
    // Capital dû aujourd'hui : ce que la banque a VERSÉ moins ce qui a été
    // remboursé, tels que saisis dans l'onglet Prêt (datés d'aujourd'hui ou
    // avant). Une tranche pas encore reçue n'est pas une dette : la compter
    // ferait baisser le patrimoine d'un argent qui n'est encore sur aucun
    // compte. Mêmes données que l'onglet Prêt, pas de second calcul.
    if (typeof PR !== "undefined" && PR && PR.pret) {
      if (!Number(PR.pret.montant)) return null;
      return Math.round(prCapitalDu(fin || undefined) * 100) / 100;
    }
    return null;
  }
  return null;
}

function paOpenSaisie() {
  if (!PA) return;
  const iso = _paMois || paMoisIso();
  document.getElementById("pa-sai-date").value = iso;
  paBuildSaisie(iso);
  document.getElementById("ov-pa-saisie").classList.add("open");
  const inp = document.getElementById("pa-sai-date");
  inp.onchange = () => paBuildSaisie(inp.value);
}

function paBuildSaisie(iso) {
  const box = document.getElementById("pa-sai-lines");
  if (!box) return;
  const cs = paComptes();
  if (!cs.length) {
    box.innerHTML = `<div class="m-empty">Crée d'abord un compte.</div>`;
    return;
  }
  // Priorité : relevé déjà saisi ce mois > valeur auto > dernier connu. Sauf une
  // ligne auto sur le mois en cours : sa valeur actuelle passe avant le relevé
  // déjà saisi. Un relevé fait le 2 octobre, avant la tranche du prêt reçue le
  // 7, gardait sinon une dette à 0 € jusqu'à la fin du mois.
  const moisEnCours = paMoisIso(iso + "T00:00:00") === paMoisIso();
  box.innerHTML = cs.map(c => {
    const t = paType(c.type);
    const dejaCeMois = paReleves().find(r => r.compteId === c.id && r.date === iso);
    let val = null;
    if (c.auto && (moisEnCours || !dejaCeMois)) val = paValeurAuto(c, iso);
    if (val === null && dejaCeMois) val = dejaCeMois.montant;
    if (val === null) { const d = paDernier(c.id, iso); val = d ? d.montant : null; }
    return `<div class="pa-sai-line">
      <span class="pa-sai-lbl">
        <span>${escHtml(c.icon || t.icon || "📦")}</span>
        <span>${escHtml(paLabel(c))}${t.dette ? ` <span style="color:var(--r);font-size:10px">(dette)</span>` : ""}</span>
        ${c.auto ? `<span class="pa-cpt-auto">auto</span>` : ""}
      </span>
      <input type="number" step="0.01" id="pa-sai-${escHtml(c.id)}"
             value="${val === null ? "" : Math.abs(val)}" placeholder="—"
             oninput="paSaisieTotal()">
    </div>`;
  }).join("");
  paSaisieTotal();
}

function paSaisieTotal() {
  const el = document.getElementById("pa-sai-total");
  if (!el) return;
  let actifs = 0, dettes = 0;
  paComptes().forEach(c => {
    const inp = document.getElementById("pa-sai-" + c.id);
    if (!inp || inp.value === "") return;
    const v = Math.abs(parseFloat(inp.value.replace(",", ".")) || 0);
    if (paType(c.type).dette) dettes += v; else actifs += v;
  });
  el.innerHTML = `<span>Patrimoine net</span>
    <span>${paEur(actifs - dettes)}
      <span style="font-weight:400;color:var(--txt3);font-size:11px">
        (${paEur(actifs)} − ${paEur(dettes)})</span></span>`;
}

async function paSaveSaisie() {
  const iso0 = document.getElementById("pa-sai-date").value;
  if (!iso0) { showToastModern("Indique le mois", "warn"); return; }
  // Tous les relevés sont ancrés au 1er : c'est ce qui rend la série mensuelle
  // comparable d'un mois à l'autre.
  const iso = paMoisIso(iso0 + "T00:00:00");

  let n = 0;
  paComptes().forEach(c => {
    const inp = document.getElementById("pa-sai-" + c.id);
    if (!inp) return;
    const raw = (inp.value || "").trim();
    const i = PA.releves.findIndex(r => r.compteId === c.id && r.date === iso);
    if (raw === "") { if (i >= 0) PA.releves.splice(i, 1); return; }
    const v = Math.abs(parseFloat(raw.replace(",", ".")));
    if (isNaN(v)) return;
    if (i >= 0) PA.releves[i].montant = v;
    else PA.releves.push({ id: paNextId("releve"), compteId: c.id, date: iso, montant: v });
    n++;
  });
  if (!n) { showToastModern("Aucune valeur saisie", "warn"); return; }
  if (await paSave()) {
    closeOv("ov-pa-saisie");
    showToastModern(`Relevé ${paDeMois(iso)} enregistré`, "ok");
    _paMois = paMoisIso();
    paRenderAll();
  }
}

(function patchGoTabPatri() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "pa-vue" && n !== "pa-comptes") return;
    if (!_paBootstrapped) { paBootstrap(); return; }
    if (n === "pa-vue") { paRenderRappel(); paRenderKpis(); paRenderChart(); paRenderRepartition(); }
    if (n === "pa-comptes") { paRenderComptes(); paRenderReleves(); }
  };
})();

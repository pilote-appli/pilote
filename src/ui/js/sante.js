/* Module Santé (docs/modules/sante.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE SANTÉ
   Données : <app_dir>/users/<slug>/sante.json via pywebview (load_sante / save_sante)
   Source  : captures d'écran de l'app FitDays, lues par OCR côté Python.

   L'OCR est fiable mais jamais garanti : l'import n'écrit JAMAIS directement.
   Il pré-remplit un formulaire, surligne ce qu'il n'a pas su lire, et attend
   une validation. Une donnée de santé fausse est pire qu'une donnée absente.
   ══════════════════════════════════════════════════════════════════════════ */

let SA = null;                 // contenu de sante.json
let SA_METRICS = [];           // catalogue renvoyé par Python
let _saBootstrapped = false;
let _saCharts = {};
let _saImport = { paths: [], values: {}, missing: [], date: "", time: "" };
let _saEditId = null;          // pesée en cours d'édition
let _saGoalId = null;

const SA_RANGES = { "3m": 90, "6m": 182, "1y": 365, "max": null };

function saMetric(id)  { return SA_METRICS.find(m => m.id === id) || {}; }
function saMesures()   { return (SA && SA.mesures) ? SA.mesures : []; }
function saGoals()     { return (SA && SA.goals)   ? SA.goals   : []; }

/** Pesées triées de la plus ancienne à la plus récente. */
function saSorted() {
  return saMesures().slice().sort((a, b) =>
    (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
}
function saLast() { const s = saSorted(); return s.length ? s[s.length - 1] : null; }
function saPrev() { const s = saSorted(); return s.length > 1 ? s[s.length - 2] : null; }

/** Choix glissants de « Comparer avec » : la pesée la plus proche de N jours
    avant la dernière (la plus ancienne à égalité). Ils suivent les nouvelles
    pesées, là où une date précise reste fixe tant qu'on ne la change pas. */
const SA_CMP_GLISSANT = { w1: 7, m1: 30 };

/** Pesée désignée par un choix de « Comparer avec » (par défaut SA.uiCompare,
    mémorisé dans sante.json comme SA.uiRange) : "first" (la première pesée),
    une clé de SA_CMP_GLISSANT ou l'id d'une pesée. null pour "prev" et pour un
    choix qui ne désigne plus rien (pesée supprimée, ou devenue la dernière). */
function saRefChoisie(choix = SA && SA.uiCompare) {
  const avant = saSorted().slice(0, -1);                // toutes sauf la dernière
  if (!choix || choix === "prev" || !avant.length) return null;
  if (choix === "first") return avant[0];
  if (SA_CMP_GLISSANT[choix]) {
    const jour  = iso => Date.parse(iso + "T00:00:00Z") / 86400000;
    const cible = jour(saLast().date) - SA_CMP_GLISSANT[choix];
    let best = null, ecart = Infinity;
    avant.forEach(m => {
      const e = Math.abs(jour(m.date) - cible);
      if (e < ecart) { best = m; ecart = e; }
    });
    return best;
  }
  return avant.find(m => m.id === choix) || null;
}

/** Pesée à laquelle on compare la dernière : celle du choix, sinon la
    précédente. L'onglet Suivi (chiffres clés, grille) et la tuile « Poids » de
    l'accueil partagent ce choix, et les deux peuvent le changer. */
function saRef() { return saRefChoisie() || saPrev(); }

/** « 15 sept. », avec l'année si ce n'est pas l'année en cours. */
function saDateCourte(iso) {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d)) return iso;
  return d.toLocaleDateString("fr-FR", d.getFullYear() === new Date().getFullYear()
    ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

/** « vs pesée précédente », ou la date de la pesée choisie : « vs 15 sept. ». */
function saRefLabel(ref) {
  if (!ref) return "";
  return ref === saRefChoisie() ? "vs " + saDateCourte(ref.date) : "vs pesée précédente";
}

function saSetCompare(v) {
  if (!SA) return;
  SA.uiCompare = v || "prev";
  saSave();
  saRenderKpis();
  saRenderGrid();
  if (typeof dashRender === "function") dashRender();
}

/** Options de « Comparer avec » : la précédente, les choix glissants, puis
    chaque pesée plus ancienne, de la plus récente à la plus ancienne.
    `court` : libellés de la tuile de l'accueil (« 15 sept. », l'heure
    seulement si deux pesées tombent le même jour). Dans l'onglet Suivi, un
    choix glissant dit quelle pesée il désigne aujourd'hui ; sur la tuile, la
    date s'écrit déjà sous le poids. */
function saCompareOptions(court) {
  const autres = saSorted().slice(0, -1).reverse();
  const value = saRefChoisie() ? SA.uiCompare : "prev";
  const fmt = m => {
    if (court) {
      const memeJour = autres.filter(x => x.date === m.date).length > 1;
      return saDateCourte(m.date) + (m.time && memeJour ? " à " + m.time : "");
    }
    const d = new Date(m.date + "T00:00:00");
    const txt = isNaN(d) ? m.date
      : d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    return txt + (m.time ? " à " + m.time : "");
  };
  const opt = (v, txt) => `<option value="${escHtml(v)}"${v === value ? " selected" : ""}>${escHtml(txt)}</option>`;
  const glissant = (v, long, bref) => {
    const m = saRefChoisie(v);
    return opt(v, court ? bref : long + (m ? " (" + saDateCourte(m.date) + ")" : ""));
  };
  return { value, disabled: !autres.length,
           html: opt("prev", court ? "la précédente" : "la pesée précédente")
                 + glissant("w1", "il y a une semaine", "il y a 1 semaine")
                 + glissant("m1", "il y a un mois", "il y a 1 mois")
                 + glissant("first", "la première pesée", "la première")
                 + `<optgroup label="Une pesée précise">${autres.map(m => opt(m.id, fmt(m))).join("")}</optgroup>` };
}

/** Remplit « Comparer avec » de l'onglet Suivi. */
function saRenderCompare() {
  const sel = document.getElementById("sa-cmp");
  if (!sel) return;
  const o = saCompareOptions(false);
  sel.innerHTML = o.html;
  sel.value = o.value;
  sel.disabled = o.disabled;
}

function saFmt(mid, v) {
  if (v === null || v === undefined || v === "") return "—";
  const m = saMetric(mid);
  const d = (m.decimals === undefined) ? 1 : m.decimals;
  const n = saNombre(v, d);
  return m.unit ? `${n} ${m.unit}` : n;
}

/** Nombre à la française : « 77,5 », « 1 797 ». */
function saNombre(v, dec) {
  return Number(v).toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function saNextId(kind) {
  if (!SA._nid) SA._nid = {};
  const n = SA._nid[kind] || 1;
  SA._nid[kind] = n + 1;
  return `${kind}${n}`;
}

/* ── Chargement / enregistrement ───────────────────────────────────────── */

async function saLoad() {
  if (!window.pywebview || !pywebview.api) return false;
  try {
    const r = await pywebview.api.load_sante();
    if (!r || !r.ok) return false;
    SA = r.data || {};
    SA_METRICS = r.metrics || [];
    if (!Array.isArray(SA.mesures)) SA.mesures = [];
    if (!Array.isArray(SA.goals))   SA.goals   = [];
    return true;
  } catch (e) { return false; }
}

async function saSave() {
  if (!SA || !window.pywebview || !pywebview.api) return false;
  try {
    const r = await pywebview.api.save_sante(SA);
    if (!r || !r.ok) { showToastModern((r && r.error) || "Enregistrement impossible", "err"); return false; }
    return true;
  } catch (e) { showToastModern("Erreur : " + e, "err"); return false; }
}

/**
 * @param {boolean} [discret] Au demarrage on charge les donnees SANS dessiner
 *   les panneaux de l'onglet Sante : seul l'accueil a besoin des chiffres, et
 *   le patch de goTab redessine le panneau a la premiere visite.
 */
async function saBootstrap(discret) {
  if (_saBootstrapped) return;
  const ok = await saLoad();
  if (!ok || !SA) return;
  _saBootstrapped = true;
  if (!discret) saRenderAll();
}

function saRenderAll() {
  saRenderKpis();
  saRenderCharts();
  saRenderGrid();
  saRenderHist();
  saRenderGoals();
}

/* ── Suivi : KPIs ──────────────────────────────────────────────────────── */

function saDelta(mid, cur, prev) {
  if (cur === undefined || cur === null || prev === undefined || prev === null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return "stable";
  const m = saMetric(mid);
  const dec = (m.decimals === undefined) ? 1 : m.decimals;
  return (d > 0 ? "+" : "−") + saNombre(Math.abs(d), dec) + (m.unit ? " " + m.unit : "");
}

/** Pour le poids et la graisse, baisser est bon : la couleur suit le sens voulu. */
function saDeltaClass(mid, cur, prev) {
  if (cur === undefined || cur === null || prev === undefined || prev === null) return "";
  const d = cur - prev;
  if (Math.abs(d) < 1e-9) return "";
  const baisserEstBon = ["poids", "imc", "graisse", "graisse_sous_cutanee",
                         "graisse_viscerale", "age_corporel"].includes(mid);
  const bon = baisserEstBon ? d < 0 : d > 0;
  return bon ? "down" : "up";
}

function saRenderKpis() {
  const box = document.getElementById("sa-kpis");
  if (!box) return;
  const last = saLast(), prev = saRef();
  saRenderCompare();
  if (!last) {
    box.innerHTML = `<div class="m-empty" style="grid-column:1/-1">${pilouVide("endormi", "sante")}
      Aucune pesée. Ajoute la première à la main, ou depuis des captures de l'app FitDays.</div>`;
    return;
  }
  const cards = [
    { id: "poids",           lbl: "Poids",            accent: true },
    { id: "graisse",         lbl: "Graisse corporelle" },
    { id: "masse_musculaire", lbl: "Masse musculaire" },
    { id: "imc",             lbl: "IMC" },
  ];
  box.innerHTML = cards.map(c => {
    const v = last[c.id], p = prev ? prev[c.id] : null;
    const d = saDelta(c.id, v, p);
    return `<div class="mkpi${c.accent ? " accent" : ""}">
      <span class="mkpi-lbl">${escHtml(c.lbl)}</span>
      <span class="mkpi-val">${saFmt(c.id, v)}</span>
      <span class="mkpi-sub">${d ? escHtml(d + " " + saRefLabel(prev)) : (prev ? "pas de valeur à comparer" : "première pesée")}</span>
    </div>`;
  }).join("");
}

/* ── Suivi : courbes ───────────────────────────────────────────────────── */

function saSetRange(r) {
  if (!SA) return;
  SA.uiRange = r;
  saSave();
  saRenderCharts();
}

function saFilterRange(list) {
  const r = (SA && SA.uiRange) || "max";
  const days = SA_RANGES[r];
  if (!days) return list;
  const limite = new Date();
  limite.setDate(limite.getDate() - days);
  const iso = todayISO(limite);
  return list.filter(m => m.date >= iso);
}

function saCssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function saRenderCharts() {
  const r = (SA && SA.uiRange) || "max";
  document.querySelectorAll("#sa-range-btns .btn").forEach(b =>
    b.classList.toggle("active", b.id === "sar-" + r));

  const serie = saFilterRange(saSorted());
  const labels = serie.map(m => {
    const d = new Date(m.date + "T00:00:00");
    return isNaN(d) ? m.date
      : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
  });
  const grid = saCssVar("--brd", "rgba(128,128,128,.2)");
  const txt  = saCssVar("--txt2", "#888");

  const commun = {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: "index", intersect: false },
    plugins: { legend: { labels: { color: txt, boxWidth: 12, font: { size: 11 } } } },
    scales: {
      x: { grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, maxRotation: 0 } },
      y: { grid: { color: grid }, ticks: { color: txt, font: { size: 10 } } },
    },
  };

  // Poids
  const cvP = document.getElementById("sa-chart-poids");
  if (cvP && window.Chart) {
    if (_saCharts.poids) _saCharts.poids.destroy();
    const acc = saCssVar("--accent", "#e07a2f");
    _saCharts.poids = new Chart(cvP, {
      type: "line",
      data: { labels, datasets: [{
        label: "Poids (kg)",
        data: serie.map(m => (m.poids ?? null)),
        borderColor: acc, backgroundColor: acc + "22",
        borderWidth: 2, tension: .3, fill: true,
        pointRadius: serie.length > 40 ? 0 : 3, spanGaps: true,
      }] },
      options: Object.assign({}, commun, {
        scales: Object.assign({}, commun.scales, {
          y: Object.assign({}, commun.scales.y, { beginAtZero: false }),
        }),
      }),
    });
  }

  // Composition : graisse / muscle / eau
  const cvC = document.getElementById("sa-chart-compo");
  if (cvC && window.Chart) {
    if (_saCharts.compo) _saCharts.compo.destroy();
    const defs = [
      { id: "graisse",         label: "Graisse %", color: "#e0713f" },
      { id: "taux_musculaire", label: "Muscle %",  color: "#3f8fe0" },
      { id: "eau",             label: "Eau %",     color: "#3fb6c9" },
    ];
    _saCharts.compo = new Chart(cvC, {
      type: "line",
      data: { labels, datasets: defs.map(d => ({
        label: d.label,
        data: serie.map(m => (m[d.id] ?? null)),
        borderColor: d.color, backgroundColor: "transparent",
        borderWidth: 2, tension: .3,
        pointRadius: serie.length > 40 ? 0 : 3, spanGaps: true,
      })) },
      options: Object.assign({}, commun, {
        scales: Object.assign({}, commun.scales, {
          y: Object.assign({}, commun.scales.y, { beginAtZero: false }),
        }),
      }),
    });
  }
}

/* ── Suivi : grille de la dernière pesée ───────────────────────────────── */

function saRenderGrid() {
  const box = document.getElementById("sa-grid");
  const when = document.getElementById("sa-grid-when");
  if (!box) return;
  const last = saLast(), prev = saRef();
  if (!last) { box.innerHTML = `<div class="m-empty">—</div>`; if (when) when.textContent = ""; return; }
  if (when) {
    const d = new Date(last.date + "T00:00:00");
    when.textContent = (isNaN(d) ? last.date
      : d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))
      + (last.time ? " à " + last.time : "")
      + (prev ? " · écarts " + saRefLabel(prev) : "");
  }
  box.innerHTML = SA_METRICS.map(m => {
    const v = last[m.id];
    const d = saDelta(m.id, v, prev ? prev[m.id] : null);
    const cls = saDeltaClass(m.id, v, prev ? prev[m.id] : null);
    return `<div class="sa-cell">
      <span class="sa-cell-lbl">${escHtml(m.label)}</span>
      <span class="sa-cell-val">${saFmt(m.id, v)}</span>
      <span class="sa-cell-dlt ${cls}">${d ? escHtml(d) : "&nbsp;"}</span>
    </div>`;
  }).join("");
}

/* ── Historique ────────────────────────────────────────────────────────── */

function saRenderHist() {
  const head = document.getElementById("sa-hist-head");
  const body = document.getElementById("sa-hist-body");
  const cnt  = document.getElementById("sa-hist-count");
  if (!body || !head) return;
  const list = saSorted().reverse();
  if (cnt) cnt.textContent = list.length ? `${list.length} pesée${list.length > 1 ? "s" : ""}` : "";
  head.innerHTML = `<tr><th>Date</th>` +
    SA_METRICS.map(m => `<th title="${escHtml(m.label)}">${escHtml(m.label)}</th>`).join("") +
    `<th></th></tr>`;
  if (!list.length) {
    body.innerHTML = `<tr><td colspan="${SA_METRICS.length + 2}" class="m-empty">
      Aucune pesée enregistrée.</td></tr>`;
    return;
  }
  body.innerHTML = list.map(m => {
    const d = new Date(m.date + "T00:00:00");
    const jour = isNaN(d) ? m.date
      : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
    return `<tr>
      <td><b>${escHtml(jour)}</b>${m.time ? ` <span style="color:var(--txt3)">${escHtml(m.time)}</span>` : ""}
        ${m.source === "ocr" ? ` <span class="m-tag" title="Lu depuis une capture FitDays">📷</span>` : ""}
        ${m.source === "garmin" ? ` <span class="m-tag ga-tag" title="Venue de Garmin Connect"><i class="ph ph-watch"></i></span>` : ""}</td>
      ${SA_METRICS.map(x => `<td>${saFmt(x.id, m[x.id])}</td>`).join("")}
      <td><button class="btn btn-ghost btn-sm" style="font-size:10px;padding:2px 7px"
                  onclick="saOpenMesure('${escHtml(m.id)}')" aria-label="Modifier"><i class="ph ph-pencil-simple"></i></button></td>
    </tr>`;
  }).join("");
}

/* ── Import de l'export officiel d'une balance (balances.py) ─────────────
   Withings, Zepp Life / Mi Fit, Eufy, Renpho… ou Apple Santé : Python lit le
   fichier et rend un aperçu, rien n'est enregistré avant « Ajouter ». Un jour
   qui a déjà une pesée la garde (comme l'import Garmin). */
let _saExport = null;

async function saImportExport() {
  if (!window.pywebview || !pywebview.api || !pywebview.api.sante_pick_export) return;
  let r;
  try { r = await pywebview.api.sante_pick_export(); }
  catch (e) { showToastModern("Erreur : " + e, "err"); return; }
  if (!r || r.cancelled) return;
  if (!r.ok) { showToastModern(r.error || "Export illisible", "err"); return; }
  _saExport = r;
  saExportApercu();
}

function _saExportNouvelles() {
  const jours = new Set(saMesures().map(m => m.date));
  return (_saExport.mesures || []).filter(m => !jours.has(m.date));
}

function saExportApercu() {
  const r = _saExport;
  const neuves = _saExportNouvelles();
  const deja = r.mesures.length - neuves.length;
  const fmt = d => new Date(d + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const colonnes = Object.entries(r.colonnes || {}).map(([nom, cle]) => {
    const info = (SA_METRICS || []).find(m => m.id === cle.replace(/_kg$/, ""));
    return escHtml(nom) + (info ? " → " + escHtml(info.label) : "");
  }).join(" · ");
  const echantillon = neuves.slice(-6).reverse();
  const champ = (m, k) => m[k] == null ? "—" : saNombre(m[k], 1);
  let ov = document.getElementById("ov-sa-export");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "ov-sa-export";
    ov.className = "ov";
    ov.addEventListener("click", e => { if (e.target === ov) closeOv("ov-sa-export"); });
    document.body.appendChild(ov);
  }
  ov.innerHTML = `<div class="modal" style="max-width:560px" role="dialog" aria-modal="true">
    <h2>Importer un export${r.marque ? " · " + escHtml(r.marque) : ""}</h2>
    <p class="m-note" style="margin:0 0 10px">${escHtml(r.fichier || "")}</p>
    <p style="font-size:13px;margin:0 0 8px"><b>${r.mesures.length} pesée${r.mesures.length > 1 ? "s" : ""}</b>
      du ${fmt(r.debut)} au ${fmt(r.fin)}${deja ? ` · ${deja} jour${deja > 1 ? "s" : ""} déjà dans Santé, gardé${deja > 1 ? "s" : ""} tel${deja > 1 ? "s" : ""} quel${deja > 1 ? "s" : ""}` : ""}${r.ignorees ? ` · ${r.ignorees} ligne${r.ignorees > 1 ? "s" : ""} illisible${r.ignorees > 1 ? "s" : ""} laissée${r.ignorees > 1 ? "s" : ""} de côté` : ""}.</p>
    <p class="m-note" style="margin:0 0 10px">Colonnes reconnues : ${colonnes || "—"}</p>
    ${r.dateAmbigue ? `<div class="m-note" style="margin:0 0 10px;color:var(--a)"><i class="ph ph-warning"></i>
      Les dates du fichier peuvent se lire jour/mois ou mois/jour.
      <label class="sv-check" style="margin-top:6px"><input type="checkbox" id="sa-exp-mj" ${_saExport.ordre === "mj" ? "checked" : ""}
        onchange="saExportRelire(this.checked)"><span>Le mois vient d'abord (format américain : 12/31/2025)</span></label></div>` : ""}
    ${echantillon.length ? `<div class="tw"><table><thead><tr><th>Date</th><th>Poids</th><th>Graisse</th><th>Muscle</th><th>Eau</th></tr></thead><tbody>
      ${echantillon.map(m => `<tr><td>${fmt(m.date)}${m.time ? " " + escHtml(m.time) : ""}</td><td>${champ(m, "poids")} kg</td>
        <td>${champ(m, "graisse")}${m.graisse == null ? "" : " %"}</td><td>${champ(m, "masse_musculaire")}${m.masse_musculaire == null ? "" : " kg"}</td><td>${champ(m, "eau")}${m.eau == null ? "" : " %"}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="m-note" style="margin:6px 0 0">Les ${echantillon.length} plus récentes. Vérifie qu'elles ressemblent à ce que montre l'app de ta balance.</p>`
      : `<p class="m-empty">Rien de nouveau : chaque jour du fichier a déjà sa pesée.</p>`}
    <div class="mact"><button type="button" class="btn btn-ghost" onclick="closeOv('ov-sa-export')">Annuler</button>
      <button type="button" class="btn btn-primary" ${neuves.length ? "" : "disabled"} onclick="saExportAjouter()">
        Ajouter ${neuves.length} pesée${neuves.length > 1 ? "s" : ""}</button></div></div>`;
  ov.classList.add("open");
}

async function saExportRelire(moisDabord) {
  if (!_saExport) return;
  const r = await pywebview.api.sante_lire_export(_saExport.path, moisDabord ? "mj" : "jm");
  if (!r || !r.ok) { showToastModern((r && r.error) || "Relecture impossible", "err"); return; }
  r.ordre = moisDabord ? "mj" : "jm";
  r.dateAmbigue = true;
  _saExport = r;
  saExportApercu();
}

async function saExportAjouter() {
  if (!_saExport || !SA) return;
  const neuves = _saExportNouvelles();
  const avant = SA.mesures.slice();
  const nid = Object.assign({}, SA._nid || {});
  neuves.forEach(e => {
    const m = { id: saNextId("mesure"), date: e.date, time: e.time || "", source: "export", note: "" };
    if (_saExport.marque) m.marque = _saExport.marque;
    (SA_METRICS || []).forEach(info => { if (e[info.id] != null) m[info.id] = e[info.id]; });
    SA.mesures.push(m);
  });
  if (await saSave()) {
    closeOv("ov-sa-export");
    showToastModern(neuves.length + " pesée" + (neuves.length > 1 ? "s ajoutées" : " ajoutée"), "ok");
    _saExport = null;
    saRenderAll();
    if (typeof dashRender === "function") dashRender();
  } else { SA.mesures = avant; SA._nid = nid; }
}

/* ── Import des captures FitDays ───────────────────────────────────────── */

async function saImportScreens() {
  _saImport = { paths: [], values: {}, missing: [], date: "", time: "" };
  document.getElementById("sa-imp-step1").style.display = "";
  document.getElementById("sa-imp-step2").style.display = "none";
  document.getElementById("sa-imp-step3").style.display = "none";
  document.getElementById("sa-imp-save").style.display = "none";
  document.getElementById("sa-imp-files").innerHTML = "";
  document.getElementById("ov-sa-import").classList.add("open");

  // Prévient tout de suite si l'OCR n'est pas disponible sur ce poste
  if (window.pywebview && pywebview.api) {
    try {
      const chk = await pywebview.api.sante_ocr_available();
      if (chk && !chk.ok) {
        document.getElementById("sa-imp-files").innerHTML =
          `<div class="sa-file" style="color:var(--r)">⚠ ${escHtml(chk.error || "OCR indisponible")}
           — la saisie manuelle reste possible.</div>`;
      }
    } catch (e) {}
  }
}

async function saPickFiles() {
  if (!window.pywebview || !pywebview.api) return;
  let r;
  try { r = await pywebview.api.sante_pick_screenshots(); }
  catch (e) { showToastModern("Erreur : " + e, "err"); return; }
  if (!r || r.cancelled) return;
  if (!r.ok) { showToastModern(r.error || "Sélection impossible", "err"); return; }
  _saImport.paths = r.paths || [];
  const box = document.getElementById("sa-imp-files");
  box.innerHTML = _saImport.paths.map(p =>
    `<div class="sa-file">📄 ${escHtml(p.split(/[\\/]/).pop())}</div>`).join("");
  if (_saImport.paths.length) saRunOcr();
}

async function saRunOcr() {
  document.getElementById("sa-imp-step1").style.display = "none";
  document.getElementById("sa-imp-step2").style.display = "";
  const prog = document.getElementById("sa-imp-progress");
  const n = _saImport.paths.length;
  if (prog) prog.textContent = _saImport.paths.some(p => /\.zip$/i.test(p))
    ? "Lecture des captures du zip…"      // on ne sait pas encore combien il en contient
    : `Lecture de ${n} capture${n > 1 ? "s" : ""}…`;

  let res;
  try { res = await pywebview.api.sante_read_screenshots(_saImport.paths); }
  catch (e) { res = { ok: false, error: String(e) }; }

  document.getElementById("sa-imp-step2").style.display = "none";

  if (!res || !res.ok) {
    document.getElementById("sa-imp-step1").style.display = "";
    showToastModern((res && res.error) || "Aucune valeur reconnue", "err");
    return;
  }

  _saImport.values  = res.values  || {};
  _saImport.missing = res.missing || [];
  _saImport.date    = res.date || todayISO();
  _saImport.time    = res.time || "";

  const lus = Object.keys(_saImport.values).length;
  const total = SA_METRICS.length;
  const sum = document.getElementById("sa-imp-summary");
  if (sum) {
    let html = `<b>${lus} valeur${lus > 1 ? "s" : ""} sur ${total}</b> lue${lus > 1 ? "s" : ""} automatiquement.`;
    if (_saImport.missing.length) {
      html += ` Non reconnue${_saImport.missing.length > 1 ? "s" : ""} : `
            + _saImport.missing.map(id => escHtml(saMetric(id).label || id)).join(", ") + ".";
    }
    // Valeurs lues de deux façons, ou qui ne collent pas avec les autres
    // mesures (sante._coherence) : rien n'est corrigé d'office
    if ((res.doutes || []).length) {
      html += `<br><span class="sa-doute">À vérifier sur ta capture : `
            + res.doutes.map(id => escHtml(saMetric(id).label || id)).join(", ")
            + ` (lu de deux façons, ou ne colle pas avec les autres mesures).</span>`;
    }
    if (!res.date) {
      html += `<br>Date non lue sur les captures (il faut l'écran principal) : `
            + `aujourd'hui par défaut, vérifie-la.`;
    }
    sum.innerHTML = html;
  }
  document.getElementById("sa-imp-date").value = _saImport.date;
  document.getElementById("sa-imp-time").value = _saImport.time;
  saFillFields("sa-imp-fields", _saImport.values, _saImport.missing, res.doutes || []);
  document.getElementById("sa-imp-step3").style.display = "";
  document.getElementById("sa-imp-save").style.display = "";
}

/** Grille de saisie des 14 mesures, partagée par l'import et la saisie manuelle. */
function saFillFields(boxId, values, missing, doutes) {
  const box = document.getElementById(boxId);
  if (!box) return;
  const abs = missing || [];
  const aVoir = doutes || [];
  box.innerHTML = SA_METRICS.map(m => {
    const v = values[m.id];
    const vide = (v === undefined || v === null || v === "");
    return `<div class="sa-field${(vide && abs.includes(m.id)) ? " missing" : (!vide && aVoir.includes(m.id)) ? " doute" : ""}">
      <label>${escHtml(m.label)}</label>
      <div class="sa-inwrap">
        <input type="number" step="any" id="${boxId}-${m.id}"
               value="${vide ? "" : v}" placeholder="—">
        ${m.unit ? `<span class="sa-unit">${escHtml(m.unit)}</span>` : ""}
      </div>
    </div>`;
  }).join("");
}

function saReadFields(boxId) {
  const out = {};
  SA_METRICS.forEach(m => {
    const el = document.getElementById(`${boxId}-${m.id}`);
    if (!el) return;
    const raw = (el.value || "").trim();
    if (raw === "") return;
    const n = parseFloat(raw.replace(",", "."));
    if (!isNaN(n)) out[m.id] = n;
  });
  return out;
}

async function saSaveImport() {
  const date = document.getElementById("sa-imp-date").value;
  if (!date) { showToastModern("Indique la date de la pesée", "warn"); return; }
  const vals = saReadFields("sa-imp-fields");
  if (!Object.keys(vals).length) { showToastModern("Aucune valeur à enregistrer", "warn"); return; }

  const doublon = saMesures().find(m => m.date === date);
  if (doublon && !(await confirmer("Enregistrer une seconde pesée ce jour-là ?", { texte: "Une pesée existe déjà au " + date + ".", ok: "Enregistrer" }))) return;

  const mesure = Object.assign({
    id: saNextId("mesure"),
    date,
    time: document.getElementById("sa-imp-time").value || "",
    source: "ocr",
    note: "",
  }, vals);
  SA.mesures.push(mesure);
  if (await saSave()) {
    closeOv("ov-sa-import");
    showToastModern("Pesée enregistrée", "ok");
    saRenderAll();
    if (typeof homeRender === "function") homeRender();
  }
}

/* ── Pesée manuelle / édition ──────────────────────────────────────────── */

function saOpenMesure(id) {
  if (!SA) return;
  _saEditId = id;
  const m = id ? saMesures().find(x => x.id === id) : null;
  document.getElementById("sa-mes-title").textContent = m ? "Modifier la pesée" : "Nouvelle pesée";
  document.getElementById("sa-mes-date").value = m ? m.date : todayISO();
  document.getElementById("sa-mes-time").value = m ? (m.time || "") : "";
  document.getElementById("sa-mes-note").value = m ? (m.note || "") : "";
  document.getElementById("sa-mes-del").style.display = m ? "" : "none";
  saFillFields("sa-mes-fields", m || {}, []);
  document.getElementById("ov-sa-mesure").classList.add("open");
}

async function saSaveMesure() {
  const date = document.getElementById("sa-mes-date").value;
  if (!date) { showToastModern("Indique la date", "warn"); return; }
  const vals = saReadFields("sa-mes-fields");
  if (!Object.keys(vals).length) { showToastModern("Renseigne au moins une mesure", "warn"); return; }
  const base = {
    date,
    time: document.getElementById("sa-mes-time").value || "",
    note: document.getElementById("sa-mes-note").value || "",
  };
  if (_saEditId) {
    const i = SA.mesures.findIndex(x => x.id === _saEditId);
    if (i >= 0) {
      const src = SA.mesures[i].source || "manuel";
      SA.mesures[i] = Object.assign({ id: _saEditId, source: src }, base, vals);
    }
  } else {
    SA.mesures.push(Object.assign({ id: saNextId("mesure"), source: "manuel" }, base, vals));
  }
  if (await saSave()) {
    closeOv("ov-sa-mesure");
    showToastModern("Pesée enregistrée", "ok");
    saRenderAll();
    if (typeof homeRender === "function") homeRender();
  }
}

async function saDeleteMesure() {
  if (!_saEditId) return;
  if (!(await confirmer("Supprimer cette pesée ?", { ok: "Supprimer" }))) return;
  SA.mesures = SA.mesures.filter(x => x.id !== _saEditId);
  if (await saSave()) {
    closeOv("ov-sa-mesure");
    showToastModern("Pesée supprimée", "ok");
    saRenderAll();
  }
}

/* ── Objectifs ─────────────────────────────────────────────────────────── */

/**
 * Avancement : distance parcourue / distance totale.
 * Perte et gain se calculent pareil, le signe de l'écart s'en charge.
 */
function saGoalProgress(g) {
  const serie = saSorted().filter(m => m[g.metric] !== undefined && m[g.metric] !== null);
  const current = serie.length ? serie[serie.length - 1][g.metric] : null;
  let start = (g.start === undefined || g.start === null || g.start === "") ? null : Number(g.start);
  if (start === null) {
    const avant = g.createdAt ? serie.filter(m => m.date <= g.createdAt.slice(0, 10)) : [];
    start = avant.length ? avant[avant.length - 1][g.metric]
          : (serie.length ? serie[0][g.metric] : null);
  }
  if (current === null || start === null) return { pct: 0, current, start, done: false };
  const total = Number(g.target) - start;
  if (Math.abs(total) < 1e-9) return { pct: 100, current, start, done: true };
  const fait = current - start;
  const pct = Math.max(0, Math.min(100, (fait / total) * 100));
  const done = total < 0 ? (current <= g.target) : (current >= g.target);
  return { pct, current, start, done };
}

function saRenderGoals() {
  const box = document.getElementById("sa-goals-body");
  if (!box) return;
  const gs = saGoals();
  if (!gs.length) {
    box.innerHTML = `<div class="m-empty">${pilouVide("pensif", "sante")}Aucun objectif.
      Par exemple : atteindre 75 kg, ou descendre à 18 % de masse grasse.</div>`;
    return;
  }
  box.innerHTML = gs.map(g => {
    const m = saMetric(g.metric);
    const p = saGoalProgress(g);
    const reste = (p.current !== null) ? Math.abs(Number(g.target) - p.current) : null;
    let ech = "";
    if (g.date) {
      const j = dashJours(g.date);   // jours de calendrier, pas tranches de 24 h
      ech = j >= 0 ? `J−${j}` : `échéance dépassée de ${Math.abs(j)} j`;
    }
    return `<div class="sa-goal${p.done ? " done" : ""}">
      <div class="sa-goal-top">
        <span class="sa-goal-name">${escHtml(m.label || g.metric)} → ${escHtml(saFmt(g.metric, g.target))}</span>
        <span class="sa-goal-num">${p.done ? "✓ atteint" : saFmt(g.metric, p.current)}</span>
        <div style="flex:1"></div>
        <button class="btn btn-ghost btn-sm" style="font-size:10px;padding:2px 7px"
                onclick="saOpenGoal('${escHtml(g.id)}')" aria-label="Modifier"><i class="ph ph-pencil-simple"></i></button>
      </div>
      <div class="sa-goal-bar"><div class="sa-goal-fill" style="width:${p.pct.toFixed(1)}%"></div></div>
      <div class="sa-goal-foot">
        <span>${p.start !== null ? "départ " + escHtml(saFmt(g.metric, p.start)) : "—"}
              · ${p.pct.toFixed(0)} % du chemin</span>
        <span>${p.done ? "objectif atteint"
                 : (reste !== null ? "reste " + escHtml(saFmt(g.metric, reste)) : "")}
              ${ech ? " · " + escHtml(ech) : ""}</span>
      </div>
      ${g.note ? `<div class="m-note" style="margin:8px 0 0">${escHtml(g.note)}</div>` : ""}
    </div>`;
  }).join("");
}

function saOpenGoal(id) {
  if (!SA) return;
  _saGoalId = id;
  const g = id ? saGoals().find(x => x.id === id) : null;
  const sel = document.getElementById("sa-goal-metric");
  sel.innerHTML = SA_METRICS.map(m =>
    `<option value="${escHtml(m.id)}">${escHtml(m.label)}${m.unit ? " (" + escHtml(m.unit) + ")" : ""}</option>`).join("");
  sel.value = g ? g.metric : "poids";
  document.getElementById("sa-goal-title").textContent = g ? "Modifier l'objectif" : "Nouvel objectif";
  document.getElementById("sa-goal-target").value = g ? g.target : "";
  document.getElementById("sa-goal-start").value  = (g && g.start !== null && g.start !== undefined) ? g.start : "";
  document.getElementById("sa-goal-date").value   = g ? (g.date || "") : "";
  document.getElementById("sa-goal-note").value   = g ? (g.note || "") : "";
  document.getElementById("sa-goal-del").style.display = g ? "" : "none";
  saGoalMetricChanged();
  document.getElementById("ov-sa-goal").classList.add("open");
}

/** Pré-remplit le départ avec la dernière valeur connue de la mesure choisie. */
function saGoalMetricChanged() {
  const mid = document.getElementById("sa-goal-metric").value;
  const inp = document.getElementById("sa-goal-start");
  if (!inp || inp.value !== "") return;
  const last = saLast();
  if (last && last[mid] !== undefined && last[mid] !== null) inp.placeholder = String(last[mid]);
}

async function saSaveGoal() {
  const metric = document.getElementById("sa-goal-metric").value;
  const target = parseFloat((document.getElementById("sa-goal-target").value || "").replace(",", "."));
  if (isNaN(target)) { showToastModern("Indique la valeur à atteindre", "warn"); return; }
  const startRaw = (document.getElementById("sa-goal-start").value || "").trim();
  const start = startRaw === "" ? null : parseFloat(startRaw.replace(",", "."));
  const base = {
    metric, target,
    start: (start === null || isNaN(start)) ? null : start,
    date: document.getElementById("sa-goal-date").value || "",
    note: document.getElementById("sa-goal-note").value || "",
  };
  if (_saGoalId) {
    const i = SA.goals.findIndex(x => x.id === _saGoalId);
    if (i >= 0) SA.goals[i] = Object.assign({}, SA.goals[i], base);
  } else {
    SA.goals.push(Object.assign({
      id: saNextId("goal"), status: "active",
      createdAt: todayISO(),
    }, base));
  }
  if (await saSave()) {
    closeOv("ov-sa-goal");
    showToastModern("Objectif enregistré", "ok");
    saRenderGoals();
  }
}

async function saDeleteGoal() {
  if (!_saGoalId) return;
  if (!(await confirmer("Supprimer cet objectif ?", { ok: "Supprimer" }))) return;
  SA.goals = SA.goals.filter(x => x.id !== _saGoalId);
  if (await saSave()) {
    closeOv("ov-sa-goal");
    showToastModern("Objectif supprimé", "ok");
    saRenderGoals();
  }
}

/* ── Navigation ────────────────────────────────────────────────────────── */

(function patchGoTabSante() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "sa-suivi" && n !== "sa-mesures" && n !== "sa-goals") return;
    if (!_saBootstrapped) { saBootstrap(); return; }
    if (n === "sa-suivi")   { saRenderKpis(); saRenderCharts(); saRenderGrid(); }
    if (n === "sa-mesures") saRenderHist();
    if (n === "sa-goals")   saRenderGoals();
  };
})();

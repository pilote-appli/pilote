/* Module Pense-bête (docs/modules/taches.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE PENSE-BÊTE (« Tâches » du 12/11/2026 à la 4.4.72) — docs/modules/taches.md
   Données : taches.json via le pont (load_taches / save_taches). Tout se
   calcule ici, Python ne fait que garder le fichier.
   Une tâche : {id, titre, note, echeance, priorite 0|1|2, projet, recurrence
   ""|jour|semaine|mois|an, fait (date cochée), cree}. Une tâche récurrente
   cochée repart à sa prochaine échéance ; la date est notée dans TC.faites
   (bilan de l'année). Les tâches du jour vont aussi dans l'Agenda (agDuJour),
   et toutes sur la tuile Pense-bête de l'accueil (dashNotesTuile).
   ══════════════════════════════════════════════════════════════════════════ */

let TC = null;
let _tcBootstrapped = false;
let _tcFiltre = "";          // projet affiché ("" = tous)
let _tcEditId = null;

const TC_PRIO = [
  { nom: "Normale", cls: "" },
  { nom: "Haute",   cls: "tc-p1" },
  { nom: "Urgente", cls: "tc-p2" },
];
const TC_REC = { "": "Jamais", jour: "Chaque jour", semaine: "Chaque semaine", mois: "Chaque mois", an: "Chaque année" };

function tcApi() { return window.pywebview && window.pywebview.api && window.pywebview.api.load_taches ? window.pywebview.api : null; }

async function tcBootstrap() {
  if (_tcBootstrapped) return;
  const api = tcApi();
  if (!api) return;
  try {
    const r = await api.load_taches();
    if (!r || !r.ok) { console.warn("[taches] load KO", r); return; }
    TC = r.data;
    TC.taches = TC.taches || []; TC.projets = TC.projets || []; TC.faites = TC.faites || {};
    TC._nid = TC._nid || { tache: 1 };
    _tcBootstrapped = true;
  } catch (e) { console.warn("[taches] load KO", e); return; }
  tcRender();
  if (typeof homeRender === "function") homeRender();
}

async function tcPersist() {
  const api = tcApi();
  if (!TC || !api) return;
  try {
    const r = await api.save_taches(TC);
    if (r && !r.ok) showToastModern("Tâches non enregistrées : " + (r.error || "?"), "err");
  } catch (e) { showToastModern("Tâches non enregistrées", "err"); }
}

/** Après chaque changement : le fichier, la section, l'accueil, l'agenda */
function tcChange() {
  tcPersist();
  tcRender();
  if (typeof homeRender === "function") homeRender();
  const ovPb = document.getElementById("ov-dash-notes");
  if (ovPb && ovPb.classList.contains("open")) dashNotesRenderListe();
  if (typeof agDessinerGrille === "function" && document.getElementById("ag-cal-grid")) {
    try { agDessinerGrille(); } catch (e) {}
  }
}

function tcAFaire() { return TC ? TC.taches.filter(t => !t.fait) : []; }
function tcEnRetard() { const auj = todayISO(); return tcAFaire().filter(t => t.echeance && t.echeance < auj); }

/** Plus urgente d'abord, puis la plus proche, puis la plus ancienne */
function tcTri(a, b) {
  return (b.priorite || 0) - (a.priorite || 0)
      || (a.echeance || "9999").localeCompare(b.echeance || "9999")
      || (a.id - b.id);
}

/** Date + n jours, semaines, mois ou années (le 31 reste en fin de mois) */
function tcDecaler(iso, rec) {
  const d = spParseISO(iso);
  if (rec === "jour") d.setDate(d.getDate() + 1);
  else if (rec === "semaine") d.setDate(d.getDate() + 7);
  else {
    const j = d.getDate();
    d.setDate(1);
    if (rec === "mois") d.setMonth(d.getMonth() + 1); else d.setFullYear(d.getFullYear() + 1);
    const fin = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(j, fin));
  }
  return spDateISO(d);
}

function tcCocher(id) {
  const t = TC && TC.taches.find(x => x.id === id);
  if (!t) return;
  const auj = todayISO();
  if (t.fait) { t.fait = ""; tcChange(); return; }
  if (t.recurrence) {
    // Elle repart : prochaine échéance après aujourd'hui
    (TC.faites[t.id] = TC.faites[t.id] || []).push(auj);
    let n = tcDecaler(t.echeance || auj, t.recurrence);
    while (n <= auj) n = tcDecaler(n, t.recurrence);
    t.echeance = n;
    showToastModern("Faite. Prochaine fois : " + dashDateCourte(n), "ok");
  } else {
    t.fait = auj;
  }
  tcChange();
}

/** « aujourd'hui », « demain », « hier », « il y a 3 j », « ven. 14 nov. » */
function tcQuand(iso) {
  if (!iso) return "";
  const j = dashJours(iso);
  if (j === 0) return "aujourd'hui";
  if (j === 1) return "demain";
  if (j === -1) return "hier";
  if (j < 0) return "il y a " + (-j) + " j";
  return dashDateCourte(iso);
}

function tcLigneHtml(t) {
  const retard = t.echeance && !t.fait && t.echeance < todayISO();
  const p = TC_PRIO[t.priorite || 0] || TC_PRIO[0];
  return `<div class="tc-ligne${t.fait ? " tc-fait" : ""} ${p.cls}">
    <input type="checkbox" class="tc-case" ${t.fait ? "checked" : ""} aria-label="Cocher « ${escHtml(t.titre)} »"
           onclick="event.stopPropagation();tcCocher(${Number(t.id)})">
    <button type="button" class="tc-corps" onclick="tcOuvrir(${Number(t.id)})">
      <span class="tc-titre">${p.cls ? `<i class="ph ph-flag tc-drap" title="Priorité ${escHtml(p.nom.toLowerCase())}"></i>` : ""}${escHtml(t.titre)}</span>
      ${t.note ? `<span class="tc-note">${escHtml(t.note)}</span>` : ""}
    </button>
    ${t.projet ? `<span class="m-tag tc-projet">${escHtml(t.projet)}</span>` : ""}
    ${t.recurrence ? `<i class="ph ph-repeat tc-rec" title="${escHtml(TC_REC[t.recurrence] || "")}"></i>` : ""}
    <span class="tc-date${retard ? " tc-retard" : ""}">${escHtml(t.fait ? "faite " + tcQuand(t.fait) : tcQuand(t.echeance))}</span>
  </div>`;
}

function tcGroupeHtml(titre, liste, cls) {
  if (!liste.length) return "";
  return `<div class="card tc-groupe ${cls || ""}"><div class="card-h"><span class="card-t">${escHtml(titre)}</span>
    <span class="tc-nb">${liste.length}</span></div><div class="tc-liste">${liste.map(tcLigneHtml).join("")}</div></div>`;
}

function tcFiltrer(l) { return _tcFiltre ? l.filter(t => (t.projet || "") === _tcFiltre) : l; }

function tcRenderFiltres() {
  const box = document.getElementById("tc-filtres");
  if (!box || !TC) return;
  const projets = [...new Set(TC.projets.concat(TC.taches.map(t => t.projet).filter(Boolean)))];
  if (_tcFiltre && !projets.includes(_tcFiltre)) _tcFiltre = "";
  box.innerHTML = projets.length ? ["", ...projets].map(p =>
    `<button type="button" class="ac-chip${p === _tcFiltre ? " active" : ""}" onclick="_tcFiltre=${escHtml(JSON.stringify(p))};tcRender()">${escHtml(p || "Tout")}</button>`).join("") : "";
}

function tcRender() {
  if (!TC) return;
  tcRenderFiltres();
  const box = document.getElementById("tc-corps");
  if (box) {
    const auj = todayISO();
    const fin7 = spDateISO(new Date(Date.now() + 7 * 864e5));
    const l = tcFiltrer(tcAFaire()).sort(tcTri);
    const retard = l.filter(t => t.echeance && t.echeance < auj);
    const jour = l.filter(t => t.echeance === auj);
    const semaine = l.filter(t => t.echeance > auj && t.echeance <= fin7);
    const plusTard = l.filter(t => t.echeance > fin7);
    const sansDate = l.filter(t => !t.echeance);
    box.innerHTML = l.length
      ? tcGroupeHtml("En retard", retard, "tc-g-retard") + tcGroupeHtml("Aujourd'hui", jour)
        + tcGroupeHtml("Les 7 prochains jours", semaine) + tcGroupeHtml("Plus tard", plusTard)
        + tcGroupeHtml("Sans date", sansDate)
      : `<div class="card"><div class="m-empty">${typeof pilouVide === "function" ? pilouVide("joyeux", "postits") : ""}
          Rien à faire${_tcFiltre ? " dans « " + escHtml(_tcFiltre) + " »" : ""}. Ajoute une tâche avec le bouton du haut.</div></div>`;
  }
  const faites = document.getElementById("tc-faites");
  if (faites) {
    const l = tcFiltrer(TC.taches.filter(t => t.fait)).sort((a, b) => b.fait.localeCompare(a.fait));
    faites.innerHTML = l.length
      ? `<div class="card"><div class="tc-liste">${l.map(tcLigneHtml).join("")}</div></div>
         <p class="tc-aide">Décoche une tâche pour la remettre à faire. Les tâches qui reviennent (chaque jour, chaque mois…) ne s'affichent pas ici : cochées, elles repartent à leur prochaine date.</p>`
      : `<div class="card"><div class="m-empty">${typeof pilouVide === "function" ? pilouVide("endormi", "postits") : ""}Aucune tâche faite pour l'instant.</div></div>`;
  }
}

/* ── Fenêtre d'une tâche ─────────────────────────────────────────────────── */

function tcOuvrir(id, echeance) {
  if (!TC) { showToastModern("Les tâches ne sont pas encore chargées", "warn"); return; }
  const t = id ? TC.taches.find(x => x.id === id) : null;
  _tcEditId = t ? t.id : null;
  document.getElementById("tc-ov-titre").textContent = t ? "Modifier la tâche" : "Nouvelle tâche";
  document.getElementById("tc-f-titre").value = t ? t.titre : "";
  document.getElementById("tc-f-date").value = t ? (t.echeance || "") : (echeance === undefined ? todayISO() : echeance);
  document.getElementById("tc-f-prio").value = String(t ? (t.priorite || 0) : 0);
  document.getElementById("tc-f-projet").value = t ? (t.projet || "") : (_tcFiltre || "");
  document.getElementById("tc-f-rec").value = t ? (t.recurrence || "") : "";
  document.getElementById("tc-f-note").value = t ? (t.note || "") : "";
  document.getElementById("tc-f-projets").innerHTML = [...new Set(TC.projets.concat(TC.taches.map(x => x.projet).filter(Boolean)))]
    .map(p => `<option value="${escHtml(p)}">`).join("");
  document.getElementById("tc-f-suppr").style.display = t ? "" : "none";
  const ov = document.getElementById("ov-tc");
  if (document.querySelector(".ov.open")) openOvTop("ov-tc"); else ov.classList.add("open");
  setTimeout(() => document.getElementById("tc-f-titre").focus(), 30);
}

function tcEnregistrer() {
  const titre = document.getElementById("tc-f-titre").value.trim();
  if (!titre) { showToastModern("Donne un nom à la tâche", "warn"); document.getElementById("tc-f-titre").focus(); return; }
  const rec = document.getElementById("tc-f-rec").value;
  let echeance = document.getElementById("tc-f-date").value || "";
  if (rec && !echeance) echeance = todayISO();   // une tâche qui revient a besoin d'un point de départ
  const projet = document.getElementById("tc-f-projet").value.trim().slice(0, 40);
  const champs = { titre: titre.slice(0, 200), echeance, recurrence: rec, projet,
                   priorite: Number(document.getElementById("tc-f-prio").value) || 0,
                   note: document.getElementById("tc-f-note").value.trim().slice(0, 1000) };
  if (_tcEditId) Object.assign(TC.taches.find(x => x.id === _tcEditId) || {}, champs);
  else tcNouvelle(champs);
  if (projet && !TC.projets.includes(projet)) TC.projets.push(projet);
  closeOv("ov-tc");
  tcChange();
}

/** Une nouvelle tâche (fenêtre de la tâche, ou fenêtre du Pense-bête de l'accueil) */
function tcNouvelle(champs) {
  const id = Number(TC._nid.tache) || 1;
  TC._nid.tache = id + 1;
  TC.taches.push(Object.assign({ id, fait: "", cree: todayISO() }, champs));
}

async function tcSupprimer() {
  const t = TC && TC.taches.find(x => x.id === _tcEditId);
  if (!t || !(await confirmer("Supprimer « " + t.titre + " » ?", { ok: "Supprimer" }))) return;
  TC.taches = TC.taches.filter(x => x.id !== t.id);
  delete TC.faites[t.id];
  closeOv("ov-tc");
  tcChange();
}

/* ── Tuiles d'accueil ────────────────────────────────────────────────────── */

function dashTcLignes(l) {
  return `<div class="dash-tcs">${l.slice(0, 3).map(t => `<label class="dash-tc" onclick="event.stopPropagation()">
      <input type="checkbox" onchange="tcCocher(${Number(t.id)})"><span>${escHtml(t.titre)}</span>
      ${t.echeance && t.echeance < todayISO() ? `<em>${escHtml(tcQuand(t.echeance))}</em>` : ""}</label>`).join("")}</div>`;
}

function dashTcRetard() {
  if (!_tcBootstrapped) return null;
  const l = tcEnRetard().sort(tcTri);
  if (!l.length) return null;   // rien en retard : la tuile s'efface
  return { lbl: "Tâches en retard", val: String(l.length), vizCls: "dash-viz-haut", go: "Voir le pense-bête",
           sub: l.length > 1 ? "tâches à rattraper" : "tâche à rattraper", viz: dashTcLignes(l) };
}

(function patchGoTabTaches() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "tc-liste" && n !== "tc-faites") return;
    if (!_tcBootstrapped) { tcBootstrap(); return; }
    tcRender();
  };
})();

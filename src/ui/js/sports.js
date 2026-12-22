/* Module Sports (docs/modules/sports.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE SPORTS — agenda, routines, objectifs, statistiques
   Donnees : <app_dir>/sports.json via pywebview (load_sports / save_sports)
   ══════════════════════════════════════════════════════════════════════════ */

let SP = null;                       // etat sportif charge depuis le disque
let _spBootstrapped = false;
let _spMonth      = { year: new Date().getFullYear(), month: new Date().getMonth() };
let _spStatsYear  = new Date().getFullYear();
let _spStatsUnit  = "h";
let _spCharts     = { month: null, sport: null };

// Edition en cours
let _spEditingId   = null;
let _spSport       = "course";
let _spGroups      = [];
let _spGoalKind    = "perf";
let _spEditingGoal = null;

// Catalogue par defaut (ecrase par celui renvoye par Python au chargement)
let SP_CATALOG = [
  { id: "course",   label: "Course à pied / Trail", icon: "🏃", color: "#d97706", fields: ["distance_km","duration","elevation","subtype"] },
  { id: "velo",     label: "Vélo / Home trainer",   icon: "🚴", color: "#2563eb", fields: ["distance_km","duration","elevation"] },
  { id: "natation", label: "Natation",              icon: "🏊", color: "#0891b2", fields: ["distance_m","duration","lieu"] },
  { id: "muscu",    label: "Musculation / Renfo",   icon: "💪", color: "#7c3aed", fields: ["duration","groups","routine"] },
  { id: "foot",     label: "Football",              icon: "⚽", color: "#16a34a", fields: ["duration","kind"] },
  { id: "rando",    label: "Randonnée",             icon: "🥾", color: "#65a30d", fields: ["distance_km","duration","elevation","subtype"] },
  { id: "autre",    label: "Autre",                 icon: "🥋", color: "#71717a", fields: ["duration"] },
];

// Sports du catalogue livre avec l'app (sans les sports perso)
let SP_BASE_CATALOG = SP_CATALOG.slice();

// Champs qu'un sport peut demander a la saisie (ecrase par Python au chargement)
let SP_FIELD_CATALOG = [
  { id: "duration",    label: "Durée",               hint: "en heures et minutes" },
  { id: "distance_km", label: "Distance (km)",       hint: "décimales autorisées" },
  { id: "distance_m",  label: "Distance (m)",        hint: "comme la natation" },
  { id: "elevation",   label: "Dénivelé +",          hint: "en mètres" },
  { id: "subtype",     label: "Type de séance",      hint: "liste que tu remplis toi-même" },
  { id: "kind",        label: "Entraînement / Match", hint: "comme le football" },
  { id: "lieu",        label: "Lieu",                hint: "eau libre / bassin 25 / bassin 50" },
  { id: "routine",     label: "Routine",             hint: "circuit nommé réutilisable" },
  { id: "groups",      label: "Groupes musculaires", hint: "comme la musculation" },
];

const SP_SPORT_EMOJIS = ["🏃","🚴","🏊","💪","⚽","🥾","🎾","🏀","🏐","🥊",
                         "🥋","🛹","⛷️","🧗","🧘","🕺","⛳","🏓","🚣","🏇"];
const SP_SPORT_COLORS = ["#d97706","#dc2626","#db2777","#7c3aed","#2563eb",
                         "#0891b2","#0d9488","#16a34a","#65a30d","#71717a"];

const SP_GROUPS = ["Pectoraux","Dos","Épaules","Bras","Abdos","Jambes","Fessiers","Gainage","Full body"];
const SP_MONTHS = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const SP_DOWS   = ["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"];
const SP_LIEUX  = { libre: "Eau libre", "25": "Bassin 25 m", "50": "Bassin 50 m" };

/* ── Helpers ─────────────────────────────────────────────────────────────── */

function spSportById(id) {
  return SP_CATALOG.find(s => s.id === id)
      || SP_CATALOG.find(s => s.id === "autre")
      || SP_CATALOG[SP_CATALOG.length - 1];
}
/** Sports ajoutes par l'utilisateur. */
function spCustomSports() {
  if (!SP) return [];
  if (!Array.isArray(SP.customSports)) SP.customSports = [];
  return SP.customSports;
}
/** Catalogue effectif = sports livres + sports perso (perso a la fin). */
function spRebuildCatalog() {
  const base = SP_BASE_CATALOG.filter(x => x.id !== "autre");
  const autre = SP_BASE_CATALOG.find(x => x.id === "autre");
  SP_CATALOG = base.concat(spCustomSports()).concat(autre ? [autre] : []);
}
function spHasField(sportId, f) { return (spSportById(sportId).fields || []).includes(f); }
function spNum(v) { const n = Number(v); return isFinite(n) ? n : 0; }

function spDateISO(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function spParseISO(iso) {
  const p = String(iso || "").split("-");
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}
function spFmtDur(min) {
  min = Math.round(spNum(min));
  if (!min) return "—";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? h + " h " + String(m).padStart(2, "0") : h + " h") : m + " min";
}
function spFmtNum(n, dec) {
  return spNum(n).toLocaleString("fr-FR", { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
}
/** Distance d'une seance ramenee en km (la natation est saisie en metres). */
function spDistKm(s) {
  if (!s) return 0;
  return spHasField(s.sport, "distance_m") ? spNum(s.distance) / 1000 : spNum(s.distance);
}
function spSessions() { return (SP && Array.isArray(SP.sessions)) ? SP.sessions : []; }
/** Début du suivi : la première séance saisie ("YYYY-MM-DD"), null s'il n'y
    en a aucune. Avant elle, une période vide n'est pas « zéro sport » mais
    un temps où Pilote n'était pas encore utilisé : on ne compare pas avec. */
function spTrackStart() {
  let d0 = null;
  spSessions().forEach(s => { const d = String(s.date || ""); if (d && (!d0 || d < d0)) d0 = d; });
  return d0;
}
function spFmtDayMonth(iso) {
  return spParseISO(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
function spSessionsOn(iso) {
  return spSessions().filter(s => s.date === iso)
    .sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
}
function spRoutines() { return (SP && Array.isArray(SP.routines)) ? SP.routines : []; }
function spRoutineName(id) {
  const r = spRoutines().find(x => String(x.id) === String(id));
  return r ? r.name : "";
}
/** Types de seance modifiables, par sport. */
function spSubtypes(sportId) {
  if (!SP) return [];
  SP.subtypes = SP.subtypes || {};
  if (!Array.isArray(SP.subtypes[sportId])) SP.subtypes[sportId] = [];
  return SP.subtypes[sportId];
}

/** Resume court affiche dans la liste du jour. */
function spSummary(s) {
  const bits = [];
  if (spNum(s.duration)) bits.push(spFmtDur(s.duration));
  if (spHasField(s.sport, "distance_m") && spNum(s.distance)) bits.push(spFmtNum(s.distance) + " m");
  else if (spNum(s.distance)) bits.push(spFmtNum(s.distance, 1) + " km");
  if (spNum(s.elevation)) bits.push("+" + spFmtNum(s.elevation) + " m");
  if (s.subtype) bits.push(s.subtype);
  if (spHasField(s.sport, "kind") && s.kind) bits.push(s.kind === "match" ? "Match" : "Entraînement");
  if (spHasField(s.sport, "lieu") && s.lieu) bits.push(SP_LIEUX[String(s.lieu)] || s.lieu);
  if (spHasField(s.sport, "routine") && s.routineId) {
    const n = spRoutineName(s.routineId);
    if (n) bits.push(n);
  }
  if (spHasField(s.sport, "groups") && (s.groups || []).length) bits.push(s.groups.join(", "));
  return bits.join(" · ");
}

/** Allure (course) ou vitesse moyenne (velo), si calculable. */
function spPace(s) {
  const km = spDistKm(s), min = spNum(s.duration);
  if (!km || !min) return "";
  if (s.sport === "velo") return (km / (min / 60)).toFixed(1).replace(".", ",") + " km/h";
  const p = min / km, pm = Math.floor(p), ps = Math.round((p - pm) * 60);
  return pm + "'" + String(ps).padStart(2, "0") + "\"/km";
}

/* ── Chargement / sauvegarde ─────────────────────────────────────────────── */

async function spLoad() {
  if (!(window.pywebview && window.pywebview.api && window.pywebview.api.load_sports)) return false;
  try {
    const r = await window.pywebview.api.load_sports();
    if (!r || !r.ok) { console.warn("[sports] load KO", r); return false; }
    SP = r.data;
    if (Array.isArray(r.catalog) && r.catalog.length) SP_BASE_CATALOG = r.catalog;
    if (Array.isArray(r.fieldCatalog) && r.fieldCatalog.length) SP_FIELD_CATALOG = r.fieldCatalog;
    spRebuildCatalog();
    return true;
  } catch (e) { console.warn("[sports] load KO", e); return false; }
}

async function spPersist() {
  if (!SP) return;
  if (!(window.pywebview && window.pywebview.api && window.pywebview.api.save_sports)) return;
  try {
    const r = await window.pywebview.api.save_sports(SP);
    if (r && !r.ok) showToastModern("Sauvegarde sport échouée : " + (r.error || "?"), "err");
  } catch (e) { showToastModern("Sauvegarde sport échouée", "err"); }
}

function spNextId(kind) {
  SP._nid = SP._nid || {};
  const n = spNum(SP._nid[kind]) || 1;
  SP._nid[kind] = n + 1;
  return n;
}

/* ── Agenda ──────────────────────────────────────────────────────────────── */

function spChangeMonth(delta) {
  let m = _spMonth.month + delta, y = _spMonth.year;
  while (m < 0)  { m += 12; y--; }
  while (m > 11) { m -= 12; y++; }
  _spMonth = { year: y, month: m };
  spRenderAgenda();
}

function spGoToday() {
  const d = new Date();
  _spMonth = { year: d.getFullYear(), month: d.getMonth() };
  spRenderAgenda();
}

function spRenderAgenda() {
  if (!SP) return;
  const lbl = document.getElementById("sp-month-lbl");
  if (lbl) lbl.textContent = SP_MONTHS[_spMonth.month] + " " + _spMonth.year;
  spRenderInjuryBanner();
  spRenderMonthKpis();
  spRenderCalendar();
}

function spMonthSessions(y, m) {
  const pre = y + "-" + String(m + 1).padStart(2, "0") + "-";
  return spSessions().filter(s => String(s.date || "").startsWith(pre));
}
function spYearSessions(y) {
  return spSessions().filter(s => String(s.date || "").startsWith(String(y)));
}

function spTotals(list) {
  return list.reduce((t, s) => {
    t.n++;
    t.min  += spNum(s.duration);
    t.km   += spDistKm(s);
    t.elev += spNum(s.elevation);
    return t;
  }, { n: 0, min: 0, km: 0, elev: 0 });
}

/** "+2 h 30 vs mois prec." — le delta le plus lisible possible. */
function spDelta(cur, prev, kind, ref) {
  if (!prev && !cur) return "—";
  const d = cur - prev, sign = d >= 0 ? "+" : "−";
  const v = kind === "dur" ? spFmtDur(Math.abs(d))
          : kind === "km"  ? spFmtNum(Math.abs(d), 1) + " km"
          :                  spFmtNum(Math.abs(d)) + (kind === "elev" ? " m" : "");
  return sign + v + " vs " + ref;
}

function spRenderMonthKpis() {
  const box = document.getElementById("sp-month-kpis");
  if (!box) return;
  const t = spTotals(spMonthSessions(_spMonth.year, _spMonth.month));
  let pm = _spMonth.month - 1, py = _spMonth.year;
  if (pm < 0) { pm = 11; py--; }
  const p = spTotals(spMonthSessions(py, pm));
  const ref = SP_MONTHS[pm].slice(0, 4) + ".";
  const yearMin = spTotals(spYearSessions(_spMonth.year)).min;

  // Mois précédent entièrement avant la première séance : rien à comparer
  const debut = spTrackStart();
  const finMois = spDateISO(new Date(_spMonth.year, _spMonth.month + 1, 0));
  const sansRef = !debut ? "—"
    : finMois < debut ? "avant le début du suivi"
    : spDateISO(new Date(py, pm + 1, 0)) < debut ? "premier mois suivi" : null;
  const delta = (cur, prev, kind) => sansRef || spDelta(cur, prev, kind, ref);
  const depuis = (debut && debut.startsWith(String(_spMonth.year)) && debut > _spMonth.year + "-01-01")
    ? "depuis le " + spFmtDayMonth(debut) : "depuis le 1ᵉʳ janvier";

  const jBlesse = spInjuryDays(spDateISO(new Date(_spMonth.year, _spMonth.month, 1)), finMois);

  box.innerHTML = `
    <div class="mkpi accent"><span class="mkpi-lbl">Temps de sport</span>
      <span class="mkpi-val">${spFmtDur(t.min)}</span>
      <span class="mkpi-sub">${delta(t.min, p.min, "dur")}${jBlesse ? ` · <span class="sp-inj-txt"><i class="ph ph-bandaids"></i> ${spFmtJours(jBlesse)} blessé</span>` : ""}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Cumul ${_spMonth.year}</span>
      <span class="mkpi-val">${spFmtDur(yearMin)}</span>
      <span class="mkpi-sub">${depuis}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Séances</span>
      <span class="mkpi-val">${t.n}</span>
      <span class="mkpi-sub">${delta(t.n, p.n, "n")}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Distance</span>
      <span class="mkpi-val">${spFmtNum(t.km, 1)} km</span>
      <span class="mkpi-sub">${delta(t.km, p.km, "km")}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Dénivelé +</span>
      <span class="mkpi-val">${spFmtNum(t.elev)} m</span>
      <span class="mkpi-sub">${delta(t.elev, p.elev, "elev")}</span></div>`;
}

function spRenderCalendar() {
  const dows = document.getElementById("sp-cal-dows");
  const grid = document.getElementById("sp-cal-grid");
  if (!grid) return;
  if (dows) dows.innerHTML = SP_DOWS.map(d => `<div class="sp-dow">${d}</div>`).join("");

  const first = new Date(_spMonth.year, _spMonth.month, 1);
  const shift = (first.getDay() + 6) % 7;            // lundi = 0
  const start = new Date(_spMonth.year, _spMonth.month, 1 - shift);
  const todayISO = spDateISO(new Date());

  let html = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = spDateISO(d);
    const out = (d.getMonth() !== _spMonth.month);
    const list = spSessionsOn(iso);
    const blesse = spInjuriesOn(iso);

    // Une bulle par seance : juste l'emoji du sport, le detail est au clic
    let bubbles = list.slice(0, 4).map(s => {
      const sp = spSportById(s.sport);
      return `<span class="sp-bub" style="background:${sp.color}1f;border-color:${sp.color}55"
                    title="${escHtml(sp.label + (spSummary(s) ? " — " + spSummary(s) : ""))}">${sp.icon}</span>`;
    }).join("");
    if (list.length > 4) bubbles += `<span class="sp-bub sp-bub-more">+${list.length - 4}</span>`;

    html += `<div class="sp-day${out ? " out" : ""}${iso === todayISO ? " today" : ""}${blesse.length ? " inj" : ""}" onclick="spOpenDay('${iso}')"${blesse.length ? ` title="${escHtml("Blessé" + (blesse[0].zone ? " : " + blesse[0].zone : ""))}"` : ""}>
               <span class="sp-day-n">${d.getDate()}${blesse.length ? ' <i class="ph ph-bandaids sp-day-inj"></i>' : ""}</span>
               <div class="sp-bubs">${bubbles}</div>
               ${list.length ? `<span class="sp-day-dur">${spFmtDur(spTotals(list).min)}</span>` : ""}
             </div>`;
  }
  grid.innerHTML = html;

  const legend = document.getElementById("sp-cal-legend");
  if (legend) {
    const used = [...new Set(spMonthSessions(_spMonth.year, _spMonth.month).map(s => s.sport))];
    legend.innerHTML = used.map(id => {
      const sp = spSportById(id);
      return `<span style="margin-left:10px;font-size:11px;color:var(--txt2)">${sp.icon} ${escHtml(sp.label)}</span>`;
    }).join("");
  }
}

/* ── Modale : seances d'un jour ──────────────────────────────────────────── */

function spOpenDay(iso) {
  const list = spSessionsOn(iso);
  const d = spParseISO(iso);
  const t = spTotals(list);
  document.getElementById("sp-day-title").textContent =
    d.getDate() + " " + SP_MONTHS[d.getMonth()] + " " + d.getFullYear() +
    (list.length ? "  ·  " + spFmtDur(t.min) : "");

  const box = document.getElementById("sp-day-list");
  const blesse = spInjuriesOn(iso);
  box.innerHTML = blesse.map(spInjuryRow).join("") + (list.length ? list.map(s => {
    const sp = spSportById(s.sport);
    const pace = spPace(s);
    return `<div class="sp-srow">
      <div class="sp-sicon" style="background:${sp.color}22;color:${sp.color}">${sp.icon}</div>
      <div style="flex:1;min-width:0">
        <div class="sp-sname">${escHtml(sp.label)}${s.time ? ` <span class="m-tag">${escHtml(s.time)}</span>` : ""}${s.garminId ? ` <span class="m-tag ga-tag" title="Venue de la montre Garmin"><i class="ph ph-watch"></i> Garmin</span>` : ""}${s.corosId ? ` <span class="m-tag ga-tag" title="Venue de la montre Coros"><i class="ph ph-watch"></i> Coros</span>` : ""}${s.fitId ? ` <span class="m-tag ga-tag" title="Importée d'un fichier .fit"><i class="ph ph-file-arrow-down"></i> ${escHtml(s.marque || ".fit")}</span>` : ""}${s.record ? ` <span class="m-tag accent ga-tag" title="Record personnel d'après Garmin"><i class="ph ph-trophy"></i> Record</span>` : ""}</div>
        <div class="sp-smeta">${escHtml(spSummary(s) || "—")}${pace ? " · " + pace : ""}${s.fcMoy ? " · " + s.fcMoy + " bpm" : ""}${typeof gaEffet === "function" && gaEffet(s) ? " · " + escHtml(gaEffet(s)) : ""}</div>
        ${s.note ? `<div class="sp-snote">${escHtml(s.note)}</div>` : ""}
      </div>
      <div class="m-acts">
        <button class="m-iconbtn" title="Modifier" onclick="spOpenSession(${s.id}, null)"><i class="ph ph-pencil-simple"></i></button>
        <button class="m-iconbtn danger" title="Supprimer" onclick="spQuickDelete(${s.id}, '${iso}')"><i class="ph ph-x"></i></button>
      </div>
    </div>`;
  }).join("") : `<div class="m-empty">Aucune séance ce jour-là.</div>`);

  const btnInj = document.getElementById("sp-day-inj");
  btnInj.style.display = blesse.length ? "none" : "";
  btnInj.onclick = () => spOpenInjury(null, iso);
  document.getElementById("sp-day-add").onclick = () => { closeOv("ov-sp-day"); spOpenSession(null, iso); };
  document.getElementById("ov-sp-day").classList.add("open");
}

async function spQuickDelete(id, iso) {
  if (!(await confirmer("Supprimer cette séance ?", { ok: "Supprimer" }))) return;
  SP.sessions = spSessions().filter(x => x.id !== id);
  await spPersist();
  spRenderAll();
  spOpenDay(iso);
  showToastModern("Séance supprimée", "ok");
}

/* ── Modale : saisie d'une seance ────────────────────────────────────────── */

function spRenderPicker() {
  document.getElementById("sp-f-picker").innerHTML = SP_CATALOG.map(sp => `
    <button type="button" class="sp-pick${sp.id === _spSport ? " active" : ""}" onclick="spSetSport('${sp.id}')">
      <span class="sp-pick-ico">${sp.icon}</span><span>${escHtml(sp.label)}</span>
    </button>`).join("") + `
    <button type="button" class="sp-pick sp-pick-add" onclick="spOpenCustomSport(null)"
            title="Cr\u00e9er un sport et choisir les infos \u00e0 saisir">
      <span class="sp-pick-ico"><i class="ph ph-plus"></i></span><span>Ajouter un sport</span>
    </button>`;
}

/* ── Sports personnalises ─────────────────────────────────────────
   Un sport perso = un libelle, un emoji, une couleur, et la liste des champs
   que la saisie doit afficher. Les champs sont exactement ceux que les sports
   livres savent deja utiliser. */

let _spEditingSportId = null;
let _spSportFields    = ["duration"];
let _spSportEmoji     = "\u{1F3C5}";
let _spSportColor     = SP_SPORT_COLORS[0];

function spRenderCustomSports() {
  const box = document.getElementById("sp-sports-list");
  if (!box) return;
  const list = spCustomSports();
  box.innerHTML = list.length ? list.map(sp => {
    const used = spSessions().filter(x => x.sport === sp.id).length;
    const names = (sp.fields || []).map(f => {
      const d = SP_FIELD_CATALOG.find(x => x.id === f);
      return d ? d.label : f;
    }).join(" \u00b7 ");
    return `<div class="sp-srow">
      <div class="sp-sicon" style="background:${sp.color}22;color:${sp.color}">${sp.icon}</div>
      <div style="flex:1;min-width:0">
        <div class="sp-sname">${escHtml(sp.label)}
          ${used ? `<span class="m-tag">${used} s\u00e9ance${used > 1 ? "s" : ""}</span>` : ""}</div>
        <div class="sp-smeta">${escHtml(names || "aucun champ")}</div>
      </div>
      <div class="m-acts">
        <button class="m-iconbtn" title="Modifier" onclick="spOpenCustomSport('${sp.id}')"><i class="ph ph-pencil-simple"></i></button>
        <button class="m-iconbtn danger" title="Supprimer" onclick="spDeleteCustomSport('${sp.id}')"><i class="ph ph-x"></i></button>
      </div>
    </div>`;
  }).join("") : `<div class="m-empty">Aucun sport personnalis\u00e9 pour l'instant.</div>`;
}

function spOpenCustomSport(id) {
  if (!SP) { showToastModern("Module sport non charg\u00e9", "warn"); return; }
  const sp = id ? spCustomSports().find(x => x.id === id) : null;
  _spEditingSportId = sp ? sp.id : null;
  _spSportFields = sp ? (sp.fields || []).slice() : ["duration"];
  _spSportEmoji  = sp ? sp.icon : "\u{1F3C5}";
  _spSportColor  = sp ? sp.color : SP_SPORT_COLORS[Math.floor(Math.random() * SP_SPORT_COLORS.length)];

  document.getElementById("sp-sport-title").textContent = sp ? "Modifier le sport" : "Nouveau sport";
  document.getElementById("sp-sport-label").value = sp ? sp.label : "";
  document.getElementById("sp-sport-del").style.display = sp ? "" : "none";
  spRenderSportPickers();
  openOvTop("ov-sp-sport");
  setTimeout(() => document.getElementById("sp-sport-label").focus(), 60);
}

function spRenderSportPickers() {
  document.getElementById("sp-sport-emojis").innerHTML = SP_SPORT_EMOJIS.map(e => `
    <button type="button" onclick="spSetSportEmoji('${e}')"
      style="width:34px;height:34px;border-radius:8px;font-size:18px;cursor:pointer;background:var(--bg3);
             border:2px solid ${e === _spSportEmoji ? "var(--accent)" : "var(--brd2)"}">${e}</button>`).join("");

  document.getElementById("sp-sport-colors").innerHTML = SP_SPORT_COLORS.map(c => `
    <button type="button" onclick="spSetSportColor('${c}')"
      style="width:26px;height:26px;border-radius:50%;cursor:pointer;background:${c};
             border:${c.toLowerCase() === _spSportColor.toLowerCase() ? "3px solid var(--txt)" : "2px solid var(--brd2)"}"></button>`).join("");

  document.getElementById("sp-sport-fields").innerHTML = SP_FIELD_CATALOG.map(f => {
    const on = _spSportFields.includes(f.id);
    return `<button type="button" class="sp-field${on ? " active" : ""}" onclick="spToggleSportField('${f.id}')">
      <span class="sp-field-check">${on ? "\u2713" : ""}</span>
      <span><span class="sp-field-lbl">${escHtml(f.label)}</span>
      <span class="sp-field-hint">${escHtml(f.hint || "")}</span></span>
    </button>`;
  }).join("");
}

function spSetSportEmoji(e) { _spSportEmoji = e; spRenderSportPickers(); }
function spSetSportColor(c) { _spSportColor = c; spRenderSportPickers(); }

function spToggleSportField(id) {
  if (_spSportFields.includes(id)) {
    _spSportFields = _spSportFields.filter(x => x !== id);
  } else {
    // Les deux unites de distance s'excluent : on garde la derniere choisie
    if (id === "distance_km") _spSportFields = _spSportFields.filter(x => x !== "distance_m");
    if (id === "distance_m")  _spSportFields = _spSportFields.filter(x => x !== "distance_km");
    _spSportFields = _spSportFields.concat([id]);
  }
  spRenderSportPickers();
}

async function spSaveCustomSport() {
  const label = document.getElementById("sp-sport-label").value.trim();
  if (!label) { showToastModern("Donne un nom au sport", "warn"); return; }
  if (!_spSportFields.length) { showToastModern("Choisis au moins une information \u00e0 saisir", "warn"); return; }

  const list = spCustomSports();
  if (_spEditingSportId) {
    const sp = list.find(x => x.id === _spEditingSportId);
    if (sp) Object.assign(sp, { label, icon: _spSportEmoji, color: _spSportColor,
                                fields: _spSportFields.slice() });
  } else {
    // Identifiant stable, distinct de ceux du catalogue livre
    const base = "perso_" + (label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "sport");
    let id = base, i = 2;
    while (SP_CATALOG.some(x => x.id === id)) { id = base + "_" + i; i++; }
    list.push({ id, label, icon: _spSportEmoji, color: _spSportColor, fields: _spSportFields.slice() });
    _spSport = id;
  }
  spRebuildCatalog();
  await spPersist();
  closeOv("ov-sp-sport");
  spRenderCustomSports();
  if (document.getElementById("ov-sp-session").classList.contains("open")) {
    spRenderPicker();
    spApplyFields();
  }
  spRenderAll();
  showToastModern(_spEditingSportId ? "Sport modifi\u00e9" : "Sport ajout\u00e9", "ok");
  _spEditingSportId = null;
}

async function spDeleteCustomSport(id) {
  const used = spSessions().filter(x => x.sport === id).length;
  if (used) {
    showToastModern("Impossible : " + used + " s\u00e9ance" + (used > 1 ? "s utilisent" : " utilise") + " ce sport", "err");
    return;
  }
  if (!(await confirmer("Supprimer ce sport ?", { ok: "Supprimer" }))) return;
  SP.customSports = spCustomSports().filter(x => x.id !== id);
  if (_spSport === id) _spSport = "course";
  spRebuildCatalog();
  await spPersist();
  spRenderCustomSports();
  spRenderAll();
  showToastModern("Sport supprim\u00e9", "ok");
}

function spDeleteCustomSportFromModal() {
  if (_spEditingSportId) {
    const id = _spEditingSportId;
    closeOv("ov-sp-sport");
    spDeleteCustomSport(id);
  }
}

function spSetSport(id) {
  _spSport = id;
  spRenderPicker();
  spApplyFields();
}

/** Affiche uniquement les champs du sport selectionne. */
function spApplyFields(current) {
  const show = (wrapId, on) => {
    const el = document.getElementById(wrapId);
    if (el) el.style.display = on ? "" : "none";
  };
  const hasM = spHasField(_spSport, "distance_m");
  show("sp-w-dist", spHasField(_spSport, "distance_km") || hasM);
  document.getElementById("sp-l-dist").textContent = hasM ? "Distance (m)" : "Distance (km)";
  document.getElementById("sp-f-dist").step = hasM ? "1" : "0.01";
  show("sp-w-dur",     spHasField(_spSport, "duration"));
  show("sp-w-elev",    spHasField(_spSport, "elevation"));
  show("sp-w-subtype", spHasField(_spSport, "subtype"));
  show("sp-w-kind",    spHasField(_spSport, "kind"));
  show("sp-w-lieu",    spHasField(_spSport, "lieu"));
  show("sp-w-routine", spHasField(_spSport, "routine"));
  show("sp-w-groups",  spHasField(_spSport, "groups"));
  if (spHasField(_spSport, "subtype")) spFillSubtypeSelect(current && current.subtype);
  if (spHasField(_spSport, "routine")) spFillRoutineSelect(current && current.routineId);
  if (spHasField(_spSport, "groups"))  spRenderGroups();
}

function spFillSubtypeSelect(selected) {
  const sel = document.getElementById("sp-f-subtype");
  const list = spSubtypes(_spSport);
  const keep = selected != null ? selected : sel.value;
  sel.innerHTML = `<option value="">—</option>` +
    list.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join("");
  if (keep && list.includes(keep)) sel.value = keep;
}

function spFillRoutineSelect(selected) {
  const sel = document.getElementById("sp-f-routine");
  const keep = selected != null ? String(selected) : sel.value;
  sel.innerHTML = `<option value="">Aucune</option>` +
    spRoutines().map(r => `<option value="${r.id}">${escHtml(r.name)}</option>`).join("");
  if (keep) sel.value = keep;
}

function spRenderGroups() {
  document.getElementById("sp-f-groups").innerHTML = SP_GROUPS.map(g => `
    <button type="button" class="sp-group${_spGroups.includes(g) ? " active" : ""}" onclick="spToggleGroup('${g}')">${g}</button>
  `).join("");
}

function spToggleGroup(g) {
  _spGroups = _spGroups.includes(g) ? _spGroups.filter(x => x !== g) : _spGroups.concat([g]);
  spRenderGroups();
}

function spOpenSession(id, iso) {
  if (!SP) { showToastModern("Module sport non chargé", "warn"); return; }
  _spEditingId = id;
  const s = id ? spSessions().find(x => x.id === id) : null;

  document.getElementById("sp-session-title").textContent = s ? "Modifier la séance" : "Nouvelle séance";
  document.getElementById("sp-f-del").style.display = s ? "" : "none";

  _spSport  = s ? s.sport : "course";
  _spGroups = (s && Array.isArray(s.groups)) ? s.groups.slice() : [];

  document.getElementById("sp-f-date").value = s ? s.date : (iso || spDateISO(new Date()));
  document.getElementById("sp-f-time").value = s ? (s.time || "") : "";
  document.getElementById("sp-f-dist").value = (s && spNum(s.distance))  ? s.distance  : "";
  // Durée gardée en minutes ; saisie en heures + minutes (90 min → 1 h 30)
  const durMin = s ? Math.round(spNum(s.duration)) : 0;
  document.getElementById("sp-f-dur-h").value = durMin >= 60 ? Math.floor(durMin / 60) : "";
  document.getElementById("sp-f-dur").value   = durMin ? (durMin >= 60 ? durMin % 60 : durMin) : "";
  document.getElementById("sp-f-elev").value = (s && spNum(s.elevation)) ? s.elevation : "";
  document.getElementById("sp-f-kind").value = (s && s.kind) || "entrainement";
  document.getElementById("sp-f-lieu").value = (s && s.lieu) ? String(s.lieu) : "libre";
  document.getElementById("sp-f-note").value = (s && s.note) || "";

  spRenderPicker();
  spApplyFields(s || {});
  document.getElementById("ov-sp-session").classList.add("open");
}

async function spSaveSession() {
  const date = document.getElementById("sp-f-date").value;
  if (!date) { showToastModern("Date obligatoire", "warn"); return; }

  const dur  = spNum(document.getElementById("sp-f-dur-h").value) * 60
             + spNum(document.getElementById("sp-f-dur").value);
  const dist = spNum(document.getElementById("sp-f-dist").value);
  if (!dur && !dist) { showToastModern("Renseigne au moins une durée ou une distance", "warn"); return; }

  const s = {
    id:        _spEditingId || spNextId("session"),
    date:      date,
    time:      document.getElementById("sp-f-time").value || "",
    sport:     _spSport,
    duration:  dur,
    distance:  (spHasField(_spSport, "distance_km") || spHasField(_spSport, "distance_m")) ? dist : 0,
    elevation: spHasField(_spSport, "elevation") ? spNum(document.getElementById("sp-f-elev").value) : 0,
    note:      document.getElementById("sp-f-note").value.trim(),
  };
  if (spHasField(_spSport, "subtype")) s.subtype = document.getElementById("sp-f-subtype").value;
  if (spHasField(_spSport, "kind"))    s.kind    = document.getElementById("sp-f-kind").value;
  if (spHasField(_spSport, "lieu"))    s.lieu    = document.getElementById("sp-f-lieu").value;
  if (spHasField(_spSport, "routine")) s.routineId = spNum(document.getElementById("sp-f-routine").value) || null;
  if (spHasField(_spSport, "groups"))  s.groups  = _spGroups.slice();
  // Séance venue d'une montre (bloc Garmin, Coros, .fit) : elle le reste une fois modifiée
  const avant = _spEditingId ? spSessions().find(x => x.id === _spEditingId) : null;
  if (avant) ["garminId", "corosId", "fitId", "marque", "fcMoy", "kcal", "record", "effetAero", "effetAnaero", "effetType"].forEach(k => { if (avant[k] != null) s[k] = avant[k]; });

  if (_spEditingId) {
    const i = spSessions().findIndex(x => x.id === _spEditingId);
    if (i >= 0) SP.sessions[i] = s;
  } else {
    SP.sessions = spSessions().concat([s]);
  }
  await spPersist();
  closeOv("ov-sp-session");
  const d = spParseISO(date);
  _spMonth = { year: d.getFullYear(), month: d.getMonth() };
  spRenderAll();
  showToastModern(_spEditingId ? "Séance modifiée" : "Séance enregistrée", "ok");
}

async function spDeleteSession() {
  if (!_spEditingId) return;
  if (!(await confirmer("Supprimer cette séance ?", { ok: "Supprimer" }))) return;
  SP.sessions = spSessions().filter(x => x.id !== _spEditingId);
  await spPersist();
  closeOv("ov-sp-session");
  spRenderAll();
  showToastModern("Séance supprimée", "ok");
}

/* ── Routines : de simples libelles reutilisables ────────────────────────── */

function spOpenRoutines() {
  if (!SP) { showToastModern("Module sport non chargé", "warn"); return; }
  _corpsDansFenetre("corps-sp-routines", "ov-sp-routines");
  spRenderRoutines();
  document.getElementById("sp-r-name").value = "";
  document.getElementById("ov-sp-routines").classList.add("open");
}

function spRenderRoutines() {
  const list = spRoutines();
  document.getElementById("sp-routines-list").innerHTML = list.length
    ? list.map(r => `<div class="sp-srow">
        <div style="flex:1;min-width:0"><div class="sp-sname">${escHtml(r.name)}</div></div>
        <div class="m-acts">
          <button class="m-iconbtn" title="Renommer" onclick="spRenameRoutine(${r.id})"><i class="ph ph-pencil-simple"></i></button>
          <button class="m-iconbtn danger" title="Supprimer" onclick="spDeleteRoutine(${r.id})"><i class="ph ph-x"></i></button>
        </div></div>`).join("")
    : `<div class="m-empty">Aucune routine pour l'instant.</div>`;
}

async function spAddRoutine() {
  const inp = document.getElementById("sp-r-name");
  const name = inp.value.trim();
  if (!name) { showToastModern("Donne un nom à la routine", "warn"); return; }
  if (spRoutines().some(r => r.name.toLowerCase() === name.toLowerCase())) {
    showToastModern("Cette routine existe déjà", "warn"); return;
  }
  SP.routines = spRoutines().concat([{ id: spNextId("routine"), name: name, note: "" }]);
  await spPersist();
  inp.value = "";
  spRenderRoutines();
  spFillRoutineSelect();
  showToastModern("Routine ajoutée", "ok");
}

async function spRenameRoutine(id) {
  const r = spRoutines().find(x => x.id === id);
  if (!r) return;
  const v = await demander("Nouveau nom de la routine", r.name);
  if (v === null) return;
  const name = v.trim();
  if (!name) return;
  r.name = name;
  await spPersist();
  spRenderRoutines();
  spFillRoutineSelect();
  spRenderAll();
}

async function spDeleteRoutine(id) {
  const used = spSessions().filter(s => String(s.routineId) === String(id)).length;
  if (!(await confirmer("Supprimer cette routine ?", { ok: "Supprimer",
    texte: used ? `Elle est utilisée par ${used} séance${used > 1 ? "s" : ""}.` : "" }))) return;
  SP.routines = spRoutines().filter(x => x.id !== id);
  spSessions().forEach(s => { if (String(s.routineId) === String(id)) s.routineId = null; });
  await spPersist();
  spRenderRoutines();
  spFillRoutineSelect();
  spRenderAll();
  showToastModern("Routine supprimée", "ok");
}

/* ── Types de seance modifiables ─────────────────────────────────────────── */

function spOpenSubtypes() {
  if (!SP) return;
  _corpsDansFenetre("corps-sp-subtypes", "ov-sp-subtypes");
  document.getElementById("sp-subtypes-title").textContent =
    "Types de séance — " + spSportById(_spSport).label;
  document.getElementById("sp-st-name").value = "";
  spRenderSubtypes();
  document.getElementById("ov-sp-subtypes").classList.add("open");
}

function spRenderSubtypes() {
  const list = spSubtypes(_spSport);
  document.getElementById("sp-subtypes-list").innerHTML = list.length
    ? list.map((t, i) => `<div class="sp-srow">
        <div style="flex:1;min-width:0"><div class="sp-sname">${escHtml(t)}</div></div>
        <div class="m-acts">
          <button class="m-iconbtn" title="Renommer" onclick="spRenameSubtype(${i})"><i class="ph ph-pencil-simple"></i></button>
          <button class="m-iconbtn danger" title="Supprimer" onclick="spDeleteSubtype(${i})"><i class="ph ph-x"></i></button>
        </div></div>`).join("")
    : `<div class="m-empty">Aucun type pour ce sport.</div>`;
}

async function spAddSubtype() {
  const inp = document.getElementById("sp-st-name");
  const name = inp.value.trim();
  if (!name) return;
  const list = spSubtypes(_spSport);
  if (list.some(t => t.toLowerCase() === name.toLowerCase())) {
    showToastModern("Ce type existe déjà", "warn"); return;
  }
  list.push(name);
  await spPersist();
  inp.value = "";
  spRenderSubtypes();
  spFillSubtypeSelect();
}

async function spRenameSubtype(i) {
  const list = spSubtypes(_spSport);
  const v = await demander("Nouveau nom", list[i]);
  if (v === null) return;
  const name = v.trim();
  if (!name) return;
  const old = list[i];
  list[i] = name;
  // Reporte le changement sur les seances deja saisies
  spSessions().forEach(s => { if (s.sport === _spSport && s.subtype === old) s.subtype = name; });
  await spPersist();
  spRenderSubtypes();
  spFillSubtypeSelect();
  spRenderAll();
}

async function spDeleteSubtype(i) {
  const list = spSubtypes(_spSport);
  if (!(await confirmer(`Supprimer le type « ${list[i]} » ?`, { ok: "Supprimer" }))) return;
  list.splice(i, 1);
  await spPersist();
  spRenderSubtypes();
  spFillSubtypeSelect();
}

/* ── Objectifs ───────────────────────────────────────────────────────────── */

function spGoals() { return (SP && Array.isArray(SP.goals)) ? SP.goals : []; }

function spSetGoalKind(kind) {
  _spGoalKind = kind;
  document.getElementById("sp-g-kind-perf").classList.toggle("active",  kind === "perf");
  document.getElementById("sp-g-kind-event").classList.toggle("active", kind === "event");
  document.getElementById("sp-g-w-date").style.display = (kind === "event") ? "" : "none";
}

function spOpenGoal(id) {
  if (!SP) { showToastModern("Module sport non chargé", "warn"); return; }
  _spEditingGoal = id;
  const g = id ? spGoals().find(x => x.id === id) : null;

  document.getElementById("sp-goal-title").textContent = g ? "Modifier l'objectif" : "Nouvel objectif";
  document.getElementById("sp-g-del").style.display = g ? "" : "none";
  document.getElementById("sp-g-sport").innerHTML =
    `<option value="">Tous sports</option>` +
    SP_CATALOG.map(s => `<option value="${s.id}">${escHtml(s.label)}</option>`).join("");

  document.getElementById("sp-g-title").value = g ? g.title : "";
  document.getElementById("sp-g-sport").value = (g && g.sport) || "";
  document.getElementById("sp-g-date").value  = (g && g.date)  || "";
  document.getElementById("sp-g-note").value  = (g && g.note)  || "";
  spSetGoalKind((g && g.kind) || "perf");

  document.getElementById("ov-sp-goal").classList.add("open");
}

async function spSaveGoal() {
  const title = document.getElementById("sp-g-title").value.trim();
  if (!title) { showToastModern("Donne un intitulé à l'objectif", "warn"); return; }
  const date = document.getElementById("sp-g-date").value;
  if (_spGoalKind === "event" && !date) { showToastModern("Renseigne la date de l'événement", "warn"); return; }

  const prev = _spEditingGoal ? spGoals().find(x => x.id === _spEditingGoal) : null;
  const g = {
    id:        _spEditingGoal || spNextId("goal"),
    kind:      _spGoalKind,
    title:     title,
    sport:     document.getElementById("sp-g-sport").value || "",
    date:      _spGoalKind === "event" ? date : "",
    note:      document.getElementById("sp-g-note").value.trim(),
    status:    prev ? prev.status : "active",
    createdAt: prev ? prev.createdAt : spDateISO(new Date()),
    doneAt:    prev ? prev.doneAt : null,
  };
  if (_spEditingGoal) {
    const i = spGoals().findIndex(x => x.id === _spEditingGoal);
    if (i >= 0) SP.goals[i] = g;
  } else {
    SP.goals = spGoals().concat([g]);
  }
  await spPersist();
  closeOv("ov-sp-goal");
  spRenderGoals();
  showToastModern(_spEditingGoal ? "Objectif modifié" : "Objectif créé", "ok");
}

async function spDeleteGoal() {
  if (!_spEditingGoal) return;
  if (!(await confirmer("Supprimer cet objectif ?", { ok: "Supprimer" }))) return;
  SP.goals = spGoals().filter(x => x.id !== _spEditingGoal);
  await spPersist();
  closeOv("ov-sp-goal");
  spRenderGoals();
  showToastModern("Objectif supprimé", "ok");
}

async function spToggleGoalDone(id) {
  const g = spGoals().find(x => x.id === id);
  if (!g) return;
  if (g.status === "done") { g.status = "active"; g.doneAt = null; }
  else { g.status = "done"; g.doneAt = spDateISO(new Date()); }
  await spPersist();
  spRenderGoals();
  showToastModern(g.status === "done" ? "Objectif validé 🎉" : "Objectif rouvert", "ok");
}

/** Volume accumule depuis la creation d'un objectif (pour les evenements). */
function spVolumeSince(iso, sport) {
  return spTotals(spSessions().filter(s =>
    String(s.date || "") >= iso && (!sport || s.sport === sport)));
}

/** Où en est un objectif « événement » : jours restants, part du temps écoulé
    depuis qu'il a été fixé, volume d'entraînement depuis. Partagé par la carte
    de l'onglet Objectifs et la tuile de l'accueil. */
function spGoalTimeline(g) {
  const today = spDateISO(new Date());
  const days  = Math.round((spParseISO(g.date) - spParseISO(today)) / 86400000);
  const t     = spVolumeSince(g.createdAt, g.sport);
  const total = Math.max(1, Math.round((spParseISO(g.date) - spParseISO(g.createdAt)) / 86400000));
  const pct   = Math.max(0, Math.min(100, Math.round((total - Math.max(0, days)) / total * 100)));
  return { days, t, total, pct };
}

function spGoalCard(g) {
  const sp   = g.sport ? spSportById(g.sport) : null;
  const done = g.status === "done";
  let body = "", urgent = false;

  if (g.kind === "event" && g.date) {
    const { days, t, pct } = spGoalTimeline(g);
    urgent = !done && days >= 0 && days <= 14;
    body = `
      <div>
        <span class="sp-cd${days < 0 ? " past" : ""}">${days >= 0 ? "J−" + days : "J+" + Math.abs(days)}</span>
        <span class="sp-cd-u">${days >= 0 ? (days === 0 ? "c'est aujourd'hui" : "avant l'échéance") : "passé"}</span>
      </div>
      <div class="sp-bar"><div class="sp-bar-in" style="width:${pct}%"></div></div>
      <div class="sp-goal-meta">Préparation : ${spFmtDur(t.min)} · ${t.n} séance${t.n > 1 ? "s" : ""}${t.km ? " · " + spFmtNum(t.km, 1) + " km" : ""}</div>
      <div class="sp-goal-meta">Échéance : ${escHtml(spParseISO(g.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }))}</div>`;
  } else {
    // Record personnel lu sur la montre depuis l'objectif (bloc Garmin) : on propose de valider
    const rec = !done && typeof gaRecordPour === "function" ? gaRecordPour(g) : null;
    body = `
      <div class="sp-goal-meta">Fixé le ${escHtml(spParseISO(g.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }))}</div>
      ${rec ? `<div class="sp-goal-meta ga-rec"><i class="ph ph-trophy"></i> Record Garmin le ${escHtml(dashDateCourte(rec.date))}${rec.note ? " (" + escHtml(rec.note) + ")" : ""}&nbsp;: objectif atteint&#8239;?
        <button class="btn btn-ghost btn-sm" onclick="spToggleGoalDone(${g.id})">Valider</button></div>` : ""}
      ${done ? `<div class="sp-goal-meta" style="color:var(--g)">✓ Atteint le ${escHtml(spParseISO(g.doneAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }))}</div>` : ""}`;
  }

  return `<div class="sp-goal${done ? " done" : ""}${urgent ? " urgent" : ""}">
    <div class="sp-goal-acts">
      <button class="m-iconbtn" title="${done ? "Rouvrir" : "Valider"}" onclick="spToggleGoalDone(${g.id})"><i class="ph ph-${done ? "arrow-counter-clockwise" : "check"}"></i></button>
      <button class="m-iconbtn" title="Modifier" onclick="spOpenGoal(${g.id})"><i class="ph ph-pencil-simple"></i></button>
    </div>
    <div class="sp-goal-t">${escHtml(g.title)}</div>
    <div>
      <span class="m-tag${g.kind === "event" ? " accent" : ""}">${g.kind === "event" ? "Événement" : "Performance"}</span>
      ${sp ? `<span class="m-tag" style="margin-left:4px">${sp.icon} ${escHtml(sp.label)}</span>` : ""}
    </div>
    ${body}
    ${g.note ? `<div class="sp-goal-meta" style="font-family:var(--font)">${escHtml(g.note)}</div>` : ""}
  </div>`;
}

function spRenderGoals() {
  if (!SP) return;
  const all    = spGoals();
  const active = all.filter(g => g.status === "active");
  const rest   = all.filter(g => g.status !== "active");

  const cnt = document.getElementById("sp-goals-count");
  if (cnt) cnt.textContent = "(" + active.length + ")";

  active.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "event" ? -1 : 1;
    if (a.kind === "event") return String(a.date).localeCompare(String(b.date));
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });

  document.getElementById("sp-goals-list").innerHTML = active.length
    ? active.map(spGoalCard).join("")
    : `<div class="m-empty">${pilouVide("pensif", "sport")}Aucun objectif en cours. Clique sur « + Objectif » pour t'en fixer un.</div>`;

  document.getElementById("sp-goals-done-list").innerHTML = rest.length
    ? rest.map(spGoalCard).join("")
    : `<div class="m-empty">Rien ici pour l'instant.</div>`;
}

/* ── Blessures ───────────────────────────────────────────────────────────
   Une blessure = une période {id, start, end, zone, note} ; end vide = toujours
   blessé. Les jours touchés sont teintés dans l'agenda, et les chiffres du mois
   et de l'année disent combien de jours on était blessé : ça explique une
   baisse, sans rien retirer des heures réellement faites. */

let _spEditingInjury = null;
const SP_ZONES = ["Cheville","Genou","Mollet","Cuisse","Ischio-jambiers","Hanche","Dos","Épaule","Coude","Poignet","Pied","Tendon d'Achille"];

function spInjuries() {
  if (!SP) return [];
  if (!Array.isArray(SP.injuries)) SP.injuries = [];
  return SP.injuries;
}
/** Fin effective d'une blessure : sa date de fin, ou aujourd'hui si elle dure encore. */
function spInjuryEnd(b) { return b.end || spDateISO(new Date()); }
function spInjuryOngoing(b) { return !b.end || b.end > spDateISO(new Date()); }
/** Blessures qui couvrent ce jour-là. */
function spInjuriesOn(iso) {
  return spInjuries().filter(b => b.start && b.start <= iso && iso <= spInjuryEnd(b));
}
/** Nombre de jours blessé entre deux dates incluses (deux blessures le même
    jour ne comptent qu'une fois, rien après aujourd'hui). */
function spInjuryDays(fromISO, toISO) {
  const today = spDateISO(new Date());
  if (toISO > today) toISO = today;
  const jours = new Set();
  spInjuries().forEach(b => {
    if (!b.start) return;
    const a = b.start > fromISO ? b.start : fromISO;
    const z = spInjuryEnd(b) < toISO ? spInjuryEnd(b) : toISO;
    for (let d = spParseISO(a); spDateISO(d) <= z; d.setDate(d.getDate() + 1)) jours.add(spDateISO(d));
  });
  return jours.size;
}
/** Durée d'une blessure en jours, jusqu'à aujourd'hui si elle dure encore. */
function spInjuryLen(b) {
  const fin = spInjuryEnd(b), today = spDateISO(new Date());
  const z = (!b.end || fin > today) ? today : fin;
  return Math.max(1, Math.round((spParseISO(z) - spParseISO(b.start)) / 86400000) + 1);
}
function spFmtJours(n) { return n + " jour" + (n > 1 ? "s" : ""); }
function spFmtDateLongue(iso) {
  return spParseISO(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function spOpenInjury(id, iso) {
  if (!SP) { showToastModern("Module sport non chargé", "warn"); return; }
  _spEditingInjury = id;
  const b = id ? spInjuries().find(x => x.id === id) : null;
  document.getElementById("sp-inj-title").textContent = b ? "Modifier la blessure" : "Nouvelle blessure";
  document.getElementById("sp-i-del").style.display = b ? "" : "none";
  const deja = spInjuries().map(x => x.zone).filter(Boolean);
  document.getElementById("sp-i-zones").innerHTML = [...new Set(deja.concat(SP_ZONES))]
    .map(z => `<option value="${escHtml(z)}">`).join("");
  document.getElementById("sp-i-zone").value  = b ? (b.zone || "") : "";
  document.getElementById("sp-i-start").value = b ? b.start : (iso || spDateISO(new Date()));
  document.getElementById("sp-i-end").value   = b ? (b.end || "") : "";
  document.getElementById("sp-i-note").value  = b ? (b.note || "") : "";
  openOvTop("ov-sp-injury");
  setTimeout(() => document.getElementById("sp-i-zone").focus(), 40);
}

async function spSaveInjury() {
  const start = document.getElementById("sp-i-start").value;
  const end   = document.getElementById("sp-i-end").value;
  if (!start) { showToastModern("Indique le jour où tu t'es blessé", "warn"); return; }
  if (end && end < start) { showToastModern("La fin doit venir après le début", "warn"); return; }
  const b = {
    id:    _spEditingInjury || spNextId("injury"),
    start: start,
    end:   end || "",
    zone:  document.getElementById("sp-i-zone").value.trim(),
    note:  document.getElementById("sp-i-note").value.trim(),
  };
  const liste = spInjuries();
  const i = liste.findIndex(x => x.id === b.id);
  if (i >= 0) liste[i] = b; else liste.push(b);
  await spPersist();
  closeOv("ov-sp-injury");
  if (document.getElementById("ov-sp-day").classList.contains("open")) spOpenDay(start);
  spRenderAll();
  showToastModern(i >= 0 ? "Blessure modifiée" : "Blessure notée. Bon rétablissement !", "ok");
}

async function spDeleteInjury() {
  if (!_spEditingInjury) return;
  if (!(await confirmer("Supprimer cette blessure ?", { ok: "Supprimer" }))) return;
  SP.injuries = spInjuries().filter(x => x.id !== _spEditingInjury);
  await spPersist();
  closeOv("ov-sp-injury");
  if (document.getElementById("ov-sp-day").classList.contains("open")) closeOv("ov-sp-day");
  spRenderAll();
  showToastModern("Blessure supprimée", "ok");
}

/** « Je suis guéri » : la blessure se termine aujourd'hui. */
async function spHealInjury(id) {
  const b = spInjuries().find(x => x.id === id);
  if (!b) return;
  const today = spDateISO(new Date());
  b.end = today < b.start ? b.start : today;
  await spPersist();
  if (document.getElementById("ov-sp-day").classList.contains("open")) closeOv("ov-sp-day");
  spRenderAll();
  showToastModern("Guéri ! Reprends en douceur", "ok");
}

function spInjuryRow(b) {
  const enCours = spInjuryOngoing(b);
  const quand = enCours
    ? "Depuis le " + spFmtDateLongue(b.start) + (b.end ? " · jusqu'au " + spFmtDateLongue(b.end) : "")
    : (b.start === b.end ? "Le " + spFmtDateLongue(b.start)
       : "Du " + spFmtDateLongue(b.start) + " au " + spFmtDateLongue(b.end));
  return `<div class="sp-srow">
    <div class="sp-sicon sp-inj-ico"><i class="ph ph-bandaids"></i></div>
    <div style="flex:1;min-width:0">
      <div class="sp-sname">${escHtml(b.zone || "Blessure")} <span class="m-tag">${spFmtJours(spInjuryLen(b))}</span></div>
      <div class="sp-smeta">${escHtml(quand)}</div>
      ${b.note ? `<div class="sp-snote">${escHtml(b.note)}</div>` : ""}
    </div>
    <div class="m-acts">
      ${enCours && !b.end ? `<button class="btn btn-ghost btn-sm" onclick="spHealInjury(${b.id})"><i class="ph ph-check"></i> Je suis guéri</button>` : ""}
      <button class="m-iconbtn" title="Modifier" onclick="spOpenInjury(${b.id})"><i class="ph ph-pencil-simple"></i></button>
    </div>
  </div>`;
}

/** Bandeau de l'agenda pendant une blessure en cours. */
function spRenderInjuryBanner() {
  const box = document.getElementById("sp-inj-banner");
  if (!box) return;
  const today = spDateISO(new Date());
  const cur = spInjuries().filter(b => spInjuryOngoing(b) && b.start <= today);
  box.innerHTML = cur.map(b => `<div class="sp-inj-banner">
      <i class="ph ph-bandaids"></i>
      <span>Blessé${b.zone ? " (" + escHtml(b.zone) + ")" : ""} depuis ${spFmtJours(spInjuryLen(b))}</span>
      <span class="m-spacer"></span>
      ${b.end ? "" : `<button class="btn btn-ghost btn-sm" onclick="spHealInjury(${b.id})"><i class="ph ph-check"></i> Je suis guéri</button>`}
      <button class="m-iconbtn" title="Modifier" onclick="spOpenInjury(${b.id})"><i class="ph ph-pencil-simple"></i></button>
    </div>`).join("");
}

function spRenderInjuries() {
  if (!SP) return;
  const today = spDateISO(new Date());
  const all  = spInjuries().slice().sort((a, b) => String(b.start).localeCompare(String(a.start)));
  const cur  = all.filter(spInjuryOngoing);
  const past = all.filter(b => !spInjuryOngoing(b));
  const an = new Date().getFullYear();
  const joursAn = spInjuryDays(an + "-01-01", an + "-12-31");
  const nbAn = all.filter(b => spInjuryEnd(b) >= an + "-01-01" && b.start <= an + "-12-31").length;
  const dernier = past.reduce((m, b) => b.end > m ? b.end : m, "");
  const blesse = cur.some(b => b.start <= today);
  const sans = blesse ? 0
    : dernier ? Math.round((spParseISO(today) - spParseISO(dernier)) / 86400000) : null;

  const kpis = document.getElementById("sp-inj-kpis");
  if (kpis) kpis.innerHTML = `
    <div class="mkpi accent"><span class="mkpi-lbl">Jours blessé en ${an}</span>
      <span class="mkpi-val">${joursAn}</span>
      <span class="mkpi-sub">${nbAn ? nbAn + " blessure" + (nbAn > 1 ? "s" : "") + " cette année" : "aucune cette année"}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Sans blessure</span>
      <span class="mkpi-val">${sans === null ? "—" : spFmtJours(sans)}</span>
      <span class="mkpi-sub">${blesse ? "blessure en cours" : dernier ? "depuis le " + spFmtDayMonth(dernier) : "aucune blessure notée"}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Blessures notées</span>
      <span class="mkpi-val">${all.length}</span>
      <span class="mkpi-sub">au total</span></div>`;

  document.getElementById("sp-inj-cur").innerHTML = cur.length ? cur.map(spInjuryRow).join("")
    : `<div class="m-empty">${pilouVide("joyeux", "sport")}Aucune blessure en cours. Si tu te blesses, clique sur « + Blessure ».</div>`;
  document.getElementById("sp-inj-past").innerHTML = past.length ? past.map(spInjuryRow).join("")
    : `<div class="m-empty">Rien ici pour l'instant.</div>`;
}

/* ── Statistiques ────────────────────────────────────────────────────────── */

function spChangeStatsYear(d) { _spStatsYear += d; spRenderStats(); }
function spSetStatsUnit(u) {
  _spStatsUnit = u;
  document.getElementById("sp-unit-h").classList.toggle("active",  u === "h");
  document.getElementById("sp-unit-km").classList.toggle("active", u === "km");
  spRenderStatsCharts();
}

function spRenderStats() {
  if (!SP) return;
  const lbl = document.getElementById("sp-stats-year-lbl");
  if (lbl) lbl.textContent = String(_spStatsYear);
  spRenderStatsKpis();
  spRenderStatsCharts();
  spRenderHeatmap();
}

/** Moyenne hebdomadaire d'une année, sur les semaines écoulées, comptées à
    partir de la première séance si le suivi a commencé en cours d'année.
    Celle des statistiques et de la tuile « Sport de la semaine ». */
function spMoyenneHebdo(annee) {
  const debut = spTrackStart();
  const now = new Date();
  const endOfYear = new Date(annee, 11, 31);
  const end = (now < endOfYear) ? now : endOfYear;
  const jan1 = new Date(annee, 0, 1);
  const from = (debut && spParseISO(debut) > jan1) ? spParseISO(debut) : jan1;
  const weeks = Math.max(1, Math.round((end - from) / 604800000));
  return { min: spTotals(spYearSessions(annee)).min / weeks, weeks, from, end, jan1 };
}

function spRenderStatsKpis() {
  const box = document.getElementById("sp-stats-kpis");
  if (!box) return;
  const t = spTotals(spYearSessions(_spStatsYear));
  const p = spTotals(spYearSessions(_spStatsYear - 1));
  const ref = String(_spStatsYear - 1);

  // Année précédente entièrement avant la première séance : rien à comparer
  const debut = spTrackStart();
  const sansRef = !debut ? "—"
    : String(_spStatsYear) + "-12-31" < debut ? "avant le début du suivi"
    : String(_spStatsYear - 1) + "-12-31" < debut ? "première année suivie" : null;
  const delta = (cur, prev, kind) => sansRef || spDelta(cur, prev, kind, ref);
  const { weeks, from, end, jan1 } = spMoyenneHebdo(_spStatsYear);
  const jBlesse = spInjuryDays(_spStatsYear + "-01-01", _spStatsYear + "-12-31");

  box.innerHTML = `
    <div class="mkpi accent"><span class="mkpi-lbl">Heures de sport en ${_spStatsYear}</span>
      <span class="mkpi-val">${spFmtDur(t.min)}</span>
      <span class="mkpi-sub">${delta(t.min, p.min, "dur")}${jBlesse ? ` · <span class="sp-inj-txt"><i class="ph ph-bandaids"></i> ${spFmtJours(jBlesse)} blessé</span>` : ""}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Moyenne hebdo</span>
      <span class="mkpi-val">${spFmtDur(t.min / weeks)}</span>
      <span class="mkpi-sub">${from > end ? "avant le début du suivi"
        : "sur " + weeks + " semaine" + (weeks > 1 ? "s" : "") + (from > jan1 ? " (depuis le " + spFmtDayMonth(debut) + ")" : "")}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Séances</span>
      <span class="mkpi-val">${t.n}</span>
      <span class="mkpi-sub">${delta(t.n, p.n, "n")}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Distance</span>
      <span class="mkpi-val">${spFmtNum(t.km, 1)} km</span>
      <span class="mkpi-sub">${delta(t.km, p.km, "km")}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Dénivelé +</span>
      <span class="mkpi-val">${spFmtNum(t.elev)} m</span>
      <span class="mkpi-sub">${delta(t.elev, p.elev, "elev")}</span></div>`;
}

function spRenderStatsCharts() {
  const txtColor  = getComputedStyle(document.body).getPropertyValue("color") || "#18181b";
  const gridColor = getComputedStyle(document.documentElement).getPropertyValue("--brd").trim() || "rgba(0,0,0,0.07)";
  const bg2       = getComputedStyle(document.documentElement).getPropertyValue("--bg2") || "#fff";
  const accent    = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c026d3";

  const vals = [];
  for (let m = 0; m < 12; m++) {
    const t = spTotals(spMonthSessions(_spStatsYear, m));
    vals.push(_spStatsUnit === "km" ? Math.round(t.km * 10) / 10 : Math.round(t.min / 60 * 10) / 10);
  }
  const unitLbl = _spStatsUnit === "km" ? "km" : "h";
  const cvM = document.getElementById("sp-chart-month");
  if (cvM) {
    if (_spCharts.month) _spCharts.month.destroy();
    _spCharts.month = new Chart(cvM, {
      type: "bar",
      data: { labels: SP_MONTHS.map(m => m.slice(0, 3)),
              datasets: [{ data: vals, backgroundColor: accent, borderRadius: 6, maxBarThickness: 38 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false },
                   tooltip: { callbacks: { label: ctx => spFmtNum(ctx.raw, 1) + " " + unitLbl,
                     afterLabel: ctx => {
                       const j = spInjuryDays(spDateISO(new Date(_spStatsYear, ctx.dataIndex, 1)),
                                              spDateISO(new Date(_spStatsYear, ctx.dataIndex + 1, 0)));
                       return j ? spFmtJours(j) + " blessé" : "";
                     } } } },
        scales: {
          x: { ticks: { color: txtColor, font: { size: 10 } }, grid: { display: false } },
          y: { ticks: { color: txtColor, callback: v => v + " " + unitLbl, font: { size: 10 } }, grid: { color: gridColor } }
        }
      }
    });
  }

  const bySport = {};
  spYearSessions(_spStatsYear).forEach(s => {
    bySport[s.sport] = (bySport[s.sport] || 0) + spNum(s.duration);
  });
  const ids = Object.keys(bySport).filter(k => bySport[k] > 0);
  const cvS = document.getElementById("sp-chart-sport");
  const emp = document.getElementById("sp-chart-sport-empty");
  if (!cvS) return;
  if (!ids.length) {
    if (_spCharts.sport) { _spCharts.sport.destroy(); _spCharts.sport = null; }
    cvS.style.display = "none";
    if (emp) emp.style.display = "";
    return;
  }
  cvS.style.display = "";
  if (emp) emp.style.display = "none";
  if (_spCharts.sport) _spCharts.sport.destroy();
  _spCharts.sport = new Chart(cvS, {
    type: "doughnut",
    data: {
      labels: ids.map(id => spSportById(id).label),
      datasets: [{ data: ids.map(id => bySport[id]),
                   backgroundColor: ids.map(id => spSportById(id).color),
                   borderWidth: 2, borderColor: bg2 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: "right", labels: { color: txtColor, font: { size: 11 } } },
        tooltip: { callbacks: { label: ctx => ctx.label + " : " + spFmtDur(ctx.raw) } }
      }
    }
  });
}

function spRenderHeatmap() {
  const box = document.getElementById("sp-hm");
  if (!box) return;

  const byDay = {};
  spYearSessions(_spStatsYear).forEach(s => {
    byDay[s.date] = (byDay[s.date] || 0) + spNum(s.duration);
  });

  const jan1  = new Date(_spStatsYear, 0, 1);
  const start = new Date(_spStatsYear, 0, 1 - ((jan1.getDay() + 6) % 7));
  const dec31 = new Date(_spStatsYear, 11, 31);

  let html = "";
  for (let d = new Date(start); d <= dec31; d.setDate(d.getDate() + 1)) {
    const iso = spDateISO(d);
    const min = byDay[iso] || 0;
    const inYear = d.getFullYear() === _spStatsYear;
    let lvl = "";
    if (inYear) {
      if (min >= 120) lvl = " l4";
      else if (min >= 75) lvl = " l3";
      else if (min >= 40) lvl = " l2";
      else if (min > 0)   lvl = " l1";
    }
    html += `<div class="sp-hm-c${lvl}" title="${inYear ? iso + (min ? " · " + spFmtDur(min) : " · repos") : ""}"${inYear ? "" : ' style="opacity:.25"'}></div>`;
  }
  box.innerHTML = html;

  const allDays = {};
  spSessions().forEach(s => { allDays[s.date] = true; });
  let streak = 0;
  const cur = new Date();
  if (!allDays[spDateISO(cur)]) cur.setDate(cur.getDate() - 1);
  while (allDays[spDateISO(cur)]) { streak++; cur.setDate(cur.getDate() - 1); }

  const tag = document.getElementById("sp-streak");
  if (tag) {
    const total = Object.keys(byDay).length;
    tag.textContent = (streak ? "🔥 " + streak + " jour" + (streak > 1 ? "s" : "") + " d'affilée · " : "") +
                      total + " jour" + (total > 1 ? "s" : "") + " actif" + (total > 1 ? "s" : "") + " en " + _spStatsYear;
  }
}

/* ── Rendu global + bootstrap ────────────────────────────────────────────── */

function spRenderAll() {
  if (!SP) return;
  spRenderAgenda();
  spRenderGoals();
  spRenderInjuries();
  spRenderStats();
  // Une séance peut s'ajouter depuis l'accueil : ses tuiles suivent tout de suite
  if (typeof dashRender === "function") dashRender();
  pilouRafraichir();   // blessure notée ou guérie : plâtre de Pilou
}

async function spBootstrap() {
  if (_spBootstrapped) return;
  const ok = await spLoad();
  if (!ok || !SP) return;
  _spBootstrapped = true;
  if (typeof homeRender === "function") homeRender();
  spGoToday();
  spRenderGoals();
  spRenderInjuries();
  spRenderStats();
}

// Rafraichit le pane quand on entre dans une section Sports
(function patchGoTabSports() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "sp-agenda" && n !== "sp-goals" && n !== "sp-injuries" && n !== "sp-stats") return;
    if (!_spBootstrapped) { spBootstrap(); return; }
    if (n === "sp-agenda") spRenderAgenda();
    if (n === "sp-goals")  spRenderGoals();
    if (n === "sp-injuries") spRenderInjuries();
    if (n === "sp-stats")  spRenderStats();
  };
})();

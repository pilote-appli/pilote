/* Tuiles : marchés du jour, agenda, pense-bête, objectif de patrimoine, puis dashRender(). */
"use strict";

/* ── Outils communs des tuiles ──────────────────────────────────────────── */

/** Dividendes reçus du PEA, comme le total de l'onglet Dividendes
    (renderDividends) : les estimatifs ne comptent qu'une fois confirmés. */
function dashDivRecus() {
  const auj = todayISO();
  return (S.divReceived || [])
    .filter(d => d.date && normDate(d.date) <= auj)
    .map(d => ({ ...d, date: normDate(d.date) }));
}

/** Barres de janvier (ou du mois `depuis`) au mois en cours, le dernier en
    plein, initiale du mois dessous. "" quand tout est à zéro. */
function dashBarsMois(vals, fmt, depuis) {
  const max = Math.max(0, ...vals);
  if (!max) return "";
  const l = vals.map((v, i) => ({ v, i })).slice(depuis || 0);
  return `<div class="dash-bars">${l.map(({ v, i }) =>
      `<span title="${SP_MONTHS[i]} : ${escHtml(fmt(v))}" style="height:${(v > 0 ? Math.max(8, v / max * 100) : 3).toFixed(0)}%"></span>`).join("")}</div>`
    + `<div class="dash-bars-l">${l.map(({ i }) => `<span>${"JFMAMJJASOND"[i]}</span>`).join("")}</div>`;
}
/** « d'octobre », « de novembre » : le mois en cours, pour un titre de tuile. */
function dashDeMois() {
  const m = new Date().toLocaleDateString("fr-FR", { month: "long" });
  return (/^[aeiou]/.test(m) ? "d'" : "de ") + m;
}

/** Jours entre aujourd'hui et une date "AAAA-MM-JJ" (négatif : passée). */
function dashJours(iso) {
  return Math.round((spParseISO(iso) - spParseISO(todayISO())) / 86400000);
}
function dashDateCourte(iso) {
  const d = spParseISO(iso);
  return d.toLocaleDateString("fr-FR", d.getFullYear() === new Date().getFullYear()
    ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}
/** « aujourd'hui », « demain », « hier », sinon « le 24 oct. », avec le
    nombre de jours sous deux mois (« le 24 oct., dans 12 jours »). */
function dashQuand(iso) {
  const j = dashJours(iso);
  if (j === 0) return "aujourd'hui";
  if (j === 1) return "demain";
  if (j === -1) return "hier";
  return "le " + dashDateCourte(iso) + (j > 1 && j <= 60 ? ", dans " + j + " jours" : "");
}
/** « Aujourd'hui », « Hier », « Il y a 3 j » (le grand chiffre d'une tuile). */
function dashIlYa(iso) {
  const j = -dashJours(iso);
  return j <= 0 ? "Aujourd'hui" : j === 1 ? "Hier" : "Il y a " + j + " j";
}
/** Durée entre deux dates : « 2 ans 5 mois », « 5 mois », « 12 jours »
    (même découpage que le compte à rebours de la barre d'infos du PEA). */
function dashDuree(a, b) {
  let ans = b.getFullYear() - a.getFullYear(), mois = b.getMonth() - a.getMonth(), j = b.getDate() - a.getDate();
  if (j < 0) { mois--; j += new Date(b.getFullYear(), b.getMonth(), 0).getDate(); }
  if (mois < 0) { mois += 12; ans--; }
  if (ans > 0) return ans + " an" + (ans > 1 ? "s" : "") + (mois ? " " + mois + " mois" : "");
  if (mois > 0) return mois + " mois";
  return j + " jour" + (j > 1 ? "s" : "");
}
function dashMoisAn(d) { return d.toLocaleDateString("fr-FR", { month: "short", year: "numeric" }); }

/** Séance la plus récente, aujourd'hui compris (null s'il n'y en a aucune). */
function dashDerniereSeance() {
  const auj = todayISO();
  return spSessions().filter(s => s.date && s.date <= auj)
    .sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""))).pop() || null;
}

/** Les deux façons d'ajouter une pesée, comme dans l'onglet Suivi. */
function dashBoutonsPesee() {
  return `<div class="dash-tile-btns">
    <button type="button" class="btn btn-primary btn-sm" onclick="event.stopPropagation();saImportScreens()"><i class="ph ph-camera"></i> Captures</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();saOpenMesure(null)"><i class="ph ph-pencil-simple"></i> À la main</button>
    <button type="button" class="btn btn-ghost btn-sm" onclick="event.stopPropagation();saImportExport()" title="Export de l'app de ta balance ou d'Apple Santé"><i class="ph ph-file-arrow-down"></i> Export</button>
  </div>`;
}

/** Enregistre S.uiPrefs (pense-bête, objectif de patrimoine). Jamais avant
    la lecture réussie du PEA : uiPrefs vit dans pea_data.json.
    Une écriture à la fois, chacune avec l'état du moment où elle part : cinq
    notes ajoutées coup sur coup partaient ensemble, arrivaient dans le
    désordre, et la 4e écrasait la 5e (vu au banc d'essai, 12/10/2026). */
let _dashPrefsChaine = Promise.resolve();
function dashSauverPrefs() {
  if (!_hydrationDone) {
    _alerteEnregistrement("Non enregistré : le fichier du PEA n'a pas pu être lu au démarrage (voir le bandeau en haut).");
    return _dashPrefsChaine;
  }
  _dashPrefsChaine = _dashPrefsChaine.then(async () => {
    try {
      if (!(window.pywebview && pywebview.api)) return;
      const r = await pywebview.api.save_ui_prefs(S.uiPrefs);
      if (r && r.ok === false) throw new Error(r.error || "écriture refusée");
    } catch (e) {
      _alerteEnregistrement("Enregistrement impossible : " + ((e && e.message) || e));
    }
  });
  return _dashPrefsChaine;
}

/* ── Tuile « Marchés du jour » ───────────────────────────────────────────────
   Ses indices sont demandés avec les cours (fetchLocalCours), toutes les
   3 minutes, tant que la tuile est affichée. ^990100-USD-STRD est l'indice
   MSCI World lui-même (en dollars), pas un ETF qui le suit. */
const DASH_MARCHES = [["^FCHI", "CAC 40"], ["^GSPC", "S&P 500"], ["^IXIC", "Nasdaq"], ["^990100-USD-STRD", "MSCI World"]];
let _dashMarchesAttente = false;

function dashMarchesTickers() {
  return dashConfig().some(c => c.id === "marches" && c.on) ? DASH_MARCHES.map(x => x[0]) : [];
}
/** Tuile tout juste ajoutée : ses indices sont demandés sans attendre la
    prochaine actualisation des cours. */
function dashMarchesCharger() {
  if (_dashMarchesAttente || typeof applyCoursData !== "function") return;
  _dashMarchesAttente = true;
  dashRender();
  Promise.resolve(applyCoursData()).finally(() => { _dashMarchesAttente = false; dashRender(); });
}
function dashMarches() {
  const l = DASH_MARCHES.map(([t, nom]) => ({ nom, v: getVar(t) })).filter(x => x.v && x.v.cours);
  if (!l.length) return null;
  const auj = new Date().toDateString();
  // Une séance qui n'est pas celle du jour (week-end, Bourse de New York pas
  // encore ouverte) porte le jour de sa clôture
  const lignes = l.map(x => {
    const s = x.v.t ? new Date(x.v.t * 1000) : null;
    const jour = s && s.toDateString() !== auj
      ? `<em title="Clôture du ${s.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}">${s.toLocaleDateString("fr-FR", { weekday: "short" })}</em>` : "<em></em>";
    return `<div class="dash-mkt"><span class="dash-mkt-n">${escHtml(x.nom)}</span>
      <span class="dash-mkt-v">${x.v.cours.toLocaleString("fr-FR", { maximumFractionDigits: 0 })}</span>
      <b class="${x.v.d1 == null ? "" : x.v.d1 >= 0 ? "c-g" : "c-r"}">${x.v.d1 != null ? pct(x.v.d1) : "—"}</b>${jour}</div>`;
  }).join("");
  return { lbl: "Marchés du jour", val: null, go: null, vizCls: "dash-viz-haut",
           viz: `<div class="dash-mkts-c"><div class="dash-mkts">${lignes}</div></div>` };
}

/* ── Tuiles de l'Agenda ──────────────────────────────────────────────────────
   Les notes viennent d'AG.notes. Les événements iCloud des 7 prochains jours
   sont lus à part du calendrier (agenda_icloud), seulement si une tuile
   « Aujourd'hui » ou « Cette semaine » est affichée, et relus après 10 min.
   Le tri et le filtre d'un jour sont ceux du calendrier (agDuJour). */
const _dashAg = { debut: "", lu: 0, ev: [], attente: false };
const DASH_AG_RELIRE_MS = 600000;

function dashAgIcloud() {
  const auj = todayISO(), api = agApi();
  if (_dashAg.attente || !(AG.config && AG.config.connecte) || !api || !api.agenda_icloud) return;
  if (!dashConfig().some(c => (c.id === "ag-jour" || c.id === "ag-semaine") && c.on)) return;
  if (_dashAg.debut === auj && Date.now() - _dashAg.lu < DASH_AG_RELIRE_MS) return;
  const d = new Date();
  const fin = spDateISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6));
  _dashAg.attente = true;
  // Échec : on garde la lecture précédente, nouvel essai dans 10 min (pas en boucle)
  Promise.resolve(api.agenda_icloud(auj, fin))
    .then(r => { if (r && r.ok) _dashAg.ev = r.evenements || []; })
    .catch(() => {})
    .finally(() => { _dashAg.debut = auj; _dashAg.lu = Date.now(); _dashAg.attente = false; dashRender(); });
}

/** Les éléments de 7 jours à partir d'aujourd'hui, un événement sur plusieurs
    jours une seule fois ; ceux d'aujourd'hui déjà finis sont écartés. */
function dashAgAVenir(nbJours) {
  const d = new Date(), h = d.toTimeString().slice(0, 5), vus = new Set(), out = [];
  for (let i = 0; i < nbJours; i++) {
    const iso = spDateISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
    agDuJour(iso, _dashAg.ev).forEach(e => {
      const cle = e.type + "|" + (e.id || "") + "|" + e.titre + "|" + (e.agenda || "");
      if (vus.has(cle)) return;
      vus.add(cle);
      // Fin à minuit ou après (« 00:00 ») : l'événement court jusqu'au bout de la journée
      const fin = e.heureFin && e.heureFin > e.heure ? e.heureFin : e.heureFin ? "24:00" : e.heure;
      if (i === 0 && e.heure && fin <= h) return;
      out.push(Object.assign({ jour: iso }, e));
    });
  }
  return out;
}

function dashAgLigne(e, avecJour) {
  const style = e.type === "icloud" && e.couleur ? ` style="--c:${escHtml(e.couleur)}"` : "";
  const j = avecJour ? dashJours(e.jour) : 0;
  const jour = !avecJour ? "" : j === 0 ? "auj." : j === 1 ? "dem."
    : spParseISO(e.jour).toLocaleDateString("fr-FR", { weekday: "short" });
  return `<div class="dash-ag ag-t-${e.type}"${style} title="${escHtml((e.heure ? e.heure + " " : "") + e.titre)}">
    ${avecJour ? `<em>${escHtml(jour)}</em>` : ""}<b>${escHtml(e.heure || "journée")}</b><span>${escHtml(e.titre)}</span></div>`;
}

function dashAgJour() {
  if (!_agBootstrapped) return null;
  dashAgIcloud();
  const tout = agDuJour(todayISO(), _dashAg.ev);
  if (!tout.length) return null;   // rien aujourd'hui : la tuile s'efface
  const l = dashAgAVenir(1);
  return { lbl: "Aujourd'hui", val: null, vizCls: "dash-viz-haut", go: "Ouvrir le calendrier",
           sub: l.length ? "" : "Journée terminée : " + tout.length + " événement" + (tout.length > 1 ? "s" : ""),
           viz: l.length ? `<div class="dash-ags">${l.slice(0, 3).map(e => dashAgLigne(e, false)).join("")}</div>`
                           + (l.length > 3 ? `<span class="dash-ag-plus">+ ${l.length - 3} ensuite</span>` : "") : "" };
}

function dashAgSemaine() {
  if (!_agBootstrapped) return null;
  dashAgIcloud();
  const l = dashAgAVenir(7);
  if (!l.length) return null;
  return { lbl: "Cette semaine", val: String(l.length),
           sub: (l.length > 1 ? "événements" : "événement") + " dans les 7 jours",
           // go "" : tuile cliquable, sans le lien du bas (229 px avec lui, 222 au plus)
           go: "",
           viz: `<div class="dash-ags">${l.slice(0, 3).map(e => dashAgLigne(e, true)).join("")}</div>` };
}

/** « 14:00 », « demain 9:30 », « ven. 24 oct. » : quand tombe une note. */
function dashAgQuandNote(n) {
  const j = dashJours(n.date);
  if (j === 0) return n.heure || "aujourd'hui";
  return (j === 1 ? "demain" : dashDateCourte(n.date)) + (n.heure ? (j === 1 ? " " : ", ") + n.heure : "");
}

/** Toujours affichée une fois l'agenda chargé : c'est d'elle qu'on ajoute une note. */
function dashAgNotes() {
  if (!_agBootstrapped) return null;
  const auj = todayISO();
  const l = AG.notes.map(n => Object.assign({}, n, { date: agNoteProchaine(n, auj) })).filter(n => n.date)
    .sort((a, b) => (a.date + (a.heure || "99")).localeCompare(b.date + (b.heure || "99")));
  const lignes = l.slice(0, 3).map(n => `<div class="dash-note" title="${escHtml(n.texte || n.titre)}"
      onclick="event.stopPropagation();agOuvrirNote('${escHtml(n.id)}', null)">
      <span class="dash-note-t">${escHtml(n.titre || "Note")}</span>
      <span class="dash-note-d${n.date === auj ? " dash-note-auj" : ""}">${escHtml(dashAgQuandNote(n))}</span></div>`).join("");
  const autres = l.length > 3
    ? `<button type="button" class="dash-note-plus" onclick="event.stopPropagation();goTab('ag-cal');_setActiveSidebar('ag-cal')">+ ${l.length - 3} autre${l.length > 4 ? "s" : ""}</button>` : "";
  return { lbl: "Prochaines notes", val: null, go: null, vizCls: "dash-viz-haut",
           sub: l.length ? "" : "Aucune note à venir.",
           viz: (lignes ? `<div class="dash-agnotes">${lignes}</div>` : "")
              + `<div class="dash-notes-pied"><button type="button" class="btn btn-ghost btn-sm dash-tile-btn"
                   onclick="event.stopPropagation();agOuvrirNote(null, null)"><i class="ph ph-plus"></i> Ajouter</button>${autres}</div>` };
}

/* Tuile « Prochaines notifications » : calculées par Python (agenda_prochaines,
   mêmes règles que l'envoi), relues après 10 min ou après un réglage de l'onglet
   Notifications. Rien tant qu'iCloud n'est pas connecté. */
const _dashAgAl = { lu: 0, liste: [], attente: false };

function dashAgAlertesRelire() { _dashAgAl.lu = 0; }

function dashAgAlertes() {
  if (!_agBootstrapped || !(AG.config && AG.config.connecte && AG.config.calendrier)) return null;
  const api = agApi();
  if (api && api.agenda_prochaines && !_dashAgAl.attente && Date.now() - _dashAgAl.lu > DASH_AG_RELIRE_MS) {
    _dashAgAl.attente = true;
    Promise.resolve(api.agenda_prochaines())
      .then(r => { if (r && r.ok) _dashAgAl.liste = r.alertes || []; })
      .catch(() => {})
      .finally(() => { _dashAgAl.lu = Date.now(); _dashAgAl.attente = false; dashRender(); });
  }
  const d = new Date(), maintenant = todayISO() + "T" + d.toTimeString().slice(0, 5);
  const l = _dashAgAl.liste.filter(a => a.quand >= maintenant);
  const lignes = l.slice(0, 4).map(a => {
    const iso = a.quand.slice(0, 10), j = dashJours(iso);
    const jour = j === 0 ? "auj." : j === 1 ? "dem." : j < 7
      ? spParseISO(iso).toLocaleDateString("fr-FR", { weekday: "short" }) : dashDateCourte(iso);
    return `<div class="dash-ag ag-t-note" title="${escHtml(a.titre)}"><em>${escHtml(jour)}</em><b>${escHtml(a.quand.slice(11))}</b><span>${escHtml(a.titre)}</span></div>`;
  }).join("");
  return { lbl: "Prochaines notifications", val: null, vizCls: "dash-viz-haut",
           go: l.length ? "" : "Régler les notifications",
           sub: l.length ? "" : (_dashAgAl.lu ? "Aucune notification réglée." : "Lecture…"),
           viz: lignes ? `<div class="dash-ags">${lignes}</div>` : "" };
}

/* ── Tuile « Pense-bête » ────────────────────────────────────────────────────
   Depuis la 4.4.73 (demande d'Arthur, 14/11/2026), la tuile montre les tâches
   du module Pense-bête (TC, taches.json) : ce qu'on y écrit est une tâche, et
   inversement. Elle reste là même quand la section est masquée (tab: null) :
   on ajoute, coche, modifie et supprime depuis l'accueil. Les anciennes notes
   (S.uiPrefs.penseBete) ont été reprises en tâches par Api.load_taches. */

function dashNoteEcheance(iso) {
  if (!iso) return "";
  const j = dashJours(iso);
  const txt = j < -1 ? "il y a " + -j + " j" : j === -1 ? "hier" : j === 0 ? "aujourd'hui"
            : j === 1 ? "demain" : j <= 30 ? "J−" + j : dashDateCourte(iso);
  return `<span class="dash-note-d${j < 0 ? " c-r" : j === 0 ? " dash-note-auj" : ""}" title="${escHtml(dashDateCourte(iso))}">${txt}</span>`;
}

function dashNotesTuile() {
  if (!_tcBootstrapped) return null;
  const l = tcAFaire().sort(tcTri);
  const lignes = l.slice(0, 3).map(t => `<div class="dash-note" title="${escHtml(t.titre)}" onclick="event.stopPropagation();tcOuvrir(${Number(t.id)})">
      <button type="button" class="dash-note-chk" title="C'est fait" aria-label="Marquer comme faite"
              onclick="event.stopPropagation();dashNoteFaite(${Number(t.id)})"><i class="ph ph-check"></i></button>
      <span class="dash-note-t">${escHtml(t.titre)}</span>${dashNoteEcheance(t.echeance)}</div>`).join("");
  const autres = l.length > 3
    ? `<button type="button" class="dash-note-plus" onclick="event.stopPropagation();dashNotesOuvrir()">+ ${l.length - 3} autre${l.length > 4 ? "s" : ""}</button>` : "";
  return { lbl: "Pense-bête", val: null, go: null, vizCls: "dash-viz-haut",
           sub: l.length ? "" : "Rien à retenir pour l'instant.",
           viz: (lignes ? `<div class="dash-notes">${lignes}</div>` : "")
              + `<div class="dash-notes-pied"><button type="button" class="btn btn-ghost btn-sm dash-tile-btn"
                   onclick="event.stopPropagation();dashNotesOuvrir(true)"><i class="ph ph-plus"></i> Ajouter</button>${autres}</div>` };
}

/** Hauteur des tuiles de l'accueil : deux rangées tiennent sous le bandeau à
    1366 × 720 (docs/accueil.md, « Hauteur des rangées »). */
const DASH_TUILE_HAUT = 222;

/** Pense-bête : une note trop longue pour sa ligne passe à la ligne, tant que
    la tuile garde la hauteur de sa rangée (au moins DASH_TUILE_HAUT). Seule,
    une note a toute la place ; à plusieurs, chaque note coupée gagne une ligne
    à son tour. Ce qui ne tient pas reste dans l'infobulle et la fenêtre.
    Rappelée par dashRender et quand la fenêtre change de taille. */
function dashNotesAjuster() {
  const liste = document.querySelector("#home-cards .dash-notes");
  const tuile = liste && liste.closest(".home-card");
  if (!tuile || !tuile.offsetHeight) return;      // accueil caché : refait à son retour
  const textes = [...liste.querySelectorAll(".dash-note-t")];
  textes.forEach(t => t.style.removeProperty("--l"));
  const plafond = Math.max(tuile.offsetHeight, DASH_TUILE_HAUT);
  for (let l = 2; l <= 8; l++) {
    let change = false;
    for (const t of textes) {
      if (t.scrollHeight <= t.clientHeight + 1) continue;     // déjà entière
      t.style.setProperty("--l", l);
      if (tuile.offsetHeight > plafond) { t.style.setProperty("--l", l - 1); return; }
      change = true;
    }
    if (!change) return;
  }
}
window.addEventListener("resize", dashNotesAjuster);

/** ecrire : curseur dans le champ pour en ajouter une ; rien : la liste. */
function dashNotesOuvrir(ecrire) {
  if (!_tcBootstrapped) { showToastModern("Le pense-bête n'est pas encore chargé", "warn"); return; }
  document.getElementById("dn-texte").value = "";
  document.getElementById("dn-date").value  = "";
  document.getElementById("dn-err").hidden = true;
  dashNotesRenderListe();
  openOvTop("ov-dash-notes");
  if (ecrire) setTimeout(() => document.getElementById("dn-texte").focus(), 60);
}

/** Même liste que la section : modifier ouvre la fenêtre complète de la tâche */
function dashNotesRenderListe() {
  const ligne = (t, faite) => `<div class="dash-nl">
      <button type="button" class="dash-note-chk${faite ? " on" : ""}" title="${faite ? "Remettre à faire" : "C'est fait"}"
              aria-label="${faite ? "Remettre à faire" : "Marquer comme faite"}" onclick="dashNoteFaite(${Number(t.id)})"><i class="ph ph-check"></i></button>
      <span class="dash-note-t">${escHtml(t.titre)}</span>${faite ? "" : dashNoteEcheance(t.echeance)}
      <span class="m-acts">${faite ? "" : `<button type="button" class="m-iconbtn" title="Modifier" aria-label="Modifier" onclick="tcOuvrir(${Number(t.id)})"><i class="ph ph-pencil-simple"></i></button>`}
        <button type="button" class="m-iconbtn danger" title="Supprimer" aria-label="Supprimer" onclick="dashNoteSupprimer(${Number(t.id)})"><i class="ph ph-trash"></i></button></span>
    </div>`;
  const aFaire = tcAFaire().sort(tcTri);
  const faites = TC.taches.filter(t => t.fait).sort((a, b) => b.fait.localeCompare(a.fait));
  document.getElementById("dn-liste").innerHTML =
    (aFaire.length ? aFaire.map(t => ligne(t, false)).join("") : `<div class="dash-nl-vide">Rien à faire.</div>`)
    + (faites.length ? `<div class="dash-nl-titre">Faites</div>` + faites.map(t => ligne(t, true)).join("") : "");
}

function dashNoteEnregistrer() {
  const titre = document.getElementById("dn-texte").value.trim();
  const err = document.getElementById("dn-err");
  if (!titre) { err.hidden = false; document.getElementById("dn-texte").focus(); return; }
  err.hidden = true;
  tcNouvelle({ titre: titre.slice(0, 200), echeance: document.getElementById("dn-date").value || "",
               recurrence: "", projet: "", priorite: 0, note: "" });
  document.getElementById("dn-texte").value = "";
  document.getElementById("dn-date").value = "";
  tcChange();
  document.getElementById("dn-texte").focus();
}

function dashNoteFaite(id) {
  const t = TC && TC.taches.find(x => x.id === id);
  if (!t) return;
  const cocher = !t.fait && !t.recurrence;   // une récurrente a déjà son message
  tcCocher(id);
  if (cocher && !document.getElementById("ov-dash-notes").classList.contains("open"))
    showToastModern("C'est fait : elle reste dans le pense-bête, rubrique « Faites »", "ok");
}

async function dashNoteSupprimer(id) {
  const t = TC && TC.taches.find(x => x.id === id);
  if (!t || !(await confirmer("Supprimer « " + t.titre + " » ?", { ok: "Supprimer" }))) return;
  TC.taches = TC.taches.filter(x => x.id !== id);
  delete TC.faites[id];
  tcChange();
}

/* ── Objectif de patrimoine (S.uiPrefs.dashObjectif = {montant, date}) ───── */

function dashObjectifOuvrir() {
  const o = (S.uiPrefs && S.uiPrefs.dashObjectif) || {};
  document.getElementById("do-montant").value = o.montant || "";
  document.getElementById("do-date").value = o.date || "";
  document.getElementById("do-err").hidden = true;
  document.getElementById("do-suppr").hidden = !o.montant;
  openOvTop("ov-dash-objectif");
  setTimeout(() => document.getElementById("do-montant").focus(), 60);
}

function dashObjectifEnregistrer() {
  // Virgule décimale et espaces acceptés (« 50 000 », « 12 500,50 »)
  const brut = document.getElementById("do-montant").value.replace(/[\s  €]/g, "").replace(",", ".");
  const montant = Number(brut);
  const err = document.getElementById("do-err");
  if (!(montant > 0)) { err.hidden = false; document.getElementById("do-montant").focus(); return; }
  if (!S.uiPrefs) S.uiPrefs = {};
  S.uiPrefs.dashObjectif = { montant: Math.round(montant * 100) / 100, date: document.getElementById("do-date").value || "" };
  closeOv("ov-dash-objectif");
  dashRender();
  dashSauverPrefs();
}

function dashObjectifSupprimer() {
  if (S.uiPrefs) delete S.uiPrefs.dashObjectif;
  closeOv("ov-dash-objectif");
  dashRender();
  dashSauverPrefs();
}

/** Icône du module d'une tuile, la même que dans la barre latérale. */
const DASH_ICONS = {
  "PEA": "chart-line-up", "Patrimoine": "bank", "Sports": "person-simple-run",
  "Santé": "heartbeat", "Prêt": "hand-coins",
  "Sauvegarde": "usb", "Comptes": "wallet", "CTO": "briefcase", "Crypto": "currency-btc",
  "Bourse": "globe-hemisphere-west", "Simulateurs": "calculator", "Actus": "newspaper", "Pense-bête": "note-pencil",
  "Agenda": "calendar-blank", "Bilan": "chart-bar", "Garmin": "watch", "Montres": "watch",
};
function dashIcon(w) {
  const ic = DASH_ICONS[w.module];
  return ic ? `<i class="ph ph-${ic}"></i>` : "";
}

function dashSkeletonHtml(w) {
  return `<div class="home-card" style="cursor:default">
    <span class="home-card-lbl">${dashIcon(w)}${escHtml(w.label)}</span>
    <span class="dash-skel-bar"></span>
    <span class="dash-skel-bar sm"></span>
  </div>`;
}

function dashRender() {
  const box = document.getElementById("home-cards");
  if (!box) return;
  // Un CTO est dans S (« Compte actif ») : les tuiles du PEA le liraient. L'accueil
  // n'est pas affiché à ce moment-là ; y revenir remet le PEA et redessine tout.
  if (_estCto()) return;
  dashRenderBar();
  box.classList.toggle("dash-editing", _dashEdit);
  const cfg = dashConfig();
  const html = [];
  // Un module décoché (Paramètres → Modules) emporte ses tuiles
  const visibles = _modulesVisibles();
  const actives = cfg.filter(c => c.on).map(c => DASH_WIDGETS.find(x => x.id === c.id))
    .filter(w => {
      const sec = w && w.tab ? _navSectionOf(w.tab) : null;
      return w && (!sec || visibles.has(sec.id));
    });
  actives.forEach(w => {
    let d = null;
    try { d = w.render(); } catch (e) { d = null; }
    if (d) { html.push(dashCardHtml(w, d, false)); return; }
    // Rien à afficher : soit le module charge encore, soit il n'a vraiment
    // rien à dire. En mode édition la tuile reste visible en grisé, sinon on
    // ne pourrait plus ni la changer ni la retirer.
    if (!(w.ready ? w.ready() : dashModuleReady(w.module))) { html.push(dashSkeletonHtml(w)); return; }
    if (_dashEdit) {
      html.push(dashCardHtml(w, { lbl: w.label, val: "—",
                                  sub: "rien à afficher pour l'instant" }, true));
    }
  });
  if (_dashEdit) {
    html.push(`<button type="button" class="home-card dash-add" onclick="dashOpenPick(null)">
      <span class="dash-add-plus"><i class="ph ph-plus"></i></span><span>Ajouter une tuile</span></button>`);
  }
  // Des tuiles actives mais toutes vides : c'est le cas d'un nouvel
  // utilisateur, ses modules n'ont encore rien à montrer
  box.innerHTML = html.length ? html.join("")
    : actives.length
    ? `<div class="dash-empty" style="grid-column:1/-1">
         Tes tuiles apparaîtront ici dès que tes modules auront leurs premières données.</div>`
    : `<div class="dash-empty" style="grid-column:1/-1">
         Aucune tuile active. Clique sur <b>✎ Modifier les tuiles</b> pour choisir
         ce que tu veux voir ici.</div>`;
  if (_dashEdit) dashWireHomeDnd(box);
  dashNotesAjuster();
  homePilouBourse();   // Pilou suit la bourse du jour
}

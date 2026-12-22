/* Module Garmin (docs/modules/garmin.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE GARMIN (garmin.py, docs/modules/garmin.md, 03/11/2026)
   La montre, lue par la clé API personnelle de Garmin. Trois choses à cocher :
   les séances (ajoutées à Sports), les pesées (ajoutées à Santé) et la forme
   du jour (sommeil, Body Battery, VFC, FC au repos, pas, stress), gardée dans
   garmin.json pour l'onglet Ma forme et les tuiles. Python lit Garmin ; c'est
   ce bloc qui ajoute séances et pesées à SP et SA (la page les tient en
   mémoire et les réécrit en entier), puis le signale (save_garmin_vus) : une
   séance supprimée dans Pilote ne revient pas.
   ══════════════════════════════════════════════════════════════════════════ */

const GA = { config: null, enCours: false, erreur: "", code: "", erreurs: [], formCle: false, mesure: "sommeil", periode: 30 };
let _gaBootstrapped = false;
// Coros (bloc co* plus bas) : déclaré ici, Ma forme et les tuiles le lisent
const CO = { config: null, enCours: false, erreur: "", code: "", erreurs: [], attente: false, erreurCnx: "", choixCnx: null };
let _coBootstrapped = false;
let _gaChart = null;
const GA_LIEN_CLE = "https://connect.garmin.com/app/settings/personalApiToken";
const GA_AUTO_MS = 60 * 60 * 1000;     // au lancement, si la dernière synchronisation date de plus d'une heure
const GA_PERIODE_MS = 2 * 60 * 60 * 1000;   // Pilote resté ouvert : toutes les 2 heures
const GA_CHOIX = [
  ["seances", "Séances", "chaque activité de la montre devient une séance de Sports, records compris"],
  ["pesees",  "Pesées",  "les pesées de Garmin Connect (balance Index ou saisie dans l'app) vont dans Santé"],
  ["forme",   "Forme du jour", "sommeil, Body Battery, VFC, FC au repos, pas, stress, SpO2, respiration, âge physique"],
  ["cycle",   "Cycle menstruel", "seulement si tu le suis dans Garmin Connect ; sans données, rien ne s'affiche"],
];
// Garmin propose ces durées à la création de la clé (FAQ, 03/11/2026)
const GA_DUREES = [[365, "1 an"], [180, "180 jours"], [90, "90 jours"], [30, "30 jours"]];
const GA_RAPPEL_JOURS = 14;            // bandeau de Ma forme : la clé expire dans moins de deux semaines
// [clé de garmin.json, libellé, unité, valeur affichée, type de courbe]
const GA_MESURES = [
  ["sommeil", "Sommeil",      "h",   v => (v / 60).toFixed(1).replace(".", ","), "bar"],
  ["sommeilScore", "Score de sommeil", "", v => String(v),                         "line"],
  ["bbMax",   "Body Battery", "",    v => String(v),                                "line"],
  ["vfc",     "VFC",          "ms",  v => String(v),                                "line"],
  ["fcRepos", "FC au repos",  "bpm", v => String(v),                                "line"],
  ["pas",     "Pas",          "",    v => Number(v).toLocaleString("fr-FR"),       "bar"],
  ["stress",  "Stress",       "",    v => String(v),                                "line"],
  ["intensite", "Minutes intenses", "min", v => String(v),                         "bar"],
  ["spo2",    "SpO2",         "%",   v => String(v),                                "line"],
  ["respiration", "Respiration", "/min", v => String(v),                            "line"],
];
const GA_VFC = { BALANCED: "équilibrée", UNBALANCED: "déséquilibrée", LOW: "basse", POOR: "faible" };
// Périodes de la courbe : [jours, bouton] ; à partir de 6 mois, un point par
// semaine (26 et 52 semaines pleines)
const GA_PERIODES = [[7, "7 jours"], [30, "1 mois"], [182, "6 mois"], [364, "1 an"]];
// Records de course (garmin.json, records) : [mètres, libellé]
const GA_RECORDS = [["1000", "1 km"], ["5000", "5 km"], ["10000", "10 km"], ["21098", "Semi-marathon"], ["42195", "Marathon"]];
// trainingEffectLabel de Garmin (vus sur une vraie montre le 03/11/2026)
const GA_EFFETS = { AEROBIC_BASE: "base aérobie", ANAEROBIC_CAPACITY: "capacité anaérobie",
  LACTATE_THRESHOLD: "seuil lactique", RECOVERY: "récupération", SPEED: "vitesse", TEMPO: "tempo", VO2MAX: "VO2max" };

function gaApi() { const a = window.pywebview && window.pywebview.api; return a && a.load_garmin ? a : null; }
function gaConnecte() { return !!(GA.config && GA.config.connecte); }
/** La forme de chaque jour : Garmin, et Coros pour ce que Garmin n'a pas mesuré. */
function gaJours() {
  const g = (GA.config && GA.config.jours) || {}, c = (CO.config && CO.config.jours) || {};
  if (!Object.keys(c).length) return g;
  const out = {};
  Object.keys(c).concat(Object.keys(g)).forEach(k => { out[k] = Object.assign({}, c[k], g[k]); });
  return out;
}

/** [jour, valeurs] du jour le plus récent qui a `cle`, ou [null, null]. */
function gaDernier(cle) {
  const j = gaJours(), dates = Object.keys(j).sort();
  for (let i = dates.length - 1; i >= 0; i--) if (j[dates[i]][cle] != null) return [dates[i], j[dates[i]]];
  return [null, null];
}

/** Les `n` derniers jours (jusqu'à aujourd'hui) : [{jour, v}], v null sans mesure. */
function gaSerie(cle, n) {
  const j = gaJours(), out = [], d = new Date();
  d.setDate(d.getDate() - (n - 1));
  for (let i = 0; i < n; i++, d.setDate(d.getDate() + 1)) {
    const k = todayISO(d);
    out.push({ jour: k, v: j[k] && j[k][cle] != null ? j[k][cle] : null });
  }
  return out;
}

/** Points de la courbe sur `n` jours : un par jour jusqu'à un mois, puis la
    moyenne de chaque semaine (la dernière finit aujourd'hui) : [{jour, v}]. */
function gaPoints(cle, n) {
  const s = gaSerie(cle, n);
  if (n <= 31) return s;
  const out = [];
  for (let fin = s.length; fin > 0; fin -= 7) {
    const bout = s.slice(Math.max(0, fin - 7), fin), v = bout.map(x => x.v).filter(x => x != null);
    out.unshift({ jour: bout[0].jour, v: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null });
  }
  return out;
}

/** Score de sommeil : les paliers de Garmin. */
function gaScoreSommeil(v) {
  return v >= 90 ? "excellent" : v >= 80 ? "bon" : v >= 60 ? "passable" : "médiocre";
}

/** Heures moyennes de coucher et de lever sur `n` jours, et l'écart type du
    coucher (sa régularité), ou null. Un coucher après minuit compte pour la veille. */
function gaHoraires(n) {
  const min = h => { const [a, b] = String(h).split(":").map(Number); return a * 60 + b; };
  const c = gaSerie("coucher", n).map(x => x.v).filter(Boolean).map(h => { const m = min(h); return m < 720 ? m + 1440 : m; });
  const l = gaSerie("lever", n).map(x => x.v).filter(Boolean).map(min);
  if (!c.length || !l.length) return null;
  const moy = a => a.reduce((x, y) => x + y, 0) / a.length;
  const mc = moy(c), ecart = Math.round(Math.sqrt(moy(c.map(x => (x - mc) ** 2))));
  const hh = m => { m = Math.round(m) % 1440; return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
  return { coucher: hh(mc), lever: hh(moy(l)), ecart, nuits: c.length };
}

/** Un temps en secondes : « 23:41 » ou « 1:47:05 ». */
function gaChrono(s) {
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = Math.round(s % 60);
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
}

/** L'effet d'entraînement d'une séance, en texte court, ou "". */
function gaEffet(s) {
  const t = [];
  if (s.effetType && GA_EFFETS[s.effetType]) t.push(GA_EFFETS[s.effetType]);
  if (s.effetAero) t.push("aérobie " + String(s.effetAero).replace(".", ","));
  if (s.effetAnaero) t.push("anaérobie " + String(s.effetAnaero).replace(".", ","));
  return t.length ? "effet " + t.join(" · ") : "";
}

function gaDuree(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? h + " h " + String(m).padStart(2, "0") : m + " min";
}

function gaQuand(iso) {
  if (!iso) return "jamais";
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const jour = todayISO(d) === todayISO() ? "aujourd'hui" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return jour + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

function gaAncienne() {
  const d = GA.config && GA.config.derniere;
  return !d || Date.now() - new Date(d).getTime() > GA_AUTO_MS;
}

async function gaBootstrap() {
  if (_gaBootstrapped) return;
  const api = gaApi();
  if (!api) return;
  const r = await api.load_garmin();
  if (!r || !r.ok) { console.warn("[garmin] load KO", r); return; }
  GA.config = r;
  _gaBootstrapped = true;
  // Au lancement, une fois Sports et Santé lus (on y ajoute ce qui arrive)
  if (gaConnecte() && gaAncienne()) setTimeout(() => gaSynchroniser(true), 4000);
  // Pilote resté ouvert : une synchronisation discrète toutes les 2 heures
  setInterval(() => {
    const d = GA.config && GA.config.derniere;
    if (gaConnecte() && (!d || Date.now() - new Date(d).getTime() > GA_PERIODE_MS)) gaSynchroniser(true);
  }, 10 * 60 * 1000);
}

/* ── Synchronisation ─────────────────────────────────────────────────────── */

/** discret : au lancement, rien à dire s'il n'y a rien de nouveau. */
async function gaSynchroniser(discret) {
  const api = gaApi();
  if (!api || GA.enCours || !gaConnecte()) return;
  GA.enCours = true;
  gaRenderEtat();
  let r = null;
  try {
    const vis = _modulesVisibles();
    if (vis.has("sec-sport") && !_spBootstrapped) await spBootstrap();
    if (vis.has("sec-sante") && !_saBootstrapped) await saBootstrap(true);
    r = await api.save_garmin_synchro();
  } catch (e) { r = { ok: false, error: String(e) }; }
  if (r && r.gele) { GA.enCours = false; gaRenderEtat(); return; }
  if (!r || !r.ok) {
    GA.enCours = false;
    GA.erreur = (r && r.error) || "Synchronisation impossible.";
    GA.code = (r && r.code) || "";
    if (!discret || GA.code === "auth") showToastModern("Garmin : " + GA.erreur, "err");
    gaRenderTout();
    return;
  }
  GA.erreur = ""; GA.code = "";
  GA.erreurs = r.erreurs || [];
  GA.config = Object.assign({}, GA.config, {
    connecte: r.connecte, connecteLe: r.connecteLe, depuis: r.depuis, choix: r.choix,
    derniere: r.derniere, expire: r.expire, jours: r.jours, ageForme: r.ageForme, cycle: r.cycle });
  let n = { seances: 0, pesees: 0 };
  try { n = await gaAjouter(r.seances || [], r.pesees || []); }
  catch (e) { console.warn("[garmin] ajout KO", e); }
  GA.enCours = false;
  const parts = [];
  if (n.seances) parts.push(n.seances + " séance" + (n.seances > 1 ? "s" : ""));
  if (n.pesees)  parts.push(n.pesees + " pesée" + (n.pesees > 1 ? "s" : ""));
  if (parts.length || !discret || GA.erreurs.length) {
    const tot = n.seances + n.pesees;
    const rec = n.records ? ", dont " + n.records + " record" + (n.records > 1 ? "s" : "") : "";
    showToastModern(parts.length ? "Garmin : " + parts.join(" et ") + " ajoutée" + (tot > 1 ? "s" : "") + rec
                                 : (GA.erreurs.length ? "Garmin : synchronisation incomplète" : "Garmin : rien de nouveau"),
                    GA.erreurs.length ? "warn" : "ok");
  }
  gaRenderTout();
  if (typeof dashRender === "function") dashRender();
}

/** Même jour, même sport, durée proche : la séance saisie à la main est la même.
    Déjà venue d'une autre montre (ou d'un .fit) : la même seulement à 10 min près. */
function gaMemeSeance(s, g, cle) {
  if (s[cle || "garminId"] || s.date !== g.date || s.sport !== g.sport) return false;
  if (s.garminId || s.corosId || s.fitId) {
    const mn = t => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
    return !!(s.time && g.time && Math.abs(mn(s.time) - mn(g.time)) <= 10);
  }
  const a = spNum(s.duration), b = spNum(g.duration);
  return !a || !b || Math.abs(a - b) <= Math.max(15, 0.25 * b);
}

/** Ajoute à Sports et Santé ce qui n'y est pas ; rien n'est marqué vu tant
    que l'enregistrement du module n'a pas réussi. src : d'où viennent les
    séances (Garmin par défaut ; Coros et les .fit ont leur identifiant). */
async function gaAjouter(seances, pesees, src) {
  src = src || { cle: "garminId", nom: "Garmin", vus: ids => gaApi().save_garmin_vus(ids) };
  const cle = src.cle, api = window.pywebview && pywebview.api, vus = [], n = { seances: 0, pesees: 0, records: 0 };
  if (seances.length && SP) {
    const avant = spSessions(), liste = avant.map(s => Object.assign({}, s)), pris = [];
    seances.forEach(g => {
      if (liste.some(s => String(s[cle] || "") === g[cle])) { pris.push(g[cle]); return; }
      const deja = liste.find(s => gaMemeSeance(s, g, cle));
      if (deja) { deja[cle] = g[cle]; if (g.record) deja.record = true; pris.push(g[cle]); return; }
      const s = { id: spNextId("session"), date: g.date, time: g.time || "", sport: g.sport,
                  duration: g.duration, distance: g.distance, elevation: g.elevation,
                  note: g.note || "", [cle]: g[cle] };
      if (g.marque) s.marque = g.marque;
      if (g.lieu && spHasField(g.sport, "lieu")) s.lieu = g.lieu;
      if (g.fcMoy) s.fcMoy = g.fcMoy;
      if (g.kcal) s.kcal = g.kcal;
      ["effetAero", "effetAnaero", "effetType"].forEach(k => { if (g[k] != null) s[k] = g[k]; });
      if (g.record) { s.record = true; n.records++; }
      liste.push(s); pris.push(g[cle]); n.seances++;
    });
    SP.sessions = liste;
    const w = await api.save_sports(SP);
    if (w && w.ok) vus.push(...pris);
    else { SP.sessions = avant; n.seances = 0; n.records = 0; if (!(w && w.gele)) showToastModern(src.nom + " : séances non enregistrées dans Sports", "err"); }
    if (n.seances) spRenderAll();
  }
  if (pesees.length && SA) {
    const avant = saMesures().slice(), pris = [];
    pesees.forEach(g => {
      // Une pesée déjà saisie ce jour-là (FitDays, à la main) l'emporte
      if (saMesures().some(m => String(m.garminId || "") === g.garminId || m.date === g.date)) { pris.push(g.garminId); return; }
      const m = { id: saNextId("mesure"), date: g.date, time: g.time || "", source: "garmin", note: "", garminId: g.garminId };
      ["poids", "imc", "graisse", "eau"].forEach(k => { if (g[k] != null) m[k] = g[k]; });
      SA.mesures.push(m); pris.push(g.garminId); n.pesees++;
    });
    if (await saSave()) vus.push(...pris);
    else { SA.mesures = avant; n.pesees = 0; }
    if (n.pesees && String(document.body.dataset.activeTab || "").startsWith("sa-")) saRenderAll();
  }
  if (vus.length && src.vus) {
    try { await src.vus(vus); } catch (e) { console.warn("[" + src.nom + "] vus KO", e); }
  }
  return n;
}

/* ── Connexion ───────────────────────────────────────────────────────────── */

function gaLienGarmin() {
  const api = gaApi();
  if (api) api.open_url(GA_LIEN_CLE);
}

function gaCasesHtml(choix, onchange) {
  return `<div class="ga-cases">${GA_CHOIX.map(([cle, nom, aide]) => `
    <label class="sv-check"><input type="checkbox" value="${cle}"${onchange ? ` onchange="${onchange}"` : ""}${(choix ? choix[cle] : cle !== "cycle") ? " checked" : ""}>
      <span><b>${nom}</b> <span class="ag-aide">${aide}</span></span></label>`).join("")}</div>`;
}

function gaLireCases() {
  const choix = {};
  document.querySelectorAll("#ga-cnx-boite .ga-cases input").forEach(i => { choix[i.value] = i.checked; });
  return choix;
}

function gaRenderConnexion() {
  const box = document.getElementById("ga-cnx-boite");
  if (!box) return;
  if (!gaApi()) { box.innerHTML = `<p class="ac-note">Disponible dans l'application.</p>`; return; }
  const cfg = GA.config || { connecte: false, choix: null };
  const err = GA.code === "auth" || GA.code === "config" || GA.code === "saisie" ? escHtml(GA.erreur) : "";
  if (cfg.connecte && !GA.formCle) {
    box.innerHTML = `
      <div class="ac-etat"><i class="ph ph-check-circle"></i><span>Connecté${cfg.connecteLe ? " depuis le <b>" + escHtml(dashDateCourte(cfg.connecteLe)) + "</b>" : ""}</span></div>
      <div class="fg"><label>Ce que Pilote lit</label>${gaCasesHtml(cfg.choix, "gaRegler()")}</div>
      <div class="fg"><label for="ga-depuis">Séances et pesées depuis le</label>
        <input id="ga-depuis" type="date" value="${escHtml(cfg.depuis || "")}" max="${todayISO()}" onchange="gaRegler()"></div>
      <div class="fg"><label for="ga-expire">La clé expire le</label>
        <input id="ga-expire" type="date" value="${escHtml(cfg.expire || "")}" onchange="gaRegler()"></div>
      <p class="ac-note">Deux semaines avant, Ma forme te le rappelle ; ton iPhone peut aussi sonner
        (Agenda › Notifications › Clé Garmin à renouveler).</p>
      <p class="ac-note" id="ga-cnx-etat">${gaEtatTexte()}</p>
      <div class="ac-btns">
        <button type="button" class="btn btn-primary" onclick="gaSynchroniser()"${GA.enCours ? " disabled" : ""}><i class="ph ph-arrows-clockwise"></i> Synchroniser maintenant</button>
        <button type="button" class="btn btn-ghost" onclick="GA.formCle=true;GA.erreur='';gaRenderConnexion()">Changer de clé</button>
        <button type="button" class="btn btn-ghost" onclick="gaDeconnecter()">Déconnecter</button>
      </div>
      <div class="ac-err">${err}</div>`;
    return;
  }
  const d = new Date(); d.setDate(d.getDate() - 30);
  box.innerHTML = `
    <div class="fg"><label for="ga-cle">Clé API personnelle</label>
      <input id="ga-cle" type="password" autocomplete="off" spellcheck="false" placeholder="Colle la clé ici"></div>
    <div class="fg"><label for="ga-duree">Durée choisie sur Garmin Connect</label>
      <select id="ga-duree">${GA_DUREES.map(([n, l]) => `<option value="${n}">${l}</option>`).join("")}</select></div>
    <div class="fg"><label for="ga-depuis">Séances et pesées depuis le</label>
      <input id="ga-depuis" type="date" value="${escHtml((cfg.connecte && cfg.depuis) || todayISO(d))}" max="${todayISO()}"></div>
    <div class="fg"><label>Ce que Pilote lit</label>${gaCasesHtml(cfg.connecte ? cfg.choix : null, "")}</div>
    <p class="ac-note">Pilote vérifie la clé auprès de Garmin avant de l'enregistrer. Une séance déjà
      saisie à la main (même jour, même sport) n'est pas ajoutée une seconde fois.</p>
    <div class="ac-btns">
      <button class="btn btn-primary" id="ga-btn-cnx" onclick="gaConnecter()"><i class="ph ph-plug"></i> Connecter</button>
      ${cfg.connecte ? `<button class="btn btn-ghost" onclick="GA.formCle=false;GA.erreur='';gaRenderConnexion()">Annuler</button>` : ""}
    </div>
    <div class="ac-err" id="ga-cnx-err">${err}</div>`;
  const champ = document.getElementById("ga-cle");
  champ.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); gaConnecter(); } });
}

function gaEtatTexte() {
  if (GA.enCours) return "Synchronisation en cours…";
  const d = GA.config && GA.config.derniere;
  return "Dernière synchronisation : " + gaQuand(d) + ". Pilote synchronise à chaque lancement "
       + "(si la dernière date de plus d'une heure) et quand tu cliques sur Synchroniser.";
}

async function gaConnecter() {
  const api = gaApi();
  const btn = document.getElementById("ga-btn-cnx");
  const err = document.getElementById("ga-cnx-err");
  if (!api || !btn || btn.disabled) return;
  const cle = document.getElementById("ga-cle").value;
  const depuis = document.getElementById("ga-depuis").value;
  const duree = Number(document.getElementById("ga-duree").value) || null;
  const choix = gaLireCases();
  const lbl = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<i class="ph ph-circle-notch ac-tourne"></i> Vérification auprès de Garmin…`;
  err.textContent = "";
  let r = null;
  try {
    r = await api.save_garmin(cle, depuis, duree);
    if (r && r.ok) r = await api.save_garmin_reglages(choix, "", null);
  } catch (e) { r = { ok: false, error: String(e) }; }
  btn.disabled = false;
  btn.innerHTML = lbl;
  if (r && r.gele) return;
  if (!r || !r.ok) {
    err.textContent = (r && r.error) || "Connexion impossible.";
    document.getElementById("ga-cle").focus();
    return;
  }
  GA.config = r;
  GA.formCle = false; GA.erreur = ""; GA.code = ""; GA.erreurs = [];
  _gaBootstrapped = true;
  showToastModern("Compte Garmin connecté", "ok");
  goTab("ga-forme"); _setActiveSidebar("ga-forme");
  gaSynchroniser(false);
}

async function gaRegler() {
  const api = gaApi();
  if (!api) return;
  const champ = document.getElementById("ga-depuis");
  const fin = document.getElementById("ga-expire");
  const r = await api.save_garmin_reglages(gaLireCases(), champ ? champ.value : "", fin ? fin.value : null);
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern((r && r.error) || "Réglage non enregistré", "err"); return; }
  GA.config = r;
  gaRenderTout();
  if (typeof dashRender === "function") dashRender();
}

async function gaDeconnecter() {
  const api = gaApi();
  if (!api) return;
  const r = await api.save_garmin_deconnexion();
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern((r && r.error) || "Déconnexion impossible", "err"); return; }
  GA.config = r;
  GA.erreur = ""; GA.code = ""; GA.erreurs = []; GA.formCle = false;
  gaRenderTout();
  showToastModern("Compte Garmin déconnecté : Pilote a oublié la clé", "ok");
}

/* ── Ma forme ────────────────────────────────────────────────────────────── */

function gaRenderEtat() {
  const conn = gaConnecte() || coConnecte();
  const der = [gaConnecte() && GA.config.derniere, coConnecte() && CO.config.derniere].filter(Boolean).sort().pop();
  const maj = document.getElementById("ga-maj");
  if (maj) maj.textContent = !conn ? "" : GA.enCours || CO.enCours ? "Synchronisation…" : "Synchronisé " + gaQuand(der);
  const btn = document.getElementById("ga-btn-synchro");
  // .btn impose son display : [hidden] seul ne le cacherait pas
  if (btn) { btn.disabled = GA.enCours || CO.enCours || !conn; btn.style.display = conn ? "" : "none"; }
  const etat = document.getElementById("ga-cnx-etat");
  if (etat) etat.textContent = gaEtatTexte();
  const etatCo = document.getElementById("co-cnx-etat");
  if (etatCo) etatCo.textContent = coEtatTexte();
}

function gaRenderTout() {
  gaRenderEtat();
  gaRenderForme();
  gaRenderConnexion();
  coRenderConnexion();
  if (typeof cfgRenderModule === "function") cfgRenderModule("garmin");
}

/** Une case du haut de Ma forme. Avec `mesure` (clé de GA_MESURES), un clic
    montre cette mesure dans la courbe, et la case affichée par la courbe est en couleur. */
function gaKpi(lbl, val, sub, mesure) {
  const clic = mesure ? ` ga-kpi-clic${mesure === GA.mesure ? " accent" : ""}" role="button" tabindex="0"
    title="Voir dans la courbe" onclick="GA.mesure='${mesure}';gaRenderForme()"
    onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}` : "";
  return `<div class="mkpi${clic}"><span class="mkpi-lbl">${escHtml(lbl)}</span>
    <span class="mkpi-val">${val}</span><span class="mkpi-sub">${escHtml(sub || "")}</span></div>`;
}

function gaRenderForme() {
  const box = document.getElementById("ga-forme");
  if (!box) return;
  const jours = gaJours();
  if (!gaConnecte() && !coConnecte() && !Object.keys(jours).length) {
    box.innerHTML = `<div class="card"><div class="card-b"><div class="m-empty">
      Connecte ta montre Garmin ou Coros pour voir ici ton sommeil, ta VFC et tes pas,
      et retrouver ses séances dans Sports. Une autre montre&nbsp;: importe ses fichiers .fit.<br><br>
      <button class="btn btn-primary" onclick="goTab('ga-connexion');_setActiveSidebar('ga-connexion')"><i class="ph ph-plug"></i> Garmin</button>
      <button class="btn btn-primary" onclick="goTab('co-connexion');_setActiveSidebar('co-connexion')"><i class="ph ph-plug"></i> Coros</button>
      <button class="btn btn-ghost" onclick="goTab('mo-fit');_setActiveSidebar('mo-fit')"><i class="ph ph-file-arrow-down"></i> Fichiers .fit</button>
    </div></div></div>`;
    return;
  }
  const choix = (GA.config && GA.config.choix) || {};
  const alerte = GA.erreur
    ? `<div class="ga-erreurs"><b>Synchronisation impossible.</b> ${escHtml(GA.erreur)}</div>`
    : GA.erreurs.length ? `<div class="ga-erreurs"><b>Synchronisation incomplète.</b> ${GA.erreurs.map(escHtml).join(" · ")}</div>`
    : !gaConnecte() && !coConnecte() ? `<div class="ga-erreurs">Aucune montre connectée : ces chiffres sont ceux déjà lus.
        <a href="#" onclick="event.preventDefault();goTab('ga-connexion');_setActiveSidebar('ga-connexion')">Garmin</a> ·
        <a href="#" onclick="event.preventDefault();goTab('co-connexion');_setActiveSidebar('co-connexion')">Coros</a></div>` : "";
  const alerteCo = CO.erreur ? `<div class="ga-erreurs"><b>Coros : synchronisation impossible.</b> ${escHtml(CO.erreur)}</div>`
    : CO.erreurs.length ? `<div class="ga-erreurs"><b>Coros : synchronisation incomplète.</b> ${CO.erreurs.map(escHtml).join(" · ")}</div>` : "";
  const reste = gaJoursAvantExpiration();
  const rappel = reste != null && reste <= GA_RAPPEL_JOURS
    ? `<div class="ga-erreurs"><b>${reste < 0 ? "Ta clé Garmin a expiré" : "Ta clé Garmin expire " + (reste === 0 ? "aujourd'hui" : reste === 1 ? "demain" : "dans " + reste + " jours")}.</b>
        Crée-en une nouvelle sur Garmin Connect, puis colle-la dans
        <a href="#" onclick="event.preventDefault();GA.formCle=true;goTab('ga-connexion');_setActiveSidebar('ga-connexion')">Connexion</a>.</div>` : "";

  let forme = "";
  if (choix.forme === false && !Object.keys(jours).length) {
    forme = `<div class="card"><div class="card-b"><div class="m-empty">La forme du jour n'est pas cochée
      dans Garmin › Connexion.</div></div></div>`;
  } else if (!Object.keys(jours).length) {
    forme = `<div class="card"><div class="card-b"><div class="m-empty">${GA.enCours ? "Lecture de Garmin…"
      : "Rien de ta montre pour l'instant : synchronise, ou porte-la une nuit."}</div></div></div>`;
  } else {
    const [jS, s] = gaDernier("sommeil");
    const [jB, b] = gaDernier("bbMax");
    const [jV, v] = gaDernier("vfc");
    const [jF, f] = gaDernier("fcRepos");
    const [jP, p] = gaDernier("pas");
    const moyF = gaMoyenne("fcRepos", 30);
    const kpis = [
      s ? gaKpi("Sommeil", gaDuree(s.sommeil), gaNuit(jS), "sommeil") : "",
      s && s.sommeilScore != null ? gaKpi("Score de sommeil", String(s.sommeilScore), gaScoreSommeil(s.sommeilScore)
        + (gaMoyenne("sommeilScore", 7) != null ? " · moyenne 7 j : " + gaMoyenne("sommeilScore", 7) : ""), "sommeilScore") : "",
      b ? gaKpi("Body Battery", String(b.bbMax), "au plus haut " + gaLeJour(jB) + (b.bbFin != null ? " · dernière valeur " + b.bbFin : ""), "bbMax") : "",
      v ? gaKpi("VFC de la nuit", v.vfc + " ms", (GA_VFC[v.vfcStatut] || "") + (GA_VFC[v.vfcStatut] ? " · " : "") + dashDateCourte(jV), "vfc") : "",
      f ? gaKpi("FC au repos", f.fcRepos + " bpm", (moyF ? "moyenne 30 j : " + moyF + " · " : "") + dashDateCourte(jF), "fcRepos") : "",
      p ? gaKpi("Pas", Number(p.pas).toLocaleString("fr-FR"), (p.objectifPas ? "objectif " + Number(p.objectifPas).toLocaleString("fr-FR") + " · " : "") + gaLeJour(jP), "pas") : "",
    ].join("");
    // Deuxième rangée : ce que la montre mesure en plus (rien si elle ne le mesure pas)
    const [jO, o] = gaDernier("spo2");
    const [jR, rs] = gaDernier("respiration");
    const age = GA.config && GA.config.ageForme;
    const [jC, rc] = gaDernier("recup");
    const hor = gaHoraires(30);
    const kpis2 = [
      hor ? gaKpi("Coucher et lever", hor.coucher + " → " + hor.lever,
                  "moyenne 30 j · coucher régulier à ± " + hor.ecart + " min") : "",
      rc ? gaKpi("Récupération", rc.recup + " %", "d'après Coros · " + gaLeJour(jC)) : "",
      o ? gaKpi("SpO2", o.spo2 + " %", "moyenne du jour · " + dashDateCourte(jO), "spo2") : "",
      rs ? gaKpi("Respiration", rs.respiration + " /min", "moyenne du jour · " + dashDateCourte(jR), "respiration") : "",
      age ? gaKpi("Âge physique", String(age.age).replace(".", ",") + " ans",
                  (age.reel ? "âge réel " + age.reel + " ans" : "") + (age.atteignable ? (age.reel ? " · " : "") + "atteignable " + String(age.atteignable).replace(".", ",") : "")) : "",
    ].join("");
    const m = GA_MESURES.find(x => x[0] === GA.mesure) || GA_MESURES[0];
    const per = GA_PERIODES.find(x => x[0] === GA.periode) || GA_PERIODES[1];
    const moy = gaMoyenne(m[0], per[0]);
    forme = `<div class="mkpis">${kpis}${kpis2}</div>
      <div class="card"><div class="card-h ga-courbe-h"><span class="card-t">${per[0] === 7 ? "7 derniers jours" : per[0] === 30 ? "30 derniers jours" : per[0] === 182 ? "6 derniers mois" : "La dernière année"}</span>
        <div class="sa-ranges">${GA_PERIODES.map(x => `<button class="btn btn-sm btn-ghost${x[0] === per[0] ? " active" : ""}"
          onclick="GA.periode=${x[0]};gaRenderForme()">${escHtml(x[1])}</button>`).join("")}</div>
        <span class="ga-moy">${moy != null ? "moyenne : " + m[3](moy) + (m[2] ? " " + m[2] : "") + (per[0] > 31 ? " · un point par semaine" : "") : ""}</span>
        <div class="sa-ranges ga-mesures">${GA_MESURES.map(x => `<button class="btn btn-sm btn-ghost${x[0] === m[0] ? " active" : ""}"
          onclick="GA.mesure='${x[0]}';gaRenderForme()">${escHtml(x[1])}</button>`).join("")}</div></div>
        <div class="card-b"><div class="ga-chart"><canvas id="ga-chart"></canvas></div></div></div>`;
  }

  // Deux blocs : la santé (sommeil, récupération, cycle), puis le sport
  // (minutes intenses, records, séances). Un bloc vide n'a pas de titre.
  const im = gaIntensiteSemaine();
  const sport = (im ? `<div class="mkpis ga-kpis-seuls">${gaKpi("Minutes intenses", im.total + " min",
      "cette semaine" + (im.objectif ? " · objectif " + im.objectif + " min" : ""))}</div>` : "")
    + gaRecordsHtml() + gaSeancesHtml();
  const sante = forme + gaCycleHtml();
  box.innerHTML = alerte + alerteCo + rappel
    + `<h2 class="ga-bloc-t"><i class="ph ph-heartbeat"></i> Santé</h2>` + sante
    + (sport ? `<h2 class="ga-bloc-t"><i class="ph ph-person-simple-run"></i> Sport</h2>` + sport : "");
  gaRenderCourbe();
}

/** Jours avant la fin de la clé (date donnée à la connexion), ou null. */
function gaJoursAvantExpiration() {
  const fin = GA.config && GA.config.expire;
  if (!gaConnecte() || !fin) return null;
  return Math.round((spParseISO(fin) - spParseISO(todayISO())) / 864e5);
}

/** Minutes intenses du lundi à aujourd'hui (Garmin compte une minute intense
    pour deux) et l'objectif de la semaine réglé dans Garmin, ou null. */
function gaIntensiteSemaine() {
  const j = gaJours(), auj = todayISO(), lundi = bilanLundiDe(auj);
  let total = 0, vu = false, objectif = 0;
  for (let k = lundi; k <= auj; k = bilanPlus(k, 1)) {
    if (j[k] && j[k].intensite != null) { total += j[k].intensite; vu = true; }
    if (j[k] && j[k].objectifIntensite) objectif = j[k].objectifIntensite;
  }
  return vu ? { total, objectif } : null;
}

/** Le cycle au jour près : celui lu à la dernière synchronisation, avancé
    des jours passés depuis (tant qu'on reste dans le cycle prévu). */
function gaCycleDuJour() {
  const c = GA.config && GA.config.cycle;
  if (!c || !c.jour || !(GA.config.choix || {}).cycle) return null;
  const ecart = Math.round((spParseISO(todayISO()) - spParseISO(c.date)) / 864e5);
  const jour = c.jour + Math.max(0, ecart);
  return Object.assign({}, c, { jour, aJour: !c.duree || jour <= c.duree });
}

function gaPhase(c) {
  if (c.grossesse) return "Grossesse suivie dans Garmin";
  if (c.regles && c.jour <= c.regles) return "Règles";
  if (c.fertileDebut && c.fertileDuree && c.jour >= c.fertileDebut && c.jour < c.fertileDebut + c.fertileDuree) return "Fenêtre fertile";
  if (c.luteale && c.jour >= c.luteale) return "Phase lutéale";
  return "Phase folliculaire";
}

function gaCycleHtml() {
  const c = gaCycleDuJour();
  if (!c) return "";
  if (!c.aJour) return `<div class="card"><div class="card-h"><span class="card-t">Cycle</span></div><div class="card-b">
    <p class="m-empty">Le cycle prévu par Garmin est terminé : synchronise pour lire le nouveau.</p></div></div>`;
  const prochaines = c.duree ? bilanPlus(todayISO(), c.duree - c.jour + 1) : null;
  const pctJ = j => (Math.max(0, j) / c.duree * 100).toFixed(1) + "%";
  const barre = c.duree && !c.grossesse ? `<div class="ga-cycle-bar" role="img" aria-label="Jour ${c.jour} sur ${c.duree}">
      ${c.regles ? `<i class="r" style="left:0;width:${pctJ(c.regles)}"></i>` : ""}
      ${c.fertileDebut && c.fertileDuree ? `<i class="f" style="left:${pctJ(c.fertileDebut - 1)};width:${pctJ(c.fertileDuree)}"></i>` : ""}
      <i class="j" style="left:calc(${pctJ(c.jour - 0.5)} - 1px)"></i></div>
    <div class="ga-cycle-leg"><span style="--c:color-mix(in srgb, var(--r) 55%, transparent)">règles</span>
      <span style="--c:color-mix(in srgb, var(--accent) 45%, transparent)">fenêtre fertile</span>
      <span style="--c:var(--txt)">aujourd'hui</span></div>` : "";
  return `<div class="card"><div class="card-h"><span class="card-t">Cycle</span>
      <span class="ga-moy">estimations de Garmin, pas un avis médical</span></div>
    <div class="card-b ga-cycle">
      <div class="ga-cycle-l"><b>Jour ${c.jour}${c.duree ? " sur " + c.duree : ""}</b><span>${escHtml(gaPhase(c))}</span>
        ${prochaines && !c.grossesse ? `<span>prochaines règles vers le ${escHtml(dashDateCourte(prochaines))}</span>` : ""}</div>
      ${barre}
    </div></div>`;
}

/** La séance record la plus récente pour un objectif de performance, depuis
    qu'il a été fixé et du même sport (n'importe lequel s'il n'en a pas). */
function gaRecordPour(g) {
  if (typeof SP === "undefined" || !SP || g.kind === "event") return null;
  const depuis = String(g.createdAt || "").slice(0, 10);
  return spSessions().filter(s => s.record && s.date >= depuis && (!g.sport || s.sport === g.sport))
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

/** Garmin date le sommeil du jour du réveil. */
function gaNuit(iso) {
  if (iso === todayISO()) return "cette nuit";
  const d = spParseISO(iso), veille = new Date(d);
  veille.setDate(d.getDate() - 1);
  return "nuit du " + (veille.getMonth() !== d.getMonth()
    ? veille.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : veille.getDate())
    + " au " + dashDateCourte(iso);
}

function gaLeJour(iso) { return iso === todayISO() ? "aujourd'hui" : "le " + dashDateCourte(iso); }

function gaMoyenne(cle, n) {
  const v = gaSerie(cle, n).map(x => x.v).filter(x => x != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

function gaRenderCourbe() {
  const cv = document.getElementById("ga-chart");
  if (_gaChart) { _gaChart.destroy(); _gaChart = null; }
  if (!cv || !window.Chart) return;
  const m = GA_MESURES.find(x => x[0] === GA.mesure) || GA_MESURES[0];
  const serie = gaPoints(m[0], (GA_PERIODES.find(x => x[0] === GA.periode) || GA_PERIODES[1])[0]);
  const acc = saCssVar("--accent", "#e07a2f"), grid = saCssVar("--brd", "rgba(128,128,128,.2)"), txt = saCssVar("--txt2", "#888");
  _gaChart = new Chart(cv, {
    type: m[4],
    data: {
      labels: serie.map(x => new Date(x.jour + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" })),
      datasets: [{ label: m[1] + (m[2] ? " (" + m[2] + ")" : ""),
        data: serie.map(x => x.v == null ? null : (m[0] === "sommeil" ? Math.round(x.v / 6) / 10 : x.v)),
        borderColor: acc, backgroundColor: m[4] === "bar" ? acc + "bb" : acc + "22",
        borderWidth: 2, tension: .3, fill: m[4] !== "bar", pointRadius: serie.length > 60 ? 0 : 2, spanGaps: true }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: grid }, ticks: { color: txt, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 } },
        y: { grid: { color: grid }, ticks: { color: txt, font: { size: 10 } }, beginAtZero: m[4] === "bar" },
      },
    },
  });
}

/** Les meilleurs temps de course lus dans tout l'historique Garmin. */
function gaRecordsHtml() {
  const r = (GA.config && GA.config.records) || {};
  const l = GA_RECORDS.filter(([k]) => r[k] && r[k].s);
  if (!l.length) return "";
  return `<div class="card"><div class="card-h"><span class="card-t">Records de course</span>
      <span class="ga-moy">meilleurs temps d'après Garmin, depuis ta première séance</span></div>
    <div class="card-b"><div class="ga-records">${l.map(([k, nom]) => {
      const x = r[k], allure = x.s / (Number(k) / 1000);
      return `<div class="ga-rec"><span class="ga-rec-d">${escHtml(nom)}</span>
        <b>${gaChrono(x.s)}</b>
        <small>${k !== "1000" ? gaChrono(allure) + " /km · " : ""}${escHtml(dashDateCourte(x.date))}</small>
        ${x.nom ? `<small class="ga-rec-n" title="${escHtml(x.nom)}">${escHtml(x.nom)}</small>` : ""}</div>`;
    }).join("")}</div></div></div>`;
}

/** Les dernières séances venues des montres (elles vivent dans Sports). */
function gaSeancesHtml() {
  if (typeof SP === "undefined" || !SP) return "";
  const l = spSessions().filter(s => s.garminId || s.corosId || s.fitId)
    .sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || ""))).slice(0, 8);
  if (!l.length) return "";
  return `<div class="card"><div class="card-h"><span class="card-t">Séances de la montre</span>
      <span class="ga-moy">ajoutées à Sports</span></div>
    <div class="card-b"><div class="ga-seances">${l.map(s => {
      const sp = spSportById(s.sport);
      return `<div class="ga-seance">
        <div class="sp-sicon" style="background:${sp.color}22;color:${sp.color}">${sp.icon}</div>
        <div class="ga-seance-txt"><b>${escHtml(s.note || sp.label)}${s.record ? ` <span class="m-tag accent ga-tag" title="Record personnel d'après Garmin"><i class="ph ph-trophy"></i> Record</span>` : ""}</b>
          <small>${escHtml(spSummary(s) || "—")}${s.fcMoy ? " · " + s.fcMoy + " bpm" : ""}${gaEffet(s) ? " · " + escHtml(gaEffet(s)) : ""} · ${escHtml(moSource(s))}</small></div>
        <span class="ga-seance-d">${escHtml(dashDateCourte(s.date))}</span>
        <button class="m-iconbtn" title="Modifier" onclick="spOpenSession(${s.id}, null)"><i class="ph ph-pencil-simple"></i></button>
      </div>`; }).join("")}</div></div></div>`;
}

/* ── Tuiles de l'accueil ─────────────────────────────────────────────────── */

function dashGaSommeil() {
  const [j, s] = gaDernier("sommeil");
  if (!s) return null;
  const moy = gaMoyenne("sommeil", 7);
  return { lbl: "Sommeil", val: gaDuree(s.sommeil),
           sub: (s.sommeilScore != null ? "score " + s.sommeilScore + " · " : "") + gaNuit(j)
                + (moy ? " · moyenne 7 j : " + gaDuree(moy) : ""),
           go: "Ma forme", viz: dashSpark(gaSerie("sommeil", 14).map(x => x.v).filter(x => x != null)) };
}

function dashGaForme() {
  const [jB, b] = gaDernier("bbMax");
  const [, v] = gaDernier("vfc");
  const [, f] = gaDernier("fcRepos");
  if (!b && !v && !f) return null;
  const sub = [v ? "VFC " + v.vfc + " ms" + (GA_VFC[v.vfcStatut] ? " (" + GA_VFC[v.vfcStatut] + ")" : "") : "",
               f ? "FC repos " + f.fcRepos : ""].filter(Boolean).join(" · ");
  return { lbl: b ? "Body Battery " + gaLeJour(jB) : "Forme",
           val: b ? String(b.bbMax) : (v ? v.vfc + " ms" : f.fcRepos + " bpm"),
           sub, go: "Ma forme", viz: dashSpark(gaSerie("bbMax", 14).map(x => x.v).filter(x => x != null)) };
}

function dashGaPas() {
  const [j, p] = gaDernier("pas");
  if (!p) return null;
  const obj = Number(p.objectifPas) || 0;
  const pct = obj ? p.pas / obj * 100 : 0;
  return { lbl: "Pas " + gaLeJour(j), val: Number(p.pas).toLocaleString("fr-FR"),
           sub: obj ? "objectif " + obj.toLocaleString("fr-FR") + " · " + Math.round(pct) + " %" : "",
           cls: obj && p.pas >= obj ? "c-g" : "", go: "Ma forme", viz: obj ? dashProgress(pct) : "" };
}

function dashGaIntensite() {
  const im = gaIntensiteSemaine();
  if (!im) return null;
  const pct = im.objectif ? im.total / im.objectif * 100 : 0;
  return { lbl: "Minutes intenses", val: im.total + " min",
           sub: "depuis lundi" + (im.objectif ? " · objectif " + im.objectif + " min · " + Math.round(pct) + " %" : ""),
           cls: im.objectif && im.total >= im.objectif ? "c-g" : "", go: "Ma forme",
           viz: im.objectif ? dashProgress(pct) : "" };
}

function dashGaCycle() {
  const c = gaCycleDuJour();
  if (!c || !c.aJour) return null;
  const prochaines = c.duree && !c.grossesse ? bilanPlus(todayISO(), c.duree - c.jour + 1) : null;
  return { lbl: "Cycle", val: "Jour " + c.jour, sub: gaPhase(c) + (prochaines ? " · règles vers le " + dashDateCourte(prochaines) : ""),
           go: "Ma forme", viz: c.duree ? dashProgress(c.jour / c.duree * 100) : "" };
}

function dashGaRecord() {
  if (typeof SP === "undefined" || !SP) return null;
  const s = spSessions().filter(x => x.record).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!s) return null;
  const sp = spSportById(s.sport);
  // En grand : la distance (ou la durée), le nom de la séance dessous
  const km = spDistKm(s);
  const val = km ? spFmtNum(km, 1) + " km" : spFmtDur(spNum(s.duration));
  return { lbl: "Dernier record", val: escHtml(val),
           sub: (s.note || sp.label) + " · " + dashIlYa(s.date).toLowerCase() + (km && s.duration ? " · " + spFmtDur(s.duration) : ""),
           go: "Ma forme" };
}

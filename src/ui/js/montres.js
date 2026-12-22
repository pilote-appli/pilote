/* Montres : Coros et fichiers .fit (docs/modules/montres.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MONTRES : COROS ET FICHIERS .FIT (coros.py, fit.py, docs/modules/montres.md)
   Coros : connexion sur la page de Coros, dans le navigateur, puis lecture
   par son serveur MCP. Ses séances passent par gaAjouter comme celles de
   Garmin ; sa forme du jour (coros.json) se mêle à celle de Garmin dans Ma
   forme (gaJours : Garmin l'emporte un jour où les deux ont mesuré).
   Fichiers .fit : n'importe quelle montre, à la main ; rien n'entre dans
   Sports avant « Ajouter ».
   ══════════════════════════════════════════════════════════════════════════ */

const CO_CHOIX = [
  ["seances", "Séances", "chaque activité de la montre devient une séance de Sports"],
  ["forme",   "Forme du jour", "sommeil, VFC, FC au repos, pas, récupération"],
];
let _coSuivi = null;      // minuterie : la connexion se fait dans le navigateur
let _moFit = [];          // séances lues dans les .fit, pas encore ajoutées

function coApi() { const a = window.pywebview && window.pywebview.api; return a && a.load_coros ? a : null; }
function coConnecte() { return !!(CO.config && CO.config.connecte); }

function coAncienne() {
  const d = CO.config && CO.config.derniere;
  return !d || Date.now() - new Date(d).getTime() > GA_AUTO_MS;
}

/** D'où vient une séance de Sports (pour la liste de Ma forme). */
function moSource(s) { return s.garminId ? "Garmin" : s.corosId ? "Coros" : (s.marque || "fichier .fit"); }

async function coBootstrap() {
  if (_coBootstrapped) return;
  const api = coApi();
  if (!api) return;
  const r = await api.load_coros();
  if (!r || !r.ok) { console.warn("[coros] load KO", r); return; }
  CO.config = r;
  _coBootstrapped = true;
  // Comme Garmin : au lancement si la dernière date de plus d'une heure, puis toutes les 2 heures
  if (coConnecte() && coAncienne()) setTimeout(() => coSynchroniser(true), 6000);
  setInterval(() => {
    const d = CO.config && CO.config.derniere;
    if (coConnecte() && (!d || Date.now() - new Date(d).getTime() > GA_PERIODE_MS)) coSynchroniser(true);
  }, 10 * 60 * 1000);
}

/** discret : au lancement, rien à dire s'il n'y a rien de nouveau. */
async function coSynchroniser(discret) {
  const api = coApi();
  if (!api || CO.enCours || !coConnecte()) return;
  CO.enCours = true;
  gaRenderEtat();
  let r = null;
  try {
    if (_modulesVisibles().has("sec-sport") && !_spBootstrapped) await spBootstrap();
    r = await api.save_coros_synchro();
  } catch (e) { r = { ok: false, error: String(e) }; }
  CO.enCours = false;
  if (r && r.gele) { gaRenderEtat(); return; }
  if (!r || !r.ok) {
    CO.erreur = (r && r.error) || "Synchronisation impossible.";
    CO.code = (r && r.code) || "";
    if (!discret || CO.code === "auth") showToastModern("Coros : " + CO.erreur, "err");
    gaRenderTout();
    return;
  }
  CO.erreur = ""; CO.code = "";
  CO.erreurs = r.erreurs || [];
  CO.config = Object.assign({}, CO.config, { connecte: r.connecte, connecteLe: r.connecteLe, depuis: r.depuis,
                                              choix: r.choix, derniere: r.derniere, jours: r.jours });
  let n = { seances: 0 };
  try { n = await gaAjouter(r.seances || [], [], { cle: "corosId", nom: "Coros", vus: ids => api.save_coros_vus(ids) }); }
  catch (e) { console.warn("[coros] ajout KO", e); }
  if (n.seances || !discret || CO.erreurs.length) {
    showToastModern(n.seances ? "Coros : " + n.seances + (n.seances > 1 ? " séances ajoutées" : " séance ajoutée")
                    : CO.erreurs.length ? "Coros : synchronisation incomplète" : "Coros : rien de nouveau",
                    CO.erreurs.length ? "warn" : "ok");
  }
  gaRenderTout();
  if (typeof dashRender === "function") dashRender();
}

/** Le bouton Synchroniser de Ma forme : chaque montre connectée. */
function moSynchroniser() {
  gaSynchroniser();
  coSynchroniser();
}

/* ── Connexion à Coros ───────────────────────────────────────────────────── */

function coLireCases() {
  const choix = {};
  document.querySelectorAll("#co-cnx-boite .ga-cases input").forEach(i => { choix[i.value] = i.checked; });
  return choix;
}

function coCasesHtml(choix, onchange) {
  return `<div class="ga-cases">${CO_CHOIX.map(([cle, nom, aide]) => `
    <label class="sv-check"><input type="checkbox" value="${cle}"${onchange ? ` onchange="${onchange}"` : ""}${!choix || choix[cle] ? " checked" : ""}>
      <span><b>${nom}</b> <span class="ag-aide">${aide}</span></span></label>`).join("")}</div>`;
}

function coEtatTexte() {
  if (CO.enCours) return "Synchronisation en cours…";
  return "Dernière synchronisation : " + gaQuand(CO.config && CO.config.derniere) + ". Pilote synchronise à chaque "
       + "lancement (si la dernière date de plus d'une heure), toutes les 2 heures, et quand tu cliques sur Synchroniser.";
}

function coRenderConnexion() {
  const box = document.getElementById("co-cnx-boite");
  if (!box) return;
  if (!coApi()) { box.innerHTML = `<p class="ac-note">Disponible dans l'application.</p>`; return; }
  const cfg = CO.config || { connecte: false, choix: null };
  const err = CO.code === "auth" || CO.code === "config" ? escHtml(CO.erreur) : "";
  if (cfg.connecte) {
    box.innerHTML = `
      <div class="ac-etat"><i class="ph ph-check-circle"></i><span>Connecté${cfg.connecteLe ? " depuis le <b>" + escHtml(dashDateCourte(cfg.connecteLe)) + "</b>" : ""}</span></div>
      <div class="fg"><label>Ce que Pilote lit</label>${coCasesHtml(cfg.choix, "coRegler()")}</div>
      <div class="fg"><label for="co-depuis">Séances depuis le</label>
        <input id="co-depuis" type="date" value="${escHtml(cfg.depuis || "")}" max="${todayISO()}" onchange="coRegler()"></div>
      <p class="ac-note" id="co-cnx-etat">${coEtatTexte()}</p>
      <div class="ac-btns">
        <button type="button" class="btn btn-primary" onclick="coSynchroniser()"${CO.enCours ? " disabled" : ""}><i class="ph ph-arrows-clockwise"></i> Synchroniser maintenant</button>
        <button type="button" class="btn btn-ghost" onclick="coDeconnecter()">Déconnecter</button>
      </div>
      <div class="ac-err">${err}</div>`;
    return;
  }
  const d = new Date(); d.setDate(d.getDate() - 30);
  const att = CO.attente;
  box.innerHTML = `
    <div class="fg"><label for="co-depuis">Séances depuis le</label>
      <input id="co-depuis" type="date" value="${todayISO(d)}" max="${todayISO()}"${att ? " disabled" : ""}></div>
    <div class="fg"><label>Ce que Pilote lit</label>${coCasesHtml(att ? CO.choixCnx : null, "")}</div>
    <p class="ac-note">${att ? "La page de Coros est ouverte dans ton navigateur : connecte-toi, accepte, puis reviens ici."
      : "Pilote ouvre la page de connexion de Coros dans ton navigateur. Une séance déjà saisie à la main (même jour, même sport) n'est pas ajoutée une seconde fois."}</p>
    <div class="ac-btns">
      <button class="btn btn-primary" id="co-btn-cnx" onclick="coConnecter()"${att ? " disabled" : ""}><i class="ph ${att ? "ph-circle-notch ac-tourne" : "ph-plug"}"></i> ${att ? "En attente de Coros…" : "Connecter"}</button>
      ${att ? `<button class="btn btn-ghost" onclick="coAnnuler()">Annuler</button>` : ""}
    </div>
    <div class="ac-err">${escHtml(CO.erreurCnx || "") || err}</div>`;
}

async function coConnecter() {
  const api = coApi();
  if (!api || CO.attente) return;
  const depuis = document.getElementById("co-depuis").value;
  CO.choixCnx = coLireCases();
  CO.erreurCnx = "";
  let r = null;
  try { r = await api.save_coros_connexion(depuis); } catch (e) { r = { ok: false, error: String(e) }; }
  if (r && r.gele) return;
  if (!r || !r.ok) { CO.erreurCnx = (r && r.error) || "Connexion impossible."; coRenderConnexion(); return; }
  api.open_url(r.url);
  CO.attente = true;
  coRenderConnexion();
  clearInterval(_coSuivi);
  _coSuivi = setInterval(coSuivreConnexion, 1500);
}

/** Python attend le retour de la page de Coros ; on lui demande où il en est. */
async function coSuivreConnexion() {
  const api = coApi();
  if (!api) return;
  let r = null;
  try { r = await api.load_coros_etat(); } catch (e) { return; }
  if (!r || !r.ok || r.etat === "attente") return;
  clearInterval(_coSuivi); _coSuivi = null;
  CO.attente = false;
  if (r.etat !== "ok") { CO.erreurCnx = r.erreur || "Connexion interrompue."; coRenderConnexion(); return; }
  let cfg = r;
  if (CO.choixCnx) {
    const w = await api.save_coros_reglages(CO.choixCnx, "");
    if (w && w.ok) cfg = w;
  }
  CO.config = cfg;
  CO.erreur = ""; CO.code = ""; CO.erreurs = []; CO.erreurCnx = "";
  _coBootstrapped = true;
  showToastModern("Compte Coros connecté", "ok");
  goTab("ga-forme"); _setActiveSidebar("ga-forme");
  coSynchroniser(false);
}

async function coAnnuler() {
  clearInterval(_coSuivi); _coSuivi = null;
  CO.attente = false;
  const api = coApi();
  if (api) { try { await api.save_coros_annuler(); } catch (e) {} }
  coRenderConnexion();
}

async function coRegler() {
  const api = coApi();
  if (!api) return;
  const champ = document.getElementById("co-depuis");
  const r = await api.save_coros_reglages(coLireCases(), champ ? champ.value : "");
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern((r && r.error) || "Réglage non enregistré", "err"); return; }
  CO.config = r;
  gaRenderTout();
  if (typeof dashRender === "function") dashRender();
}

async function coDeconnecter() {
  const api = coApi();
  if (!api) return;
  const r = await api.save_coros_deconnexion();
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern((r && r.error) || "Déconnexion impossible", "err"); return; }
  CO.config = r;
  CO.erreur = ""; CO.code = ""; CO.erreurs = [];
  gaRenderTout();
  showToastModern("Compte Coros déconnecté : Pilote a oublié la connexion", "ok");
}

/* ── Fichiers .fit ───────────────────────────────────────────────────────── */

function moFitChoisir() { document.getElementById("mo-fit-input").click(); }

async function moFitLire(input) {
  const fichiers = Array.from(input.files || []);
  input.value = "";
  const box = document.getElementById("mo-fit-liste");
  const api = window.pywebview && pywebview.api;
  if (!fichiers.length || !box || !api || !api.fit_lire) return;
  if (_modulesVisibles().has("sec-sport") && !_spBootstrapped) await spBootstrap();
  if (typeof SP === "undefined" || !SP) {
    box.innerHTML = `<div class="ac-err">Le module Sports est masqué : coche-le dans Paramètres › Modules pour y ajouter des séances.</div>`;
    return;
  }
  box.innerHTML = `<p class="ac-note">Lecture de ${fichiers.length} fichier${fichiers.length > 1 ? "s" : ""}…</p>`;
  let r = null;
  try { r = await api.fit_lire(await Promise.all(fichiers.map(async f => ({ nom: f.name, b64: await _ctoImpBase64(f) })))); }
  catch (e) { r = { ok: false, error: String(e) }; }
  if (!r || !r.ok) { box.innerHTML = `<div class="ac-err">${escHtml((r && r.error) || "Lecture impossible.")}</div>`; return; }
  _moFit = (r.seances || []).map(s => Object.assign(s, {
    deja: spSessions().some(x => x.fitId === s.fitId || gaMemeSeance(x, s, "fitId")) }));
  moFitRender(r.erreurs || []);
}

function moFitRender(erreurs) {
  const box = document.getElementById("mo-fit-liste");
  if (!box) return;
  const nouvelles = _moFit.filter(s => !s.deja).length;
  const lignes = _moFit.map((s, i) => {
    const sp = spSportById(s.sport);
    return `<label class="ga-seance${s.deja ? " deja" : ""}">
      <input type="checkbox" data-i="${i}"${s.deja ? " disabled" : " checked"} onchange="moFitCompter()">
      <div class="sp-sicon" style="background:${sp.color}22;color:${sp.color}">${sp.icon}</div>
      <div class="ga-seance-txt"><b>${escHtml(sp.label)}${s.marque ? " · " + escHtml(s.marque) : ""}</b>
        <small>${escHtml(spSummary(s) || "—")}${s.fcMoy ? " · " + s.fcMoy + " bpm" : ""}${s.deja ? " · déjà dans Sports" : ""}</small></div>
      <span class="ga-seance-d">${escHtml(dashDateCourte(s.date))}${s.time ? " " + escHtml(s.time) : ""}</span>
    </label>`; }).join("");
  const err = erreurs.length ? `<div class="ga-erreurs">${erreurs.map(e => `<b>${escHtml(e.nom)}</b> : ${escHtml(e.erreur)}`).join("<br>")}</div>` : "";
  box.innerHTML = `<div class="mo-fit-l" style="margin-top:14px">${err}${lignes ? `<div class="ga-seances">${lignes}</div>` : ""}</div>
    ${_moFit.length ? `<div class="mo-fit-pied">
      <button class="btn btn-primary" id="mo-fit-ajouter" onclick="moFitAjouter()"${nouvelles ? "" : " disabled"}><i class="ph ph-plus"></i> <span id="mo-fit-n">${moFitLibelle(nouvelles)}</span></button>
      <button class="btn btn-ghost" onclick="_moFit=[];moFitRender([])">Annuler</button></div>` : ""}`;
}

function moFitLibelle(n) { return n ? "Ajouter " + n + " séance" + (n > 1 ? "s" : "") + " à Sports" : "Rien de nouveau à ajouter"; }

function moFitCoches() {
  return Array.from(document.querySelectorAll("#mo-fit-liste input[data-i]:checked")).map(i => _moFit[Number(i.dataset.i)]);
}

function moFitCompter() {
  const n = moFitCoches().length, btn = document.getElementById("mo-fit-ajouter");
  if (btn) btn.disabled = !n;
  const lbl = document.getElementById("mo-fit-n");
  if (lbl) lbl.textContent = moFitLibelle(n);
}

async function moFitAjouter() {
  const choisies = moFitCoches();
  if (!choisies.length) return;
  const n = await gaAjouter(choisies, [], { cle: "fitId", nom: "Fichiers .fit", vus: null });
  if (!n.seances && choisies.length) { moFitRender([]); return; }
  _moFit = [];
  moFitRender([]);
  showToastModern(n.seances + (n.seances > 1 ? " séances ajoutées" : " séance ajoutée") + " à Sports", "ok");
  gaRenderForme();
  if (typeof dashRender === "function") dashRender();
}

/* ── Tuiles des montres ──────────────────────────────────────────────────── */

function dashMoDerniere() {
  if (typeof SP === "undefined" || !SP) return null;
  const s = spSessions().filter(x => x.garminId || x.corosId || x.fitId)
    .sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")))[0];
  if (!s) return null;
  const sp = spSportById(s.sport);
  const km = spDistKm(s);
  return { lbl: "Séance de la montre", val: escHtml(km ? spFmtNum(km, 1) + " km" : spFmtDur(spNum(s.duration))),
           sub: (s.note || sp.label) + " · " + dashIlYa(s.date).toLowerCase() + " · " + moSource(s), go: "Ma forme" };
}

function dashMoSynchro() {
  const l = [];
  const reste = gaJoursAvantExpiration();
  if (gaConnecte()) l.push(["Garmin", GA.config.derniere, GA.code === "auth" || (reste != null && reste < 0)]);
  if (coConnecte()) l.push(["Coros", CO.config.derniere, CO.code === "auth"]);
  if (!l.length) return null;
  const panne = l.filter(x => x[2]).map(x => x[0]);
  const recente = l.map(x => x[1]).filter(Boolean).sort().pop();
  return { lbl: "Synchro des montres", val: panne.length ? "À reconnecter" : gaQuand(recente),
           sub: panne.length ? panne.join(" et ") + " : accès refusé ou expiré"
              : l.map(x => x[0] + " " + gaQuand(x[1])).join(" · ")
                + (reste != null && reste >= 0 && reste <= GA_RAPPEL_JOURS ? " · clé Garmin : encore " + reste + " j" : ""),
           cls: panne.length ? "c-r" : "", go: "Ma forme" };
}

function dashCoForme() {
  const j = (CO.config && CO.config.jours) || {}, dates = Object.keys(j).sort();
  const der = cle => {
    for (let i = dates.length - 1; i >= 0; i--) if (j[dates[i]][cle] != null) return [dates[i], j[dates[i]][cle]];
    return [null, null];
  };
  const [jS, s] = der("sommeil"), [, v] = der("vfc"), [jR, rc] = der("recup");
  if (s == null && v == null && rc == null) return null;
  return { lbl: rc != null ? "Récupération " + gaLeJour(jR) : s != null ? "Sommeil" : "VFC",
           val: rc != null ? rc + " %" : s != null ? gaDuree(s) : v + " ms",
           sub: [s != null && rc != null ? "sommeil " + gaDuree(s) + " (" + gaNuit(jS) + ")" : "",
                 v != null && (rc != null || s != null) ? "VFC " + v + " ms" : ""].filter(Boolean).join(" · "),
           go: "Ma forme", viz: rc != null ? dashProgress(rc) : "" };
}

function dashGaRecords() {
  const r = (GA.config && GA.config.records) || {};
  const l = GA_RECORDS.filter(([k]) => r[k] && r[k].s);
  if (!l.length) return null;
  // En grand le 5 km (ou le premier qui existe), les autres dessous
  const g = l.find(([k]) => k === "5000") || l[0];
  return { lbl: "Record sur " + g[1], val: gaChrono(r[g[0]].s),
           sub: l.filter(x => x !== g).map(([k, nom]) => nom.replace("Semi-marathon", "semi") + " " + gaChrono(r[k].s)).join(" · ")
                || dashDateCourte(r[g[0]].date),
           go: "Ma forme" };
}

/* ── Navigation ────────────────────────────────────────────────────────── */

(function patchGoTabGarmin() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "ga-forme" && n !== "ga-connexion" && n !== "co-connexion" && n !== "mo-fit") return;
    Promise.all([_gaBootstrapped || gaBootstrap(), _coBootstrapped || coBootstrap()]).then(() => {
      if (n === "ga-connexion") { gaRenderConnexion(); return; }
      if (n === "co-connexion") { coRenderConnexion(); return; }
      if (n === "mo-fit") return;
      gaRenderEtat();
      gaRenderForme();
      if (gaConnecte() && gaAncienne()) gaSynchroniser(true);
      if (coConnecte() && coAncienne()) coSynchroniser(true);
    });
  };
})();

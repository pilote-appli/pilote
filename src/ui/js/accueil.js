/* Page d'accueil : salutation, boîte à suggestions, homeRender() (docs/accueil.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   PAGE D'ACCUEIL — salutation + les trois chiffres qui comptent
   ══════════════════════════════════════════════════════════════════════════ */

/** "Bonjour" avant 18 h, "Bonsoir" apres. */
function homeGreeting() {
  return new Date().getHours() < 18 ? "Bonjour" : "Bonsoir";
}

/** « Bonsoir <em>Arthur</em> » : le prénom en italique, à la couleur d'accent
    (voir .home-greet em). Appelée aussi par renderHomeUsers() quand la liste
    des utilisateurs arrive, pour que le prénom soit le bon. */
function homeRenderGreeting() {
  const el = document.getElementById("home-greet");
  if (!el) return;
  const nom = homeDisplayName();
  el.innerHTML = escHtml(homeGreeting()) + (nom ? " <em>" + escHtml(nom) + "</em>" : "");
  // Pilou salue à côté du prénom (dessiné une fois : le salut ne se rejoue pas)
  const pl = document.getElementById("home-pilou");
  if (pl && !pl.firstChild) { pl.innerHTML = pilouSvg("salut", "costard"); pl.dataset.humeur = "salut"; }
  homePilouBourse();
}

/** Pilou suit la bourse du jour (idée d'Arthur, 14/11/2026) : joyeux au-dessus
    de +1 %, inquiet en dessous de −1 %, sinon il salue. Le chiffre est celui de
    la tuile « Performance de ma bourse », période Jour (dashBourseJour : PEA et
    CTO, sans la crypto), jamais recalculé à part. Seulement pour une séance
    d'aujourd'hui : le week-end ou avant l'ouverture, hors ligne, sans PEA ni
    CTO, il salue. Redessiné seulement quand l'humeur change (le salut ne se
    rejoue pas à chaque rafraîchissement). Appelée par dashRender. */
const PILOU_SEUIL_BOURSE = 1;   // en %
function homePilouBourse() {
  const pl = document.getElementById("home-pilou");
  if (!pl || !pl.firstChild || _estCto()) return;
  let d = null;
  try {
    if (window._peaPv && window._peaPv.total != null && typeof dashBourseJour === "function") d = dashBourseJour();
  } catch (e) { d = null; }
  const p = d && d.quand === "aujourd'hui" ? d.pct : null;
  const humeur = p == null ? "salut" : p >= PILOU_SEUIL_BOURSE ? "joyeux"
               : p <= -PILOU_SEUIL_BOURSE ? "inquiet" : "salut";
  const titre = "Proposer une idée ou signaler un problème à l'auteur de Pilote";
  pl.title = humeur === "joyeux" ? "Belle journée en bourse : " + pct(p) + "\n" + titre
           : humeur === "inquiet" ? "La bourse baisse aujourd'hui : " + pct(p) + "\n" + titre : titre;
  if (pl.dataset.humeur === humeur) return;
  pl.dataset.humeur = humeur;
  pl.innerHTML = pilouSvg(humeur, "costard");
}

/** Nom affiche : celui de l'utilisateur actif, sinon le prenom saisi dans le PEA.
    Les noms donnés d'office (« Moi » au premier lancement, ceux d'avant la
    4.1.2 : storage.ensure_migrated) n'en sont pas : « Bonsoir » plutôt que
    « Bonsoir Moi » (4.4.16). */
function homeDisplayName() {
  if (typeof USERS_STATE !== "undefined" && USERS_STATE) {
    const u = USERS_STATE.users.find(x => x.slug === USERS_STATE.active);
    if (u && u.label && !["Moi", "Mon PEA", "default"].includes(u.label)) return u.label;
  }
  return (typeof S !== "undefined" && S && S.prenom) ? S.prenom : "";
}

/* ── Suggérer une amélioration (4.4.10) : écrire à l'auteur de Pilote ──────
   Rien ne part de Pilote : le bouton ouvre la messagerie de l'utilisateur
   (lien mailto:), ou Gmail dans le navigateur pour qui n'en a pas, avec
   l'objet et la version déjà remplis.
   Deux adresses (boîte de Pilote, plus l'adresse perso d'Arthur) : les idées,
   et « Signaler un problème », qui ajoute le système et les derniers plantages
   sans aucune donnée (Api.rapport_probleme, storage.resume_crash_log). */
const SUGGESTION_ADRESSE = "pilote.appli+idee@gmail.com";
const PROBLEME_ADRESSE = "pilote.appli+probleme@gmail.com";
let _sugProbleme = false;
let _sugRapport = null;

async function homeSuggestion(probleme) {
  const $ = id => document.getElementById(id);
  // Sans argument (bulle de Pilou) : on choisit d'abord entre idée et problème
  const choix = probleme === undefined;
  $("sug-choix").hidden = !choix;
  $("sug-corps").hidden = choix;
  if (choix) {
    $("sug-titre").textContent = "Une idée, un problème ?";
    openOvTop("ov-suggestion");
    return;
  }
  _sugProbleme = !!probleme;
  $("sug-titre").textContent = _sugProbleme ? "Signaler un problème" : "Une idée pour Pilote ?";
  $("sug-txt").textContent = _sugProbleme
    ? "Quelque chose ne marche pas ? Écris ce que tu vois : ton texte ouvre un mail, que tu relis avant de l'envoyer."
    : "Une amélioration à proposer : écris à l'auteur de Pilote.";
  $("sug-adresse").textContent = _sugProbleme ? PROBLEME_ADRESSE : SUGGESTION_ADRESSE;
  $("sug-probleme").hidden = !_sugProbleme;
  $("sug-bascule").innerHTML = _sugProbleme
    ? `Plutôt une idée&#8239;? <button type="button" class="btn btn-ghost btn-sm" onclick="homeSuggestion(false)">Proposer une idée</button>`
    : `Un problème&#8239;? <button type="button" class="btn btn-ghost btn-sm" onclick="homeSuggestion(true)">Signaler un problème</button>`;
  openOvTop("ov-suggestion");   // aussi par-dessus les Paramètres
  if (_sugProbleme) {
    $("sug-vu").focus();   // le texte tapé reste si on referme sans envoyer
    $("sug-journal").textContent = "…";
    _sugRapport = null;
    try { _sugRapport = await pywebview.api.rapport_probleme(); } catch (e) {}
    $("sug-journal").textContent = _sugTexteRapport();
  }
}

function _sugTexteRapport() {
  const r = _sugRapport || {};
  return "Pilote " + (r.version || "?") + " · " + (r.systeme || (EST_MAC ? "Mac" : EST_LINUX ? "Linux" : "Windows"))
    + "\n\nDerniers plantages :\n" + (r.journal || "aucun");
}

async function homeSuggestionEcrire(gmail) {
  let version = "";
  try {
    const info = await pywebview.api.app_info();
    if (info && info.version) version = " " + info.version;
  } catch (e) {}
  const adresse = _sugProbleme ? PROBLEME_ADRESSE : SUGGESTION_ADRESSE;
  const objet = _sugProbleme ? "Problème dans Pilote" : "Suggestion pour Pilote";
  const vu = _sugProbleme ? document.getElementById("sug-vu").value.trim() : "";
  const corps = _sugProbleme
    ? (vu ? vu.replace(/\r?\n/g, "\r\n") : "Ce que je faisais :\r\n\r\nCe qui s'est passé :")
      + "\r\n\r\n\r\n--\r\n" + _sugTexteRapport().replace(/\n/g, "\r\n")
    : "\r\n\r\n\r\n--\r\nPilote" + version + (EST_MAC ? " sur Mac" : EST_LINUX ? " sur Linux" : " sur Windows");
  const url = gmail
    ? "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(adresse)
      + "&su=" + encodeURIComponent(objet) + "&body=" + encodeURIComponent(corps)
    : "mailto:" + adresse + "?subject=" + encodeURIComponent(objet)
      + "&body=" + encodeURIComponent(corps);
  const api = window.pywebview && pywebview.api;
  if (api && api.open_url) api.open_url(url);
  else window.open(url, "_blank", "noopener");
  if (_sugProbleme) document.getElementById("sug-vu").value = "";
  closeOv("ov-suggestion");
}

async function homeSuggestionCopier() {
  try { await navigator.clipboard.writeText(_sugProbleme ? PROBLEME_ADRESSE : SUGGESTION_ADRESSE); showToastModern("Adresse copiée", "ok"); }
  catch (e) { showToastModern("Copie impossible : sélectionne l'adresse à la main", "warn"); }
}

/** Prochain objectif sportif : l'evenement le plus proche, sinon la derniere perf visee. */
function homeNextGoal() {
  if (typeof SP === "undefined" || !SP) return null;
  const today  = spDateISO(new Date());
  const active = spGoals().filter(g => g.status === "active");
  const events = active.filter(g => g.kind === "event" && g.date && g.date >= today)
                       .sort((a, b) => a.date.localeCompare(b.date));
  if (events.length) return events[0];
  const perfs = active.filter(g => g.kind === "perf")
                      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return perfs[0] || active[0] || null;
}

function homeRender() {
  const greetEl = document.getElementById("home-greet");
  if (!greetEl) return;
  if (typeof renderHomeUsers === "function") renderHomeUsers();

  homeRenderGreeting();
  const d = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  document.getElementById("home-date").textContent = d.charAt(0).toUpperCase() + d.slice(1);

  // Les tuiles viennent de DASH_WIDGETS : l'accueil n'est plus fige.
  dashRender();
}

// Rafraichit l'accueil a chaque fois qu'on y revient
(function patchGoTabHome() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n === "home") { homeRender(); return; }
    // On ne revient jamais sur l'accueil en mode edition sans l'avoir demande
    if (typeof _dashEdit !== "undefined" && _dashEdit) _dashEdit = false;
  };
})();

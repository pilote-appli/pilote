/* Utilisateurs : liste, création, suppression, données d'exemple (docs/utilisateurs-et-pin.md). */
"use strict";

/* ─── Utilisateurs Pilote ───
   Un utilisateur = un jeu de donnees complet (PEA + comptes + pret + sport).
   Changer d'utilisateur recharge la page : tous les modules se rehydratent. */

const USER_EMOJIS = ["\u{1F642}", "\u{1F60E}", "\u{1F913}", "\u{1F9D4}", "\u{1F471}", "\u{1F467}",
                     "\u{1F468}", "\u{1F469}", "\u{1F474}", "\u{1F475}", "\u{1F431}", "\u{1F436}",
                     "\u{1F981}", "\u{1F98A}", "\u{1F43C}", "\u{1F680}", "\u{2B50}", "\u{1F3AF}"];
const USER_COLORS = ["#d97706", "#dc2626", "#db2777", "#7c3aed", "#2563eb",
                     "#0891b2", "#0d9488", "#16a34a", "#65a30d", "#475569"];

let USERS_STATE = null;
let _userEditingSlug = null;
let _userPickEmoji = "";
let _userPickColor = USER_COLORS[0];

async function _loadUsers(force) {
  if (USERS_STATE && !force) return USERS_STATE;
  try {
    if (window.pywebview && window.pywebview.api && window.pywebview.api.get_users) {
      const r = await window.pywebview.api.get_users();
      if (r && r.ok) { USERS_STATE = r.state; return USERS_STATE; }
    }
    const r = await fetch("/users");
    const d = await r.json();
    if (d.ok) { USERS_STATE = d.state; return USERS_STATE; }
  } catch (e) { console.warn("[users] chargement KO", e); }
  return null;
}

function userInitial(u) {
  return ((u && u.label) ? u.label.trim().charAt(0) : "?").toUpperCase();
}
function userColor(u) {
  // Sans couleur à lui : la variable, pas sa valeur du moment, pour changer
  // en même temps que le reste quand on essaie une couleur d'accent
  return (u && u.color) || "var(--accent)";
}
function userAvatarHtml(u, cls) {
  const inner = (u && u.emoji) ? u.emoji : userInitial(u);
  return `<span class="${cls || "home-user-av"}" style="background:${userColor(u)}">${escHtml(inner)}</span>`;
}

/* Rang de selection affiche sur la page d'accueil */
async function renderHomeUsers() {
  const box = document.getElementById("home-users");
  if (!box) return;
  const state = await _loadUsers();
  if (!state) { box.innerHTML = ""; return; }
  // L'etat vient d'arriver : la salutation peut enfin porter le bon prenom
  if (typeof homeRenderGreeting === "function") homeRenderGreeting();
  box.innerHTML = state.users.map(u => {
    const active = u.slug === state.active;
    return `<button class="home-user${active ? " active" : ""}"
      onclick="${active ? `openUserModal('${u.slug}')` : `switchUser('${u.slug}')`}"
      title="${active ? "Modifier cet utilisateur" : "Basculer sur " + escHtml(u.label)
              + (u.hasPin ? " (code PIN demand\u00e9)" : "")}">
      ${userAvatarHtml(u)}<span>${escHtml(u.label)}</span>
      ${u.hasPin ? '<span style="font-size:11px;opacity:.75">\u{1F512}</span>' : ""}
    </button>`;
  }).join("") +
  `<button class="home-user home-user-add" onclick="openUserModal(null)"
           title="Cr\u00e9er un utilisateur"><i class="ph ph-plus"></i> Nouvel utilisateur</button>`;
}

async function switchUser(slug) {
  if (!(window.pywebview && window.pywebview.api && window.pywebview.api.set_active_user)) return;
  // Le dossier visé par une écriture est choisi au moment d'écrire : tout ce
  // qui attend part AVANT la bascule, rien ne part après (voir _vidangeurs).
  await _gelerEnregistrements();
  const r = await window.pywebview.api.set_active_user(slug);
  if (r && r.ok) location.reload();
  else {
    _degelerEnregistrements();
    showToastModern("Changement d'utilisateur impossible : " + ((r && r.error) || "?"), "err");
  }
}

/* ── Explorer avec des données d'exemple ──
   Un utilisateur à part, « Exemple », rempli avec les données fictives de
   Brice (src/donnees_exemple.py) : celui qui explore n'est ni lu ni écrit,
   on change seulement d'utilisateur actif, comme switchUser. D'où le même gel
   des écritures avant de basculer. Détail : docs/utilisateurs-et-pin.md. */
async function explorerExemple() {
  const api = window.pywebview && window.pywebview.api;
  if (!(api && api.explorer_exemple)) { showToastModern("Pilote ne répond pas : ferme-le et relance-le.", "err"); return; }
  await _gelerEnregistrements();
  const r = await api.explorer_exemple();
  if (r && r.ok) location.reload();
  else {
    _degelerEnregistrements();
    showToastModern("Impossible d'ouvrir l'exemple : " + ((r && r.error) || "?"), "err");
  }
}

/* Quitter l'exemple l'efface toujours : sinon « Exemple » restait dans la
   liste des utilisateurs, à côté du sien. Données fictives, recréées au
   prochain clic sur Explorer. */
async function quitterExemple() {
  const api = window.pywebview && window.pywebview.api;
  if (!(api && api.quitter_exemple)) return;
  if (typeof _visiteEcrire === "function") _visiteEcrire(null);   // visite avec Pilou finie
  await _gelerEnregistrements();
  const r = await api.quitter_exemple(true);
  if (r && r.ok) location.reload();
  else {
    _degelerEnregistrements();
    showToastModern("Retour impossible : " + ((r && r.error) || "?"), "err");
  }
}

/* Bandeau en haut de chaque écran tant que l'utilisateur actif est l'exemple */
async function _renderBandeauExemple() {
  const box = document.getElementById("ex-bandeau");
  if (!box) return;
  const state = await _loadUsers();
  const u = state && state.users.find(x => x.slug === state.active);
  const ex = !!(u && u.exemple);
  document.body.classList.toggle("mode-exemple", ex);
  if (!ex) { box.hidden = true; box.innerHTML = ""; return; }
  const retour = state.users.find(x => x.slug === u.retour) || state.users.find(x => !x.exemple);
  box.innerHTML = `<i class="ph ph-flask"></i>
    <span class="ex-bandeau-txt"><b>Données d'exemple.</b> Tu explores Pilote avec Brice, un profil
      fictif : tes propres données ne sont ni lues ni modifiées.</span>
    <button type="button" class="btn btn-primary btn-sm" onclick="quitterExemple()"
      title="Revient à ton profil et efface l'exemple (données fictives, recréées au prochain clic sur Explorer)">
      <i class="ph ph-arrow-u-up-left"></i> ${retour ? "Revenir à " + escHtml(retour.label) : "Revenir à mon profil"}</button>`;
  box.hidden = false;
}

/* ── Modale creation / edition ── */

function _userRenderPickers() {
  document.getElementById("user-f-emojis").innerHTML = USER_EMOJIS.map(e => `
    <button type="button" data-uemoji="${e}" onclick="_userSetEmoji('${e}')"
      style="width:32px;height:32px;border-radius:8px;font-size:17px;cursor:pointer;
             background:var(--bg3);border:2px solid ${e === _userPickEmoji ? "var(--accent)" : "var(--brd2)"}">${e}</button>`).join("");
  document.getElementById("user-f-colors").innerHTML = USER_COLORS.map(c => `
    <button type="button" onclick="_userSetColor('${c}')"
      style="width:26px;height:26px;border-radius:50%;cursor:pointer;background:${c};
             border:${c.toLowerCase() === _userPickColor.toLowerCase() ? "3px solid var(--txt)" : "2px solid var(--brd2)"}"></button>`).join("");
}
function _userSetEmoji(e) {
  _userPickEmoji = (_userPickEmoji === e) ? "" : e;
  document.getElementById("user-f-emoji").value = _userPickEmoji;
  _userRenderPickers();
}
function _userSetColor(c) { _userPickColor = c; _userRenderPickers(); }

async function openUserModal(slug) {
  const state = await _loadUsers(true);
  const u = (slug && state) ? state.users.find(x => x.slug === slug) : null;
  _userEditingSlug = u ? u.slug : null;
  _userPickEmoji = u ? (u.emoji || "") : "";
  _userPickColor = (u && u.color) || USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];

  document.getElementById("user-modal-title").textContent = u ? "Modifier l'utilisateur" : "Nouvel utilisateur";
  document.getElementById("user-f-label").value = u ? u.label : "";
  document.getElementById("user-f-emoji").value = _userPickEmoji;
  // Aussi pour le seul utilisateur : Pilote repart alors sur un « Moi » vierge
  document.getElementById("user-f-del").style.display = u ? "" : "none";
  _userRenderPickers();
  openOvTop("ov-user");
  setTimeout(() => document.getElementById("user-f-label").focus(), 60);
}

async function saveUserModal() {
  const api = (window.pywebview && window.pywebview.api) || null;
  if (!api) { showToastModern("Pilote ne répond pas : ferme-le et relance-le.", "err"); return; }
  const label = document.getElementById("user-f-label").value.trim();
  const emoji = document.getElementById("user-f-emoji").value.trim();
  if (!label) { showToastModern("Donne un nom \u00e0 l'utilisateur", "warn"); return; }

  let r;
  if (_userEditingSlug) r = await api.update_user(_userEditingSlug, label, emoji, _userPickColor);
  else                  r = await api.add_user(label, emoji, _userPickColor);
  if (!r || !r.ok) { showToastModern("\u00c9chec : " + ((r && r.error) || "?"), "err"); return; }

  closeOv("ov-user");
  USERS_STATE = r.state || null;
  await _loadUsers(true);
  renderHomeUsers();
  renderUsersList();
  _renderUserPill();
  if (!_userEditingSlug && r.slug) {
    if (await confirmer("Basculer sur « " + label + " » ?", { texte: "L'utilisateur est créé.", ok: "Basculer", annuler: "Plus tard" })) {
      switchUser(r.slug);
      return;
    }
  }
  showToastModern("Utilisateur enregistr\u00e9", "ok");
}

async function deleteUserFromModal() {
  if (!_userEditingSlug) return;
  const api = (window.pywebview && window.pywebview.api) || null;
  if (!api) return;
  const dernier = !USERS_STATE || USERS_STATE.users.length <= 1;
  if (!(await confirmer(dernier ? "Supprimer le seul utilisateur ?" : "Retirer cet utilisateur de la liste ?", dernier
      ? { ok: "Supprimer", texte: "Pilote repartira de zéro avec un utilisateur vierge « Moi ».\n\n"
        + "Ses données partent dans le dossier Donnees/corbeille/ et peuvent être récupérées à la main." }
      : { ok: "Retirer", texte: "Ses données restent sur le disque "
        + "(dossier Donnees/users/) et peuvent être récupérées à la main." }))) return;
  const wasActive = USERS_STATE && USERS_STATE.active === _userEditingSlug;
  if (wasActive) await _gelerEnregistrements();   // même raison que switchUser
  const r = await api.delete_user(_userEditingSlug);
  if (!r || !r.ok) {
    _degelerEnregistrements();
    showToastModern("\u00c9chec : " + ((r && r.error) || "?"), "err"); return;
  }
  closeOv("ov-user");
  USERS_STATE = r.state || null;
  if (wasActive) { location.reload(); return; }
  await _loadUsers(true);
  renderHomeUsers(); renderUsersList(); _renderUserPill();
  showToastModern("Utilisateur retir\u00e9", "ok");
}

/* Bouton « Effacer toutes mes données » des Paramètres (06/11/2026) : remplace
   « Réinitialiser les données PEA », hérité de l'époque où Pilote n'était que le
   PEA. Vide tout l'utilisateur actif (PEA, CTO, comptes, sport, santé, prêt…) ;
   son dossier part dans Donnees/corbeille/, il garde son nom et son PIN. */
async function effacerDonneesUtilisateur() {
  const api = (window.pywebview && window.pywebview.api) || null;
  if (!api) { showToastModern("Pilote ne répond pas : ferme-le et relance-le.", "err"); return; }
  const state = await _loadUsers(true);
  if (!state) return;
  const u = state.users.find(x => x.slug === state.active);
  const nom = u ? u.label : "cet utilisateur";
  if (!(await confirmer("Effacer toutes les données de « " + nom + " » ?", { ok: "Tout effacer", texte:
               "PEA, comptes-titres, comptes, sport, santé, prêt, patrimoine : tout repart de zéro. "
             + "Le nom et le code PIN sont gardés.\n\n"
             + "Une copie part dans le dossier Donnees/corbeille/ et peut être récupérée à la main." }))) return;
  await _gelerEnregistrements();   // rien ne doit réécrire les anciennes données
  const r = await api.wipe_user_data(state.active);
  if (!r || !r.ok) {
    _degelerEnregistrements();
    showToastModern("Échec : " + ((r && r.error) || "?"), "err"); return;
  }
  location.reload();
}

/* ── Liste dans les Parametres ── */

async function renderUsersList() {
  const list = document.getElementById("cfg-users-list");
  if (!list) return;
  const state = await _loadUsers(true);
  if (!state) { list.innerHTML = '<span class="m-empty">Indisponible</span>'; return; }
  list.innerHTML = state.users.map(u => {
    const active = u.slug === state.active;
    return `<div style="display:flex;gap:9px;align-items:center;background:${active ? "var(--bg3)" : "transparent"};
                 border:1px solid ${active ? "var(--accent)" : "var(--brd)"};border-radius:var(--rad);padding:7px 10px">
      ${userAvatarHtml(u, "home-user-av")}
      <span style="flex:1;font-size:12px;font-weight:${active ? 700 : 500}">${escHtml(u.label)}
        ${active ? '<span class="m-tag">actif</span>' : ""}
        ${u.exemple ? '<span class="m-tag" title="Donn\u00e9es fictives">exemple</span>' : ""}
        ${u.hasPin ? '<span class="m-tag" title="Prot\u00e9g\u00e9 par un code PIN">\u{1F512} PIN</span>' : ""}</span>
      ${active ? "" : `<button type="button" class="btn btn-ghost btn-sm" onclick="switchUser('${u.slug}')"
                        style="font-size:10px;padding:3px 8px">Basculer</button>`}
      <button type="button" class="btn btn-ghost btn-sm" onclick="openUserModal('${u.slug}')"
              style="font-size:10px;padding:3px 8px" aria-label="Modifier"><i class="ph ph-pencil-simple"></i></button>
    </div>`;
  }).join("");
}

/* ── Pastille en bas de la sidebar ── */

async function _renderUserPill() {
  const sb = document.querySelector(".sidebar");
  if (!sb) return;
  const state = await _loadUsers();
  if (!state) return;
  const active = state.users.find(u => u.slug === state.active) || state.users[0];
  let pill = document.getElementById("user-pill");
  if (!pill) {
    pill = document.createElement("button");
    pill.id = "user-pill";
    pill.className = "sb-item";
    pill.title = "Utilisateur actif \u2014 cliquer pour en changer";
    pill.onclick = () => { goTab("home"); _setActiveSidebar("home"); };
    const bottom = sb.querySelector(".sb-bottom");
    if (bottom) bottom.insertBefore(pill, bottom.firstChild);
    else sb.appendChild(pill);
  }
  pill.innerHTML = `${userAvatarHtml(active, "home-user-av")}
    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(active.label)}</span>`;
  const av = pill.querySelector(".home-user-av");
  // Couleur d'accent de l'utilisateur actif, comme l'icone de l'app : suit le
  // choix des Parametres sans redessiner la pastille
  if (av) { av.style.width = "22px"; av.style.height = "22px"; av.style.fontSize = "12px";
            av.style.background = "var(--accent)"; }
}

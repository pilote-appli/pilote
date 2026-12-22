/* Module Actus (docs/modules/actus.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE ACTUS
   La boîte Gmail des newsletters, en lecture. Python fait le travail
   (actus.py : IMAP, mot de passe chiffré par Windows) ; la page ne voit
   jamais le mot de passe d'application, seulement l'adresse et les mails.

   * La liste : les 60 derniers mails de la boîte de réception, relevés à
     l'ouverture de l'onglet, au bouton Actualiser et toutes les 3 minutes
     tant que Pilote est ouvert. Le nombre de non lus s'affiche sur la
     section dans la barre latérale.
   * Un mail s'ouvre dans une iframe servie par le serveur local sous ticket
     (server.publier_mail) : aucun script, isolée de Pilote, images comprises.
     L'ouvrir le marque comme lu dans Gmail, comme Gmail lui-même ; le bouton
     « Non lu » le remet en gras, ici et dans Gmail.
   ══════════════════════════════════════════════════════════════════════════ */

const AC_RELEVE_MS = 3 * 60 * 1000;

const AC = {
  config:  null,      // {adresse, connecte} ; null tant que pas chargé
  mails:   [],        // [{uid, de, adresseDe, objet, date, lu, libelles, fil}]
  libelles: [],
  etat:    "vide",    // vide | chargement | pret | erreur (erreur = aucune liste à montrer)
  erreur:  "",        // dernier relevé raté ; la liste précédente reste affichée
  code:    "",
  majA:    null,      // Date du dernier relevé réussi
  filtre:  "tout",    // tout | nonlus | l:<libellé>
  lecture: null,      // {uid, etat: chargement|pret|erreur, ticket, erreur}
  formMdp: false,     // formulaire rouvert alors que la boîte est connectée
};
let _acBootstrapped = false;
let _acTimer = null;
let _acReleveEnCours = null;

function acApi() { return (window.pywebview && pywebview.api) ? pywebview.api : null; }
function acConnecte() { return !!(AC.config && AC.config.connecte); }
function acOngletOuvert(id) { const p = document.getElementById("pane-" + id); return !!(p && p.classList.contains("active")); }
function acMail(uid) { return AC.mails.find(m => m.uid === uid) || null; }

async function acBootstrap() {
  if (_acBootstrapped) return;
  const api = acApi();
  if (!api) return;
  try {
    const r = await api.load_actus();
    if (r && r.ok) AC.config = { adresse: r.adresse || "", connecte: !!r.connecte };
  } catch (e) {}
  if (!AC.config) return;
  _acBootstrapped = true;
  // Premier relevé un peu après le lancement : les cours passent d'abord
  if (acConnecte()) { acDemarrerReleve(); setTimeout(acReleve, 3000); }
}

function acDemarrerReleve() {
  clearInterval(_acTimer);
  _acTimer = setInterval(acReleve, AC_RELEVE_MS);
}
function acArreterReleve() { clearInterval(_acTimer); _acTimer = null; }

/* ── Relevé de la boîte ────────────────────────────────────────────────── */

function acReleve() {
  const api = acApi();
  if (!api || !acConnecte()) return Promise.resolve();
  if (_acReleveEnCours) return _acReleveEnCours;
  if (!AC.mails.length) AC.etat = "chargement";
  _acReleveEnCours = (async () => {
    let r = null;
    try { r = await api.actus_lister(); }
    catch (e) { r = { ok: false, error: String(e) }; }
    if (r && r.ok) {
      AC.mails = r.mails || [];
      AC.libelles = r.libelles || [];
      AC.etat = "pret"; AC.erreur = ""; AC.code = "";
      AC.majA = new Date();
      if (AC.filtre.startsWith("l:") && !AC.libelles.includes(AC.filtre.slice(2))) AC.filtre = "tout";
    } else {
      AC.code   = (r && r.code) || "";
      AC.erreur = (r && r.error) || "Relevé impossible.";
      // Une liste déjà affichée reste à l'écran : seul le bandeau signale l'échec
      AC.etat = AC.mails.length ? "pret" : "erreur";
      // Plus de mot de passe lisible : inutile de relancer toutes les 3 minutes
      if (AC.code === "config") { AC.config.connecte = false; acArreterReleve(); }
    }
  })();
  acRenderSiOuvert();               // « Relevé… » sur le bouton, squelette si rien à montrer
  return _acReleveEnCours.finally(() => {
    _acReleveEnCours = null;
    acRenderBadge();
    acRenderSiOuvert();
  });
}

function acRenderSiOuvert() {
  if (acOngletOuvert("ac-boite")) acRenderBoite();
  if (acOngletOuvert("ac-connexion")) acRenderConnexion();
}

/* Nombre de non lus sur l'en-tête de la section, dans la barre latérale */
function acRenderBadge() {
  const btn = document.querySelector('.sb-sec-btn[data-sec-btn="sec-actus"]');
  if (!btn) return;
  let b = btn.querySelector(".ac-sb-n");
  if (!b) {
    b = document.createElement("span");
    b.className = "ac-sb-n";
    btn.appendChild(b);
  }
  const n = acConnecte() ? AC.mails.filter(m => !m.lu).length : 0;
  b.hidden = !n;
  b.textContent = n;
  b.title = n + (n > 1 ? " mails non lus" : " mail non lu");
  if (typeof dashRender === "function") dashRender();   // tuile « Newsletters non lues »
}

/* ── Dates ─────────────────────────────────────────────────────────────── */

function acDateCourte(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "";
  const auj = new Date();
  if (d.toDateString() === auj.toDateString())
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const hier = new Date(auj); hier.setDate(auj.getDate() - 1);
  if (d.toDateString() === hier.toDateString()) return "hier";
  return d.toLocaleDateString("fr-FR", d.getFullYear() === auj.getFullYear()
    ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}

function acDateLongue(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "";
  return d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
       + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/* ══ ONGLET NEWSLETTERS ═══════════════════════════════════════════ */

function acRenderBoite() {
  const off = document.getElementById("ac-off");
  if (!off) return;
  const on = acConnecte();
  off.hidden = on;
  document.getElementById("ac-filtres").hidden = !on;
  document.getElementById("ac-layout").hidden = !on;
  document.getElementById("ac-btn-maj").hidden = !on;
  document.getElementById("ac-btn-liste").hidden = !on;
  if (!on) {
    document.getElementById("ac-maj").textContent = "";
    off.innerHTML = `<div class="ac-vide">
        <i class="ph ph-newspaper"></i>
        <b>Connecte ta boîte à newsletters</b>
        Pilote affichera ici les mails de ta boîte Gmail, relevés toutes les 3&nbsp;minutes.
        Il faut d'abord un mot de passe d'application Google&nbsp;: la fiche de l'onglet Connexion
        explique comment le créer.
        ${AC.erreur && AC.code === "config" ? `<div class="ac-err">${escHtml(AC.erreur)}</div>` : ""}
        <div><button class="btn btn-primary" onclick="acAller('ac-connexion')"><i class="ph ph-plug"></i> Connecter ma boîte</button></div>
      </div>`;
    return;
  }
  acRenderMaj();
  acRenderFiltres();
  acRenderListe();
  if (!document.getElementById("ac-lecteur").dataset.rendu) acRenderLecteur();
  acRenderBoutonListe();
  acAjusterHauteur();
}

function acRenderMaj() {
  const el = document.getElementById("ac-maj");
  const btn = document.getElementById("ac-btn-maj");
  if (!el) return;
  const enCours = !!_acReleveEnCours;
  if (btn) btn.innerHTML = `<i class="ph ph-arrows-clockwise${enCours ? " ac-tourne" : ""}"></i>`;
  el.classList.toggle("err", !!(AC.erreur && AC.mails.length));
  if (AC.erreur && AC.mails.length) el.textContent = AC.erreur;
  else if (AC.majA) el.textContent = "À jour à " + AC.majA.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  else el.textContent = "";
}

function acMailsFiltres() {
  if (AC.filtre === "nonlus") return AC.mails.filter(m => !m.lu);
  if (AC.filtre.startsWith("l:")) {
    const l = AC.filtre.slice(2);
    return AC.mails.filter(m => (m.libelles || []).includes(l));
  }
  return AC.mails;
}

function acRenderFiltres() {
  const box = document.getElementById("ac-filtres");
  if (!box) return;
  if (!AC.mails.length) { box.innerHTML = ""; return; }
  const puces = [["tout", "Tout", AC.mails.length],
                 ["nonlus", "Non lus", AC.mails.filter(m => !m.lu).length]]
    .concat(AC.libelles.map(l => ["l:" + l, l, AC.mails.filter(m => (m.libelles || []).includes(l)).length]));
  box.innerHTML = puces.map(([id, lbl, n]) =>
    `<button class="ac-chip${AC.filtre === id ? " active" : ""}" data-f="${escHtml(id)}">${escHtml(lbl)} <small>${n}</small></button>`
  ).join("");
  box.onclick = e => {
    const b = e.target.closest(".ac-chip");
    if (!b) return;
    AC.filtre = b.dataset.f;
    acRenderFiltres();
    acRenderListe();
  };
}

function acRenderListe() {
  const box = document.getElementById("ac-liste");
  if (!box) return;
  const haut = box.scrollTop;
  if (AC.etat === "chargement" && !AC.mails.length) {
    box.innerHTML = Array.from({ length: 7 }, () =>
      `<div class="ac-sq"><i style="width:45%"></i><i style="width:88%"></i></div>`).join("");
    return;
  }
  if (AC.etat === "erreur") {
    box.innerHTML = `<div class="ac-vide">
        <i class="ph ph-warning-circle"></i>
        <b>Boîte injoignable</b>${escHtml(AC.erreur)}
        <div><button class="btn btn-primary btn-sm" onclick="acReleve()"><i class="ph ph-arrows-clockwise"></i> Réessayer</button>${
          AC.code === "auth" ? `<button class="btn btn-ghost btn-sm" onclick="acAller('ac-connexion')">Connexion</button>` : ""}</div>
      </div>`;
    return;
  }
  const mails = acMailsFiltres();
  if (!mails.length) {
    box.innerHTML = AC.mails.length
      ? `<div class="ac-vide">${AC.filtre === "nonlus" ? "Aucun mail non lu." : "Aucun mail avec ce libellé."}
           <div><button class="btn btn-ghost btn-sm" onclick="AC.filtre='tout';acRenderFiltres();acRenderListe()">Tout afficher</button></div></div>`
      : `<div class="ac-vide"><i class="ph ph-tray"></i><b>Boîte vide</b>Aucun mail dans la boîte de réception.</div>`;
    return;
  }
  const sel = AC.lecture && AC.lecture.uid;
  box.innerHTML = mails.map(m => `
    <button class="ac-mail${m.lu ? "" : " nonlu"}${m.uid === sel ? " sel" : ""}" data-uid="${m.uid}"
            title="${escHtml(m.adresseDe || m.de)}">
      <div class="ac-mail-l1"><span class="ac-mail-de">${escHtml(m.de)}</span><span class="ac-mail-date">${acDateCourte(m.date)}</span></div>
      <div class="ac-mail-objet">${escHtml(m.objet)}</div>
      ${(m.libelles || []).length ? `<div class="ac-mail-tags">${m.libelles.map(l => `<span class="m-tag">${escHtml(l)}</span>`).join("")}</div>` : ""}
    </button>`).join("");
  box.scrollTop = haut;
  box.onclick = e => {
    const b = e.target.closest(".ac-mail");
    if (b) acOuvrir(Number(b.dataset.uid));
  };
}

/* La liste et le mail occupent la hauteur de la fenêtre, sans faire défiler la page */
function acAjusterHauteur() {
  const el = document.getElementById("ac-layout");
  if (!el || !el.offsetParent || window.innerWidth <= 900) return;
  const haut = el.getBoundingClientRect().top + window.scrollY;
  el.style.height = Math.max(380, window.innerHeight - haut - 20) + "px";
}

/* Cache la liste : le mail prend toute la largeur (le choix dure jusqu'à la fermeture de Pilote) */
function acBasculerListe() {
  AC.listeCachee = !AC.listeCachee;
  acRenderBoutonListe();
}

function acRenderBoutonListe() {
  const lay = document.getElementById("ac-layout");
  const btn = document.getElementById("ac-btn-liste");
  if (!lay || !btn) return;
  lay.classList.toggle("sans-liste", !!AC.listeCachee);
  btn.querySelector("span").textContent = AC.listeCachee ? "Afficher la liste" : "Masquer la liste";
  btn.querySelector("i").className = "ph " + (AC.listeCachee ? "ph-sidebar-simple" : "ph-arrows-out-line-horizontal");
}
window.addEventListener("resize", () => { if (acOngletOuvert("ac-boite")) acAjusterHauteur(); });

/* ── Lecture d'un mail ─────────────────────────────────────────────────── */

async function acOuvrir(uid) {
  const api = acApi();
  const m = acMail(uid);
  if (!api || !m) return;
  AC.lecture = { uid, etat: "chargement" };
  acRenderListe();
  acRenderLecteur();
  let r = null;
  try { r = await api.actus_ouvrir(uid); }
  catch (e) { r = { ok: false, error: String(e) }; }
  if (!AC.lecture || AC.lecture.uid !== uid) return;   // un autre mail a été choisi entre-temps
  if (r && r.ok) {
    AC.lecture = { uid, etat: "pret", ticket: r.ticket };
    const mm = acMail(uid);
    if (mm && !mm.lu) { mm.lu = true; acRenderFiltres(); acRenderListe(); acRenderBadge(); }
  } else {
    AC.lecture = { uid, etat: "erreur", erreur: (r && r.error) || "Ce mail ne s'ouvre pas." };
  }
  acRenderLecteur();
}

function acRenderLecteur() {
  const box = document.getElementById("ac-lecteur");
  if (!box) return;
  box.dataset.rendu = "1";
  const L = AC.lecture;
  const m = L && acMail(L.uid);
  if (!m) {
    box.innerHTML = `<div class="ac-vide"><i class="ph ph-envelope-open"></i><b>Choisis un mail</b>
      Il s'ouvre ici ; ses images distantes s'affichent sur demande. Ses liens s'ouvrent dans ton navigateur.</div>`;
    return;
  }
  let corps;
  if (L.etat === "pret") {
    // Images distantes bloquées tant qu'on ne les demande pas : elles disent à
    // l'expéditeur quand et d'où le mail est ouvert (audit du 20/10/2026)
    corps = (L.images ? "" : `<div class="ac-img-barre"><i class="ph ph-image"></i>
      <span>Images masquées : elles préviendraient l'expéditeur que tu as ouvert ce mail.</span>
      <button class="btn btn-ghost btn-sm" onclick="AC.lecture.images = true; acRenderLecteur()">Afficher les images</button></div>`)
      + `<div class="ac-cadre"><iframe src="/actus/mail/${encodeURIComponent(L.ticket)}${L.images ? "?images=1" : ""}"
      sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"
      title="${escHtml(m.objet)}"></iframe></div>`;
  } else if (L.etat === "erreur") {
    corps = `<div class="ac-vide"><i class="ph ph-warning-circle"></i>${escHtml(L.erreur)}
      <div><button class="btn btn-primary btn-sm" onclick="acOuvrir(${m.uid})">Réessayer</button></div></div>`;
  } else {
    corps = `<div class="ac-cadre"><div class="ac-sq">${["70%", "92%", "84%", "40%", "", "88%", "76%", "90%"]
      .map(w => w ? `<i style="width:${w}"></i>` : "<br>").join("")}</div></div>`;
  }
  box.innerHTML = `<div class="ac-lect-h" id="ac-lect-h"></div>` + corps;
  acRenderLecteurTete();
}

/* L'en-tête seul : le redessiner ne recharge pas le mail */
function acRenderLecteurTete() {
  const h = document.getElementById("ac-lect-h");
  const m = AC.lecture && acMail(AC.lecture.uid);
  if (!h || !m) return;
  const adr = m.adresseDe && m.adresseDe !== m.de ? ` &lt;${escHtml(m.adresseDe)}&gt;` : "";
  h.innerHTML = `
    <div class="ac-lect-id">
      <div class="ac-lect-t">${escHtml(m.objet)}</div>
      <div class="ac-lect-s">${escHtml(m.de)}${adr} · ${acDateLongue(m.date)}</div>
    </div>
    <div class="ac-lect-acts">
      <button class="btn btn-ghost btn-sm" onclick="acBasculerLu(${m.uid})"
              title="${m.lu ? "Le remettre en gras, ici et dans Gmail" : "Le marquer comme lu, ici et dans Gmail"}">
        <i class="ph ph-envelope${m.lu ? "-simple" : "-open"}"></i> ${m.lu ? "Non lu" : "Lu"}</button>
      <button class="btn btn-ghost btn-sm" onclick="acOuvrirGmail(${m.uid})"><i class="ph ph-arrow-square-out"></i> Ouvrir dans Gmail</button>
    </div>`;
}

async function acBasculerLu(uid) {
  const api = acApi();
  const m = acMail(uid);
  if (!api || !m) return;
  const lu = !m.lu;
  const r = await api.actus_marquer(uid, lu);
  if (!r || !r.ok) { showToastModern((r && r.error) || "Gmail n'a pas pris le changement", "err"); return; }
  const mm = acMail(uid);          // la liste a pu être relevée entre-temps
  if (mm) mm.lu = lu;
  acRenderFiltres(); acRenderListe(); acRenderBadge(); acRenderLecteurTete();
}

/* Le fil dans Gmail, sur le bon compte même si le navigateur en a plusieurs */
function acOuvrirGmail(uid) {
  const api = acApi();
  const m = acMail(uid);
  if (!api || !AC.config) return;
  api.open_url("https://mail.google.com/mail/?authuser=" + encodeURIComponent(AC.config.adresse)
             + (m && m.fil ? "#all/" + m.fil : "#inbox"));
}

function acAller(id) { goTab(id); _setActiveSidebar(id); }

/* ══ ONGLET CONNEXION ════════════════════════════════════════════════════ */

function acLienGoogle(quoi) {
  const api = acApi();
  if (!api) return;
  // L'adresse saisie choisit le bon compte quand le navigateur en a plusieurs
  const champ = document.getElementById("ac-adresse");
  const adr = (champ && champ.value.trim()) || (AC.config && AC.config.adresse) || "";
  const url = quoi === "2sv"
    ? "https://myaccount.google.com/signinoptions/two-step-verification"
    : "https://myaccount.google.com/apppasswords";
  api.open_url(adr.includes("@") ? url + "?authuser=" + encodeURIComponent(adr) : url);
}

function acRenderConnexion() {
  const box = document.getElementById("ac-cnx-boite");
  if (!box) return;
  const cfg = AC.config || { adresse: "", connecte: false };
  if (cfg.connecte && !AC.formMdp) {
    box.innerHTML = `
      <div class="ac-etat"><i class="ph ph-check-circle"></i><span>Connectée à <b>${escHtml(cfg.adresse)}</b></span></div>
      <p class="ac-note">Pilote relève la boîte toutes les 3&nbsp;minutes tant qu'il est ouvert.
        Ouvrir un mail le marque comme lu, dans Gmail aussi.</p>
      <div class="ac-btns">
        <button class="btn btn-primary" onclick="acAller('ac-boite')"><i class="ph ph-tray"></i> Voir la boîte</button>
        <button class="btn btn-ghost" onclick="AC.formMdp=true;acRenderConnexion()">Changer de code</button>
        <button class="btn btn-ghost" onclick="acDeconnecter()">Déconnecter</button>
      </div>`;
    return;
  }
  box.innerHTML = `
    <div class="fg"><label for="ac-adresse">Adresse Gmail de la boîte</label>
      <input id="ac-adresse" type="email" autocomplete="off" spellcheck="false"
             placeholder="prenom.nom@gmail.com" value="${escHtml(cfg.adresse)}"></div>
    <div class="fg"><label for="ac-mdp">Mot de passe d'application</label>
      <input id="ac-mdp" type="password" autocomplete="off" spellcheck="false"
             placeholder="xxxx xxxx xxxx xxxx"></div>
    <p class="ac-note">Pilote vérifie le code auprès de Gmail avant de l'enregistrer.</p>
    <div class="ac-btns">
      <button class="btn btn-primary" id="ac-btn-cnx" onclick="acConnecter()"><i class="ph ph-plug"></i> Connecter</button>
      ${cfg.connecte ? `<button class="btn btn-ghost" onclick="AC.formMdp=false;acRenderConnexion()">Annuler</button>` : ""}
    </div>
    <div class="ac-err" id="ac-cnx-err">${AC.code === "config" || AC.code === "auth" ? escHtml(AC.erreur) : ""}</div>`;
  box.querySelectorAll("input").forEach(i => i.addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); acConnecter(); }
  }));
}

async function acConnecter() {
  const api = acApi();
  const btn = document.getElementById("ac-btn-cnx");
  const err = document.getElementById("ac-cnx-err");
  if (!api || !btn || btn.disabled) return;
  const adresse = document.getElementById("ac-adresse").value.trim();
  const mdp = document.getElementById("ac-mdp").value;
  const lbl = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<i class="ph ph-circle-notch ac-tourne"></i> Connexion à Gmail…`;
  err.textContent = "";
  let r = null;
  try { r = await api.save_actus(adresse, mdp); }
  catch (e) { r = { ok: false, error: String(e) }; }
  btn.disabled = false;
  btn.innerHTML = lbl;
  if (r && r.gele) return;
  if (!r || !r.ok) {
    err.textContent = (r && r.error) || "Connexion impossible.";
    const champ = document.getElementById(r && r.code === "saisie" && !adresse.includes("@") ? "ac-adresse" : "ac-mdp");
    if (champ) champ.focus();
    return;
  }
  AC.config = { adresse: r.adresse || adresse, connecte: !!r.connecte };
  AC.formMdp = false;
  AC.mails = []; AC.libelles = []; AC.etat = "vide"; AC.erreur = ""; AC.code = "";
  AC.majA = null; AC.filtre = "tout"; AC.lecture = null;
  const lect = document.getElementById("ac-lecteur");
  if (lect) delete lect.dataset.rendu;
  _acBootstrapped = true;
  acDemarrerReleve();
  showToastModern("Boîte connectée", "ok");
  acAller("ac-boite");
}

async function acDeconnecter() {
  const api = acApi();
  if (!api) return;
  const r = await api.save_actus_deconnexion();
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern((r && r.error) || "Déconnexion impossible", "err"); return; }
  acArreterReleve();
  AC.config = { adresse: r.adresse || "", connecte: false };
  AC.mails = []; AC.libelles = []; AC.etat = "vide"; AC.erreur = ""; AC.code = "";
  AC.majA = null; AC.lecture = null;
  const lect = document.getElementById("ac-lecteur");
  if (lect) { delete lect.dataset.rendu; lect.innerHTML = ""; }
  acRenderBadge();
  acRenderConnexion();
  showToastModern("Boîte déconnectée : Pilote a oublié le code", "ok");
}

/* ── Navigation ────────────────────────────────────────────────────────── */

(function patchGoTabActus() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "ac-boite" && n !== "ac-connexion") return;
    Promise.resolve(_acBootstrapped || acBootstrap()).then(() => {
      if (n === "ac-connexion") { acRenderConnexion(); return; }
      acRenderBoite();
      // Rouvrir l'onglet relève la boîte, sauf relevé de moins d'une minute
      if (acConnecte() && (!AC.majA || Date.now() - AC.majA > 60000)) acReleve();
    });
  };
})();

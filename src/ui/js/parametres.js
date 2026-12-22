/* Fenêtre Paramètres : sections, modules, tuiles masquées, recherche (docs/parametres.md). */
"use strict";

/* ─── Paramètres de Pilote ─── */

/** Bascule sur une section de la modale (general, users, pea, sport…). */
function setGoSection(id) {
  // Une section choisie dans la colonne referme la recherche
  if (id !== "recherche") { const c = document.getElementById("set-cherche"); if (c) c.value = ""; }
  document.querySelectorAll("#set-nav .set-nav-btn").forEach(b =>
    b.classList.toggle("active", b.dataset.set === id));
  document.querySelectorAll(".set-sec").forEach(el =>
    el.classList.toggle("active", el.dataset.sec === id));
  const body = document.querySelector(".set-body");
  if (body) body.scrollTop = 0;
  // La sauvegarde interroge le disque (clés branchées) : on ne le fait qu'à
  // l'ouverture de sa section, pas à chaque ouverture des paramètres.
  if (id === "sauvegarde") svRefresh();
  if (id === "accueil" && typeof dashRenderConfig === "function") dashRenderConfig();
  if (id === "nav") cfgRenderModules();
  if (id === "masques") _cfgRenderMasques();
  if (id === "annee") anRenderReglages();
  if (id === "bilan") bilanRenderReglages();
  if (id === "cto" || id === "actus" || id === "agenda" || id === "garmin") cfgRenderModule(id);
  if (id === "comptes" || id === "sport") _setCorps(id);
  if (id === "maj") majRenderSection();
  if (id === "donnees") _cheminDonnees().then(c => {
    const el = document.getElementById("cfg-dossier");
    if (el && c) el.textContent = c;
  });
}

/* ─── Paramètres → Modules : un module coché = tous ses onglets affichés ─── */
function cfgRenderModules() {
  const box = document.getElementById("cfg-modules");
  if (!box) return;
  const vis = _modulesVisibles();
  box.innerHTML = _modulesProposes().map(s => _modCarteHtml(s, vis.has(s.id))).join("");
  box.querySelectorAll("input").forEach(i => { i.onchange = () => cfgModule(i.value, i.checked); });
}

function cfgModule(secId, on) {
  _afficherModule(secId, on);
  _enregistrerUiPrefs();
  _reconstruireSidebar();
  // Masqué au lancement, il n'a pas été chargé (boot)
  if (on) _chargerModule(secId);
  if (typeof dashRender === "function") dashRender();
  cfgRenderModules();
  _cfgRenderMasques();
  _setNavModules();
}

/* Les sections de NAV_SECTIONS dans l'ordre de la barre latérale (un CTO
   ou plusieurs : une seule fois « sec-cto ») */
function _setOrdreModules() {
  const ids = [];
  _navOrdre(_navBlocs()).forEach(k => {
    const id = k.split("@")[0];
    if (id !== "" && !ids.includes(id)) ids.push(id);
  });
  return ids;
}

/* Colonne des Paramètres : un réglage par module coché, rangé comme la barre latérale */
function _setNavModules() {
  const titre = document.getElementById("set-nav-mods");
  if (!titre) return;
  const vis = _modulesVisibles();
  let apres = titre;
  _setOrdreModules().forEach(id => {
    const b = document.querySelector(`#set-nav .set-nav-btn[data-mod="${id}"]`);
    if (!b) return;                    // Patrimoine, Santé : rien à régler ici
    b.style.display = vis.has(id) ? "" : "none";
    apres.after(b);
    apres = b;
  });
  titre.style.display = document.querySelector('#set-nav .set-nav-btn[data-mod]:not([style*="none"])') ? "" : "none";
  // Section affichée d'un module qu'on vient de décocher : retour à Modules
  const actif = document.querySelector("#set-nav .set-nav-btn.active");
  if (actif && actif.style.display === "none") setGoSection("nav");
}

/* Ouvre la fenêtre d'un module depuis les Paramètres : ils s'effacent le temps
   qu'elle est ouverte, puis reviennent sur la même section. (Ces fenêtres sont
   plus haut dans la page : ouvertes telles quelles, elles passaient dessous.) */
function _setParDessus(ouvrir, ovId) {
  const cfg = document.getElementById("ov-config");
  const ov = document.getElementById(ovId);
  const sec = (document.querySelector(".set-sec.active") || {}).dataset;
  cfg.classList.remove("open");
  ouvrir();
  const revenir = () => { cfg.classList.add("open"); if (sec && sec.sec) setGoSection(sec.sec); };
  if (!ov || !ov.classList.contains("open")) { revenir(); return; }   // refusée (fichier pas lu…)
  const obs = new MutationObserver(() => {
    if (ov.classList.contains("open")) return;
    obs.disconnect();
    revenir();
  });
  obs.observe(ov, { attributes: true, attributeFilter: ["class"] });
}

/* Mes comptes et Sports (4.4.35) : les listes de leurs fenêtres (Catégories,
   Sources, Récurrents, Types de séance, Routines) se modifient
   directement dans les Paramètres. Un seul exemplaire de chaque liste
   (.set-corps) : il vient ici à l'ouverture de la section, et retourne dans sa
   fenêtre quand celle-ci s'ouvre ailleurs (onglet, crayon d'une séance) :
   _corpsDansFenetre. Les fonctions de rendu, qui visent leurs id, n'ont rien
   à savoir de l'endroit où est la liste. */
function _setCorps(sec) {
  document.querySelectorAll(`.set-sec[data-sec="${sec}"] [data-corps]`).forEach(h => {
    const c = document.getElementById(h.dataset.corps);
    if (c && c.parentNode !== h) h.appendChild(c);
  });
  try {
    if (sec === "comptes") {
      finCatsFilter(_finCatFilter || "expense");
      finRenderSrcsList();
      finRenderRecsList();
    }
    if (sec === "sport") {
      const ok = typeof SP !== "undefined" && !!SP;
      document.getElementById("cfg-sp-off").style.display = ok ? "none" : "";
      document.getElementById("cfg-sp-corps").style.display = ok ? "" : "none";
      if (!ok) return;
      spRenderCustomSports();
      spRenderRoutines();
      // Types de séance : ceux d'un sport à choisir (les sports qui en ont)
      const avec = SP_CATALOG.filter(s => (s.fields || []).includes("subtype"));
      if (!avec.some(s => s.id === _spSport) && avec.length) _spSport = avec[0].id;
      document.getElementById("cfg-sp-st-sport").innerHTML = avec.map(s =>
        `<option value="${escHtml(s.id)}"${s.id === _spSport ? " selected" : ""}>${escHtml(s.label)}</option>`).join("");
      spRenderSubtypes();
    }
  } catch (e) { console.warn("[parametres]", sec, e); }
}

/* Remet une liste dans sa fenêtre, juste avant les boutons du bas */
function _corpsDansFenetre(corpsId, ovId) {
  const c = document.getElementById(corpsId);
  const m = document.querySelector(`#${ovId} .modal`);
  if (c && m && c.parentNode !== m) m.insertBefore(c, m.querySelector(".mact"));
}

/* Ferme les Paramètres et ouvre l'onglet d'un module (Connexion, iCloud…) */
function _setAllerOnglet(id) {
  closeOv("ov-config");
  goTab(id);
  _setActiveSidebar(id);
}

/* Sections CTO, Actus, Agenda : l'état du module, relu à chaque ouverture */
function cfgRenderModule(id) {
  const ligne = (ico, titre, sous, bouton) => `<div class="set-res">
      <span class="set-nav-ico"><i class="ph ph-${ico}"></i></span>
      <span class="set-res-txt"><b>${titre}</b>${sous ? `<small>${sous}</small>` : ""}</span>${bouton || ""}</div>`;
  if (id === "cto") {
    const box = document.getElementById("cfg-cto");
    if (!box) return;
    const comptes = (typeof ctoComptesTitres === "function") ? ctoComptesTitres() : [];
    box.innerHTML = comptes.length
      ? comptes.map(c => {
          const k = courtierDe(c.courtier);
          return ligne("briefcase", escHtml(ctoNomSection(c)), escHtml(k ? k.nom : "Grille personnalisée"),
            `<button type="button" class="btn btn-ghost btn-sm" data-cpt="${escHtml(c.id)}"><i class="ph ph-gear-six"></i> Réglages du compte</button>`);
        }).join("")
      : `<p class="set-lead" style="margin:0">Aucun CTO pour l'instant.</p>`;
    box.querySelectorAll("[data-cpt]").forEach(b => {
      b.onclick = () => _setParDessus(() => ctoOuvrirCompte(b.dataset.cpt), "ov-cto-compte");
    });
  }
  if (id === "actus") {
    const box = document.getElementById("cfg-actus");
    if (!box) return;
    const cfg = (typeof AC !== "undefined" && AC.config) || {};
    box.innerHTML = cfg.connecte
      ? ligne("check-circle", `Connectée à ${escHtml(cfg.adresse)}`, "Relevée toutes les 3 minutes tant que Pilote est ouvert")
      : ligne("envelope-simple", "Pas encore de boîte", "Connexion à la boîte : l'adresse Gmail et un mot de passe d'application");
  }
  if (id === "agenda") {
    const box = document.getElementById("cfg-agenda");
    if (!box) return;
    const cfg = (typeof AG !== "undefined" && AG.config) || {};
    box.innerHTML = cfg.connecte
      ? ligne("check-circle", `Connecté à ${escHtml(cfg.adresse)}`, "Tes notes et ce que tu coches partent sur ton iPhone")
      : ligne("cloud", "Pas encore relié à iCloud", "iCloud : ton identifiant Apple et un mot de passe pour app");
  }
  if (id === "garmin") {
    const box = document.getElementById("cfg-garmin");
    if (!box) return;
    const cfg = (typeof GA !== "undefined" && GA.config) || {};
    box.innerHTML = cfg.connecte
      ? ligne("check-circle", "Compte Garmin connecté", "Dernière synchronisation : " + escHtml(gaQuand(cfg.derniere))
          + (cfg.expire ? " · clé valable jusqu'au " + escHtml(dashDateCourte(cfg.expire)) : ""))
      : ligne("watch", "Pas encore de compte Garmin", "Garmin : la clé API personnelle créée sur Garmin Connect");
    const co = (typeof CO !== "undefined" && CO.config) || {};
    box.innerHTML += co.connecte
      ? ligne("check-circle", "Compte Coros connecté", "Dernière synchronisation : " + escHtml(gaQuand(co.derniere)))
      : ligne("watch", "Pas encore de compte Coros", "Coros : connexion sur la page de Coros, dans le navigateur");
  }
}

/* ─── Paramètres → Masqués : une case par module où quelque chose est caché ───
   Les onglets cachés à l'œil (hiddenSidebar), les blocs (hiddenCards), et le
   module entier quand il est décoché. Les écrans du PEA servent aussi aux CTO :
   un bloc caché sur l'un l'est sur l'autre, il est donc dans les deux cases.
   Les onglets des CTO, eux, sont communs à tous les CTO. */
function _cfgRenderMasques() {
  const box = document.getElementById("cfg-masques");
  if (!box) return;
  const vis = _modulesVisibles();
  // Un onglet retiré de l'app (ceux de Formation, 11/10/2026) reste dans les
  // réglages de qui l'avait masqué : il n'a plus rien à restaurer.
  const hid = ((S.uiPrefs && S.uiPrefs.hiddenSidebar) || []).filter(id => SIDEBAR_ITEMS.some(x => x.id === id));
  // Sans le portefeuille crypto : il a sa propre case, celle de la section Crypto
  const comptes = (typeof ctoComptesTitres === "function") ? ctoComptesTitres() : [];
  const avecCto = vis.has("sec-cto") && comptes.length > 0;
  const avecCrypto = vis.has("sec-crypto") && typeof cryptoCompte === "function" && !!cryptoCompte();
  const ctoDe = tab => NAV_SECTIONS.find(s => s.id === "sec-cto").children.some(c => c.id === "cto-" + tab);
  const cryptoDe = tab => NAV_SECTIONS.find(s => s.id === "sec-crypto").children.some(c => c.id === "crypto-" + tab);
  const aussi = tab => [avecCto && ctoDe(tab) ? "tes CTO" : "", avecCrypto && cryptoDe(tab) ? "ta Crypto" : ""]
    .filter(Boolean).join(" et ");
  // Un bloc : son onglet, celui du pane qui le contient (card-strat → strat)
  const blocs = ((S.uiPrefs && S.uiPrefs.hiddenCards) || []).map(id => {
    const it = CARD_ITEMS.find(x => x.id === id);
    const pane = it && document.getElementById(id) && document.getElementById(id).closest(".pane");
    if (!pane) return null;
    const tab = pane.id.replace(/^pane-/, "");
    const parts = it.label.split(" · ");
    return { id, tab, nom: parts.length > 1 ? parts.slice(1).join(" · ") : it.label,
             onglet: (SIDEBAR_ITEMS.find(x => x.id === tab) || {}).label || parts[0] };
  }).filter(Boolean);

  const ligne = (act, id, nom, sous) => `<div class="set-masq-ligne">
      <span class="set-masq-nom">${nom}${sous ? `<small>${sous}</small>` : ""}</span>
      <button type="button" class="btn btn-ghost btn-sm" data-act="${act}" data-id="${escHtml(id)}"><i class="ph ph-arrow-u-up-left"></i> Réafficher</button>
    </div>`;
  const groupe = (type, lignes) => lignes.length
    ? `<div class="set-masq-grp"><span class="set-masq-type">${type}</span><div>${lignes.join("")}</div></div>` : "";

  const cases = [];
  _setOrdreModules().forEach(secId => {
    const s = NAV_SECTIONS.find(x => x.id === secId);
    if (!s) return;
    const off = !vis.has(s.id);
    // Module décoché : ses onglets reviennent tous avec lui
    const onglets = off ? [] : s.children.filter(c => hid.includes(c.id))
      .map(c => ligne("tab", c.id, escHtml(c.label)));
    let mesBlocs;
    if (s.id === "sec-cto") {
      mesBlocs = avecCto ? blocs.filter(b => ctoDe(b.tab))
        .map(b => ligne("card", b.id, escHtml(b.nom), escHtml(b.onglet) + " · aussi caché sur le PEA")) : [];
    } else if (s.id === "sec-crypto") {
      mesBlocs = avecCrypto ? blocs.filter(b => cryptoDe(b.tab))
        .map(b => ligne("card", b.id, escHtml(b.nom), escHtml(b.onglet) + " · aussi caché sur le PEA")) : [];
    } else {
      mesBlocs = blocs.filter(b => (_navSectionOf(b.tab) || {}).id === s.id)
        .map(b => ligne("card", b.id, escHtml(b.nom),
          escHtml(b.onglet) + (s.id === "sec-pea" && aussi(b.tab) ? " · aussi caché sur " + aussi(b.tab) : "")));
    }
    if (!off && !onglets.length && !mesBlocs.length) return;
    let titre = s.label, sous = "";
    if (s.id === "sec-cto" && comptes.length === 1) titre = ctoNomSection(comptes[0]);
    else if (s.id === "sec-cto" && comptes.length > 1) sous = `réglage commun à tes ${comptes.length} comptes-titres`;
    cases.push(`<div class="set-masq">
        <div class="set-masq-h">
          <span class="set-masq-ico"><i class="ph ph-${NAV_ICONS[s.id] || "circle"}"></i></span>
          <b>${escHtml(titre)}</b>${sous ? `<small>${sous}</small>` : ""}
        </div>
        ${off ? groupe("Module", [ligne("mod", s.id, "Tout le module", "décoché dans Modules")]) : ""}
        ${groupe("Onglets", onglets)}
        ${groupe("Blocs", mesBlocs)}
      </div>`);
  });

  box.innerHTML = cases.length ? cases.join("")
    : `<p class="set-masq-vide">Rien n'est masqué pour l'instant.</p>`;
  box.querySelectorAll("[data-act]").forEach(b => { b.onclick = () => {
    const { act, id } = b.dataset;
    if (act === "mod") { cfgModule(id, true); return; }   // redessine tout
    if (act === "tab") _showSidebarItem(id);
    else _showCard(id);
    _cfgRenderMasques();
    _setNavModules();          // un module dont tous les onglets étaient cachés revient
  }; });
}

/* ─── Paramètres → recherche : les réglages des sections, puis ce qui est
   masqué (modules décochés, onglets et blocs cachés à l'œil), réaffichable
   sur place. Rien d'indexé à l'avance : on lit les sections telles qu'elles sont. ─── */
let _setAvantRecherche = "general";
const _SET_CHERCHABLES = "h3, .fg > label, .btn, .pp-mod-txt > b";
const _setCourt = txt => txt.split(" (")[0];   // sans la précision entre parenthèses

function _setNorm(t) {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ").trim();
}

function setChercher(q) {
  const res = document.getElementById("set-resultats");
  if (!res) return;
  const mots = _setNorm(q).split(" ").filter(Boolean);
  const actif = document.querySelector(".set-sec.active");
  if (!mots.length) { if (actif === res) setGoSection(_setAvantRecherche); return; }
  if (actif && actif !== res) _setAvantRecherche = actif.dataset.sec;
  const trouve = t => { const n = _setNorm(t); return mots.every(m => n.includes(m)); };
  const mac = document.documentElement.classList.contains("os-mac");

  // Réglages : le nom de la section, ses titres, libellés et boutons
  const reglages = [], vus = new Set();
  document.querySelectorAll(".set-sec[data-sec]").forEach(sec => {
    const id = sec.dataset.sec;
    if (id === "recherche") return;
    const nav = document.querySelector(`#set-nav .set-nav-btn[data-set="${id}"]`);
    if (nav && nav.style.display === "none") return;     // module décoché
    const secNom = nav ? nav.textContent.replace(/\s+/g, " ").trim() : "";
    const ico = (nav && nav.querySelector("i.ph")) ? nav.querySelector("i.ph").className : "ph ph-gear-six";
    if (secNom && trouve(secNom)) {
      reglages.push({ sec: id, el: null, txt: secNom, secNom: "Section", ico });
      vus.add(id + "|" + _setNorm(secNom));
    }
    sec.querySelectorAll(_SET_CHERCHABLES).forEach(el => {
      if ((mac || EST_LINUX) && el.closest(".win-seul")) return;
      if (el.closest('[style*="display:none"], [style*="display: none"]')) return;
      const txt = el.textContent.replace(/\s+/g, " ").trim();
      const court = _setCourt(txt);
      const cle = id + "|" + _setNorm(court);
      if (court.length < 3 || vus.has(cle) || !trouve(txt)) return;
      vus.add(cle);
      reglages.push({ sec: id, el, txt: court, secNom, ico });
    });
  });

  // Masqué : un module décoché, puis les onglets et blocs cachés à l'œil
  const masques = [];
  const vis = _modulesVisibles();
  const hid = (S.uiPrefs && S.uiPrefs.hiddenSidebar) || [];
  NAV_SECTIONS.filter(s => !vis.has(s.id)).forEach(s => {
    if (trouve(`${s.label} module masque cache`))
      masques.push({ html: `Module <b>${escHtml(s.label)}</b>`, faire: () => cfgModule(s.id, true) });
  });
  hid.forEach(id => {
    const it = SIDEBAR_ITEMS.find(x => x.id === id);
    const sec = _navSectionOf(id);
    if (!it || (sec && !vis.has(sec.id))) return;   // revient avec son module
    if (trouve(`${it.label} ${sec ? sec.label : ""} onglet masque cache`))
      masques.push({ html: `Onglet <b>${it.label}</b>${sec ? " · " + escHtml(sec.label) : ""}`,
                     faire: () => { _showSidebarItem(id); _cfgRenderMasques(); } });
  });
  ((S.uiPrefs && S.uiPrefs.hiddenCards) || []).forEach(id => {
    const it = CARD_ITEMS.find(x => x.id === id);
    if (it && trouve(`${it.label} bloc masque cache`))
      masques.push({ html: `Bloc <b>${escHtml(it.label)}</b>`,
                     faire: () => { _showCard(id); _cfgRenderMasques(); } });
  });

  let html = `<h3>Résultats</h3>`;
  if (!reglages.length && !masques.length)
    html += `<p class="set-lead">Rien trouvé pour « ${escHtml(q.trim())} ». Les modules,
      onglets et blocs masqués apparaissent aussi ici.</p>`;
  if (reglages.length)
    html += `<div class="set-res-liste">${reglages.slice(0, 30).map((r, i) =>
      `<button type="button" class="set-res" data-i="${i}">
         <span class="set-nav-ico"><i class="${r.ico}"></i></span>
         <span class="set-res-txt"><b>${escHtml(r.txt)}</b><small>${escHtml(r.secNom)}</small></span>
         <i class="ph ph-arrow-right set-res-go"></i></button>`).join("")}</div>`;
  if (masques.length)
    html += `<h3 style="margin-top:18px">Masqué</h3><div class="set-res-liste">${masques.map((m, i) =>
      `<div class="set-res">
         <span class="set-nav-ico"><i class="ph ph-eye-slash"></i></span>
         <span class="set-res-txt"><span>${m.html}</span></span>
         <button type="button" class="btn btn-ghost btn-sm" data-m="${i}"><i class="ph ph-arrow-u-up-left"></i> Réafficher</button>
       </div>`).join("")}</div>`;
  res.innerHTML = html;
  res.querySelectorAll(".set-res[data-i]").forEach(b => { b.onclick = () => _setAllerA(reglages[+b.dataset.i]); });
  res.querySelectorAll("[data-m]").forEach(b => { b.onclick = () => {
    masques[+b.dataset.m].faire();
    setChercher(document.getElementById("set-cherche").value);
  }; });
  if (actif !== res) setGoSection("recherche");
}

/* Ouvre la section d'un résultat et fait clignoter le réglage trouvé */
function _setAllerA(r) {
  setGoSection(r.sec);
  if (!r.el) return;
  // Une section redessinée à l'ouverture (Modules, Accueil) a remplacé
  // l'élément trouvé : on reprend celui qui porte le même texte
  const el = r.el.isConnected ? r.el
    : [...document.querySelectorAll(`.set-sec[data-sec="${r.sec}"]`)]
        .flatMap(s => [...s.querySelectorAll(_SET_CHERCHABLES)])
        .find(x => _setCourt(x.textContent.replace(/\s+/g, " ").trim()) === r.txt);
  if (!el) return;
  const cible = el.closest(".fg, .pp-mod") || el;
  cible.scrollIntoView({ block: "center" });
  cible.classList.remove("set-trouve");
  void cible.offsetWidth;          // relance l'animation
  cible.classList.add("set-trouve");
  setTimeout(() => cible.classList.remove("set-trouve"), 1800);
}

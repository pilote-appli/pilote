/* Barre de titre, barre latérale (NAV_SECTIONS), fil d'Ariane, raccourcis, export et import d'un utilisateur. */
"use strict";

/* ══════════════════════════════════════════════════
   Shell desktop : titlebar + sidebar + raccourcis + theme
══════════════════════════════════════════════════ */

const NAV_SECTIONS = [
  { id: "sec-pea", label: "PEA", children: [
    { id: "dash",   label: "Vue d'ensemble" },
    { id: "pos",    label: "Positions"      },
    { id: "sector", label: "Expositions"    },
    { id: "div",    label: "Dividendes"     },
    { id: "tx",     label: "Transactions"   },
    { id: "wish",   label: "Wishlist"       },
    { id: "dep",    label: "Versements"     },
    { id: "strat",  label: "Plan d'épargne" },
  ]},
  // Comptes-titres (4.4.0) : les écrans du PEA, sur un CTO (bloc CTO,
  // « Compte actif »). Pas de Dépôts : le CTO ne suit pas les espèces.
  // La barre latérale montre une section par CTO (_navBlocs), onglets
  // « cto-pos@c2 » ; sans CTO, cette section seule mène à l'écran de création.
  { id: "sec-cto", label: "CTO", children: [
    { id: "cto-dash",   label: "Vue d'ensemble" },
    { id: "cto-pos",    label: "Positions"      },
    { id: "cto-sector", label: "Expositions"    },
    { id: "cto-div",    label: "Dividendes"     },
    { id: "cto-tx",     label: "Transactions"   },
    { id: "cto-wish",   label: "Wishlist"       },
    { id: "cto-strat",  label: "Plan d'épargne" },
  ]},
  // Crypto (31/10/2026) : les écrans du PEA sur le compte crypto (un compte de
  // cto.json marqué « crypto »), comme un CTO : « crypto-pos » montre pane-pos
  { id: "sec-crypto", label: "Crypto", children: [
    { id: "crypto-dash", label: "Vue d'ensemble" },
    { id: "crypto-pos",  label: "Positions"      },
    { id: "crypto-tx",   label: "Transactions"   },
  ]},
  // Simulateurs (4.4.94) : un onglet du PEA jusqu'à la 4.4.1, de Patrimoine
  // jusqu'à la 4.4.93 ; « sim » garde son id, il est dans les réglages
  { id: "sec-simu", label: "Simulateurs", children: [
    { id: "sim",     label: "Mon projet" },
    { id: "sim-cmp", label: "Comparer"   },
  ]},
  { id: "sec-comptes", label: "Mes comptes", children: [
    { id: "fin-month", label: "Mois"   },
    { id: "fin-year",  label: "Année"  },
    { id: "fin-analyse", label: "Analyse" },
  ]},
  { id: "sec-pret", label: "Prêt", children: [
    { id: "pr-overview", label: "Vue d'ensemble" },
    { id: "pr-pea",      label: "PEA"            },
    { id: "pr-av",       label: "Assurance Vie"  },
    { id: "pr-liv",      label: "Livret A"       },
    { id: "pr-params",   label: "Paramètres"     },
  ]},
  { id: "sec-sport", label: "Sports", children: [
    { id: "sp-agenda", label: "Agenda"       },
    { id: "sp-goals",  label: "Objectifs"    },
    { id: "sp-injuries", label: "Blessures"  },
    { id: "sp-stats",  label: "Statistiques" },
  ]},
  { id: "sec-patri", label: "Patrimoine", children: [
    { id: "pa-vue",     label: "Vue d'ensemble" },
    { id: "pa-comptes", label: "Comptes"        },
  ]},
  { id: "sec-sante", label: "Santé", children: [
    { id: "sa-suivi",   label: "Suivi"     },
    { id: "sa-mesures", label: "Mesures"   },
    { id: "sa-goals",   label: "Objectifs" },
  ]},
  // Montres (« Garmin » à sa création le 03/11/2026 ; l'id reste, il est
  // dans les réglages enregistrés) : Garmin par sa clé API, Coros par son
  // serveur MCP, toute montre par ses fichiers .fit. Les séances vont dans
  // Sports, les pesées de Garmin dans Santé
  { id: "sec-garmin", label: "Montres", children: [
    { id: "ga-forme",     label: "Ma forme"  },
    { id: "ga-connexion", label: "Garmin"    },
    { id: "co-connexion", label: "Coros"     },
    { id: "mo-fit",       label: "Fichiers .fit" },
  ]},
  { id: "sec-actus", label: "Actus", children: [
    { id: "ac-boite",     label: "Newsletters" },
    { id: "ac-connexion", label: "Connexion"          },
  ]},
  // Agenda (22/10/2026) : tout ce que Pilote sait dater, les notes, les
  // agendas iCloud ; l'onglet iCloud règle ce qui part sur l'iPhone
  { id: "sec-agenda", label: "Agenda", children: [
    { id: "ag-cal",       label: "Calendrier" },
    { id: "ag-notifs",    label: "Notifications" },
    { id: "ag-connexion", label: "iCloud"     },
  ]},
  // Pense-bête (12/11/2026, « Tâches » jusqu'à la 4.4.72) : à faire, avec
  // échéance, priorité, projet, récurrence ; même liste que la tuile de l'accueil
  { id: "sec-taches", label: "Pense-bête", children: [
    { id: "tc-liste",  label: "À faire" },
    { id: "tc-faites", label: "Faites"  },
  ]},
];

// Liste plate : conserve l'API historique (onglets masques, Ctrl+1..7, config)
const SIDEBAR_ITEMS = NAV_SECTIONS.reduce(
  (acc, sec) => acc.concat(sec.children.map(c => Object.assign({ section: sec.label }, c))),
  []
);

function _navSectionOf(tabId) {
  // « cto-dash@c2 » (tuile d'un CTO précis) : l'onglet cto-dash
  tabId = String(tabId || "").split("@")[0];
  return NAV_SECTIONS.find(sec => sec.children.some(c => c.id === tabId)) || null;
}

const CARD_ITEMS = [
  { id: "card-pos",              label: "Positions · Tableau" },
  { id: "card-twr",              label: "Vue d'ensemble · Évolution du capital" },
  { id: "card-realized",         label: "Vue d'ensemble · Plus/moins-values réalisées" },
  { id: "card-expo-geo",         label: "Expositions · Géographie" },
  { id: "card-expo-sect",        label: "Expositions · Secteurs" },
  { id: "card-expo-ent",         label: "Expositions · Entreprises" },
  { id: "card-expo-pos",         label: "Expositions · Détail par position" },
  { id: "card-div-chart",        label: "Dividendes · Graphique" },
  { id: "card-div-list",         label: "Dividendes · Tableau reçus" },
  { id: "card-tx",               label: "Transactions · Tableau" },
  { id: "card-wish-action",      label: "Wishlist · Actions" },
  { id: "card-wish-etf",         label: "Wishlist · ETF" },
  { id: "card-dep",              label: "Dépôts · Tableau" },
  { id: "card-pac",              label: "Stratégie · Prochain achat" },
  { id: "card-strat",            label: "Stratégie · Règles" },
  // ── Mes comptes (finances perso) ──
  { id: "card-fin-pending",      label: "Mes comptes · Récurrents à valider" },
  { id: "card-fin-kpis",         label: "Mes comptes · Indicateurs du mois" },
  { id: "card-fin-chart-pie",    label: "Mes comptes · Camembert dépenses" },
  { id: "card-fin-chart-bar",    label: "Mes comptes · Revenus vs Dépenses" },
  { id: "card-fin-tx",           label: "Mes comptes · Liste des transactions" },
  { id: "card-fin-year-kpis",    label: "Mes comptes · Indicateurs de l'année" },
  { id: "card-fin-year-chart",   label: "Mes comptes · Évolution mensuelle" },
  { id: "card-fin-year-top",     label: "Mes comptes · Top dépenses (année)" },
  { id: "card-fin-an-flux",      label: "Mes comptes · Où va ton argent" },
  { id: "card-fin-an-change",    label: "Mes comptes · Ce qui a changé" },
  { id: "card-fin-an-retenir",   label: "Mes comptes · À retenir" },
  { id: "card-fin-an-si",        label: "Mes comptes · Et si tu dépensais moins" },
];

/* Fil d'Ariane de la barre du haut : « Accueil », ou « PEA › Positions ».
   Un CTO affiché y met le nom de sa section (« CTO TR › Positions »). */
function _updateCrumb(id) {
  const el = document.getElementById("topbar-crumb");
  if (!el) return;
  const sec  = _navSectionOf(id);
  const item = sec && sec.children.find(c => c.id === String(id).split("@")[0]);
  const nom  = (sec && sec.id === "sec-cto" && _estCto()) ? ctoNomSection(ctoCompte(_compteActif)) : sec && sec.label;
  el.innerHTML = (sec && item)
    ? `${escHtml(nom)} <i class="ph ph-caret-right"></i> <b>${escHtml(item.label)}</b>`
    : (id === "home" ? "<b>Accueil</b>" : "");
}

/* ── Barre latérale : deux tas, une section par CTO, ordre libre (4.4.2) ──
   La barre montre un bloc par section de NAV_SECTIONS, sauf la section CTO
   qui en montre un par CTO, à son nom (onglets « cto-pos@c2 »). Deux titres,
   « Bourse » et « Vie perso », sont de simples repères : chaque bloc se glisse
   où l'on veut, d'un tas à l'autre. L'ordre est dans S.uiPrefs.navOrdre : les
   clés des blocs (« sec-pea », « sec-cto@c2 »…) et « @perso », le second titre.
   Un CTO absent de cet ordre (tout juste créé) se range après le dernier CTO ;
   le premier CTO prend la place de la section CTO qui l'attendait, et celle-ci
   revient à la place du dernier CTO supprimé. */
const NAV_ORDRE_DEFAUT = ["sec-pea", "sec-cto", "sec-crypto", "sec-simu", "sec-actus", "@perso",
                          "sec-agenda", "sec-taches", "sec-comptes", "sec-pret", "sec-sport", "sec-patri", "sec-sante", "sec-garmin"];

/* Les blocs de la barre : {cle, sec, label, enfants: [{id, base, label}]} */
function _navBlocs() {
  // Le compte crypto a sa propre section (sec-crypto), pas un bloc de CTO
  const comptes = (typeof ctoComptesTitres === "function") ? ctoComptesTitres() : [];
  const blocs = [];
  NAV_SECTIONS.forEach(sec => {
    if (sec.id === "sec-cto" && comptes.length) {
      comptes.forEach(c => blocs.push({ cle: "sec-cto@" + c.id, sec, label: ctoNomSection(c),
        enfants: sec.children.map(x => ({ id: x.id + "@" + c.id, base: x.id, label: x.label })) }));
    } else {
      blocs.push({ cle: sec.id, sec, label: sec.label,
        enfants: sec.children.map(x => ({ id: x.id, base: x.id, label: x.label })) });
    }
  });
  return blocs;
}

/* Les clés des blocs dans l'ordre de la barre, « @perso » compris */
function _navOrdre(blocs) {
  const cles  = blocs.map(b => b.cle);
  const estCto = k => k.startsWith("sec-cto");
  const enr   = S.uiPrefs && S.uiPrefs.navOrdre;
  const base  = (Array.isArray(enr) && enr.includes("@perso")) ? enr : NAV_ORDRE_DEFAUT;
  const out = [];
  let ancre = -1;   // place du premier CTO disparu, ou de la section CTO d'avant le premier CTO
  base.forEach(k => {
    if (out.includes(k)) return;
    if (k === "@perso" || cles.includes(k)) out.push(k);
    else if (estCto(k) && ancre < 0) ancre = out.length;
  });
  // Restent : un CTO après le dernier CTO (sinon à l'ancre), une section
  // après celle qui la précède dans l'ordre par défaut, sinon à la fin
  cles.filter(k => !out.includes(k)).forEach(k => {
    let i = -1;
    if (estCto(k)) {
      out.forEach((x, j) => { if (estCto(x)) i = j; });
      if (i < 0 && ancre >= 0) { out.splice(ancre, 0, k); return; }
    }
    // « sec-cto » de l'ordre par défaut : le dernier CTO s'il y en a (Crypto
    // se range sous les CTO dans une barre déjà réordonnée)
    const place = cle => cle === "sec-cto" ? out.reduce((m, x, j) => estCto(x) ? j : m, -1) : out.indexOf(cle);
    for (let d = NAV_ORDRE_DEFAUT.indexOf(estCto(k) ? "sec-cto" : k) - 1; i < 0 && d >= 0; d--)
      i = place(NAV_ORDRE_DEFAUT[d]);
    out.splice(i < 0 ? out.length : i + 1, 0, k);
  });
  return out;
}

/* « cto-pos » → « cto-pos@c2 » : l'onglet dans la section du CTO affiché */
function _ongletComplet(id) {
  id = String(id || "");
  if (!id.startsWith("cto-") || typeof ctoComptesTitres !== "function" || !ctoComptesTitres().length) return id;
  const [base, cpt] = id.split("@");
  if (cpt && ctoCompte(cpt)) return id;
  const c = _estCto() ? _compteActif : ctoActifId();
  return c ? base + "@" + c : base;
}

function _setActiveSidebar(id) {
  id = _ongletComplet(id);
  document.querySelectorAll(".sb-item[data-tab]").forEach(el => {
    el.classList.toggle("active", el.dataset.tab === id);
  });
  const sec = _navSectionOf(id);
  const cle = sec && (sec.id === "sec-cto" && id.includes("@") ? "sec-cto@" + id.split("@")[1] : sec.id);
  document.querySelectorAll(".sb-sec").forEach(el => {
    el.classList.toggle("has-active", !!cle && el.dataset.sec === cle);
  });
}

/* Section depliee : une seule a la fois ("" = toutes repliees). Gardee en
   memoire seulement : Pilote s'ouvre toujours toutes sections repliees.
   Jusqu'a la 4.3.17 elle etait enregistree (S.uiPrefs.navOpen, desormais
   ignore) et la section du lancement precedent restait ouverte. */
let _navOuverte = "";

function _navToggleSection(secId) {
  const el = document.querySelector(`.sb-sec[data-sec="${secId}"]`);
  if (!el) return;
  const wasOpen = el.classList.contains("open");
  // Accordeon : une seule section depliee, et un second clic la referme
  document.querySelectorAll(".sb-sec").forEach(x => x.classList.remove("open"));
  if (!wasOpen) el.classList.add("open");
  _navOuverte = wasOpen ? "" : secId;
}


/* Mac : bouton rouge, ⌘Q et ⌘W passent par Python (_on_closing, app.py), qui
   appelle ceci avant de fermer : même vidange que le bouton Fermer ci-dessous. */
window._fermerApresVidange = async function () {
  await Promise.race([_viderEnregistrements(), new Promise(r => setTimeout(r, 3000))]);
  try { await window.pywebview.api.fermeture_prete(); } catch (e) {}
};

function _injectTitlebar() {
  if (EST_MAC || EST_LINUX) return;     // barre de titre du système (app.py)
  const html = `
    <div class="titlebar" id="app-titlebar">
      <div class="titlebar-brand">
        <div class="titlebar-logo">P</div>
        <div class="titlebar-title">Pilote</div>
      </div>
      <div class="titlebar-spacer"></div>
      <div class="titlebar-btns">
        <button class="tb-btn" id="tb-min"   title="Réduire"><i class="ph ph-minus"></i></button>
        <button class="tb-btn" id="tb-max"   title="Agrandir"><i class="ph ph-square"></i></button>
        <button class="tb-btn tb-close" id="tb-close" title="Fermer"><i class="ph ph-x"></i></button>
      </div>
    </div>`;
  document.body.insertAdjacentHTML("afterbegin", html);

  document.getElementById("tb-min").onclick = () => {
    if (window.pywebview && window.pywebview.api) window.pywebview.api.minimize();
  };
  document.getElementById("tb-max").onclick = () => {
    if (window.pywebview && window.pywebview.api) window.pywebview.api.maximize_toggle();
  };
  document.getElementById("tb-close").onclick = async () => {
    // Ce qui attend son écriture (0,4 s) part d'abord : sans ça, fermer juste
    // après une saisie la perdait. 3 s au plus, la fenêtre doit se fermer.
    await Promise.race([_viderEnregistrements(), new Promise(r => setTimeout(r, 3000))]);
    if (window.pywebview && window.pywebview.api) window.pywebview.api.close();
    else window.close();
  };
}

// Icones Phosphor (servies par /vendor/phosphor/) : une par section, reprises
// par l'assistant des premiers pas et Paramètres → Modules
const NAV_ICONS = {
  "sec-pea": "chart-line-up", "sec-cto": "briefcase", "sec-crypto": "currency-btc",
  "sec-simu": "calculator",
  "sec-comptes": "wallet", "sec-pret": "hand-coins",
  "sec-sport": "person-simple-run", "sec-patri": "bank", "sec-sante": "heartbeat",
  "sec-actus": "newspaper", "sec-agenda": "calendar-blank", "sec-garmin": "watch",
  "sec-taches": "note-pencil",
};

function _injectSidebar() {
  const hidden = (S.uiPrefs && S.uiPrefs.hiddenSidebar) || [];
  const openId = _navOuverte;           // au lancement : toutes repliees
  const blocs  = _navBlocs();
  // Le « + » ajoute un CTO, donc une section : pas de « + » si le module est décoché
  const plus = _modulesVisibles().has("sec-cto")
    ? `<button class="sb-grp-add" onclick="ctoOuvrirCompte(null)" title="Nouveau CTO" aria-label="Nouveau CTO"><i class="ph ph-plus"></i></button>` : "";
  let html = `<aside class="sidebar" id="app-sidebar">
    <button class="sb-item sb-home" data-tab="home"><i class="ph ph-house sb-ico"></i><span>Accueil</span></button>
    <div class="sb-grp" data-grp="bourse"><span>Bourse</span>${plus}</div>`;

  _navOrdre(blocs).forEach(cle => {
    if (cle === "@perso") { html += `<div class="sb-grp" data-grp="perso"><span>Vie perso</span></div>`; return; }
    const b = blocs.find(x => x.cle === cle);
    const kids = b.enfants.filter(c => !hidden.includes(c.base));
    if (!kids.length) return;
    const isOpen = (cle === openId);
    html += `<div class="sb-sec${isOpen ? " open" : ""}" data-sec="${escHtml(cle)}">
      <button class="sb-sec-btn" data-sec-btn="${escHtml(cle)}" draggable="true">
        <i class="ph ph-${NAV_ICONS[b.sec.id] || "circle"} sb-ico"></i>
        <span class="sb-sec-lbl"${b.cle.includes("@") ? ` title="${escHtml(b.label)}"` : ""}>${escHtml(b.label)}</span>
        <i class="ph ph-caret-right sb-chev"></i>
        <span class="sb-dot"></span>
      </button>
      <div class="sb-sub">`;
    kids.forEach(it => {
      html += `<button class="sb-item" data-tab="${escHtml(it.id)}">
                 <span>${it.label}</span>
                 <span class="sb-eye-btn" data-hide="${it.base}" title="Masquer cet onglet"><i class="ph ph-eye-slash"></i></span>
               </button>`;
    });
    html += `</div></div>`;
  });

  html += `
    <div class="sb-bottom">
      <button class="sb-item" id="sb-theme">
        <i class="ph ph-moon sb-icon" id="sb-theme-ico"></i><span id="sb-theme-lbl">Thème sombre</span>
      </button>
      <button class="sb-item" onclick="openSettings('general')">
        <i class="ph ph-gear-six sb-icon"></i><span>Paramètres</span>
      </button>
    </div>
  </aside>`;
  document.body.insertAdjacentHTML("afterbegin", html);

  document.querySelectorAll(".sb-sec-btn[data-sec-btn]").forEach(el => {
    el.onclick = () => _navToggleSection(el.dataset.secBtn);
  });

  document.querySelectorAll(".sb-item[data-tab]").forEach(el => {
    el.onclick = e => {
      if (e.target.closest(".sb-eye-btn")) {
        _hideSidebarItem(el.dataset.tab.split("@")[0]);   // dans tous les CTO
        return;
      }
      goTab(el.dataset.tab);
      _setActiveSidebar(el.dataset.tab);
    };
  });

  const side = document.getElementById("app-sidebar");
  _navTitresVides(side);
  _navBrancherGlisser(side);

  // Theme toggle
  const themeBtn = document.getElementById("sb-theme");
  themeBtn.onclick = toggleTheme;
  _refreshThemeLabel();
}

/* Un titre sans section sous lui se cache (sauf « Bourse » et son « + ») ;
   il réapparaît pendant un glisser, pour qu'on puisse y déposer une section */
function _navTitresVides(side) {
  let titre = null;
  [...side.children].forEach(x => {
    if (x.matches(".sb-grp")) { titre = x; titre.classList.add("vide"); }
    else if (titre && x.matches(".sb-sec")) titre.classList.remove("vide");
  });
}

/* Glisser une section par son en-tête pour la déplacer : elle prend sa place
   sous la souris, d'un tas à l'autre. Lâchée hors de la barre (ou Échap),
   elle revient d'où elle venait. Un clic sans glisser ouvre la section. */
function _navBrancherGlisser(side) {
  let src = null, revenir = null, rouvrir = false;
  const rangees = () => [...side.children].filter(x =>
    x !== src && (x.matches(".sb-sec") || x.matches('.sb-grp[data-grp="perso"]')));
  side.querySelectorAll(".sb-sec-btn[draggable]").forEach(btn => {
    btn.addEventListener("dragstart", e => {
      src = btn.closest(".sb-sec");
      revenir = src.nextElementSibling;
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", src.dataset.sec); } catch (err) {}
      // Après le départ : toucher à la page pendant dragstart annule le glisser
      setTimeout(() => {
        if (!src) return;
        rouvrir = src.classList.contains("open");
        src.classList.remove("open");      // repliée, elle se déplace sans tout bousculer
        src.classList.add("sb-glisse");
        side.classList.add("sb-tri");
      }, 0);
    });
    btn.addEventListener("dragend", e => {
      if (!src) return;
      const annule = e.dataTransfer.dropEffect === "none";
      if (annule) side.insertBefore(src, revenir);
      src.classList.remove("sb-glisse");
      if (rouvrir) src.classList.add("open");
      side.classList.remove("sb-tri");
      src = null;
      _navTitresVides(side);
      if (!annule) _navEnregistrerOrdre(side);
    });
  });
  side.addEventListener("dragover", e => {
    if (!src) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    // Positions de mise en page (offsetTop) : l'animation ne les fausse pas
    const y = e.clientY - side.getBoundingClientRect().top + side.scrollTop;
    const lignes = rangees();
    const avant = lignes.find(x => {
      const h = x.matches(".sb-sec") ? x.firstElementChild.offsetHeight : x.offsetHeight;
      return y < x.offsetTop + h / 2;      // le milieu de l'en-tête
    });
    const ref = avant || (lignes.length ? lignes[lignes.length - 1].nextElementSibling : null);
    if (!ref || ref === src || src.nextElementSibling === ref) return;
    _navDeplacer(side, () => side.insertBefore(src, ref));
  });
  side.addEventListener("drop", e => { if (src) e.preventDefault(); });
}

/* Déplace (deplacer()) en faisant glisser les voisins jusqu'à leur nouvelle place */
function _navDeplacer(side, deplacer) {
  const els = [...side.querySelectorAll(":scope > .sb-sec, :scope > .sb-grp")];
  const avant = new Map(els.map(x => [x, x.offsetTop]));
  deplacer();
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  els.forEach(x => {
    const dy = avant.get(x) - x.offsetTop;
    if (dy && x.animate) x.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }],
                                   { duration: 160, easing: "ease-out" });
  });
}

/* Enregistre l'ordre affiché. Une section masquée (module décoché) reste
   juste après celle qu'elle suivait : réaffichée, elle retrouve son voisin. */
function _navEnregistrerOrdre(side) {
  const vus = [...side.querySelectorAll(':scope > .sb-sec, :scope > .sb-grp[data-grp="perso"]')]
    .map(x => x.dataset.sec || "@perso");
  const suite = { "": [] };   // section affichée → sections masquées qui la suivent
  let prec = "";
  _navOrdre(_navBlocs()).forEach(k => {
    if (vus.includes(k)) { prec = k; suite[k] = []; }
    else suite[prec].push(k);
  });
  const ordre = [...suite[""]];
  vus.forEach(k => ordre.push(k, ...(suite[k] || [])));
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.navOrdre = ordre;
  _enregistrerUiPrefs();
}

async function _hideSidebarItem(id) {
  // Un clic à côté du nom suffisait à masquer l'onglet (retour d'une utilisatrice) :
  // on demande avant
  const _sec = _navSectionOf(id);
  const _nom = SIDEBAR_ITEMS.find(x => x.id === id)?.label || id;
  if (!(await confirmer("Masquer l'onglet « " + _nom + " »" + (_sec ? " de " + _sec.label : "") + " ?",
        { texte: "Tu pourras le réafficher dans Paramètres, Masqués.", ok: "Masquer" }))) return;
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.hiddenSidebar = S.uiPrefs.hiddenSidebar || [];
  if (!S.uiPrefs.hiddenSidebar.includes(id)) S.uiPrefs.hiddenSidebar.push(id);
  persist(false);
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    try { window.pywebview.api.save_ui_prefs(S.uiPrefs); } catch(e) {}
  }
  // Si cet onglet etait actif, basculer sur un voisin de la meme section
  // (l'onglet, pas le pane : cto-pos montre pane-pos)
  if (document.body.dataset.activeTab === id) {
    const hid  = (S.uiPrefs && S.uiPrefs.hiddenSidebar) || [];
    const sec  = _navSectionOf(id);
    const next = (sec && sec.children.find(c => c.id !== id && !hid.includes(c.id)))
              || SIDEBAR_ITEMS.find(c => c.id !== id && !hid.includes(c.id))
              || { id: "pos" };
    goTab(next.id);
  }
  // Redessinée plutôt que retouchée : l'onglet part de tous les CTO,
  // une section vide disparaît
  _reconstruireSidebar();
  const label = SIDEBAR_ITEMS.find(x => x.id === id)?.label || id;
  if (typeof showToastModern === "function")
    showToastModern(`« ${label} » masqué. Pour le réafficher : Paramètres, Masqués`, "info");
}

function _showSidebarItem(id) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.hiddenSidebar = (S.uiPrefs.hiddenSidebar || []).filter(x => x !== id);
  persist(false);
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    try { window.pywebview.api.save_ui_prefs(S.uiPrefs); } catch(e) {}
  }
  // Marque l'onglet ouvert, pas le pane (un onglet CTO montre un pane du PEA)
  _reconstruireSidebar();
}

/* ── Boutons œil sur les cartes ── */
function _injectCardEyeBtns() {
  CARD_ITEMS.forEach(it => {
    const card = document.getElementById(it.id);
    if (!card) return;
    const cardH = card.querySelector(".card-h");
    if (!cardH || cardH.querySelector(".card-eye-btn")) return;
    const btn = document.createElement("button");
    btn.className = "card-eye-btn";
    btn.title = "Masquer ce bloc";
    btn.innerHTML = '<i class="ph ph-eye-slash"></i>';
    btn.onclick = () => _hideCard(it.id);
    cardH.appendChild(btn);
  });
}

function _applyHiddenCards() {
  const hidden = (S.uiPrefs && S.uiPrefs.hiddenCards) || [];
  CARD_ITEMS.forEach(it => {
    const el = document.getElementById(it.id);
    if (!el) return;
    el.style.display = hidden.includes(it.id) ? "none" : "";
  });
}

async function _hideCard(id) {
  const _nom = CARD_ITEMS.find(x => x.id === id)?.label || id;
  if (!(await confirmer("Masquer le bloc « " + _nom + " » ?",
        { texte: "Tu pourras le réafficher dans Paramètres, Masqués.", ok: "Masquer" }))) return;
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.hiddenCards = S.uiPrefs.hiddenCards || [];
  if (!S.uiPrefs.hiddenCards.includes(id)) S.uiPrefs.hiddenCards.push(id);
  persist(false);
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    try { window.pywebview.api.save_ui_prefs(S.uiPrefs); } catch(e) {}
  }
  const el = document.getElementById(id);
  if (el) el.style.display = "none";
  const label = CARD_ITEMS.find(x => x.id === id)?.label || id;
  if (typeof showToastModern === "function")
    showToastModern(`« ${label} » masqué. Pour le réafficher : Paramètres, Masqués`, "info");
}

function _showCard(id) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.hiddenCards = (S.uiPrefs.hiddenCards || []).filter(x => x !== id);
  persist(false);
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    try { window.pywebview.api.save_ui_prefs(S.uiPrefs); } catch(e) {}
  }
  const el = document.getElementById(id);
  if (el) el.style.display = "";
}

function _refreshThemeLabel() {
  const cur = document.documentElement.getAttribute("data-theme") || "light";
  const lbl = document.getElementById("sb-theme-lbl");
  if (lbl) lbl.textContent = cur === "dark" ? "Thème clair" : "Thème sombre";
  const ico = document.getElementById("sb-theme-ico");
  if (ico) ico.className = "ph " + (cur === "dark" ? "ph-sun" : "ph-moon") + " sb-icon";
}

async function toggleTheme() {
  const cur  = document.documentElement.getAttribute("data-theme") || "light";
  const next = cur === "dark" ? "light" : "dark";
  // Le même chemin que Paramètres (S.uiPrefs.theme) : le bouton de la barre
  // latérale écrivait ailleurs, et son choix était perdu au redémarrage (ARC-03)
  setThemePref(next);
  _refreshThemeLabel();
}

/* — Toast moderne en bas a droite (en plus du sbadge existant) — */
function showToastModern(msg, kind, duree) {
  let stack = document.getElementById("toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "toast-stack"; stack.className = "toast-stack";
    // Lues par un lecteur d'écran sans qu'on y aille (A11Y-04)
    stack.setAttribute("role", "status");
    stack.setAttribute("aria-live", "polite");
    document.body.appendChild(stack);
  }
  const el = document.createElement("div");
  el.className = "toast t-" + (kind === "err" ? "err" : kind === "warn" ? "warn" : "ok");
  if (kind === "err") el.setAttribute("role", "alert");
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .25s, transform .25s";
    el.style.opacity = "0"; el.style.transform = "translateY(10px)";
    setTimeout(() => el.remove(), 280);
  }, duree || (kind === "err" ? 8000 : 3500));   // une erreur reste le temps d'être lue (A11Y-04)
}

/* — Indicateur actualisation (#stext dans .refresh-grp) — */
function _setCoursHealth(state, label) {
  // state : 'ok' | 'warn' | 'err'
  const text = document.getElementById("stext");
  if (!text) return;
  if (label) text.textContent = label;
  // Couleur du libellé selon l'état
  if      (state === "ok")   text.style.color = "";            // couleur par défaut (var(--txt2))
  else if (state === "warn") text.style.color = "var(--a)";
  else if (state === "err")  text.style.color = "var(--r)";
}

/* — Hook sur applyCoursData pour mettre a jour le pill et donner du feedback — */
const _applyCoursDataOrig = applyCoursData;
let _refreshInFlight = false;
let _yahooDownSignale = false;
let _refaireCours = false;   // demande arrivée pendant une actualisation (ARC-02)
applyCoursData = async function(opts) {
  // Une demande faite pendant une actualisation (ajout d'une ligne, bouton
  // Actualiser) n'est plus jetée : elle relance une actualisation à la fin
  if (_refreshInFlight) { _refaireCours = true; return; }
  _refreshInFlight = true;
  const manual = !!(opts && opts.manual);
  if (manual) showToastModern("Actualisation des cours…", "ok");
  _setCoursHealth("warn", "Actualisation en cours…");
  try {
    await _applyCoursDataOrig.apply(this);
    // L'original attrape ses propres erreurs : c'est _coursEtat qui dit si les
    // cours sont neufs. Avant la 4.3.14, hors ligne, le libellé affichait
    // « Dernière actualisation » à l'heure du jour sur des cours inchangés.
    if (_coursEtat !== "ok" && _coursEtat !== "partiel") throw new Error(_coursEtat);
    _yahooDownSignale = false;
    const t = new Date().toLocaleTimeString("fr-FR", {hour:"2-digit", minute:"2-digit"});
    if (_coursEtat === "partiel") {
      const noms = _coursPerimes.map(tk => tk.includes(":") ? tk.split(":")[1] : tk);
      _setCoursHealth("warn", "Dernière actualisation " + t + " · cours ancien : " + noms.slice(0, 3).join(", ")
        + (noms.length > 3 ? "…" : ""));
    } else
    _setCoursHealth("ok", "Dernière actualisation " + t);
    if (manual) showToastModern("Cours actualisés à " + t, "ok");
  } catch(e) {
    _setCoursHealth("err", _coursEtat === "perime" ? "Cours injoignables · derniers cours connus"
                                                   : "Actualisation impossible");
    if (manual) showToastModern("Cours injoignables", "err");
    // Une notification par panne, pas une toutes les 3 min
    if (window.pywebview && window.pywebview.api && !_yahooDownSignale) {
      _yahooDownSignale = true;
      const prefs = (window.__appPrefs && window.__appPrefs.notifs) || {};
      if (prefs.yahooDown) {
        window.pywebview.api.notify(
          "Pilote",
          "Cours injoignables — derniers cours connus utilisés.",
          "yahooDown"
        );
      }
    }
  } finally {
    _refreshInFlight = false;
    if (_refaireCours) { _refaireCours = false; setTimeout(() => applyCoursData(), 0); }
  }
};

/* Action declenchee par l'utilisateur (bouton "Actualiser" ou Ctrl+R) */
function manualRefresh() { applyCoursData({manual: true}); }

/* — Raccourcis clavier — */
function _installShortcuts() {
  document.addEventListener("keydown", (e) => {
    // ne pas tirer les raccourcis quand on tape dans un input/textarea
    const t = e.target.tagName;
    const inField = t === "INPUT" || t === "TEXTAREA" || t === "SELECT";
    if (inField) return;

    // Mac : ⌘ (metaKey) là où Windows prend Ctrl
    if ((EST_MAC ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey) {
      if (e.key === "n" || e.key === "N") { e.preventDefault(); openAddPos(); }
      if (e.key === "r" || e.key === "R") { e.preventDefault(); manualRefresh(); }
      if (e.key === "e" || e.key === "E") { e.preventDefault(); doExport(); }
      if (e.key === "i" || e.key === "I") { e.preventDefault(); doImportDialog(); }
      if (e.key === ",")                  { e.preventDefault(); openConfig(); }
      // Ctrl+1..7 -> onglets
      if (/^[1-7]$/.test(e.key)) {
        e.preventDefault();
        const idx = parseInt(e.key, 10) - 1;
        const item = SIDEBAR_ITEMS[idx];
        if (item) { goTab(item.id); _setActiveSidebar(item.id); }
      }
    }
  });
}

/* — Boutons Export / Import branches sur l'API Python — */
async function doExport() {
  if (!(window.pywebview && window.pywebview.api)) {
    showToastModern("Export indisponible hors de l'app", "warn"); return;
  }
  const r = await window.pywebview.api.export_dialog();
  if (r && r.ok) showToastModern("Export réussi", "ok");
  else if (r && r.cancelled) {} else showToastModern("Export échoué", "err");
}

async function doImportDialog() {
  if (!(window.pywebview && window.pywebview.api)) {
    showToastModern("Import indisponible hors de l'app", "warn"); return;
  }
  if (!(await confirmer("Remplacer ton PEA par l'import ?", { texte: "Seul le PEA est remplacé. Une sauvegarde de son état actuel sera faite avant.\nPour tout ton espace : Importer un profil.", ok: "Importer" }))) return;
  await _gelerEnregistrements();   // rien ne doit réécrire l'ancien PEA par-dessus l'import
  const r = await window.pywebview.api.import_dialog();
  if (r && r.ok) {
    showToastModern("Import réussi — rechargement…", "ok");
    setTimeout(() => location.reload(), 600);
  } else {
    _degelerEnregistrements();
    if (r && !r.cancelled) showToastModern("Import échoué : " + (r.message || ""), "err");
  }
}

/* — Mon profil : tout l'utilisateur actif dans un fichier (src/profil.py) — */
const PROFIL_MODULES = {
  "pea_data.json": "PEA", "cto.json": "comptes-titres et crypto", "finances.json": "Mes comptes",
  "sports.json": "Sports", "sante.json": "Santé", "patrimoine.json": "Patrimoine",
  "pret.json": "Prêt", "taches.json": "Pense-bête", "agenda.json": "Agenda",
  "actus.json": "Actus", "garmin.json": "Garmin", "coros.json": "Coros",
};
// Codes chiffrés pour ce PC : venus d'un autre ordinateur, il faut se reconnecter
const PROFIL_CONNEXIONS = ["actus.json", "agenda.json", "garmin.json", "coros.json"];

async function profilExporter() {
  const api = window.pywebview && window.pywebview.api;
  if (!(api && api.profil_exporter)) { showToastModern("Export indisponible hors de l'app", "warn"); return; }
  const mdp = await demander("Protéger le fichier par un mot de passe ?", "", {
    type: "password", ok: "Exporter",
    texte: "Laisse vide pour un fichier non protégé : n'importe qui pourra alors le lire.\nSans le mot de passe, le fichier ne s'ouvre plus : note-le."});
  if (mdp === null) return;
  if (mdp) {
    const encore = await demander("Retape le mot de passe", "", { type: "password", ok: "Exporter" });
    if (encore === null) return;
    if (encore !== mdp) { showToastModern("Les deux mots de passe ne sont pas les mêmes.", "err"); return; }
  }
  await _viderEnregistrements();   // le fichier part avec les toutes dernières saisies
  const r = await api.profil_exporter(mdp);
  if (r && r.ok) showToastModern("Profil exporté" + (mdp ? ", protégé par ton mot de passe" : ""), "ok");
  else if (!(r && r.cancelled)) showToastModern("Export impossible : " + ((r && r.error) || "?"), "err");
}

/* Trois issues : "nouveau", "remplacer" ou null (Annuler, Échap, clic à côté :
   jamais « remplacer » par défaut). */
function _profilChoixMode(ap, actif) {
  return new Promise(resolve => {
    const mods = (ap.fichiers || []).map(f => PROFIL_MODULES[f] || f).join(", ");
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = `<div class="modal" style="max-width:460px"><h2>Importer le profil « ${escHtml(ap.label || "Profil")} »</h2>
      <p style="color:var(--txt2);font-size:13px;margin:0 0 6px">${ap.date ? "Exporté le " + escHtml(_finDateToFR(ap.date)) + ". " : ""}Contient : ${escHtml(mods)}.</p>
      <p style="color:var(--txt2);font-size:13px;margin:0">Un nouvel utilisateur ne touche à rien de ce qui existe. Remplacer met ce profil à la place des données de ${escHtml(actif)}.</p>
      <div class="mact"><button type="button" class="btn btn-ghost" data-r="">Annuler</button>
        <button type="button" class="btn btn-ghost" data-r="remplacer" style="color:var(--r);border-color:var(--r)">Remplacer ${escHtml(actif)}</button>
        <button type="button" class="btn btn-primary" data-r="nouveau">Nouvel utilisateur</button></div></div>`;
    document.body.appendChild(ov);
    let fini = false;
    const fin = r => { if (fini) return; fini = true; ov.classList.remove("open"); setTimeout(() => ov.remove(), 0); resolve(r || null); };
    ov.querySelectorAll("[data-r]").forEach(b => b.onclick = () => fin(b.dataset.r));
    ov.addEventListener("click", e => { if (e.target === ov) fin(null); });
    ov.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(null); } });
    ov.style.zIndex = 9700;
    ov.classList.add("open");
    setTimeout(() => ov.querySelector('[data-r="nouveau"]').focus(), 40);
  });
}

async function profilImporter() {
  const api = window.pywebview && window.pywebview.api;
  if (!(api && api.profil_choisir)) { showToastModern("Import indisponible hors de l'app", "warn"); return; }
  let ap = await api.profil_choisir();
  if (!ap || ap.cancelled) return;
  if (!ap.ok) { showToastModern(ap.error || "Fichier illisible", "err"); return; }
  let mdp = "";
  let texte = "Ce fichier a été protégé à l'export.";
  while (ap.chiffre && !ap.label) {
    mdp = await demander("Mot de passe du profil", "", { type: "password", ok: "Ouvrir", texte });
    if (mdp === null) return;
    ap = await api.profil_apercu(mdp);
    if (ap && ap.ok) break;
    if (!(ap && ap.reason === "mot_de_passe")) { showToastModern((ap && ap.error) || "Fichier illisible", "err"); return; }
    texte = ap.error;
    ap = { chiffre: true };
  }
  const state = await _loadUsers();
  const moi = state && state.users.find(u => u.slug === state.active);
  const actif = (moi && moi.label) || "l'utilisateur actif";
  const mode = await _profilChoixMode(ap, actif);
  if (!mode) return;
  if (mode === "remplacer" && !(await confirmer(`Remplacer toutes les données de ${actif} ?`, {
      texte: "Son nom et son code PIN restent. Une archive de son état actuel est gardée dans son dossier (backups, avant_import).",
      ok: "Remplacer" }))) return;
  await _gelerEnregistrements();   // rien ne doit réécrire l'ancien état par-dessus l'import
  const r = await api.profil_importer(mode, mdp);
  if (!(r && r.ok)) {
    _degelerEnregistrements();
    showToastModern("Import impossible : " + ((r && r.error) || "?"), "err");
    return;
  }
  const aReconnecter = (r.fichiers || []).filter(f => PROFIL_CONNEXIONS.includes(f)).map(f => PROFIL_MODULES[f]);
  if (aReconnecter.length)
    await confirmer("Profil importé", { annuler: false, ok: "Continuer",
      texte: `S'il vient d'un autre ordinateur, reconnecte ${aReconnecter.join(", ")} : ` +
             (aReconnecter.length > 1 ? "leurs codes ne se lisent que sur le PC où tu les as tapés."
                                      : "son code ne se lit que sur le PC où tu l'as tapé.") });
  else showToastModern("Profil importé — rechargement…", "ok");
  location.reload();
}

/* — Hook persist pour declencher des notifs Windows sur gros mouvements — */
function _checkBigMoves() {
  try {
    const prefs = (window.__appPrefs && window.__appPrefs.notifs) || {};
    if (!prefs.bigMove) return;
    if (!window.pywebview || !window.pywebview.api) return;
    if (!_wsVar) return;
    (S.positions || []).forEach(p => {
      const v = _wsVar[p.ticker];
      if (v && typeof v.w1 === "number" && Math.abs(v.w1) >= 5) {
        const seenKey = "_notif_" + p.ticker + "_" + new Date().toDateString();
        if (sessionStorage.getItem(seenKey)) return;
        sessionStorage.setItem(seenKey, "1");
        window.pywebview.api.notify(
          "Pilote — mouvement marqué",
          `${p.name} (${p.ticker}) : ${v.w1 > 0 ? "+" : ""}${v.w1}% sur la semaine`,
          "bigMove"
        );
      }
    });
  } catch(e) {}
}
setInterval(_checkBigMoves, 60 * 1000);

/* — Cree un onglet "Vue d'ensemble" qui regroupe PEA info + 5 metriques —
     Les elements existaient deja en dehors des panes : on les deplace dedans. */
function _injectDashboardPane() {
  const pea  = document.querySelector(".pea-info");
  const mets = document.querySelector(".mets");
  if (!pea || !mets) return;

  const pane = document.createElement("div");
  pane.className = "pane active";
  pane.id = "pane-dash";

  const panePos = document.getElementById("pane-pos");
  if (panePos && panePos.parentNode) {
    panePos.parentNode.insertBefore(pane, panePos);
    panePos.classList.remove("active");
  }
  pane.appendChild(pea);
  pane.appendChild(mets);
  // Ex-onglet Performance (fusionné en 4.2.6) : la courbe, puis les
  // plus/moins-values réalisées à côté de la répartition
  ["card-twr", "dash-duo"].forEach(id => {
    const el = document.getElementById(id);
    if (el) pane.appendChild(el);
  });
}

/* — Installation finale du shell — */
function installShellEnhancements() {
  document.body.classList.add("has-shell");
  _injectTitlebar();
  _injectDashboardPane();
  _injectSidebar();
  goTab("home");
  _setActiveSidebar("home");
  _applyHiddenCards();
  _injectCardEyeBtns();
  _installShortcuts();
  // Mac : les bulles d'aide annoncent ⌘ au lieu de Ctrl
  if (EST_MAC) document.querySelectorAll('[title*="Ctrl+"]').forEach(el => {
    el.title = el.title.replace(/Ctrl\+/g, "⌘");
  });
  if (EST_MAC) document.querySelectorAll(".tb-kbd").forEach(el => { el.textContent = "⌘ K"; });
  // Pastille utilisateur en bas de la sidebar
  if (typeof _renderUserPill === "function") _renderUserPill();

  _setCoursHealth("warn", "Chargement…");

  // Detoure showToast pour aussi afficher en toast moderne
  const _origToast = showToast;
  window.showToast = function(msg, type) {
    try { _origToast(msg, type); } catch(e) {}
    showToastModern(msg, type);
  };
}

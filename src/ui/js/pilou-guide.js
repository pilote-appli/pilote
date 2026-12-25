/* Pilou guide : visite et astuces (docs/accueil.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   PILOU GUIDE (12/11/2026, décidé avec Arthur) — docs/accueil.md
   1. pilouEcrit : sa phrase s'écrit lettre par lettre (Premiers pas).
   2. Visite avec Pilou : sur l'utilisateur Exemple (Brice), il montre
      plusieurs écrans de chaque module choisi, une bulle par écran. L'étape
      en cours vit dans sessionStorage (« pilote.visite ») : explorerExemple()
      recharge la page, la visite reprend après (pilouDemarrage).
   3. Astuces : la première fois qu'un nouvel utilisateur ouvre un module, le
      « premier geste » de NAV_MODULES, une fois (S.uiPrefs.astuces). Les
      utilisateurs d'avant n'ont pas de S.uiPrefs.astuces : rien ne s'affiche.
   4. Ceux d'avant : la visite leur est proposée une fois sur l'accueil
      (S.uiPrefs.visiteProposee), puis Paramètres → Général la relance.
   Dernier patch de goTab (après Garmin).
   ══════════════════════════════════════════════════════════════════════════ */

/** Écrit le texte de l'élément lettre par lettre ; un clic sur la bulle
    (ou pilouFin) l'affiche d'un coup. Rien d'animé si le système réduit les
    mouvements. */
function pilouEcrit(el) {
  if (!el) return;
  pilouFin(el);
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const noeuds = [];
  const marche = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (marche.nextNode()) noeuds.push([marche.currentNode, marche.currentNode.nodeValue]);
  noeuds.forEach(([n]) => { n.nodeValue = ""; });
  let i = 0, k = 0;
  const finir = () => { clearInterval(el._pilouMinuteur); el._pilouMinuteur = null;
    noeuds.forEach(([n, t]) => { n.nodeValue = t; }); };
  el._pilouFinir = finir;
  el._pilouMinuteur = setInterval(() => {
    if (i >= noeuds.length) { finir(); return; }
    const [n, t] = noeuds[i];
    n.nodeValue = t.slice(0, ++k);
    if (k >= t.length) { i++; k = 0; }
  }, 16);
  const bulle = el.closest(".pp-bulle");
  if (bulle) bulle.addEventListener("click", () => pilouFin(el), { once: true });
}
function pilouFin(el) { if (el && el._pilouMinuteur && el._pilouFinir) el._pilouFinir(); }

/** Ce que dit Pilou quand on coche un module (Premiers pas, étape 2) */
const PILOU_REACTIONS = {
  "sec-pea":     "Le PEA&#8239;? Je suivrai tes lignes et leurs cours chaque jour.",
  "sec-cto":     "Un compte-titres&#8239;? Chacun aura sa section à lui.",
  "sec-crypto":  "Les cryptos&#8239;? Je les suis en euros, comme des actions.",
  "sec-simu":    "Les simulateurs&#8239;? On verra ensemble où mène ton épargne.",
  "sec-comptes": "Le budget&#8239;? On saura où passe chaque euro.",
  "sec-sport":   "Le sport&#8239;? Bon choix. Je garderai tes séances et tes objectifs.",
  "sec-patri":   "Le patrimoine&#8239;? Un relevé par mois, et tu vois ta valeur nette évoluer.",
  "sec-sante":   "La santé&#8239;? Je dessinerai la courbe de tes pesées.",
  "sec-garmin":  "Une montre&#8239;? Ses séances arriveront toutes seules dans Sports.",
  "sec-actus":   "Les newsletters&#8239;? Tu les liras ici, dans Pilote.",
  "sec-agenda":  "L'agenda&#8239;? Tout ce qui a une date, au même endroit.",
  "sec-taches":  "Le pense-bête&#8239;? Je te rappellerai sur l'accueil ce que tu ne dois pas oublier.",
  "sec-pret":    "Le prêt&#8239;? Je suivrai ce qui est remboursé et ce qui reste.",
};

/* Les arrêts de la visite, module par module (ordre de NAV_SECTIONS). tab :
   l'onglet, ou une fonction qui le donne (null = arrêt sauté) ; c : ce qu'on
   entoure (par défaut la première carte de l'écran) ; h : l'humeur de Pilou. */
const _visiteCto = n => () => { const c = (typeof ctoComptesTitres === "function") && ctoComptesTitres()[0];
  return c ? n + "@" + c.id : null; };
const _visiteCrypto = n => () => ((typeof cryptoCompte === "function") && cryptoCompte()) ? n : null;
const PILOU_VISITE = {
  "sec-pea": [
    { tab: "dash", h: "content", t: "Son PEA en un coup d'œil",
      x: "Valeur, plus-value, frais, dividendes, et la courbe de son capital comparée aux indices." },
    { tab: "pos", t: "Ligne par ligne",
      x: "Ce qu'il possède, au cours du jour, avec la plus-value de chaque ligne. Pour le tien, pas besoin de tout taper&nbsp;: importe le relevé de ta banque." },
    { tab: "div", h: "joyeux", t: "Ses dividendes",
      x: "Ce que ses titres lui ont rapporté, et ce qui doit encore tomber." },
    { tab: "dep", h: "pensif", t: "Ses versements",
      x: "Chaque versement sur le PEA, jusqu'au plafond de 150&nbsp;000&nbsp;€." },
  ],
  "sec-cto": [
    { tab: _visiteCto("cto-dash"), t: "Son compte-titres",
      x: "Les mêmes écrans que le PEA, pour chaque compte-titres, avec les frais de son courtier." },
    { tab: _visiteCto("cto-tx"), h: "pensif", t: "Ses achats et ses ventes",
      x: "Tout l'historique du compte. Il s'importe depuis le relevé du courtier, Trade Republic par exemple." },
  ],
  "sec-crypto": [
    { tab: _visiteCrypto("crypto-dash"), t: "Ses cryptos",
      x: "Bitcoin, Ethereum… suivis comme un compte-titres, avec les cours en euros." },
    { tab: _visiteCrypto("crypto-pos"), h: "pensif", t: "Crypto par crypto",
      x: "Chaque crypto avec sa plus-value. L'historique s'importe depuis Trade Republic ou depuis ta plateforme." },
  ],
  "sec-simu": [
    { tab: "sim", h: "joyeux", t: "Où mène son épargne",
      x: "En partant de ses comptes d'aujourd'hui et d'un versement par mois&nbsp;: sa courbe, et la date de son objectif." },
    { tab: "sim-cmp", h: "pensif", t: "Comparer des actifs",
      x: "Un nom suffit pour trouver une action ou un ETF. Son propre PEA peut entrer dans la comparaison." },
  ],
  "sec-comptes": [
    { tab: "fin-month", c: "#card-fin-chart-pie", t: "Ses dépenses du mois",
      x: "Chaque dépense et chaque revenu dans sa catégorie, avec les prélèvements qui reviennent tous les mois." },
    { tab: "fin-year", c: "#card-fin-year-chart", h: "pensif", t: "Son année",
      x: "Le récap des douze mois&nbsp;: revenus, dépenses, et ce qui reste chaque mois." },
    { tab: "fin-analyse", c: "#card-fin-an-flux", h: "joyeux", t: "Où va son argent",
      x: "Plus un trait est large, plus la somme est grosse. Un clic sur une catégorie montre son détail." },
  ],
  "sec-pret": [
    { tab: "pr-overview", t: "Son prêt",
      x: "Ce qu'il a remboursé, ce qui reste, et l'argent qu'il a placé en attendant." },
    { tab: "pr-params", h: "pensif", t: "Les réglages du prêt",
      x: "Montant, dates, mensualité&nbsp;: tu les donnes une fois, Pilote calcule le reste." },
  ],
  "sec-sport": [
    { tab: "sp-agenda", h: "joyeux", t: "Ses séances",
      x: "Chaque séance dans l'agenda, avec ses sports à lui. Les heures se cumulent toutes seules." },
    { tab: "sp-goals", t: "Ses objectifs",
      x: "Des objectifs datés, et où il en est pour chacun." },
    { tab: "sp-injuries", h: "inquiet", t: "Ses blessures",
      x: "Quand il est blessé, il le note&nbsp;: les jours d'arrêt se voient dans l'agenda et expliquent les mois plus calmes." },
    { tab: "sp-stats", h: "pensif", t: "Ses statistiques",
      x: "Ses heures et ses distances, semaine après semaine." },
  ],
  "sec-patri": [
    { tab: "pa-vue", t: "Tout ce qu'il possède",
      x: "Sa valeur nette&nbsp;: comptes et placements, moins ses dettes, mois après mois." },
    { tab: "pa-comptes", h: "pensif", t: "Le relevé du mois",
      x: "Une fois par mois, il note le solde de chaque compte. Deux minutes, et la courbe se met à jour." },
  ],
  "sec-taches": [
    { tab: "tc-liste", h: "content", t: "Ses tâches",
      x: "Rangées par échéance : en retard, aujourd'hui, la semaine. Une case à cocher, et celles qui reviennent repartent seules." },
  ],
  "sec-sante": [
    { tab: "sa-suivi", t: "Son poids",
      x: "Ses pesées et leur courbe. Elles se saisissent à la main, ou se lisent sur une capture de l'app FitDays." },
    { tab: "sa-mesures", h: "pensif", t: "Toutes ses mesures",
      x: "Chaque pesée, avec le détail quand sa balance le donne." },
    { tab: "sa-goals", t: "Ses objectifs",
      x: "Un poids à atteindre pour une date, et le chemin qui reste." },
  ],
  "sec-garmin": [
    { tab: "ga-forme", t: "Sa forme du jour",
      x: "Sommeil, VFC, pas&nbsp;: ce que dit sa montre, chaque matin." },
    { tab: "ga-connexion", h: "pensif", t: "Brancher sa montre",
      x: "Garmin, Coros, ou n'importe quelle montre par ses fichiers .fit. Ses séances arrivent toutes seules dans Sports." },
  ],
  "sec-actus": [
    { tab: "ac-boite", t: "Ses newsletters",
      x: "Les newsletters de ta boîte Gmail s'affichent ici, dans Pilote. Brice n'a pas branché la sienne&nbsp;: c'est pour ça que c'est vide." },
    { tab: "ac-connexion", h: "pensif", t: "La connexion",
      x: "Il faut un compte Gmail et un code d'application&nbsp;: cet onglet explique tout, pas à pas." },
  ],
  "sec-agenda": [
    { tab: "ag-cal", t: "Son calendrier",
      x: "Tout ce que Pilote sait dater (séances, objectifs, mensualités) et ses notes, au même endroit." },
    { tab: "ag-connexion", h: "pensif", t: "Sur son iPhone",
      x: "Avec son agenda iCloud, ses notes et ce qu'il coche apparaissent aussi sur son iPhone." },
  ],
};

const _VISITE_CLE = "pilote.visite";
function _visiteLire() { try { return JSON.parse(sessionStorage.getItem(_VISITE_CLE) || "null"); } catch (e) { return null; } }
function _visiteEcrire(v) {
  try { if (v) sessionStorage.setItem(_VISITE_CLE, JSON.stringify(v)); else sessionStorage.removeItem(_VISITE_CLE); } catch (e) {}
}

/** Les arrêts pour ces modules : l'accueil, ceux de chaque module, la fin */
function _visiteArrets(mods) {
  const arrets = [{ tab: "home", c: "#home-cards", h: "salut", t: "Voici l'accueil de Brice",
    x: "Brice est un profil pour de faux, rempli pour la visite. Chaque tuile résume un de ses modules&nbsp;: un clic dessus t'y emmène." }];
  NAV_SECTIONS.forEach(s => {
    if (!mods.includes(s.id)) return;
    (PILOU_VISITE[s.id] || []).forEach(a => {
      const tab = typeof a.tab === "function" ? a.tab() : a.tab;
      if (tab) arrets.push(Object.assign({}, a, { tab }));
    });
  });
  arrets.push({ tab: "home", fin: true, h: "joyeux", t: "Voilà, tu as fait le tour&#8239;!",
    x: "Rien de tout ça n'est chez toi&nbsp;: c'est Brice. Reviens à ton profil quand tu veux, je t'y attends." });
  return arrets;
}

async function _estExemple() {
  try {
    const st = await _loadUsers();
    const u = st && st.users.find(x => x.slug === st.active);
    return !!(u && u.exemple);
  } catch (e) { return false; }
}

/** Lance la visite sur ces modules (ids de NAV_SECTIONS) : bascule sur
    l'utilisateur Exemple, qui recharge la page, puis pilouDemarrage reprend. */
async function pilouVisiter(mods) {
  mods = (mods || []).filter(id => PILOU_VISITE[id]);
  _visiteEcrire({ mods, i: 0 });
  if (await _estExemple()) { _visiteMontrer(); return; }
  explorerExemple();
}

function _visiteNettoyer() {
  document.querySelectorAll(".vis-cible").forEach(e => e.classList.remove("vis-cible"));
  document.querySelectorAll("#pilou-visite, .pl-voile").forEach(e => e.remove());
}

async function _visiteMontrer() {
  const v = _visiteLire();
  if (!v) { _visiteNettoyer(); return; }
  const arrets = _visiteArrets(v.mods || []);
  v.i = Math.max(0, Math.min(v.i || 0, arrets.length - 1));
  const a = arrets[v.i];
  _visiteNettoyer();
  goTab(a.tab);
  _setActiveSidebar(a.tab);
  await new Promise(r => setTimeout(r, 300));   // le temps que l'écran se dessine
  if (_visiteLire() === null) return;           // visite arrêtée entre-temps
  const pane = document.querySelector(".pane.active");
  // La carte nommée, sinon la première carte visible de l'écran
  const visible = e => e && e.offsetParent !== null;
  const cible = a.fin ? null : [a.c && document.querySelector(a.c), ...(pane ? pane.querySelectorAll(".card") : [])].find(visible);
  if (cible) {
    cible.classList.add("vis-cible");
    // Pas de scrollIntoView : il fait aussi défiler la page entière, et la
    // fenêtre (barre de titre comprise) glissait vers le bas (vu le 12/11/2026).
    // Seule la zone qui défile autour de la carte bouge.
    for (let p = cible.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) {
        const r = cible.getBoundingClientRect(), rp = p.getBoundingClientRect();
        if (r.top < rp.top || r.bottom > rp.bottom) p.scrollTop += r.top - rp.top - 24;
        break;
      }
    }
  }
  const n = v.i + 1, total = arrets.length;
  const box = document.createElement("div");
  box.id = "pilou-visite";
  box.className = "pl-flot" + (a.fin ? " pl-centre" : "");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Visite avec Pilou");
  box.innerHTML = `<span class="pilou" aria-hidden="true">${pilouSvg(a.h || "content", pilouTenueDe(a.tab))}</span>
    <div class="pp-bulle">
      <div class="pl-flot-kick">Visite avec Pilou · ${n} sur ${total}</div>
      <div class="pl-flot-t">${a.t}</div>${a.x}
      <div class="pl-flot-acts">
        ${a.fin
          ? `<span class="sp"></span>
             <button type="button" class="btn btn-ghost btn-sm" data-vis="rester">Rester sur l'exemple</button>
             <button type="button" class="btn btn-primary btn-sm" data-vis="retour"><i class="ph ph-arrow-u-up-left"></i> Revenir à mon profil</button>`
          : `<span class="sp"></span>
             ${v.i > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-vis="prec" title="Écran précédent" aria-label="Écran précédent"><i class="ph ph-arrow-left"></i></button>` : ""}
             <button type="button" class="btn btn-ghost btn-sm" data-vis="passer">Passer</button>
             <button type="button" class="btn btn-primary btn-sm" data-vis="suite">Suivant <i class="ph ph-arrow-right"></i></button>`}
      </div>
    </div>`;
  if (a.fin) {   // fin de visite : au centre, sur un voile
    const voile = document.createElement("div");
    voile.className = "pl-voile";
    document.body.appendChild(voile);
  }
  document.body.appendChild(box);
  const aller = d => { _visiteEcrire({ mods: v.mods, i: v.i + d }); _visiteMontrer(); };
  box.querySelectorAll("[data-vis]").forEach(b => { b.onclick = () => {
    const quoi = b.dataset.vis;
    if (quoi === "suite") aller(1);
    else if (quoi === "prec") aller(-1);
    else if (quoi === "retour") { _visiteEcrire(null); _visiteNettoyer(); quitterExemple(); }
    else { _visiteEcrire(null); _visiteNettoyer(); goTab("home"); _setActiveSidebar("home"); }   // passer, rester
  }; });
  const suivant = box.querySelector('[data-vis="suite"], [data-vis="retour"]');
  if (suivant) suivant.focus();
}

/** Après le chargement des modules (boot) : reprendre la visite si on vient
    de basculer sur l'exemple, sinon la proposer une fois à qui ne l'a pas vue. */
async function pilouDemarrage() {
  const ex = await _estExemple();
  if (_visiteLire()) {
    if (ex) _visiteMontrer();
    else _visiteEcrire(null);   // bascule ratée : on n'y revient pas
    return;
  }
  if (ex || !_hydrationDone || !S.uiPrefs || S.uiPrefs.visiteProposee) return;
  if (document.getElementById("ov-welcome")) return;   // Premiers pas en cours
  // Premiers pas à venir : ils attendent quelques lectures avant de s'ouvrir,
  // et proposent eux-mêmes la visite (même condition que _showWelcomeIfFirstRun)
  const peaVide = !(S.positions || []).length && !(S.transactions || []).length && !(S.depots || []).length;
  if (peaVide && !S.uiPrefs.premiersPas) return;
  S.uiPrefs.visiteProposee = true;
  _enregistrerUiPrefs();
  const box = document.createElement("div");
  box.id = "pilou-astuce";
  box.className = "pl-flot";
  box.innerHTML = `<span class="pilou" aria-hidden="true">${pilouSvg("salut")}</span>
    <div class="pp-bulle"><button type="button" class="pl-flot-x" aria-label="Fermer"><i class="ph ph-x"></i></button>
      <div class="pl-flot-t">Nouveau&#8239;: je fais les visites&#8239;!</div>
      Je te montre Pilote rempli avec les données de Brice, un profil pour de faux, écran par écran.
      Tes données restent à part.
      <div class="pl-flot-acts"><span class="sp"></span>
        <button type="button" class="btn btn-ghost btn-sm" data-non>Plus tard</button>
        <button type="button" class="btn btn-primary btn-sm" data-oui><i class="ph ph-compass"></i> Visiter avec Pilou</button>
      </div></div>`;
  document.body.appendChild(box);
  box.querySelector("[data-oui]").onclick = () => { box.remove(); pilouVisiterMesModules(); };
  box.querySelectorAll("[data-non], .pl-flot-x").forEach(b => { b.onclick = () => box.remove(); });
}

/** La visite des modules affichés (Paramètres → Général, proposition unique) */
function pilouVisiterMesModules() {
  try { closeOv("ov-config"); } catch (e) {}
  pilouVisiter(NAV_SECTIONS.map(s => s.id).filter(id => _modulesVisibles().has(id)));
}

/** Astuce de premier passage dans un module (nouveaux utilisateurs) */
function pilouApresNavigation(n) {
  const old = document.getElementById("pilou-astuce");
  if (old) old.remove();
  if (_visiteLire() || document.body.classList.contains("mode-exemple")) return;
  const vues = S.uiPrefs && S.uiPrefs.astuces;
  if (!vues || typeof vues !== "object") return;   // utilisateur d'avant : rien
  const sec = _navSectionOf(n);
  const m = sec && NAV_MODULES[sec.id];
  if (!m || !m.pas || vues[sec.id]) return;
  vues[sec.id] = true;
  _enregistrerUiPrefs();
  const box = document.createElement("div");
  box.id = "pilou-astuce";
  box.className = "pl-flot";
  box.innerHTML = `<span class="pilou" aria-hidden="true">${pilouSvg("content", PILOU_TENUE_SECTION[sec.id])}</span>
    <div class="pp-bulle"><button type="button" class="pl-flot-x" aria-label="Fermer"><i class="ph ph-x"></i></button>
      <div class="pl-flot-t">Premier passage dans ${escHtml(sec.label)}&#8239;!</div>
      ${escHtml(m.pas)}${m.besoin ? `<small><i class="ph ph-info"></i> ${escHtml(m.besoin)}</small>` : ""}
      <div class="pl-flot-acts"><span class="sp"></span>
        <button type="button" class="btn btn-primary btn-sm" data-ok>Compris</button></div></div>`;
  document.body.appendChild(box);
  box.querySelectorAll("[data-ok], .pl-flot-x").forEach(b => { b.onclick = () => box.remove(); });
}

(function patchGoTabPilou() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    try { pilouApresNavigation(n); } catch (e) {}
    try { pilouBarre(n); } catch (e) {}
  };
})();

/* Pilou dans la barre du haut, avant le fil d'Ariane, dans la tenue de la
   section (17/11/2026, demande d'Arthur : qu'on le voie dans chaque section,
   « grand »). Pas sur l'accueil, qui l'a déjà à côté de « Bonjour ». */
function pilouBarre(n) {
  const brand = document.querySelector(".topbar-brand");
  if (!brand) return;
  let el = document.getElementById("pilou-barre");
  if (String(n).split("@")[0] === "home") { if (el) el.remove(); return; }
  const tenue = pilouTenueDe(n);
  if (el && el.dataset.tenue === tenue) return;   // même tenue : rien à redessiner
  if (!el) {
    el = document.createElement("span");
    el.id = "pilou-barre";
    el.className = "pilou pilou-barre";
    el.setAttribute("aria-hidden", "true");
    brand.insertBefore(el, brand.firstChild);
  }
  el.dataset.tenue = tenue;
  el.innerHTML = pilouSvg("content", tenue);
}
/** Redessine Pilou dans la barre quand sa tenue change sans changer d'onglet
    (mois de l'Agenda, blessure notée ou guérie). */
function pilouRafraichir() {
  try { if (document.getElementById("pilou-barre")) pilouBarre(document.body.dataset.activeTab || "home"); } catch (e) {}
}
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const b = document.querySelector('#pilou-visite [data-vis="passer"], #pilou-astuce .pl-flot-x');
  if (b && !document.querySelector(".ov.open")) b.click();
});

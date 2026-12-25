/* Premiers pas : modules à cocher (NAV_MODULES) et par où commencer. */
"use strict";

/* ─── Premiers pas : l'assistant du premier lancement (4.3.37) ───
   Trois étapes : ce qu'est Pilote, les modules à cocher, par où commencer.
   Une seule fois par utilisateur (S.uiPrefs.premiersPas), et seulement si son
   PEA est vide : un utilisateur déjà installé ne le voit pas. Jusqu'à la
   4.3.36, l'écran de bienvenue revenait à CHAQUE lancement tant que le PEA
   restait vide, même pour qui ne s'en sert pas.
   Un module non coché est masqué (S.uiPrefs.hiddenSidebar, tous ses onglets),
   pas supprimé : Paramètres → Modules le remet. */

/* Ce que l'assistant et Paramètres → Modules disent de chaque section :
   description, premier geste, onglet où le faire, tuiles de l'accueil */
const NAV_MODULES = {
  "sec-pea": {
    desc: "Positions, dividendes, performance comparée aux indices, prochain achat.",
    pas:  "Saisis tes dépôts, puis tes positions : les cours suivent tout seuls.",
    tab: "dep", tuiles: ["pea"] },
  "sec-cto": {
    desc: "Tes comptes-titres, chacun avec son courtier : positions, courbe, dividendes, import des relevés.",
    pas:  "Crée ton CTO et choisis ton courtier, puis importe ton historique ou saisis tes positions.",
    // Ses tuiles d'accueil (une par CTO) n'existent qu'une fois un CTO créé
    tab: "cto-dash", tuiles: [] },
  "sec-crypto": {
    desc: "Tes cryptos suivies comme un compte-titres : positions, cours en euros, courbe, import de Trade Republic.",
    pas:  "Crée ton portefeuille crypto, puis importe ton historique ou ajoute tes cryptos.",
    // Ses tuiles (valeur, plus-value, courbe) n'existent qu'une fois le portefeuille créé
    tab: "crypto-dash", tuiles: [] },
  "sec-simu": {
    desc: "Où mène ton épargne, à partir de tes vrais comptes, et des actifs comparés entre eux.",
    pas:  "Choisis le compte de départ et ton versement du mois : la courbe et la date de ton objectif suivent.",
    tab: "sim", tuiles: ["sim-projet", "sim-objectif"] },
  "sec-comptes": {
    desc: "Budget mois par mois, catégories, prélèvements récurrents, récap de l'année, et où va ton argent.",
    pas:  "Ajoute les dépenses et les revenus du mois, chacun dans sa catégorie.",
    tab: "fin-month", tuiles: ["depense", "fin-releve", "fin-abos", "fin-analyse"] },
  "sec-pret": {
    desc: "Étudiant ou autre : remboursements, argent placé (PEA, assurance vie, livret A), frais.",
    pas:  "Renseigne le montant, les dates et la mensualité, et donne-lui un nom.",
    tab: "pr-params", tuiles: ["pret"] },
  "sec-sport": {
    desc: "Agenda des séances, tes propres sports, objectifs datés, heures cumulées.",
    pas:  "Note ta première séance dans l'agenda : les heures se cumulent seules.",
    tab: "sp-agenda", tuiles: ["sport", "sport-goal"] },
  "sec-patri": {
    desc: "Tous tes comptes relevés une fois par mois, valeur nette mois après mois.",
    pas:  "Crée tes comptes (livret, assurance vie…), puis fais le relevé du mois.",
    tab: "pa-comptes", tuiles: ["patrimoine", "patri-rappel"] },
  "sec-sante": {
    desc: "Pesées et mesures, saisies à la main ou lues sur des captures de l'app FitDays.",
    pas:  "Ajoute une pesée, à la main ou depuis des captures de FitDays.",
    tab: "sa-suivi", tuiles: ["poids"] },
  "sec-actus": {
    desc: "La boîte Gmail qui reçoit tes newsletters, lue dans Pilote.",
    pas:  "Connecte ta boîte Gmail : l'onglet Connexion explique comment.",
    // Ce qu'il faut avoir avant de commencer (Premiers pas, étape 3)
    besoin: "Il te faut un compte Gmail avec la validation en deux étapes activée.",
    tab: "ac-connexion", tuiles: [] },
  "sec-agenda": {
    desc: "Un calendrier de tout ce que Pilote sait dater, tes notes, et ton agenda iCloud sur l'iPhone.",
    pas:  "Ajoute une note dans le calendrier, ou connecte ton agenda iCloud.",
    besoin: "Pour l'iPhone : un compte Apple avec la double authentification. Sans iPhone, le calendrier marche quand même.",
    tab: "ag-cal", tuiles: ["ag-jour", "ag-notes", "ag-alertes"] },
  "sec-taches": {
    desc: "Ce que tu ne dois pas oublier : échéance, priorité, projet, tâches qui reviennent chaque mois.",
    pas:  "Ajoute ta première tâche, ici ou depuis la tuile Pense-bête de l'accueil : c'est la même liste.",
    tab: "tc-liste", tuiles: ["pense-bete", "tc-retard"] },
  "sec-garmin": {
    desc: "Tes montres Garmin et Coros, ou toute autre par ses fichiers .fit : séances ajoutées à Sports, sommeil, VFC, pas.",
    pas:  "Connecte ta montre Garmin ou Coros, ou importe un fichier .fit : chaque onglet explique comment.",
    besoin: "Il te faut une montre, et son compte Garmin Connect ou Coros (ou ses fichiers .fit).",
    tab: "ga-connexion", tuiles: ["ga-sommeil", "ga-forme", "ga-pas", "ga-intensite", "mo-derniere", "ga-records"] },
};

/* Prêt : plus proposé aux nouveaux utilisateurs (liste de la prochaine mise
   à jour, 07/11/2026), gardé chez ceux qui l'ont. S.uiPrefs.pretConnu : Prêt
   affiché au moins une fois depuis ce changement ; il reste alors dans
   Paramètres → Modules, même décoché. */
function _modulesProposes() {
  const vis = _modulesVisibles();
  if (vis.has("sec-pret") && S.uiPrefs && !S.uiPrefs.pretConnu) {
    S.uiPrefs.pretConnu = true;
    _enregistrerUiPrefs();
  }
  const garder = vis.has("sec-pret") || !!(S.uiPrefs && S.uiPrefs.pretConnu);
  return NAV_SECTIONS.filter(s => s.id !== "sec-pret" || garder);
}

/** Sections dont au moins un onglet est affiché dans la barre latérale. */
function _modulesVisibles() {
  const hid = (S.uiPrefs && S.uiPrefs.hiddenSidebar) || [];
  return new Set(NAV_SECTIONS
    .filter(s => s.children.some(c => !hid.includes(c.id)))
    .map(s => s.id));
}

/** Affiche ou masque TOUS les onglets d'une section (en mémoire seulement). */
function _afficherModule(secId, on) {
  const sec = NAV_SECTIONS.find(s => s.id === secId);
  if (!sec) return;
  S.uiPrefs = S.uiPrefs || {};
  const hid = new Set(S.uiPrefs.hiddenSidebar || []);
  sec.children.forEach(c => on ? hid.delete(c.id) : hid.add(c.id));
  S.uiPrefs.hiddenSidebar = [...hid];
}

/** Écrit S.uiPrefs. Comme _syncToPython : rien tant que la lecture du
    fichier n'a pas réussi, sinon on écraserait des réglages qu'on n'a pas lus. */
function _enregistrerUiPrefs() {
  if (!_hydrationDone) return;
  if (!(window.pywebview && pywebview.api && pywebview.api.save_ui_prefs)) return;
  try { return pywebview.api.save_ui_prefs(S.uiPrefs); } catch (e) {}
}

/** Redessine la barre latérale (après un changement de modules). */
function _reconstruireSidebar() {
  const old = document.getElementById("app-sidebar");
  if (old) old.remove();
  _injectSidebar();
  if (typeof acRenderBadge === "function") acRenderBadge();
  if (typeof peRenderBadges === "function") peRenderBadges();   // achats programmés à valider
  // La pastille de l'utilisateur vit dans la barre : elle partait avec elle
  if (typeof _renderUserPill === "function") _renderUserPill();
  const actif = document.querySelector(".pane.active");
  // L'onglet, pas le pane : un onglet CTO montre un pane du PEA (cto-pos → pane-pos)
  const id = document.body.dataset.activeTab || (actif ? actif.id.replace("pane-", "") : "home");
  const sec = _navSectionOf(id);
  // L'onglet ouvert vient d'être masqué avec son module : retour à l'accueil
  if (sec && !_modulesVisibles().has(sec.id)) { goTab("home"); _setActiveSidebar("home"); }
  else _setActiveSidebar(id);
}

/** Carte d'un module à cocher (assistant et Paramètres → Modules). */
function _modCarteHtml(sec, coche) {
  const m = NAV_MODULES[sec.id] || {};
  return `<label class="pp-mod">
      <input type="checkbox" value="${sec.id}"${coche ? " checked" : ""}>
      <span class="pp-mod-ico"><i class="ph ph-${NAV_ICONS[sec.id] || "circle"}"></i></span>
      <span class="pp-mod-txt"><b>${escHtml(sec.label)}</b><small>${escHtml(m.desc || "")}</small></span>
      <span class="pp-mod-ok"><i class="ph ph-check"></i></span>
    </label>`;
}

/* Renvoie true si l'assistant s'affiche (boot() attend alors pour la fiche
   des nouveautés : un nouvel utilisateur n'a rien de « nouveau » à lire). */
async function _showWelcomeIfFirstRun() {
  const isEmpty = (!S.positions || S.positions.length === 0)
               && (!S.transactions || S.transactions.length === 0)
               && (!S.depots || S.depots.length === 0);
  if (!isEmpty) return false;
  if (S.uiPrefs && S.uiPrefs.premiersPas) return false;
  if (document.getElementById("ov-welcome")) return true;

  // Identite : sur une installation multi-utilisateurs, on rappelle de quel
  // espace il s'agit — les donnees des autres utilisateurs ne sont jamais
  // reprises ici.
  let identitySection = "";
  let me = null;
  try {
    const st = (typeof _loadUsers === "function") ? await _loadUsers() : null;
    if (st) me = st.users.find(u => u.slug === st.active) || st.users[0];
    if (st && st.users.length > 1) {
      identitySection = `
        <div class="pp-who">${userAvatarHtml(me)}
          <span>Espace de <strong>${escHtml(me.label)}</strong>, vierge.
          Les données des autres utilisateurs restent chez eux.</span>
        </div>`;
    }
  } catch (e) {}

  // Scan d'anciennes donnees pour proposer une recuperation auto
  // (uniquement hors de cette installation : voir storage.scan_orphan_data)
  let candidates = [];
  try {
    const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/scan-orphan-data?t=` + Date.now(), {cache:"no-store"});
    if (r.ok) {
      const d = await r.json();
      if (d.ok) candidates = d.candidates || [];
    }
  } catch(e) {}

  // Où vont ses données : le chemin en clair, et de quoi ouvrir le dossier
  const dossier = await _cheminDonnees();

  // Version installée : un nouvel utilisateur n'a pas à lire la fiche des
  // nouveautés de la version qu'il découvre
  const hist = await _majCharger();
  if (document.getElementById("ov-welcome")) return true;

  // Section "recuperation auto" si on detecte une ancienne installation
  let recoverySection = "";
  if (candidates.length > 0) {
    const fmtDate = ts => new Date(ts * 1000).toLocaleDateString("fr-FR", {day:"2-digit", month:"long", year:"numeric"});
    recoverySection = `
      <div class="pp-recup">
        <div class="pp-recup-t"><i class="ph ph-clock-counter-clockwise"></i> Ancienne installation détectée</div>
        <p>Un fichier Pilote a été trouvé <strong>hors de cette installation</strong>
          (ancien dossier, exe déplacé…). L'importer dans cet espace ?</p>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${candidates.map((c, i) => `
            <button class="btn btn-ghost btn-sm" data-recover-idx="${i}"
              style="text-align:left;padding:8px 12px;display:flex;flex-direction:column;align-items:flex-start;gap:2px">
              <div style="font-weight:700;font-size:12px">
                ${c.prenom ? escHtml(c.prenom) + " — " : ""}${c.positions} position${c.positions>1?"s":""},
                ${c.transactions} tx, ${c.depots} dépôt${c.depots>1?"s":""}
              </div>
              <div style="font-size:10px;color:var(--txt2);font-family:var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%">
                ${escHtml(c.path)}
              </div>
              <div style="font-size:10px;color:var(--txt3)">Modifié le ${fmtDate(c.mtime)}</div>
            </button>
          `).join("")}
        </div>
      </div>`;
  }

  const nom = (typeof homeDisplayName === "function") ? homeDisplayName() : "";
  // Une installation neuve crée l'utilisateur « Moi » : Pilou demande le
  // prénom, qui devient son nom (accueil, pastille, choix de l'utilisateur)
  const aNommer = !!(me && ["Moi", "Mon PEA", "default"].includes(me.label));
  const surPc = EST_MAC ? "ce Mac" : "ce PC";
  // Pilou parle (12/11/2026, décidé avec Arthur) : sa première phrase
  const phraseLocal = `Tout ce que tu mets ici reste sur ${surPc}.`;
  const phrase1 = aNommer
    ? "Salut&#8239;! Moi c'est Pilou, je vais t'aider à prendre Pilote en main. Et toi, tu t'appelles comment&#8239;?"
    : (nom ? "Salut <em>" + escHtml(nom) + "</em>&#8239;! " : "Salut&#8239;! ")
      + "Moi c'est Pilou, je vais t'aider à prendre Pilote en main. " + phraseLocal;
  const prenomSection = aNommer ? `
          <input id="pp-prenom" type="text" maxlength="40" autocomplete="given-name"
            aria-label="Ton prénom" placeholder="Ton prénom">` : "";

  const ov = document.createElement("div");
  ov.id = "ov-welcome";
  ov.className = "ov open";
  ov.innerHTML = `
    <div class="modal pp" role="dialog" aria-modal="true" aria-labelledby="pp-t1">
      <div class="pp-prog" aria-hidden="true"><span class="on"></span><span></span><span></span></div>

      <section class="pp-step" data-pp="1">
        <div class="pp-kick">Premiers pas · 1 sur 3</div>
        <div class="pp-pl">
          <span class="pilou" aria-hidden="true" data-pp-pilou>${pilouSvg("salut")}</span>
          <div class="pp-bulle">
            <h2 class="pp-h" id="pp-t1" data-pp-dit>${phrase1}</h2>
            ${prenomSection}
          </div>
        </div>
        ${identitySection}
        <!-- Les quatre points d'avant (jusqu'au 12/11/2026), en pastilles ;
             le détail reste dans l'infobulle -->
        <div class="pp-chips">
          <span title="Pilote ne demande sur internet que les cours de tes titres (sans les quantités ni les montants) et les mises à jour (à GitHub)."><i class="ph ph-lock-simple"></i>Pas de compte, pas de serveur</span>
          <span title="Chaque module est indépendant : ceux que tu ne prends pas restent masqués."><i class="ph ph-squares-four"></i>Tu choisis tes modules</span>
          <span title="Plusieurs utilisateurs peuvent cohabiter, chacun avec ses données et, s'il le veut, son code PIN."><i class="ph ph-users"></i>Un espace par personne</span>
          <span title="Avant chacune, une fiche te dit ce qui change."><i class="ph ph-arrow-circle-up"></i>Mises à jour automatiques</span>
        </div>
        ${dossier ? `<div class="pp-dossier">Tes données, sauvegardées chaque jour&nbsp;:
          <span class="dossier-chemin"><span>${escHtml(dossier)}</span>
            <button type="button" onclick="openDataFolder()"><i class="ph ph-folder-open"></i> Ouvrir</button></span></div>` : ""}
        ${recoverySection}
        <div class="pp-acts">
          <span class="pp-sp"></span>
          <button class="btn btn-primary" data-pp-go="2">Continuer <i class="ph ph-arrow-right"></i></button>
        </div>
      </section>

      <section class="pp-step" data-pp="2" hidden>
        <div class="pp-kick">Premiers pas · 2 sur 3</div>
        <div class="pp-pl">
          <span class="pilou" aria-hidden="true" data-pp-pilou>${pilouSvg("pensif")}</span>
          <div class="pp-bulle">
            <h2 class="pp-h" id="pp-t2" data-pp-dit>Qu'est-ce que tu veux suivre&#8239;?</h2>
            <small>Coche les modules à afficher. Les autres seront juste masqués&nbsp;:
              Paramètres → Modules les remet quand tu veux.</small>
          </div>
        </div>
        <div class="pp-mods">${NAV_SECTIONS.filter(s => s.id !== "sec-pret").map(s => _modCarteHtml(s, false)).join("")}</div>
        <div class="pp-acts">
          <button class="btn btn-ghost" data-pp-go="1"><i class="ph ph-arrow-left"></i> Retour</button>
          <span class="pp-sp"></span>
          <span class="pp-compte" id="pp-compte">Aucun module choisi</span>
          <button class="btn btn-primary" data-pp-go="3" id="pp-suite" disabled>Continuer <i class="ph ph-arrow-right"></i></button>
        </div>
      </section>

      <section class="pp-step" data-pp="3" hidden>
        <div class="pp-kick">Premiers pas · 3 sur 3</div>
        <!-- Jusqu'au 12/11/2026 : un « premier geste » par module et un encart
             « Explorer avec des données d'exemple ». Pilou propose désormais de
             faire visiter l'exemple ; les premiers gestes sont devenus ses
             astuces de premier passage (pilouApresNavigation) -->
        <div class="pp-pl">
          <span class="pilou" aria-hidden="true" data-pp-pilou>${pilouSvg("joyeux")}</span>
          <div class="pp-bulle">
            <h2 class="pp-h" id="pp-t3" data-pp-dit>C'est tout bon&#8239;! Avant de remplir quoi que ce soit, tu veux que je te fasse visiter&#8239;?</h2>
            <small>On regarde ensemble Pilote rempli avec les données de Brice, un profil pour de faux.
              Je t'explique les écrans de tes modules, et tes données restent à part.</small>
            <div class="pp-bulle-acts">
              <button type="button" class="btn btn-primary" data-pp-visite>Visiter avec Pilou</button>
              <button type="button" class="btn btn-ghost" data-pp-fin>Non merci, je commence</button>
            </div>
          </div>
        </div>
        <p class="pp-note"><i class="ph ph-gear-six"></i> Thème, couleur d'accent et code PIN :
          Paramètres, en bas de la barre de gauche.</p>
        <div class="pp-acts">
          <button class="btn btn-ghost" data-pp-go="2"><i class="ph ph-arrow-left"></i> Retour</button>
        </div>
      </section>
    </div>`;
  document.body.appendChild(ov);

  const choix = () => [...ov.querySelectorAll(".pp-mods input:checked")].map(i => i.value);

  const aller = n => {
    ov.querySelectorAll(".pp-step").forEach(s => { s.hidden = s.dataset.pp !== String(n); });
    const dit = ov.querySelector(`.pp-step[data-pp="${n}"] [data-pp-dit]`);
    if (dit && !(n === 2 && choix().length)) pilouEcrit(dit);
    ov.querySelectorAll(".pp-prog span").forEach((b, i) => b.classList.toggle("on", i < n));
    ov.querySelector(".pp").scrollTop = 0;
    const st = ov.querySelector(`.pp-step[data-pp="${n}"]`);
    const cible = st && st.querySelector(n === 2 ? ".pp-mods input" : n === 1 && champPrenom ? "#pp-prenom" : ".btn-primary");
    if (cible) cible.focus();
  };
  ov.querySelectorAll("[data-pp-go]").forEach(b => { b.onclick = () => aller(+b.dataset.ppGo); });

  const champPrenom = ov.querySelector("#pp-prenom");
  if (champPrenom) {
    champPrenom.onkeydown = e => { if (e.key === "Enter") aller(2); };
    setTimeout(() => champPrenom.focus(), 60);
    // Pilou répond dès qu'on tape son prénom
    champPrenom.oninput = () => {
      const p = champPrenom.value.trim();
      pilouFin(ov.querySelector("#pp-t1"));
      ov.querySelector("#pp-t1").innerHTML = p
        ? "Enchanté, <em>" + escHtml(p) + "</em>&#8239;! " + phraseLocal
        : phrase1;
      ov.querySelector('[data-pp="1"] [data-pp-pilou]').innerHTML = pilouSvg(p ? "joyeux" : "salut");
    };
  }
  pilouEcrit(ov.querySelector("#pp-t1"));
  // Le prénom devient le nom de l'utilisateur, comme dans Paramètres → Utilisateurs
  const nommer = () => {
    const prenom = champPrenom ? champPrenom.value.trim() : "";
    const api = window.pywebview && pywebview.api;
    if (!prenom || !me || !(api && api.update_user)) return;
    return api.update_user(me.slug, prenom, null, null).then(async r => {
      if (!r || !r.ok) { showToastModern("Prénom non enregistré : Paramètres → Utilisateurs permet de le saisir.", "warn"); return; }
      await _loadUsers(true);
      _renderUserPill();
      renderHomeUsers();   // pastilles de l'accueil (redessine aussi la salutation)
    }).catch(() => {});
  };

  const majCompte = () => {
    const n = choix().length;
    ov.querySelector("#pp-suite").disabled = !n;
    ov.querySelector("#pp-compte").textContent =
      n ? n + (n > 1 ? " modules choisis" : " module choisi") : "Aucun module choisi";
  };
  // Pilou réagit au module qu'on vient de cocher, revient à la question sinon
  const t2 = ov.querySelector("#pp-t2"), pilou2 = ov.querySelector('[data-pp="2"] [data-pp-pilou]');
  ov.querySelectorAll(".pp-mods input").forEach(i => { i.onchange = () => {
    majCompte();
    pilouFin(t2);
    const reaction = i.checked && PILOU_REACTIONS[i.value];
    t2.innerHTML = reaction || (choix().length ? "Autre chose à suivre&#8239;?" : "Qu'est-ce que tu veux suivre&#8239;?");
    pilou2.innerHTML = pilouSvg(reaction ? "content" : "pensif");
  }; });

  // Modules non cochés masqués, tuiles de l'accueil prises dans les modules
  // choisis, puis on part sur l'onglet demandé (ou on reste à l'accueil)
  function terminer(tab) {
    const pris = choix();
    NAV_SECTIONS.forEach(s => _afficherModule(s.id, pris.includes(s.id)));
    const tuiles = new Set(pris.flatMap(id => (NAV_MODULES[id] || {}).tuiles || []));
    S.uiPrefs.dash = DASH_WIDGETS.map(w => ({ id: w.id, on: tuiles.has(w.id) }));
    S.uiPrefs.premiersPas = true;
    S.uiPrefs.modulesConnus = NAV_SECTIONS.map(s => s.id);   // tous proposés ici
    S.uiPrefs.montresProposees = true;                       // Montres compris
    // Pilou (12/11/2026) : astuces de premier passage pour ce nouvel
    // utilisateur seulement ; la visite vient de lui être proposée
    S.uiPrefs.astuces = {};
    S.uiPrefs.visiteProposee = true;
    if (hist && hist.version) S.uiPrefs.nouveautesVues = hist.version;
    _enregistrerUiPrefs();
    const nomme = nommer();
    ov.remove();
    _reconstruireSidebar();
    if (typeof dashRender === "function") dashRender();
    if (tab) { goTab(tab); _setActiveSidebar(tab); }
    return nomme;   // explorerExemple attend que users.json ait le prénom
  }
  ov.querySelector("[data-pp-fin]").onclick = () => terminer(null);
  // Les choix de l'assistant sont d'abord gardés pour SON utilisateur (il ne
  // le reverra pas en revenant), puis visite de l'utilisateur Exemple, sur
  // les seuls modules choisis
  ov.querySelector("[data-pp-visite]").onclick = async () => {
    const pris = choix();
    try { await terminer(null); } catch (e) {}
    pilouVisiter(pris);
  };

  // Plus de bouton « Importer un fichier » ici (27/10/2026, demande d'Arthur) :
  // un nouvel utilisateur le prenait pour l'import d'un relevé, alors qu'il
  // remplace le PEA par un fichier de Pilote. Il reste dans Paramètres.
  // Branche les boutons "récupérer ces données"
  ov.querySelectorAll("[data-recover-idx]").forEach(btn => {
    btn.onclick = async () => {
      const idx = parseInt(btn.dataset.recoverIdx);
      const cand = candidates[idx];
      if (!cand) return;
      btn.style.opacity = "0.5";
      btn.textContent = "Récupération en cours…";
      await _gelerEnregistrements();   // même raison que l'import
      try {
        const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/recover-data?from=` + encodeURIComponent(cand.path), {cache:"no-store"});
        const d = await r.json();
        if (d.ok) {
          showToastModern(`Récupéré : ${d.stats.positions} positions, ${d.stats.transactions} tx, ${d.stats.depots} dépôts`, "ok");
          setTimeout(() => location.reload(), 800);
        } else {
          _degelerEnregistrements();
          showToastModern("Erreur : " + (d.error || "inconnue"), "err");
          btn.style.opacity = "1";
        }
      } catch(e) {
        _degelerEnregistrements();
        showToastModern("" + e.message, "err");
        btn.style.opacity = "1";
      }
    };
  });
  return true;
}

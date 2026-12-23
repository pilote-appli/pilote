/* Chargement des modules puis boot(). À garder en dernier. */
"use strict";

/* Chargement de chaque module : [nom du journal, section de NAV_SECTIONS,
   chargement]. boot() ne charge que les sections affichées ; une section
   cochée plus tard dans Paramètres → Modules se charge à ce moment-là. Santé
   et Patrimoine en « discret » : données seules, le panneau se dessine à la
   première visite (patch de goTab). */
const MODULES_A_CHARGER = [
  ["fin",        "sec-comptes", () => finBootstrap()],
  ["sports",     "sec-sport",   () => spBootstrap()],
  ["pret",       "sec-pret",    () => prBootstrap()],
  ["sante",      "sec-sante",   () => saBootstrap(true)],
  ["patrimoine", "sec-patri",   () => paBootstrap(true)],
  ["actus",      "sec-actus",   () => acBootstrap()],
  ["cto",        "sec-cto",     () => ctoBootstrap()],
  ["crypto",     "sec-crypto",  () => ctoBootstrap()],   // même fichier (cto.json), lu une fois
  ["agenda",     "sec-agenda",  () => agBootstrap()],
  ["montres",    "sec-garmin",  () => Promise.all([gaBootstrap(), coBootstrap()])],
  ["taches",     "sec-taches",  () => tcBootstrap()],
];

/** Un module qu'on vient de cocher (il était masqué au lancement, donc pas
    chargé). Sans effet s'il l'est déjà : chaque bootstrap le vérifie. Le PEA
    n'y est pas : il est toujours lu (pea_data.json porte aussi les réglages),
    et sa tuile demande elle-même l'historique sauté au lancement. */
function _chargerModule(secId) {
  if (!(window.pywebview && pywebview.api)) return;
  const m = MODULES_A_CHARGER.find(([, sec]) => sec === secId);
  if (!m) return;
  Promise.resolve(m[2]()).then(() => {
    _jn(m[0] + " charge (module coche)");
    // Comme au lancement : une ligne par CTO dans le Patrimoine (il faut les
    // deux modules lus), et les cours des CTO pour leurs tuiles
    if ((secId === "sec-cto" || secId === "sec-crypto" || secId === "sec-patri") && _ctoBootstrapped && ctoComptes().length) {
      ctoLignesPatrimoine().catch(e => console.warn("[cto] patrimoine:", e));
      if (secId !== "sec-patri") applyCoursData();
    }
    if (typeof homeRender === "function") homeRender();
  }, e => console.warn("[" + m[0] + "] chargement KO:", e));
}

/* Pilote démarre derrière un petit écran de chargement (splash.py) : la
   fenêtre principale reste cachée jusqu'à ce signal, envoyé une seule fois
   quand l'accueil est prêt, ou plus tôt si l'écran du code PIN attend une
   saisie. Python l'ouvre de toute façon au bout de 20 s. */
function _appReady() {
  if (window._appShown) return;
  window._appShown = true;
  _jn("app prete, pont " + !!(window.pywebview && pywebview.api && pywebview.api.app_ready));
  try {
    if (window.pywebview && pywebview.api && pywebview.api.app_ready) pywebview.api.app_ready();
  } catch (e) {}
  // Mac : lancé depuis Téléchargements, Pilote ne pourra pas se mettre à jour
  if (EST_MAC && window.pywebview && pywebview.api && pywebview.api.mac_emplacement) {
    Promise.resolve(pywebview.api.mac_emplacement()).then(async r => {
      if (!r || !r.aDeplacer) return;
      // Ouvert depuis Téléchargements : Pilote se range lui-même dans Applications
      if (r.copie && pywebview.api.mac_ranger && await confirmer("Ranger Pilote dans Applications ?", { ok: "Ranger", annuler: "Plus tard",
          texte: "Pilote doit être dans le dossier Applications pour se mettre à jour. Il va redémarrer." })) {
        const m = await pywebview.api.mac_ranger();
        if (m && m.ok) { showToastModern("Rangement dans Applications…", "ok"); return; }
      }
      showToastModern("Glisse Pilote dans le dossier Applications, puis "
        + "relance-le : sinon les mises à jour ne pourront pas s'installer.", "warn");
    }).catch(() => {});
  }
}

(async function boot() {
  _jn("script principal : fin, boot()");
  try {
    // 1. Hydratation HTTP en parallele (rapide, pas besoin d'attendre pywebview)
    const httpOk = await _hydrateFromHttp();
    _jn("donnees HTTP " + httpOk);
    // 2. On attend pywebview pour les API ecriture (export, save, notifs)
    const hasPy  = await _waitForPywebview(10000);
    _jn("pont Python " + hasPy);
    if (hasPy) _surveillerEcritures();
    if (hasPy && !httpOk) {
      // Si l'HTTP avait echoue, on tente via le bridge pywebview
      await _hydrateFromPython();
    }
    // Applique le theme
    try {
      const t = (window.__appPrefs && window.__appPrefs.ui && window.__appPrefs.ui.theme) || "light";
      document.documentElement.setAttribute("data-theme", t === "dark" ? "dark" : "light");
    } catch(e) {}

    loadState();
    // Restaure la couleur d'accent sauvegardee
    try {
      const accentKey = (S.uiPrefs && S.uiPrefs.accent) || ACCENT_DEFAULT;
      if (typeof applyAccent === "function") applyAccent(accentKey);
      if (typeof applyZoom === "function") applyZoom(S.uiPrefs && S.uiPrefs.zoom);
      if (typeof applyPilou === "function") applyPilou(S.uiPrefs && S.uiPrefs.pilou);
    } catch(e) {}
    // Restaure le theme sauvegarde
    try {
      const themeKey = (S.uiPrefs && S.uiPrefs.theme) || (window.__appPrefs && window.__appPrefs.ui && window.__appPrefs.ui.theme) || "light";
      if (typeof applyTheme === "function") applyTheme(themeKey);
    } catch(e) {}
    // Verrou PIN si configure
    try { if (typeof _checkPinLock === "function") await _checkPinLock(); } catch(e) {}
    renderAll();
    try { _renderBandeauExemple(); } catch(e) {}
    try { smSectionAPart(); } catch(e) { console.warn("[simulateurs]", e); }
    try { _modulesProposes(); } catch(e) {}   // retient S.uiPrefs.pretConnu
    if (typeof installShellEnhancements === "function") installShellEnhancements();
    // Premier lancement : l'assistant des premiers pas ; sinon, juste après
    // une mise à jour, la fiche de ses nouveautés (une fois)
    try {
      Promise.resolve(_showWelcomeIfFirstRun())
        .then(accueil => { if (!accueil) return _majFicheApresMiseAJour(); })
        .catch(e => console.warn("[premiers pas / nouveautés]", e));
    } catch(e) {}
    const coursPrets = startCoursRefresh();
    // Modules masqués (Paramètres → Modules) : rien n'est chargé pour eux
    const visibles = _modulesVisibles();
    // Historique du PEA : la tuile de l'accueil en tire sa mini-courbe et ses
    // chiffres 1S, 1M, YTD. Demandé tout de suite, attendu avec les cours :
    // sinon il arrivait après l'ouverture de la fenêtre.
    const histPret = visibles.has("sec-pea") ? perfSeriesAsync() : null;
    // Verifie les mises a jour apres stabilisation de l'UI (15s = temps suffisant pour l'API GitHub)
    if (window.pywebview) setTimeout(_checkForUpdates, 5000);
    // Agenda iCloud : ce qui a changé pendant que Pilote était fermé ou hors ligne
    if (hasPy && pywebview.api.agenda_synchroniser)
      setTimeout(() => Promise.resolve(pywebview.api.agenda_synchroniser()).catch(() => {}), 8000);
    // Initialise le module Mes Comptes (en silence, sans bloquer le rendu PEA)
    // Tous les modules sont charges EN PARALLELE : l'accueil affiche les chiffres
    // de six modules, il ne doit pas attendre six allers-retours enchaines.
    // Sante et Patrimoine en font partie : sans eux leurs tuiles restaient vides
    // tant qu'on n'avait pas ouvert leur onglet au moins une fois.
    // Sauf les modules masqués : ni fichier lu, ni cours, ni relevé de la boîte
    // (4.4.10). Ils se chargent quand on les coche de nouveau (cfgModule).
    if (hasPy) {
      // Le Pense-bête est lu même masqué : sa tuile de l'accueil reste là (4.4.73)
      const lu = (nom, sec) => visibles.has(sec) || nom === "taches";
      const boots = MODULES_A_CHARGER.filter(([nom, sec]) => lu(nom, sec))
        .map(([nom, , charger]) => [nom, charger()]);
      boots.push(["usb", svRenderUsbState()]);
      const masques = MODULES_A_CHARGER.filter(([nom, sec]) => !lu(nom, sec)).map(([nom]) => nom);
      if (masques.length) _jn("modules masques, non charges : " + masques.join(", "));
      await Promise.all(boots.map(([nom, pr]) =>
        Promise.resolve(pr).then(() => _jn(nom + " ok"),
                                 e => { console.warn("[" + nom + "] bootstrap KO:", e);
                                        _jn(nom + " KO : " + ((e && e.message) || e)); })));
      _jn("modules charges");
      // Pilou : reprendre la visite après la bascule sur l'exemple, ou la
      // proposer une fois aux utilisateurs d'avant
      pilouDemarrage().catch(e => console.warn("[visite Pilou]", e));
      // Un module arrivé avec la mise à jour : l'afficher ? (il faut le
      // portefeuille crypto lu pour savoir si Crypto sert déjà)
      _demanderNouveauxModules().catch(e => console.warn("[nouveaux modules]", e));
      bilanDemarrer();
      try { anDemarrer(); } catch (e) { console.warn("[bilan annuel]", e); }
      // CTO : une ligne par compte dans le Patrimoine (il faut les deux lus),
      // et leurs cours tout de suite pour leurs tuiles d'accueil
      if (_ctoBootstrapped && ctoComptes().length) {
        ctoLignesPatrimoine().catch(e => console.warn("[cto] patrimoine:", e));
        applyCoursData();
      }
      if (typeof homeRender === "function") homeRender();
    }
    // Les cours du jour et l'historique ont 5 s pour arriver : sans réseau, on
    // ouvre avec les derniers connus plutôt que de laisser l'écran de
    // chargement tourner. Attendus seulement si une tuile allumée de l'accueil
    // les affiche (16/11/2026, demande d'Arthur) : sinon la fenêtre s'ouvre
    // tout de suite, et les cours arrivent derrière.
    if (dashConfig().some(c => c.on && (TUILES_A_COURS.has(c.id) || /^(cto(-perf)?|crypto(-pv|-courbe)?):/.test(c.id)))) {
      const donneesPretes = Promise.all([coursPrets, histPret].map(p => Promise.resolve(p).catch(() => null)));
      await Promise.race([donneesPretes, new Promise(r => setTimeout(r, 5000))]);
    } else {
      _jn("aucune tuile de l'accueil n'attend les cours : ouverture sans eux");
    }
  } catch(e) {
    const box=document.getElementById("errbox");
    if (box) { box.style.display="block"; box.textContent="Pilote n'a pas pu démarrer. Ferme-le et relance-le : tes données ne sont pas touchées. (Détail : "+e.message+")"; }
    _jn("boot KO : " + e.message);
    console.error(e);
  }
  _appReady();
})();

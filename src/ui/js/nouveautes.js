/* Fiche des nouveautés, nouveaux modules proposés, mise à jour (docs/mise-a-jour.md). */
"use strict";

/* ─── Fiche des nouveautés (4.3.37) ───
   src/nouveautes.json : une fiche par version (nouveau, amélioré, corrigé).
   Livrée avec l'app, lue par Api.nouveautes() pour l'historique de
   Paramètres → Mises à jour ; celle de la version proposée vient de GitHub
   (updater._notes_distantes) et s'affiche AVANT l'installation. Après une
   mise à jour, la fiche de la version installée s'ouvre une fois
   (S.uiPrefs.nouveautesVues, propre à chaque utilisateur). */

let _majHist = null;   // { version, versions } de l'app installée

async function _majCharger() {
  if (_majHist) return _majHist;
  const vide = { version: "", versions: [] };
  if (!(window.pywebview && pywebview.api && pywebview.api.nouveautes)) return vide;
  try {
    const r = await pywebview.api.nouveautes();
    if (r && r.ok) _majHist = r;
    return r || vide;
  } catch (e) { return vide; }
}

/** -1, 0 ou 1, comme une comparaison de versions « 4.3.37 ». */
function _majCmp(a, b) {
  const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function _majDate(iso) {
  const d = new Date(String(iso) + "T12:00:00");
  return isNaN(d) ? "" : d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

const MAJ_GROUPES = [
  ["nouveau",  "Nouveau",  "sparkle"],
  ["ameliore", "Amélioré", "trend-up"],
  ["corrige",  "Corrigé",  "wrench"],
];

/** Une ligne de la fiche, avec l'essentiel en gras : le texte entre **…**
    s'il y en a, sinon ce qui précède « : » en tête (« Garmin › Ma forme : »).
    Une version d'avant la 4.4.53 affiche les ** tels quels dans la fenêtre
    « Mise à jour disponible » : voir _lisez_moi de nouveautes.json. */
function _majLigne(p) {
  const h = escHtml(p);
  if (/\*\*(.+?)\*\*/.test(h)) return h.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  return h.replace(/^([^.:!?;]{2,45}?)([\s  ]):\s/, "<b>$1</b>$2: ");
}

/** Fiche d'une ou plusieurs versions. opts.sansNumero : sans la ligne
    « Version x · date » ; opts.sansTitre : sans le titre non plus. */
function _majFicheHtml(versions, opts) {
  opts = opts || {};
  return versions.map(v => `<div class="maj-fiche">
      ${opts.sansNumero || opts.sansTitre ? "" : `<div class="maj-fiche-h"><b>Version ${escHtml(v.version)}</b>
        ${v.date ? `<span>${_majDate(v.date)}</span>` : ""}</div>`}
      ${v.titre && !opts.sansTitre ? `<div class="maj-fiche-t">${escHtml(v.titre)}</div>` : ""}
      ${MAJ_GROUPES.filter(([k]) => (v[k] || []).length).map(([k, lbl, ico]) => `
        <div class="maj-grp maj-${k}">
          <div class="maj-grp-t"><i class="ph ph-${ico}"></i> ${lbl}</div>
          <ul>${v[k].map(p => `<li>${_majLigne(p)}</li>`).join("")}</ul>
        </div>`).join("")}
    </div>`).join("");
}

/** Au premier lancement d'une nouvelle version : sa fiche, une seule fois. */
async function _majFicheApresMiseAJour() {
  if (!_hydrationDone) return;   // rien ne pourrait être noté comme lu
  const h = await _majCharger();
  if (!h || !h.version) return;
  S.uiPrefs = S.uiPrefs || {};
  const vue = S.uiPrefs.nouveautesVues;
  if (vue && _majCmp(vue, h.version) >= 0) return;
  // Jamais rien lu : la fiche de cette version seulement, pas tout l'historique
  const aLire = h.versions.filter(v => _majCmp(v.version, h.version) <= 0
    && (vue ? _majCmp(v.version, vue) > 0 : v.version === h.version));
  S.uiPrefs.nouveautesVues = h.version;
  _enregistrerUiPrefs();
  if (!aLire.length || document.getElementById("ov-maj-vue")) return;

  // Une seule version à lire : son titre en tête de la fenêtre
  const une = aLire.length === 1 ? aLire[0].titre : "";
  const ov = document.createElement("div");
  ov.id = "ov-maj-vue";
  ov.className = "ov open";
  ov.innerHTML = `
    <div class="modal maj-modal" role="dialog" aria-modal="true" aria-labelledby="maj-vue-t">
      ${une
        ? `<div class="maj-kick"><i class="ph ph-sparkle"></i> Mise à jour installée · Pilote ${escHtml(h.version)}</div>
           <h2 id="maj-vue-t" class="maj-une">${escHtml(une)}</h2>`
        : `<div class="maj-kick"><i class="ph ph-sparkle"></i> Mise à jour installée</div>
           <h2 id="maj-vue-t">Quoi de neuf dans Pilote ${escHtml(h.version)}</h2>`}
      <div class="maj-scroll">${_majFicheHtml(aLire, { sansNumero: aLire.length === 1, sansTitre: !!une })}</div>
      <div class="mact">
        <button class="btn btn-ghost" data-maj-histo><i class="ph ph-clock-counter-clockwise"></i> Historique des mises à jour</button>
        <button class="btn btn-primary" data-maj-ok>C'est noté</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  ov.onclick = e => { if (e.target === ov) ov.remove(); };
  ov.querySelector("[data-maj-ok]").onclick = () => ov.remove();
  ov.querySelector("[data-maj-histo]").onclick = () => { ov.remove(); openSettings("maj"); };
  ov.querySelector("[data-maj-ok]").focus();
}

/* ─── Nouveaux modules (01/11/2026, demande d'Arthur) ───
   Un module ajouté par une mise à jour n'est dans aucune liste de masqués : il
   apparaissait d'office (Crypto en 4.4.43). On demande donc, une fois, s'il faut
   l'afficher, décoché par défaut. S.uiPrefs.modulesConnus : les sections déjà
   proposées à cet utilisateur (toutes après les Premiers pas). */
function _modulesConnusDepart() {
  // Avant ce réglage : tout est connu, sauf Crypto qui s'est affichée sans
  // être demandée. Déjà un portefeuille, ou module décoché : choix déjà fait.
  const vis = _modulesVisibles();
  const cryptoAChoisir = vis.has("sec-crypto") && !(typeof cryptoCompte === "function" && cryptoCompte());
  // Garmin (03/11/2026) est venu après ce réglage : toujours à proposer
  return NAV_SECTIONS.map(s => s.id).filter(id => !(id === "sec-crypto" && cryptoAChoisir) && id !== "sec-garmin");
}

async function _demanderNouveauxModules() {
  if (!_hydrationDone || document.getElementById("ov-welcome") || document.getElementById("ov-modules-neufs")) return;
  // Premiers pas à venir (ils s'affichent après quelques lectures) : ils
  // proposent déjà tous les modules. Même condition que _showWelcomeIfFirstRun.
  const peaVide = !(S.positions || []).length && !(S.transactions || []).length && !(S.depots || []).length;
  if (peaVide && !(S.uiPrefs && S.uiPrefs.premiersPas)) return;
  // Après la fiche des nouveautés, pas par-dessus
  const fiche = document.getElementById("ov-maj-vue");
  if (fiche) await new Promise(ok => {
    const obs = new MutationObserver(() => { if (!fiche.isConnected) { obs.disconnect(); ok(); } });
    obs.observe(document.body, { childList: true });
  });
  S.uiPrefs = S.uiPrefs || {};
  if (!Array.isArray(S.uiPrefs.modulesConnus)) {
    S.uiPrefs.modulesConnus = _modulesConnusDepart();
    _enregistrerUiPrefs();
  }
  // Garmin devenu Montres (Coros, fichiers .fit, 4.4.54) : reproposé une fois
  // à qui l'avait refusé, puisqu'il ne sert plus seulement aux montres Garmin
  if (!S.uiPrefs.montresProposees) {
    S.uiPrefs.montresProposees = true;
    if (!_modulesVisibles().has("sec-garmin"))
      S.uiPrefs.modulesConnus = S.uiPrefs.modulesConnus.filter(id => id !== "sec-garmin");
    _enregistrerUiPrefs();
  }
  const neufs = NAV_SECTIONS.filter(s => !S.uiPrefs.modulesConnus.includes(s.id));
  if (!neufs.length) return;

  const ov = document.createElement("div");
  ov.id = "ov-modules-neufs";
  ov.className = "ov open";
  const un = neufs.length === 1;
  ov.innerHTML = `
    <div class="modal maj-modal" role="dialog" aria-modal="true" aria-labelledby="mod-neufs-t">
      <div class="maj-kick"><i class="ph ph-sparkle"></i> Nouveau dans Pilote</div>
      <h2 id="mod-neufs-t">${un ? "Un nouveau module" : neufs.length + " nouveaux modules"}</h2>
      <p class="pp-lead">Coche ${un ? "le" : "ceux"} que tu veux afficher. Sinon, ${un ? "il reste masqué" : "ils restent masqués"} :
        Paramètres → Modules ${un ? "le" : "les"} remet quand tu veux.</p>
      <div class="pp-mods">${neufs.map(s => _modCarteHtml(s, false)).join("")}</div>
      <div class="mact"><button class="btn btn-primary" data-mod-ok>Valider</button></div>
    </div>`;
  document.body.appendChild(ov);
  ov.querySelector("[data-mod-ok]").onclick = () => {
    const pris = [...ov.querySelectorAll(".pp-mods input:checked")].map(i => i.value);
    neufs.forEach(s => _afficherModule(s.id, pris.includes(s.id)));
    // Les tuiles d'accueil des modules pris s'allument (Tâches, 12/11/2026)
    const tuiles = new Set(pris.flatMap(id => (NAV_MODULES[id] || {}).tuiles || []));
    if (tuiles.size) S.uiPrefs.dash = dashConfig().map(c => tuiles.has(c.id) ? { id: c.id, on: true } : c);
    S.uiPrefs.modulesConnus = [...new Set([...S.uiPrefs.modulesConnus, ...neufs.map(s => s.id)])];
    _enregistrerUiPrefs();
    ov.remove();
    _reconstruireSidebar();
    pris.forEach(_chargerModule);
    if (typeof dashRender === "function") dashRender();
  };
  ov.querySelector("[data-mod-ok]").focus();
}

/** Paramètres → Mises à jour : version installée, version proposée avec sa
    fiche, puis l'historique (la plus récente dépliée). */
async function majRenderSection() {
  const h = await _majCharger();
  const inst = document.getElementById("maj-installee");
  if (inst) inst.textContent = h.version ? "Pilote " + h.version : "—";

  const dispo = document.getElementById("maj-dispo");
  let r = null;
  try {
    if (window.pywebview && pywebview.api) r = await pywebview.api.check_update();
  } catch (e) {}
  if (dispo) {
    dispo.innerHTML = (r && r.hasUpdate) ? `
      <div class="maj-dispo">
        <div class="maj-dispo-h"><i class="ph ph-arrow-circle-up"></i>
          <b>Pilote ${escHtml(r.version)} est disponible</b>
          <button type="button" class="btn btn-primary btn-sm"
                  onclick="closeOv('ov-config');_checkForUpdates()">Installer…</button></div>
        ${(r.notes && r.notes.length)
          ? _majFicheHtml(r.notes, { sansNumero: r.notes.length === 1 })
          : `<p class="maj-vide">Sa fiche n'a pas pu être chargée.</p>`}
      </div>` : "";
  }

  const box = document.getElementById("maj-histo");
  if (!box) return;
  box.innerHTML = h.versions.length
    ? h.versions.map((v, i) => `
        <details class="maj-item"${i === 0 ? " open" : ""}>
          <summary><i class="ph ph-caret-right maj-chev"></i>
            <span class="maj-item-v">${escHtml(v.version)}</span>
            <span class="maj-item-t">${escHtml(v.titre)}</span>
            <span class="maj-item-d">${_majDate(v.date)}</span></summary>
          ${_majFicheHtml([v], { sansTitre: true })}
        </details>`).join("")
    : `<div class="m-empty">Aucune fiche n'est disponible pour cette version.</div>`;
}

async function _checkForUpdates() {
  try {
    if (!window.pywebview || !window.pywebview.api) return;
    if (document.getElementById("update-overlay")) return;
    const r = await window.pywebview.api.check_update();
    if (!r) return;
    // Si la vérif GitHub n'est pas encore terminée, on réessaie dans 6s
    if (!r.checked) { setTimeout(_checkForUpdates, 2000); return; }
    if (!r.hasUpdate) return;

    // La fiche de la version proposée (de toutes, si plusieurs ont été sautées)
    const notes = (r.notes && r.notes.length) ? r.notes : null;
    // Une seule version proposée : son titre en tête de la fenêtre
    const une = notes && notes.length === 1 ? notes[0].titre : "";
    const fiche = notes
      ? `<div class="upd-fiche" id="upd-fiche">
           <div class="upd-fiche-t">Ce qui change</div>
           <div class="maj-scroll">${_majFicheHtml(notes, { sansNumero: notes.length === 1, sansTitre: !!une })}</div>
         </div>`
      : `<p class="upd-nofiche" id="upd-fiche">La fiche de cette version n'a pas pu être chargée.
           Elle sera dans Paramètres → Mises à jour une fois la version installée.</p>`;

    const overlay = document.createElement("div");
    overlay.id = "update-overlay";
    overlay.innerHTML = `
      <div id="update-modal"${notes ? ' class="avec-fiche"' : ""}>
        <div class="upd-icon"><i class="ph ph-arrow-circle-up"></i></div>
        <div class="upd-title${une ? " upd-kick" : ""}">Mise à jour disponible</div>
        ${une ? `<div class="upd-une">${escHtml(une)}</div>` : ""}
        <div class="upd-sub">Version ${escHtml(r.version)} est prête à installer</div>
        ${fiche}
        <div class="upd-btns">
          <button class="btn btn-ghost btn-sm" id="upd-later">Plus tard</button>
          <button class="btn btn-primary" id="upd-install">Installer maintenant</button>
        </div>
        <div class="upd-progress" id="upd-progress">
          <div class="upd-bar-wrap"><div class="upd-bar-fill" id="upd-bar"></div></div>
          <div class="upd-step" id="upd-step">Démarrage…</div>
          <div class="upd-pct"  id="upd-pct">0%</div>
        </div>
        <div class="upd-warn" id="upd-warn"><i class="ph ph-info"></i> L'application va se fermer, s'installer puis se rouvrir toute seule${EST_LINUX ? " (Linux peut te demander ton mot de passe)" : ""}</div>
        <div class="upd-error" id="upd-error" style="display:none;margin-top:1rem">
          <div style="background:var(--r2);color:var(--r);padding:.7rem .9rem;border-radius:var(--rad);font-size:12px;text-align:left;margin-bottom:.8rem" id="upd-error-msg"></div>
          <button class="btn btn-primary btn-sm" id="upd-retry">Réessayer</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const STEPS = {
      idle:        "Préparation…",
      downloading: "Téléchargement en cours…",
      installing:  "Installation en cours…",
      launching:   "Mise à jour téléchargée : l'application se ferme et va se rouvrir toute seule",
      error:       "Erreur",
    };

    // Helpers ultra-robustes pour ne JAMAIS crasher silencieusement
    const $ = (id) => document.getElementById(id);
    const setStep = (txt) => { try { const e = $("upd-step"); if (e) e.textContent = txt; } catch(_){} };
    const setBar  = (pct) => {
      try { const b = $("upd-bar"); if (b) b.style.width = pct + "%"; } catch(_){}
      try { const p = $("upd-pct"); if (p) p.textContent = pct + "%"; } catch(_){}
    };
    const showError = (msg) => {
      try {
        const eDiv = $("upd-error"), eMsg = $("upd-error-msg");
        if (eDiv && eMsg) { eMsg.textContent = msg; eDiv.style.display = "block"; }
        $("upd-progress").style.display = "none";
      } catch(_){}
    };

    let _pollHandle = null;
    function _startPolling() {
      if (_pollHandle) clearInterval(_pollHandle);
      _pollHandle = setInterval(async () => {
        try {
          if (!window.pywebview || !window.pywebview.api) return;
          const p = await window.pywebview.api.get_install_progress();
          if (!p) return;
          setBar(p.pct || 0);
          if (p.error) {
            clearInterval(_pollHandle); _pollHandle = null;
            showError(p.error);
            return;
          }
          setStep(STEPS[p.step] || p.step || "…");
          if (p.step === "launching") {
            clearInterval(_pollHandle); _pollHandle = null;
          }
        } catch(e) {
          // L'app se ferme — c'est attendu pendant l'install
          clearInterval(_pollHandle); _pollHandle = null;
          setStep("Installation en cours : l'application va se rouvrir toute seule");
        }
      }, 400);
    }

    async function _doInstall() {
      try {
        // UI : cache les boutons, montre la progression
        const installBtn = $("upd-install"), laterBtn = $("upd-later");
        if (installBtn) installBtn.disabled = true;
        if (laterBtn)   laterBtn.disabled   = true;

        const progressDiv = $("upd-progress");
        if (progressDiv) progressDiv.style.display = "block";
        const warnDiv = $("upd-warn");
        if (warnDiv) warnDiv.style.display = "block";
        // La fiche est lue : place à la progression, sans faire défiler
        const ficheDiv = $("upd-fiche");
        if (ficheDiv) ficheDiv.style.display = "none";
        const errorDiv = $("upd-error");
        if (errorDiv) errorDiv.style.display = "none";

        const btnsDiv = document.querySelector("#update-modal .upd-btns");
        if (btnsDiv) btnsDiv.style.display = "none";

        // Démarre le polling AVANT d'appeler Python
        _startPolling();

        // Appel non-bloquant côté Python (lance un thread)
        const result = await window.pywebview.api.start_update();
        if (result && result.ok === false) {
          if (_pollHandle) { clearInterval(_pollHandle); _pollHandle = null; }
          showError(result.error || "Échec inconnu");
        }
      } catch(e) {
        if (_pollHandle) { clearInterval(_pollHandle); _pollHandle = null; }
        showError("Erreur JS : " + (e && e.message ? e.message : e));
      }
    }

    // Branchements robustes
    const laterEl = $("upd-later");
    if (laterEl) laterEl.onclick = () => { try { overlay.remove(); } catch(_){} };

    const installEl = $("upd-install");
    if (installEl) installEl.onclick = _doInstall;

    const retryEl = $("upd-retry");
    if (retryEl) retryEl.onclick = () => {
      // Reset UI puis relance
      try { $("upd-error").style.display = "none"; } catch(_){}
      try { $("upd-progress").style.display = "block"; } catch(_){}
      setBar(0); setStep("Démarrage…");
      _doInstall();
    };
  } catch(e) {
    console.error("[updater] _checkForUpdates fatal:", e);
  }
}

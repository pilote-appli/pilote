/* Sauvegarde sur clé USB et son chiffrement (docs/sauvegarde-usb.md), puis ouverture et enregistrement des Paramètres (openSettings, saveConfig). */
"use strict";

/* ══════════ Sauvegarde externe (clé USB) ══════════ */

let SV_STATE = null;

function svBytes(n) {
  if (!n && n !== 0) return "—";
  if (n < 1024) return n + " o";
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + " Ko";
  if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + " Mo";
  return (n / 1073741824).toFixed(2) + " Go";
}

function svWhen(iso) {
  if (!iso) return "jamais";
  const d = new Date(iso);
  if (isNaN(d)) return "jamais";
  return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" })
       + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

async function svRefresh() {
  if (!window.pywebview || !pywebview.api) return;
  let st;
  try { st = await pywebview.api.sauvegarde_status(); }
  catch (e) { return; }
  if (!st || !st.ok) return;
  SV_STATE = st;

  const cfg = st.config || {};
  const dest = st.destination || {};

  // Destination
  const box = document.getElementById("sv-dest");
  if (box) {
    if (dest.reason === "unset") {
      box.innerHTML = `<span class="sv-none">Aucune destination choisie. Branche une clé USB `
        + `et sélectionne-la ci-dessous, ou choisis un dossier (celui de Google Drive par exemple).</span>`;
    } else if (dest.ready) {
      box.innerHTML = `<span class="sv-ok">✓ Prête</span> — ${escHtml(dest.path)}`
        + (cfg.volumeLabel ? `<br><span class="sv-none">Clé « ${escHtml(cfg.volumeLabel)} »`
            + (EST_MAC ? " · retrouvée par son identifiant, même renommée par macOS"
                       : EST_LINUX ? " · retrouvée par son identifiant, où qu'elle soit montée"
                       : " · retrouvée même si Windows change sa lettre") + `</span>` : "");
    } else {
      box.innerHTML = `<span class="sv-warn">✕ ${escHtml(dest.message || "Indisponible")}</span>`
        + (cfg.destination ? `<br><span class="sv-none">${escHtml(cfg.destination)}</span>` : "");
    }
  }

  const openBtn = document.getElementById("sv-open");
  if (openBtn) openBtn.disabled = !dest.ready;
  const runBtn = document.getElementById("sv-run");
  if (runBtn) runBtn.disabled = !dest.ready;

  // Clés détectées
  const dl = document.getElementById("sv-drives");
  if (dl) {
    const drives = st.drives || [];
    // Google Drive pour ordinateur (un lecteur fixe, G:) et iCloud Drive : jamais parmi les clés
    const dossiers = (st.dossiers || []).map(d => `
        <button type="button" class="sv-drive" data-root="${escHtml(d.root)}" data-service="${escHtml(d.service)}"
                onclick="svUseDrive(this.dataset.root, this.dataset.service)">
          <span class="sv-drive-ico"><i class="ph ${d.service === "iCloud" ? "ph-cloud" : "ph-google-drive-logo"}"></i></span>
          <span>${d.letter ? `<b>${escHtml(d.letter)}</b> ` : ""}${d.service === "iCloud" ? "iCloud Drive"
            : "Google Drive · " + escHtml(d.label)}</span>
          <span class="sv-drive-sub">${d.total ? `${svBytes(d.free)} libres / ${svBytes(d.total)}` : "dossier synchronisé"}</span>
        </button>`).join("");
    if (!drives.length) {
      dl.innerHTML = dossiers + `<div class="m-note" style="font-size:10.5px">Aucune clé USB détectée.</div>`;
    } else {
      // Chemin en data-root (et non dans le code de onclick) : un nom de clé
      // avec une apostrophe (« Clé d'Arthur », courant sur Mac) cassait le clic
      dl.innerHTML = dossiers + drives.map(d => `
        <button type="button" class="sv-drive" data-root="${escHtml(d.root)}" onclick="svUseDrive(this.dataset.root)">
          <span class="sv-drive-ico"><i class="ph ph-usb"></i></span>
          <span><b>${escHtml(d.letter)}</b> ${escHtml(d.label)}</span>
          <span class="sv-drive-sub">${svBytes(d.free)} libres / ${svBytes(d.total)}</span>
        </button>`).join("");
    }
  }

  // Mes clés autorisées : celles de la liste, puis les clés branchées à ajouter
  const al = document.getElementById("sv-autorisees");
  if (al) {
    const liste = cfg.clesAutorisees || [];
    const aAjouter = (st.drives || []).filter(d => !d.autorisee);
    al.innerHTML = liste.map((a, i) => `
        <div class="sv-row">
          <span class="sv-row-name"><i class="ph ph-check-circle"></i> ${escHtml(a.label || a.serial)}</span>
          <span class="sv-row-size">${a.serial ? escHtml(a.serial) : "sans numéro"}</span>
          <button type="button" class="btn btn-ghost btn-sm" style="font-size:10px;padding:2px 7px"
                  onclick="svRetirerCle(${i})"><i class="ph ph-x"></i> Retirer</button>
        </div>`).join("")
      + aAjouter.map((d, i) => `
        <div class="sv-row">
          <span class="sv-row-name"><i class="ph ph-usb"></i> ${escHtml((d.letter + " " + d.label).trim())}</span>
          <span class="sv-row-size">branchée</span>
          <button type="button" class="btn btn-ghost btn-sm" style="font-size:10px;padding:2px 7px"
                  onclick="svAutoriserCle(${i})"><i class="ph ph-plus"></i> Autoriser</button>
        </div>`).join("")
      || `<div class="m-empty">Aucune clé dans la liste, aucune clé branchée.</div>`;
  }

  // Comportement
  const auto = document.getElementById("sv-auto");
  if (auto) auto.checked = !!cfg.auto;
  const moment = document.getElementById("sv-moment");
  if (moment) moment.value = cfg.moment || "demarrage";
  const freq = document.getElementById("sv-freq");
  if (freq) freq.value = cfg.frequence || "daily";
  const keep = document.getElementById("sv-keep");
  if (keep) keep.value = cfg.keep || 10;
  const alerte = document.getElementById("sv-alerte");
  if (alerte) {
    const n = typeof cfg.alerteJours === "number" ? cfg.alerteJours : 7;
    // Valeur hors de la liste (fichier édité à la main) : on l'ajoute telle quelle
    if (![...alerte.options].some(o => +o.value === n)) alerte.add(new Option(`après ${n} jours sans copie`, n));
    alerte.value = String(n);
  }
  const dossier = document.getElementById("sv-dossier");
  if (dossier && document.activeElement !== dossier) dossier.value = cfg.dossierCle || "Pilote";
  const avecBackups = document.getElementById("sv-backups");
  if (avecBackups) avecBackups.checked = cfg.avecBackups !== false;
  const ejecter = document.getElementById("sv-ejecter");
  if (ejecter) ejecter.checked = !!cfg.ejecter;

  svRenderChiffre(cfg);

  // Dernière sauvegarde
  const last = document.getElementById("sv-last");
  if (last) {
    if (cfg.lastStatus === "ok")      last.textContent = "Dernière : " + svWhen(cfg.lastBackupAt);
    else if (cfg.lastStatus === "absent") last.textContent = (cfg.volumeSerial || cfg.volumeLabel)
      ? "Clé absente au dernier essai" : "Dossier introuvable au dernier essai";
    else if (cfg.lastStatus === "error")  last.textContent = "Échec : " + (cfg.lastError || "");
    else last.textContent = "Jamais sauvegardé";
  }

  svLoadList();
}

/* Chiffrement des archives (sauvegarde.definir_mot_de_passe, chiffrement.py).
   Le mot de passe n'est jamais gardé : seule une clé qui en est tirée, confiée
   à Windows (DPAPI) ou au Trousseau du Mac. */
function svRenderChiffre(cfg) {
  const box = document.getElementById("sv-chiffre");
  const acts = document.getElementById("sv-chiffre-acts");
  if (!box || !acts) return;
  if (cfg.chiffrer) {
    box.innerHTML = `<span class="sv-ok"><i class="ph ph-lock-simple"></i> Archives chiffrées par ton mot de passe</span>`
      + `<br><span class="sv-none">Sur cet ordinateur, Pilote s'en souvient pour les sauvegardes automatiques. `
      + `Sur un autre, il te sera demandé pour restaurer. Mot de passe oublié = archives perdues.</span>`;
    acts.innerHTML = `<button type="button" class="btn btn-ghost btn-sm" style="font-size:11px" onclick="svDefinirMotDePasse(true)">
        <i class="ph ph-key"></i> Changer le mot de passe</button>
      <button type="button" class="btn btn-ghost btn-sm" style="font-size:11px" onclick="svRetirerChiffrement()">
        <i class="ph ph-lock-simple-open"></i> Ne plus chiffrer</button>`;
  } else {
    box.innerHTML = `<span class="sv-warn"><i class="ph ph-lock-simple-open"></i> Archives en clair</span>`
      + `<br><span class="sv-none">Qui a la clé USB, ou accès au dossier en ligne, peut lire tes données.</span>`;
    acts.innerHTML = `<button type="button" class="btn btn-primary btn-sm" style="font-size:11px" onclick="svDefinirMotDePasse(false)">
        <i class="ph ph-lock-simple"></i> Chiffrer avec un mot de passe</button>`;
  }
}

function svDemanderNouveauMdp(changer) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = `<div class="modal" style="max-width:440px" role="dialog" aria-modal="true">
      <h2>${changer ? "Changer le mot de passe" : "Chiffrer les sauvegardes"}</h2>
      <p style="color:var(--txt2);font-size:13px;margin:0 0 10px">Choisis un mot de passe d'au moins 8 caractères,
        que tu n'oublieras pas : une phrase de quelques mots convient bien.</p>
      <p style="color:var(--r);font-size:13px;margin:0 0 12px"><b>Mot de passe oublié = sauvegardes perdues.</b>
        Personne, pas même Pilote, ne peut les ouvrir sans lui. Note-le en lieu sûr.</p>
      ${changer ? `<p style="color:var(--txt2);font-size:12px;margin:0 0 10px">Les archives déjà faites gardent l'ancien mot de passe.</p>` : ""}
      <div class="fg"><label for="sv-mdp1">Mot de passe</label><input id="sv-mdp1" type="password" autocomplete="new-password"></div>
      <div class="fg"><label for="sv-mdp2">Une seconde fois</label><input id="sv-mdp2" type="password" autocomplete="new-password"></div>
      <label class="sv-check"><input type="checkbox" id="sv-mdp-ok"><span>J'ai noté mon mot de passe en lieu sûr</span></label>
      <p id="sv-mdp-err" style="color:var(--r);font-size:12px;min-height:1.2em;margin:8px 0 0"></p>
      <div class="mact"><button type="button" class="btn btn-ghost" data-r="0">Annuler</button>
        <button type="button" class="btn btn-primary" data-r="1">${changer ? "Changer" : "Chiffrer"}</button></div></div>`;
    document.body.appendChild(ov);
    const [m1, m2, ok, err] = ["#sv-mdp1", "#sv-mdp2", "#sv-mdp-ok", "#sv-mdp-err"].map(q => ov.querySelector(q));
    const fin = v => { ov.classList.remove("open"); setTimeout(() => ov.remove(), 0); resolve(v); };
    const valider = () => {
      if (m1.value.length < 8) { err.textContent = "Au moins 8 caractères."; m1.focus(); return; }
      if (m1.value !== m2.value) { err.textContent = "Les deux saisies ne sont pas identiques."; m2.focus(); return; }
      if (!ok.checked) { err.textContent = "Coche la case : sans ce mot de passe, les archives sont perdues."; return; }
      fin(m1.value);
    };
    ov.querySelector('[data-r="1"]').onclick = valider;
    ov.querySelector('[data-r="0"]').onclick = () => fin(null);
    ov.addEventListener("keydown", e => {
      if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type === "password") { e.preventDefault(); valider(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(null); }
    });
    ov.style.zIndex = 9700;
    ov.classList.add("open");
    setTimeout(() => m1.focus(), 40);
  });
}

async function svDefinirMotDePasse(changer) {
  if (!window.pywebview || !pywebview.api || !pywebview.api.sauvegarde_mot_de_passe) return;
  const mdp = await svDemanderNouveauMdp(changer);
  if (mdp === null) return;
  showToastModern("Préparation de la clé…", "ok");
  const st = await pywebview.api.sauvegarde_mot_de_passe(mdp);
  if (st && st.ok) {
    showToastModern(changer ? "Mot de passe changé" : "Les prochaines archives seront chiffrées", "ok");
    SV_STATE = st; svRefresh(); svRenderUsbState();
  } else showToastModern((st && st.error) || "Chiffrement impossible", "err");
}

async function svRetirerChiffrement() {
  if (!window.pywebview || !pywebview.api || !pywebview.api.sauvegarde_retirer_chiffrement) return;
  if (!(await confirmer("Ne plus chiffrer les sauvegardes ?", { ok: "Ne plus chiffrer", texte: "Les prochaines archives seront lisibles par qui a la clé "
             + "ou accès au dossier en ligne. Les archives déjà chiffrées gardent leur mot de passe." }))) return;
  const st = await pywebview.api.sauvegarde_retirer_chiffrement();
  if (st && st.ok) { showToastModern("Sauvegardes de nouveau en clair", "warn"); SV_STATE = st; svRefresh(); }
  else showToastModern((st && st.error) || "Échec", "err");
}

async function svLoadList() {
  const el = document.getElementById("sv-list");
  if (!el || !window.pywebview || !pywebview.api) return;
  let res;
  try { res = await pywebview.api.sauvegarde_list(); }
  catch (e) { return; }
  if (!res || !res.ok || !(res.backups || []).length) {
    el.innerHTML = `<div class="m-empty">Aucune archive dans la destination.</div>`;
    return;
  }
  el.innerHTML = res.backups.map(b => `
    <div class="sv-row">
      <span class="sv-row-name"><i class="ph ${b.chiffre ? "ph-lock-simple" : "ph-lock-simple-open"}"
        title="${b.chiffre ? (b.cleConnue ? "Chiffrée par ton mot de passe actuel" : "Chiffrée par un autre mot de passe")
                           : "En clair"}"></i> ${escHtml(svWhen(b.date))}${b.name.indexOf("televersement") >= 0 ? " · Téléverser" : ""}</span>
      <span class="sv-row-size">${svBytes(b.size)}</span>
      <button type="button" class="btn btn-ghost btn-sm" style="font-size:10px;padding:2px 7px"
              data-path="${escHtml(b.path)}" data-when="${escHtml(svWhen(b.date))}"
              onclick="svRestore(this.dataset.path, this.dataset.when)"><i class="ph ph-arrow-counter-clockwise"></i> Restaurer</button>
    </div>`).join("");
}

async function svSaveCfg(extra) {
  if (!window.pywebview || !pywebview.api) return;
  const patch = Object.assign({
    auto:        document.getElementById("sv-auto").checked,
    moment:      document.getElementById("sv-moment").value,
    frequence:   document.getElementById("sv-freq").value,
    keep:        parseInt(document.getElementById("sv-keep").value, 10) || 10,
    alerteJours: parseInt(document.getElementById("sv-alerte").value, 10) || 0,
    dossierCle:  document.getElementById("sv-dossier").value,
    avecBackups: document.getElementById("sv-backups").checked,
    ejecter:     document.getElementById("sv-ejecter").checked,
  }, extra || {});
  try {
    const st = await pywebview.api.sauvegarde_set_config(patch);
    if (st && st.ok) { SV_STATE = st; svRefresh(); svRenderUsbState(); }
  } catch (e) {}
}

/* Mes clés autorisées : ajout d'une clé branchée, retrait d'une clé de la liste */
function svAutoriserCle(i) {
  const cfg = (SV_STATE && SV_STATE.config) || {};
  const d = ((SV_STATE && SV_STATE.drives) || []).filter(x => !x.autorisee)[i];
  if (!d) return;
  svSaveCfg({ clesAutorisees: (cfg.clesAutorisees || []).concat([{ serial: d.serial || "", label: d.label || d.letter }]) });
}
function svRetirerCle(i) {
  const liste = (((SV_STATE && SV_STATE.config) || {}).clesAutorisees || []).slice();
  liste.splice(i, 1);
  svSaveCfg({ clesAutorisees: liste });
}

/* Réglage « Éjecter la clé une fois la copie finie » : le dire, réussi ou non */
function svToastEjection(ej) {
  if (!ej) return;
  if (ej.ok) showToastModern("Clé éjectée : tu peux la retirer", "ok");
  else showToastModern("Clé non éjectée : " + (ej.error || "elle est peut-être encore utilisée"), "warn");
}

async function svPickFolder() {
  if (!window.pywebview || !pywebview.api) return;
  try {
    const st = await pywebview.api.sauvegarde_pick_folder();
    if (st && st.cancelled) return;
    if (st && st.ok) { showToastModern("Destination enregistrée", "ok"); svRefresh(); }
    else showToastModern((st && st.error) || "Impossible d'utiliser ce dossier", "err");
  } catch (e) { showToastModern("Erreur : " + e, "err"); }
}

async function svUseDrive(root, dossier) {
  if (!window.pywebview || !pywebview.api) return;
  try {
    const st = await pywebview.api.sauvegarde_use_drive(root);
    if (st && st.ok) { showToastModern(dossier ? (dossier === "iCloud" ? "iCloud Drive" : "Google Drive") + " choisi comme destination"
                                                : "Clé choisie comme destination", "ok"); svRefresh(); }
    else showToastModern((st && st.error) || "Clé inutilisable", "err");
  } catch (e) { showToastModern("Erreur : " + e, "err"); }
}

async function svRunNow() {
  if (!window.pywebview || !pywebview.api) return;
  const btn = document.getElementById("sv-run");
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="ph ph-hourglass-medium"></i> Sauvegarde…'; }
  try {
    const res = await pywebview.api.sauvegarde_run();
    if (res && res.ok) {
      showToastModern(`Sauvegardé · ${res.files} fichiers · ${svBytes(res.size)}`, "ok");
      svToastEjection(res.ejection);
    } else {
      showToastModern((res && res.error) || "Sauvegarde impossible", "err");
    }
  } catch (e) { showToastModern("Erreur : " + e, "err"); }
  if (btn) btn.innerHTML = '<i class="ph ph-floppy-disk"></i> Sauvegarder maintenant';
  svRefresh();
}

async function svOpenFolder() {
  if (!window.pywebview || !pywebview.api) return;
  try { await pywebview.api.sauvegarde_open_folder(); } catch (e) {}
}

async function svRestore(path, when) {
  if (!window.pywebview || !pywebview.api) return;
  if (!(await confirmer("Restaurer la sauvegarde du " + when + " ?", { ok: "Restaurer", texte:
               "Les fichiers actuels seront écrasés par ceux de l'archive, "
             + "pour TOUS les utilisateurs.\n"
             + "Une archive de sécurité de l'état actuel sera créée avant.\n\n"
             + "L'application se rechargera ensuite." }))) return;
  // Une écriture en attente passerait sinon PAR-DESSUS les fichiers restaurés
  await _gelerEnregistrements();
  try {
    let res = await pywebview.api.sauvegarde_restore(path);
    // Archive chiffrée par un autre mot de passe (ou un autre ordinateur) :
    // on le demande, jusqu'à ce qu'il soit bon ou qu'on annule
    while (res && !res.ok && res.reason === "mot_de_passe") {
      const mdp = await demander("Mot de passe de l'archive", "",
        {type: "password", ok: "Restaurer", texte: res.error + "\n\nC'est celui choisi au moment de la sauvegarde."});
      if (mdp === null) { _degelerEnregistrements(); return; }
      res = await pywebview.api.sauvegarde_restore(path, mdp);
    }
    if (res && res.ok) {
      await confirmer("Restauration terminée : " + res.files + " fichiers", { ok: "Recharger", annuler: false, texte:
            (res.safety ? "État précédent conservé ici :\n" + res.safety + "\n\n" : "")
          + "L'application va se recharger." });
      location.reload();
    } else if (res && res.safety) {
      // Échec en cours de route : une partie des fichiers est déjà restaurée.
      // Dégeler laisserait l'état en mémoire réécrire par-dessus : on recharge.
      await confirmer("La restauration s'est arrêtée en route", { ok: "Recharger", annuler: false, texte:
            (res.error ? res.error + "\n\n" : "")
          + "L'état d'avant est conservé ici :\n" + res.safety + "\n\nL'application va se recharger." });
      location.reload();
    } else {
      _degelerEnregistrements();
      showToastModern((res && res.error) || "Restauration impossible", "err");
    }
  } catch (e) { _degelerEnregistrements(); showToastModern("Erreur : " + e, "err"); }
}

/** Point d'entrée : openSettings("sport") ouvre directement la bonne section. */
async function openSettings(section) {
  await openConfig();
  setGoSection(section || "general");
}

async function openConfig() {
  // Rouverte, la fenêtre ne garde pas une recherche d'avant
  const cherche = document.getElementById("set-cherche");
  if (cherche && cherche.value) { cherche.value = ""; setGoSection(_setAvantRecherche); }
  document.getElementById("cfg-prenom").value  = S.prenom  || "";
  document.getElementById("cfg-banque").value   = S.banque  || "";
  document.getElementById("cfg-ouverture").value = S.ouverture || "";
  // PIN : reset les cases + branche les handlers + lit l'etat serveur
  clearPinDigits();
  _wirePinDigits();
  const pinState  = document.getElementById("cfg-pin-state");
  const disableBtn = document.getElementById("btn-disable-pin");
  const pinWho    = document.getElementById("cfg-pin-who");
  if (pinWho) {
    const n = (typeof homeDisplayName === "function") ? homeDisplayName() : "";
    pinWho.textContent = n || "cet utilisateur";
  }
  if (pinState) {
    pinState.textContent = "…";
    const required = await _isPinRequired();
    pinState.textContent = required ? "✓ PIN actif" : "Aucun PIN";
    if (disableBtn) disableBtn.style.display = required ? "" : "none";
  }
  // Liste des utilisateurs
  if (typeof renderUsersList === "function") renderUsersList();
  // Liste annees rapport
  if (typeof renderReportYears === "function") renderReportYears();
  updateConfigRecap();
  _renderAccentPicker();
  _wireThemeButtons();
  document.getElementById("cfg-ouverture").addEventListener("input", updateConfigRecap);
  // Modules, onglets et blocs masqués, un réglage par module coché
  cfgRenderModules();
  _cfgRenderMasques();
  _setNavModules();
  // Affiche la version de l'app
  try {
    const vEl = document.getElementById("cfg-version");
    if (vEl && window.pywebview && window.pywebview.api) {
      const info = await window.pywebview.api.app_info();
      if (info) vEl.textContent = "Pilote v" + info.version
        + (info.user && info.user.label ? "  \u00b7  " + info.user.label : "");
    }
  } catch(e) {}
  document.getElementById("ov-config").classList.add("open");
  setGoSection("general");
}

/** Recolore aussi les raccourcis Windows (Bureau, Démarrer, barre des tâches). */
async function applyIconToShortcuts() {
  const st = document.getElementById("cfg-icon-state");
  const api = (window.pywebview && window.pywebview.api) || null;
  if (!api || !api.apply_icon_to_shortcuts) {
    if (st) st.textContent = "Indisponible";
    return;
  }
  const row = document.getElementById("cfg-accent-row");
  const color = (row && row.dataset.selected) || (S.uiPrefs && S.uiPrefs.accent) || ACCENT_DEFAULT;
  if (st) st.textContent = "Application\u2026";
  try {
    const r = await api.apply_icon_to_shortcuts(color);
    if (r && r.ok) {
      if (st) st.textContent = r.count + " raccourci" + (r.count > 1 ? "s" : "") + " recolor\u00e9" + (r.count > 1 ? "s" : "");
      showToastModern("Ic\u00f4ne appliqu\u00e9e aux raccourcis", "ok");
    } else {
      if (st) st.textContent = (r && r.error) || "\u00c9chec";
      showToastModern("Raccourcis non modifi\u00e9s : " + ((r && r.error) || "?"), "warn");
    }
  } catch (e) {
    if (st) st.textContent = "Erreur";
  }
}

function updateConfigRecap() {
  const val = document.getElementById("cfg-ouverture").value;
  const el = document.getElementById("cfg-fiscal-date");
  if (!val) { el.textContent = "—"; return; }
  const d = new Date(val + "T00:00:00");
  d.setFullYear(d.getFullYear() + 5);
  el.textContent = d.toLocaleDateString("fr-FR", {day:"2-digit", month:"long", year:"numeric"});
}
async function saveConfig() {
  pushUndo();
  S.prenom    = document.getElementById("cfg-prenom").value.trim() || "";
  S.banque    = document.getElementById("cfg-banque").value.trim() || "Ma banque";
  S.ouverture = document.getElementById("cfg-ouverture").value || null;
  S.uiPrefs   = S.uiPrefs || {};
  // Couleur d'accent : stockee en hex maintenant (#RRGGBB)
  const accentRow = document.getElementById("cfg-accent-row");
  if (accentRow && accentRow.dataset.selected) {
    S.uiPrefs.accent = accentRow.dataset.selected;
  }
  persist();
  // Sauve uiPrefs (accent...) via API dediee
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    try { await window.pywebview.api.save_ui_prefs(S.uiPrefs); } catch(e) {}
  }
  // L'icone de la fenetre et de la barre des taches suit la couleur d'accent
  if (S.uiPrefs.accent && window.pywebview && window.pywebview.api
      && window.pywebview.api.set_app_icon_color) {
    try { await window.pywebview.api.set_app_icon_color(S.uiPrefs.accent); } catch(e) {}
  }
  // PIN : on lit les 4 cases. Si tout vide = no-op. Si 4 chiffres = enregistre.
  const pinVal = getPinDigits();
  let pinSaved = false;
  if (/^\d{4}$/.test(pinVal)) {
    // Changer un PIN existant demande l'ancien (le serveur refuse sinon)
    const cur = await _askCurrentPin();
    if (cur !== null) {
      const ok = await _setPinServer(pinVal, null, cur);
      if (ok) pinSaved = true;
    }
  } else if (pinVal.length > 0 && pinVal.length < 4) {
    showToastModern("PIN incomplet (4 chiffres requis)", "warn");
  }
  // Note : pour SUPPRIMER un PIN, il faut cliquer le bouton "Désactiver le PIN"
  // (qui appelle disablePinNow). Saisir des cases vides = no-op pur.
  closeOv("ov-config");
  renderPeaInfo();
  if (pinSaved) showToastModern("PIN enregistré (demandé au prochain démarrage)", "ok");
}

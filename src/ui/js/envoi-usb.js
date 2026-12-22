/* Accueil : bouton d'envoi vers la clé USB (docs/sauvegarde-usb.md). */
"use strict";

/* ══════════ Téléversement vers clé USB (bouton de l'accueil) ══════════ */

async function svPushToUsb(root) {
  if (!window.pywebview || !pywebview.api) return;
  const btn = document.getElementById("home-usb-btn");
  const st  = document.getElementById("home-usb-state");
  // innerHTML et non textContent : le libellé porte une icône
  const label0 = btn ? btn.innerHTML : "";
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="ph ph-hourglass-medium"></i> Copie en cours…'; }
  let res;
  try { res = await pywebview.api.sauvegarde_push_usb(root || null); }
  catch (e) { res = { ok: false, error: String(e) }; }
  if (btn) { btn.disabled = false; btn.innerHTML = label0; }

  if (res && res.ok) {
    showToastModern(`Copié sur ${res.drive} · ${res.files} fichiers` + (res.chiffre ? " · chiffré" : ""), "ok");
    if (res.ancienMiroir) {
      showToastModern("Ta clé garde une ancienne copie en clair (dossier Donnees) : supprime-la à la main si tu veux.", "warn");
    }
    if (res.failedCount) {
      showToastModern(`${res.failedCount} fichier(s) non copié(s)`, "warn");
    }
    svToastEjection(res.ejection);
    svRenderUsbState();
    return;
  }

  // Plusieurs clés branchées : on demande laquelle
  if (res && res.reason === "choose" && (res.drives || []).length) {
    const choix = res.drives.map((d, i) => `${i + 1}. ${(d.letter + " " + d.label).trim()}`).join("\n");
    const rep = await demander("Plusieurs clés USB sont branchées", "1",
                               {texte: choix + "\n\nTape le numéro de la clé.", attrs: 'inputmode="numeric"'});
    if (rep === null) return;
    const idx = parseInt(rep, 10) - 1;
    if (idx >= 0 && idx < res.drives.length) svPushToUsb(res.drives[idx].root);
    return;
  }
  showToastModern((res && res.error) || "Téléversement impossible", "err");
  if (st) st.textContent = (res && res.error) || "";
}

/** Au-delà de ce nombre de jours, l'accueil signale la sauvegarde en orange.
    Réglage « Moment et alerte » (sauvegarde.json, alerteJours) : 7 par défaut,
    0 = jamais d'alerte. */
function svAlerteJours(s) {
  const n = s && typeof s.alerteJours === "number" ? s.alerteJours : 7;
  return n > 0 ? n : Infinity;
}

/** Dernière copie des données sur une clé : envoi (Téléverser) ou archive, la
    plus récente des deux. null si aucune. L'accueil et la tuile lisent celle-ci. */
function svDerniereCopie(s) {
  const ds = [s.lastPushAt, s.lastBackupAt]
    .map(x => x ? new Date(x) : null).filter(d => d && !isNaN(d));
  return ds.length ? new Date(Math.max(...ds)) : null;
}

async function svRenderUsbState() {
  const st = document.getElementById("home-usb-state");
  if (!st || !window.pywebview || !pywebview.api) return;
  let s;
  try { s = await pywebview.api.sauvegarde_usb_state(); }
  catch (e) { return; }
  if (!s || !s.ok) return;
  // La tuile "Sauvegarde" de l'accueil lit cet etat : sans cette ligne elle
  // n'avait aucune donnee et restait invisible quoi qu'on coche.
  window._dashUsb = s;
  if (typeof dashRender === "function") dashRender();
  const parts = [];
  if (s.count === 0)      parts.push(s.autres ? "Aucune de tes clés autorisées n'est branchée"
                                              : "Aucune clé USB branchée");
  else if (s.count === 1) parts.push(`Clé détectée : ${(s.drives[0].letter + " " + s.drives[0].label).trim()}`);
  else                    parts.push(`${s.count} clés branchées`);

  // Sauvegarde trop ancienne : en orange, avec quoi faire. En petit gris,
  // « dernier envoi 24 sept. » passait inaperçu une semaine durant.
  // Jamais faite : en gris, sans alerte (11/10/2026). Tout le monde n'a pas de
  // clé USB, et un nouvel utilisateur voyait un avertissement permanent dès le
  // premier lancement.
  const der = svDerniereCopie(s);
  const j = der ? -dashJours(todayISO(der)) : null;   // « Hier » = la veille au calendrier
  // Archives dans un dossier (Google Drive…) : elles comptent autant qu'une clé,
  // et le remède n'est plus de brancher une clé
  const ou = s.dossier ? "" : " sur clé";
  // Rien encore mis à l'abri, ni clé branchée ni dossier choisi : l'accueil
  // propose de choisir où sauvegarder. Jusqu'à la 4.4.41, un nouvel
  // utilisateur voyait « Téléverser vers clé USB » et « Aucune clé USB branchée ».
  const aMettre = j === null && !s.count && !s.dossier;
  const btn = document.getElementById("home-usb-btn");
  if (btn && !btn.disabled) {
    btn.innerHTML = aMettre ? '<i class="ph ph-shield-check"></i> Mettre en place une sauvegarde'
                            : '<i class="ph ph-usb"></i> Téléverser vers clé USB';
    btn.title = aMettre ? "Choisir une clé USB ou un dossier (Google Drive…) où copier tes données"
                        : "Copier toutes les données sur la clé USB";
    btn.onclick = aMettre ? () => openSettings("sauvegarde") : () => svPushToUsb();
  }
  if (aMettre) {
    st.classList.remove("vieux");
    st.textContent = "Tes données ne sont que sur ce PC pour l'instant";
    return;
  }
  if (j === null) parts.push(`aucune sauvegarde${ou} pour l'instant`);
  else if (j >= svAlerteJours(s)) {
    const quand = `Dernière sauvegarde${ou} il y a ${j} jours`;
    const quoi = s.dossier ? "vérifie le dossier dans Paramètres › Sauvegarde"
               : (s.count ? "clique sur Téléverser" : "branche ta clé USB");
    st.classList.add("vieux");
    st.innerHTML = `<i class="ph ph-warning"></i> ${escHtml(quand)} · ${escHtml(quoi)}`;
    return;
  }
  st.classList.remove("vieux");

  if (s.lastPushAt) {
    const d = new Date(s.lastPushAt);
    if (!isNaN(d)) parts.push("dernier envoi " + d.toLocaleDateString("fr-FR",
      { day: "2-digit", month: "short" }) + " à " + d.toLocaleTimeString("fr-FR",
      { hour: "2-digit", minute: "2-digit" }));
  }
  st.textContent = parts.join(" · ");
}

(function patchGoTabUsb() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n === "home") svRenderUsbState();
  };
})();

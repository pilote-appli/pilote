/* Attente de pywebview et première lecture des données (_hydrationDone). */
"use strict";

/* ─── Boot : attendre pywebview, hydrater depuis Python, puis demarrer ─── */
/* Prêt = les fonctions sont là, pas seulement l'objet. pywebview 6 (Mac) crée
   pywebview.api VIDE, puis le remplit dans un second temps : vu comme prêt trop
   tôt, les modules appelaient des fonctions absentes et _surveillerEcritures()
   se posait sur un objet vide. pywebview 4.4.1 (Windows) le livre déjà rempli. */
async function _waitForPywebview(timeoutMs) {
  const t0 = Date.now();
  while (!(window.pywebview && window.pywebview.api
           && typeof window.pywebview.api.app_ready === "function")) {
    if (Date.now() - t0 > timeoutMs) return false;
    await new Promise(r => setTimeout(r, 50));
  }
  return true;
}

/* — Bandeau de diagnostic visible : on saura instantanement ce qui se passe — */
function _diag(msg, kind) {
  let bar = document.getElementById("pea-diag");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "pea-diag";
    bar.style.cssText = "position:fixed;top:" + (EST_MAC || EST_LINUX ? 0 : 36) + "px;left:0;right:0;z-index:9999;"
      + "padding:8px 16px;font-family:JetBrains Mono,monospace;font-size:11px;"
      + "border-bottom:1px solid var(--brd2);background:#fff7e6;color:#92400e;";
    document.body.appendChild(bar);
  }
  if (kind === "ok")  bar.style.background = "#dcfce7", bar.style.color = "#166534";
  if (kind === "err") bar.style.background = "#fee2e2", bar.style.color = "#991b1b";
  bar.textContent = "[diag] " + msg + "  —  port " + (location.port || "?") + "  —  href " + location.href;
}
function _diagHide() {
  const bar = document.getElementById("pea-diag");
  if (bar) bar.remove();
}

/* Fallback HTTP : si le bridge pywebview tarde, on lit directement /data */
async function _hydrateFromHttp() {
  try {
    _diag("Hydratation HTTP en cours...");
    let r;
    try {
      // cache-busting agressif : ?t=NNN + headers no-store
      r = await fetch("/data?t=" + Date.now(), {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache, no-store", "Pragma": "no-cache" },
      });
    } catch(fetchErr) {
      _diag("FETCH KO : " + fetchErr.message + " — origin=" + location.origin, "err");
      return false;
    }
    if (!r.ok) { _diag("/data HTTP " + r.status + " (" + r.statusText + ")", "err"); return false; }
    // On lit le texte brut puis on parse pour pouvoir afficher la taille en cas d'echec
    const txt = await r.text();
    let j;
    try { j = JSON.parse(txt); }
    catch(parseErr) {
      _diag("JSON parse KO (" + txt.length + " bytes) : " + parseErr.message + " — debut=" + txt.slice(0, 80), "err");
      return false;
    }
    if (!j || !j.ok || !j.data) { _diag("/data structure invalide : " + JSON.stringify(Object.keys(j||{})), "err"); return false; }
    const d = j.data;
    const legacy = {
      positions:       d.positions       || [],
      transactions:    d.transactions    || [],
      depots:          d.depots          || [],
      depotsPrevus:    d.depotsPrevus    || [],
      divHist:         [],
      divReceived:     d.divReceived     || [],
      divFuture:       d.divFuture       || [],
      wishlist:        d.wishlist        || [],
      closedPositions: d.closedPositions || [],
      strategies:      d.strategies      || [],
      plansProg:       d.plansProg       || [],
      cashSolde:       d.cashSolde       || 0,
      lastUpdate:      null,
      banque:          (d.config && d.config.banque)    || "Ma banque",
      prenom:          (d.config && d.config.prenom)    || "",
      ouverture:       (d.config && d.config.ouverture) || null,
      _nid:            d._nid || {pos:1, tx:1, wish:1, dep:1, div:1, divf:1, rule:1},
      uiPrefs:         d.uiPrefs || {},
    };
    _peaLu = legacy;
    if (d._cache && d._cache.prices) {
      try { localStorage.setItem(LS_VAR, JSON.stringify(d._cache.prices)); } catch(e) {}
    }
    if (d._cache && d._cache.history) {
      try { localStorage.setItem(LS_HIST, JSON.stringify({history: d._cache.history, fetchedAt: ""})); } catch(e) {}
    }
    window.__appPrefs = { ui: d.ui || {}, notifs: d.notifs || {} };
    const dbg = j._debug || {};
    // Bandeau diagnostic UNIQUEMENT en cas d'erreur reelle de lecture
    // (ex: JSON corrompu). Un fichier vide / inexistant = comportement
    // normal au 1er lancement, le welcome screen s'en charge.
    if (dbg.load_error) {
      _diag("⚠ Erreur lecture des données : " + dbg.load_error
        + " | source=" + (dbg.load_source || "?"),
        "err");
    } else {
      _diagHide();
    }
    // Marqueur : ce qui compte est que la LECTURE ait reussi, pas qu'elle
    // ramene des donnees. Un utilisateur qui vient d'etre cree a un PEA vide
    // et doit pouvoir enregistrer sa premiere ligne ; seule une vraie erreur
    // de lecture (JSON corrompu) doit bloquer l'ecriture.
    if (!dbg.load_error) _hydrationDone = true;
    return true;
  } catch(e) {
    _diag("Hydratation HTTP exception : " + e.message, "err");
    return false;
  }
}

async function manualCheckUpdate() {
  const status = document.getElementById("cfg-update-status");
  if (!status) return;
  status.textContent = "Vérification en cours…";
  try {
    if (!window.pywebview || !window.pywebview.api) {
      status.textContent = "Vérification possible seulement dans l'application";
      return;
    }
    // Relance la vérif côté Python
    if (window.pywebview.api.recheck_update) {
      await window.pywebview.api.recheck_update();
    }
    // Poll jusqu'à ce que le thread ait fini (max 12s, 1s par itération)
    let r = null;
    for (let i = 0; i < 12; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      r = await window.pywebview.api.check_update();
      if (r && r.checked) break;
    }
    if (!r) { status.textContent = "Pas de réponse : réessaie dans un moment"; return; }
    if (!r.checked) { status.textContent = "Pas de réponse à temps : réessaie dans un moment"; return; }
    if (r.store) {
      status.textContent = "Les mises à jour arrivent par le Microsoft Store";
    } else if (r.erreur) {
      status.textContent = r.erreur;
    } else if (r.hasUpdate) {
      status.textContent = `✓ Mise à jour disponible : v${r.version}`;
      closeOv("ov-config");
      setTimeout(_checkForUpdates, 200);
    } else if (r.enAttente) {
      status.textContent = `La v${r.version} est sortie mais pas encore prête pour cet ordinateur : réessaie plus tard`;
    } else if (r.version) {
      status.textContent = `✓ À jour (dernière : v${r.version})`;
    } else {
      status.textContent = "✓ À jour";
    }
  } catch(e) {
    status.textContent = "Erreur : " + (e.message || e);
  }
}

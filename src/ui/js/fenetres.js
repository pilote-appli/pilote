/* goTab d'origine (chaque module le complète), fenêtres (.ov), clavier et accessibilité. */
"use strict";

/* ─── Tabs ─── */
function goTab(n) {
  // L'onglet Performance a été fusionné dans la vue d'ensemble (4.2.6) : une
  // tuile, un raccourci ou une préférence qui le vise encore y arrive.
  if (n === "perf") n = "dash";
  // Section CTO : les écrans du PEA, sur le CTO affiché (« Compte actif ») :
  // « cto-pos » ouvre pane-pos. Tout autre onglet remet le PEA dans S.
  let onglet = n;
  if (typeof ctoAvantOnglet === "function") [n, onglet] = ctoAvantOnglet(n);
  document.querySelectorAll(".pane").forEach(el=>el.classList.remove("active"));
  const pane = document.getElementById("pane-"+n);
  if (pane) pane.classList.add("active");
  if (n==="dash") renderPerf();
  if (n==="sector") renderSectors();
  if (n==="div") renderDividends();
  if (n==="sim" && typeof _initSimulateurs === "function") _initSimulateurs();
  if (n==="strat" && typeof pacRender === "function") pacRender();
  if (n==="strat" && typeof peRender === "function") peRender();
  if (n==="dash" && typeof dashRenderOverview === "function") dashRenderOverview();
  // Memorise pour le prochain lancement
  try { document.body.dataset.activeTab = onglet; } catch(e) {}
  // Actualiser n'a de sens que là où des cours s'affichent (l'Accueil n'a pas de section)
  const _secCours = typeof _navSectionOf === "function" ? _navSectionOf(onglet) : null;
  document.body.classList.toggle("sans-cours", !!_secCours &&
    !["sec-pea", "sec-cto", "sec-crypto", "sec-patri", "sec-pret"].includes(_secCours.id));
  // Ici et pas dans un patch de goTab : chaque patch appelle cette version
  // d'origine, le fil d'Ariane suit donc tous les chemins de navigation.
  if (typeof _updateCrumb === "function") _updateCrumb(onglet);
  // Même raison : Retour suit l'onglet ouvert, quel que soit le chemin
  if (typeof _majBoutonRetour === "function") _majBoutonRetour();
}

/* ─── Modals ─── */
/** Ouvre une modale en la placant au-dessus de celles deja ouvertes. */
/* ─── Fenêtres (.ov) : rôle, focus, Tab et Échap (audit du 20/10/2026) ───
   Une fenêtre qui s'ouvre (classe « open ») devient un dialogue : son premier
   champ reçoit le focus, Tab reste dedans, et le focus revient à l'élément
   d'origine à la fermeture (A11Y-01). Échap ferme celle du dessus (A11Y-15). */
const _pileOv = [];
function _focusables(el) {
  return [...el.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter(x => x.offsetParent !== null);
}
function _ovDuDessus() {
  for (let i = _pileOv.length - 1; i >= 0; i--) {
    const ov = _pileOv[i].ov;
    if (document.contains(ov) && ov.classList.contains("open")) return ov;
    _pileOv.splice(i, 1);
  }
  return null;
}
(function () {
  function ouverte(ov) {
    if (_pileOv.some(x => x.ov === ov)) return;
    _pileOv.push({ ov, retour: document.activeElement });
    const m = ov.querySelector(".modal") || ov;
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    const h = m.querySelector("h2, h3");
    if (h) { if (!h.id) h.id = "ovt-" + Math.random().toString(36).slice(2, 8); m.setAttribute("aria-labelledby", h.id); }
    setTimeout(() => {
      if (!ov.classList.contains("open") || m.contains(document.activeElement)) return;
      const f = _focusables(m);
      const champ = f.find(x => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName)) || f[0];
      if (champ) champ.focus({ preventScroll: true });
    }, 30);
  }
  function fermee(ov) {
    const i = _pileOv.findIndex(x => x.ov === ov);
    if (i < 0) return;
    const { retour } = _pileOv.splice(i, 1)[0];
    if (retour && document.contains(retour) && typeof retour.focus === "function") retour.focus({ preventScroll: true });
  }
  new MutationObserver(muts => muts.forEach(mu => {
    const ov = mu.target;
    if (!ov.classList || !ov.classList.contains("ov")) return;
    if (ov.classList.contains("open")) ouverte(ov); else fermee(ov);
  })).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ["class"] });
  document.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    const ov = _ovDuDessus();
    if (!ov) return;
    const f = _focusables(ov.querySelector(".modal") || ov);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
  }, true);
})();

/* ─── Accessibilité : une passe sur la page après chaque rendu (audit du
   20/10/2026). Libellés reliés à leurs champs (A11Y-02), boutons-icônes
   nommés par leur infobulle, éléments cliquables atteignables au clavier
   (A11Y-03, A11Y-11), titres de cartes (A11Y-05), graphiques décrits
   (A11Y-10), états des sections et des étoiles (A11Y-12), œil du menu
   masqué aux lecteurs d'écran (A11Y-14). ─── */
const _A11Y_CLIQUABLES = ".home-card[onclick], .sp-day[onclick], .dash-note[onclick], .dash-card-x, .pa-cpt[onclick]";
(function () {
  function passe() {
    document.querySelectorAll(".fg > label:not([for])").forEach(l => {
      const ch = l.parentElement.querySelector("input:not([type=checkbox]):not([type=radio]), select, textarea");
      if (!ch) return;
      if (ch.id) l.htmlFor = ch.id;
      else if (!ch.getAttribute("aria-label")) ch.setAttribute("aria-label", l.textContent.trim());
    });
    document.querySelectorAll("button:not([aria-label])").forEach(b => {
      if (!b.textContent.trim() && b.title) b.setAttribute("aria-label", b.title);
    });
    document.querySelectorAll(_A11Y_CLIQUABLES).forEach(el => {
      if (!el.hasAttribute("tabindex")) { el.tabIndex = 0; el.setAttribute("role", "button"); }
    });
    document.querySelectorAll(".card-t:not([role])").forEach(t => { t.setAttribute("role", "heading"); t.setAttribute("aria-level", "2"); });
    document.querySelectorAll("canvas:not([role])").forEach(c => {
      const carte = c.closest(".card, .home-card, .mc");
      const t = carte && carte.querySelector(".card-t, .mc-lbl, .home-card-lbl, h3");
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", "Graphique" + (t ? " : " + t.textContent.trim() : "") + ". Les chiffres sont écrits à côté.");
    });
    document.querySelectorAll(".sb-sec-btn[data-sec-btn]").forEach(b => {
      const sec = b.closest(".sb-sec");
      b.setAttribute("aria-expanded", sec && sec.classList.contains("open") ? "true" : "false");
    });
    document.querySelectorAll(".star-row:not([aria-label])").forEach(r => {
      r.setAttribute("role", "group");
      r.setAttribute("aria-label", r.querySelectorAll(".star.on").length + " étoiles sur 5");
    });
    document.querySelectorAll(".sb-eye-btn:not([aria-hidden])").forEach(e => e.setAttribute("aria-hidden", "true"));
    if (!document.querySelector("[role=main]")) { const w = document.querySelector(".wrap"); if (w) w.setAttribute("role", "main"); }
  }
  let t = null;
  const planifier = () => { if (t) return; t = setTimeout(() => { t = null; try { passe(); } catch (e) {} }, 250); };
  new MutationObserver(planifier).observe(document.documentElement, { childList: true, subtree: true });
  planifier();
  document.addEventListener("keydown", e => {
    const el = e.target;
    if (!el || !el.matches) return;
    // Entrée ou Espace sur un élément rendu cliquable : un clic
    if ((e.key === "Enter" || e.key === " ") && el.matches(_A11Y_CLIQUABLES)) { e.preventDefault(); el.click(); return; }
    // Alt + flèche haut/bas : déplacer une ligne des Positions sans glisser (A11Y-08)
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const tr = el.closest && el.closest("#pos-body tr[data-id]");
      if (!tr) return;
      const i = S.positions.findIndex(p => String(p.id) === tr.dataset.id);
      const j = i + (e.key === "ArrowUp" ? -1 : 1);
      if (i < 0 || j < 0 || j >= S.positions.length) return;
      e.preventDefault();
      pushUndo();
      [S.positions[i], S.positions[j]] = [S.positions[j], S.positions[i]];
      persist(); renderPositions();
      const nouvelle = document.querySelector(`#pos-body tr[data-id="${tr.dataset.id}"]`);
      if (nouvelle) nouvelle.focus();
    }
  });
})();

/* Petite fenêtre de saisie de Pilote, à la place de prompt() (boîte du
   système, hors de l'identité de l'app, UX-03). Promesse : le texte saisi, ou
   null si on annule. opts : type (« password », « color »…), attrs, texte, ok. */
function demander(titre, valeur = "", opts = {}) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = `<div class="modal" style="max-width:420px"><h2>${escHtml(titre)}</h2>
      ${opts.texte ? `<p style="white-space:pre-line;color:var(--txt2);font-size:13px;margin:0 0 10px">${escHtml(opts.texte)}</p>` : ""}
      <div class="fg"><input type="${opts.type || "text"}" aria-label="${escHtml(titre)}" ${opts.attrs || ""}></div>
      <div class="mact"><button type="button" class="btn btn-ghost" data-r="0">Annuler</button>
        <button type="button" class="btn btn-primary" data-r="1">${escHtml(opts.ok || "Valider")}</button></div></div>`;
    document.body.appendChild(ov);
    const inp = ov.querySelector("input");
    inp.value = valeur == null ? "" : String(valeur);
    let fini = false;
    const fin = ok => {
      if (fini) return; fini = true;
      ov.classList.remove("open");
      setTimeout(() => ov.remove(), 0);
      resolve(ok ? inp.value : null);
    };
    ov.querySelector('[data-r="1"]').onclick = () => fin(true);
    ov.querySelector('[data-r="0"]').onclick = () => fin(false);
    ov.addEventListener("click", e => { if (e.target === ov) fin(false); });
    ov.addEventListener("keydown", e => {
      if (e.key === "Enter" && e.target === inp) { e.preventDefault(); fin(true); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(false); }
    });
    ov.style.zIndex = 9700;
    ov.classList.add("open");
    setTimeout(() => { inp.focus(); if (inp.select) inp.select(); }, 40);
  });
}

/* Fenêtre de confirmation de Pilote, à la place de confirm() (boîte du
   système, titrée « 127.0.0.1:7438 indique »). Promesse : true si on
   confirme, false si on annule (Annuler, Échap, clic à côté).
   opts : texte (sous le titre), ok (libellé du bouton), annuler (libellé de
   l'autre bouton, « Annuler » par défaut ; false : pas d'autre bouton, pour
   une simple information). Plus aucun confirm() ni alert() dans l'app
   depuis le 15/11/2026. */
function confirmer(titre, opts = {}) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = `<div class="modal" style="max-width:420px"><h2>${escHtml(titre)}</h2>
      ${opts.texte ? `<p style="white-space:pre-line;color:var(--txt2);font-size:13px;margin:0">${escHtml(opts.texte)}</p>` : ""}
      <div class="mact">${opts.annuler === false ? "" : `<button type="button" class="btn btn-ghost" data-r="0">${escHtml(opts.annuler || "Annuler")}</button>`}
        <button type="button" class="btn btn-primary" data-r="1">${escHtml(opts.ok || "OK")}</button></div></div>`;
    document.body.appendChild(ov);
    const ok = ov.querySelector('[data-r="1"]');
    let fini = false;
    const fin = r => {
      if (fini) return; fini = true;
      ov.classList.remove("open");
      setTimeout(() => ov.remove(), 0);
      resolve(r);
    };
    ok.onclick = () => fin(true);
    const non = ov.querySelector('[data-r="0"]');
    if (non) non.onclick = () => fin(false);
    ov.addEventListener("click", e => { if (e.target === ov) fin(false); });
    ov.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(false); }
    });
    ov.style.zIndex = 9700;
    ov.classList.add("open");
    setTimeout(() => ok.focus(), 40);
  });
}

function openOvTop(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.zIndex = 9600;
  el.classList.add("open");
}

function closeOv(id) {
  document.getElementById(id).classList.remove("open");
  // Paramètres fermés sans Enregistrer : la couleur essayée s'en va (saveConfig
  // a déjà mis la nouvelle dans S.uiPrefs quand on enregistre)
  if (id==="ov-config") applyAccent((S.uiPrefs && S.uiPrefs.accent) || ACCENT_DEFAULT);
  if (id==="ov-pos") {
    /* Restaurer l'état du modal position pour la prochaine ouverture */
    ["f-prix","f-qty","f-frais","f-date","f-pret"].forEach(fid=>{
      const el=document.getElementById(fid); if(el){ el.closest(".fg").style.display=""; }
    });
    const tkEl=document.getElementById("f-ticker");
    if(tkEl){ tkEl.readOnly=false; tkEl.style.opacity=""; }
    const secEl=document.getElementById("f-sector");
    if(secEl){ secEl.value=""; }
    const btn=document.querySelector("#ov-pos .btn-primary");
    if(btn){ btn.textContent="Enregistrer"; btn.onclick=savePos; }
  }
  if (id==="ov-div") {
    const btn=document.querySelector("#ov-div .btn-primary");
    if (btn) { btn.textContent="Enregistrer"; btn.onclick=saveDiv; }
  }
  if (id==="ov-divf") {
    const btn=document.getElementById("divf-save-btn");
    if (btn) { btn.textContent="Enregistrer"; btn.onclick=saveDivFuture; }
  }
  if (id==="ov-tx") {
    const btn=document.querySelector("#ov-tx .btn-primary");
    if(btn){ btn.textContent="Enregistrer"; btn.onclick=saveTx; }
    document.querySelector("#ov-tx h2").textContent="Ajouter une transaction";
  }
  if (id==="ov-dep") {
    const btn=document.querySelector("#ov-dep .btn-primary");
    if(btn){ btn.textContent="Enregistrer"; btn.onclick=saveDepot; }
    document.querySelector("#ov-dep h2").textContent="Ajouter un versement";
  }
}

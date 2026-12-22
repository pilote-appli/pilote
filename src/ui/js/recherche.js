/* Recherche globale, Ctrl+K (docs/accueil.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   RECHERCHE GLOBALE (Ctrl+K, ⌘K sur Mac ; 12/11/2026) — docs/accueil.md
   Cherche dans ce qui est déjà en mémoire (rien n'est relu sur le disque) :
   les onglets, les positions du PEA, Mes comptes, les séances, les pesées,
   les comptes du Patrimoine, les tâches et les notes de l'Agenda. Un module
   masqué ou pas encore chargé ne donne rien. Sans accents ni majuscules.
   ══════════════════════════════════════════════════════════════════════════ */

let _rgResultats = [], _rgSel = 0;

function rgNorm(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

/** Va sur un onglet (avec la barre latérale), puis fait l'action */
function rgAller(tab, puis) {
  closeOv("ov-recherche");
  goTab(tab); _setActiveSidebar(tab);
  if (puis) setTimeout(() => { try { puis(); } catch (e) { console.warn("[recherche]", e); } }, 60);
}

function rgDateCourte(iso) {
  try { return spParseISO(String(iso).slice(0, 10)).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }); }
  catch (e) { return iso || ""; }
}

/** Toutes les lignes cherchables : {groupe, ico, titre, sous, txt (normalisé), go} */
function rgSources() {
  const out = [], vis = _modulesVisibles();
  const add = (groupe, ico, titre, sous, mots, go, date) =>
    out.push({ groupe, ico, titre: String(titre || ""), sous: sous || "", txt: rgNorm([titre, sous, mots].join(" ")), go, date });
  // Onglets
  _navBlocs().forEach(b => {
    if (!vis.has(b.sec.id)) return;
    b.enfants.forEach(c => add("Aller à", NAV_ICONS[b.sec.id] || "arrow-right", b.label + " › " + c.label, "", "", () => rgAller(c.id)));
  });
  // Bilan de la semaine : sans la tuile, il n'avait pas d'autre entrée
  add("Ouvrir", "calendar-check", "Bilan de la semaine", "la semaine passée en une page", "recap récap résumé hebdo dimanche",
      () => { closeOv("ov-recherche"); bilanOuvrir(); });
  add("Ouvrir", "gear-six", "Réglages du bilan de la semaine", "chaque dimanche, notification iPhone", "recap récap résumé hebdo dimanche paramètres",
      () => { closeOv("ov-recherche"); openSettings("bilan"); });
  // PEA
  const pea = typeof _etatPea === "function" ? _etatPea() : S;
  if (vis.has("sec-pea") && pea) (pea.positions || []).forEach(p =>
    add("PEA", "chart-line-up", p.name || p.ticker, p.ticker, p.isin, () => rgAller("pos")));
  // Mes comptes
  if (vis.has("sec-comptes") && typeof F !== "undefined" && F && F.transactions) F.transactions.forEach(t => {
    const cat = (typeof finCatById === "function" && finCatById(t.categoryId)) || {};
    add("Mes comptes", "wallet", t.label || cat.name || "Transaction",
        rgDateCourte(t.date) + " · " + eur(Math.abs(Number(t.amount) || 0)) + (cat.name ? " · " + cat.name : ""), t.note,
        () => { const d = spParseISO(String(t.date).slice(0, 10)); _finMonth = { year: d.getFullYear(), month: d.getMonth() };
                rgAller("fin-month", () => finEditTx(t.id)); }, t.date);
  });
  // Sports
  if (vis.has("sec-sport") && SP && SP.sessions) SP.sessions.forEach(s => {
    const sp = (typeof spSportById === "function" && spSportById(s.sport)) || {};
    add("Sports", "person-simple-run", sp.label || "Séance", rgDateCourte(s.date) + (s.duration ? " · " + spFmtDur(s.duration) : ""),
        [s.note, s.subtype, s.lieu].join(" "), () => rgAller("sp-agenda", () => spOpenSession(s.id)), s.date);
  });
  // Santé
  if (vis.has("sec-sante") && SA) saMesures().forEach(m => {
    if (m.poids == null || m.poids === "") return;
    add("Santé", "heartbeat", "Pesée du " + rgDateCourte(m.date), String(m.poids).replace(".", ",") + " kg", m.note,
        () => rgAller("sa-mesures", () => saOpenMesure(m.id)), m.date);
  });
  // Patrimoine
  if (vis.has("sec-patri") && PA && PA.comptes) PA.comptes.forEach(c => {
    if (c.archived) return;
    add("Patrimoine", "bank", c.label, "Compte du patrimoine", c.note, () => rgAller("pa-comptes", () => paOpenCompte(c.id)));
  });
  // Tâches
  if (vis.has("sec-taches") && TC) TC.taches.forEach(t =>
    add("Pense-bête", "note-pencil", t.titre, (t.fait ? "faite " + tcQuand(t.fait) : t.echeance ? "pour " + tcQuand(t.echeance) : "sans date") + (t.projet ? " · " + t.projet : ""),
        t.note, () => rgAller(t.fait ? "tc-faites" : "tc-liste", () => tcOuvrir(t.id))));
  // Notes de l'Agenda
  if (vis.has("sec-agenda") && AG && AG.notes) AG.notes.forEach(n =>
    add("Agenda", "calendar-blank", n.titre || "Note", n.date ? rgDateCourte(n.date) : "", n.texte, () => rgAller("ag-cal", () => agOuvrirNote(n.id, null))));
  return out;
}

function rgChercher() {
  const champ = document.getElementById("rg-champ");
  const mots = rgNorm(champ.value).split(/\s+/).filter(Boolean);
  const box = document.getElementById("rg-liste");
  if (!mots.length) {
    _rgResultats = [];
    box.innerHTML = `<div class="rg-vide">Une position, une dépense, une séance, une tâche, un onglet…</div>`;
    return;
  }
  // Tous les mots doivent y être ; au plus 8 par groupe, les titres qui commencent par le mot d'abord
  const parGroupe = new Map();
  rgSources().filter(r => mots.every(m => r.txt.includes(m)))
    .sort((a, b) => (rgNorm(b.titre).startsWith(mots[0]) - rgNorm(a.titre).startsWith(mots[0]))
                    || String(b.date || "").localeCompare(String(a.date || "")))
    .forEach(r => { const l = parGroupe.get(r.groupe) || []; if (l.length < 8) l.push(r); parGroupe.set(r.groupe, l); });
  _rgResultats = [].concat(...parGroupe.values());
  _rgSel = 0;
  if (!_rgResultats.length) { box.innerHTML = `<div class="rg-vide">Rien trouvé pour « ${escHtml(champ.value.trim())} ».</div>`; return; }
  let i = 0;
  box.innerHTML = [...parGroupe].map(([g, l]) => `<div class="rg-groupe">${escHtml(g)}</div>`
    + l.map(r => `<button type="button" class="rg-res" role="option" data-i="${i++}">
        <i class="ph ph-${r.ico}"></i><span class="rg-t">${escHtml(r.titre)}</span>
        ${r.sous ? `<span class="rg-s">${escHtml(r.sous)}</span>` : ""}</button>`).join("")).join("");
  box.querySelectorAll(".rg-res").forEach(b => {
    b.onclick = () => _rgResultats[+b.dataset.i].go();
    b.onmousemove = () => rgSelection(+b.dataset.i);
  });
  rgSelection(0);
}

function rgSelection(i) {
  if (!_rgResultats.length) return;
  _rgSel = (i + _rgResultats.length) % _rgResultats.length;
  document.querySelectorAll("#rg-liste .rg-res").forEach(b => {
    const on = +b.dataset.i === _rgSel;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
    if (on) b.scrollIntoView({ block: "nearest" });
  });
}

function rgOuvrir() {
  let ov = document.getElementById("ov-recherche");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "ov-recherche";
    ov.className = "ov rg-ov";
    ov.innerHTML = `<div class="modal rg-modal" role="dialog" aria-modal="true" aria-label="Rechercher dans Pilote">
      <div class="rg-barre"><i class="ph ph-magnifying-glass"></i>
        <input id="rg-champ" type="search" placeholder="Rechercher dans Pilote" autocomplete="off" spellcheck="false"
               role="combobox" aria-controls="rg-liste" aria-expanded="true">
        <kbd>Échap</kbd></div>
      <div class="rg-liste" id="rg-liste" role="listbox"></div>
    </div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", e => { if (e.target === ov) closeOv("ov-recherche"); });
    const champ = ov.querySelector("#rg-champ");
    champ.addEventListener("input", rgChercher);
    champ.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); rgSelection(_rgSel + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); rgSelection(_rgSel - 1); }
      else if (e.key === "Enter") { e.preventDefault(); const r = _rgResultats[_rgSel]; if (r) r.go(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeOv("ov-recherche"); }
    });
  }
  const champ = ov.querySelector("#rg-champ");
  champ.value = "";
  rgChercher();
  ov.classList.add("open");
  setTimeout(() => champ.focus(), 20);
}

document.addEventListener("keydown", e => {
  if ((EST_MAC ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === "k" || e.key === "K")) {
    // Pas par-dessus l'écran du code PIN
    if (document.querySelector(".lock-ecran")) return;
    e.preventDefault();
    const ov = document.getElementById("ov-recherche");
    if (ov && ov.classList.contains("open")) closeOv("ov-recherche"); else rgOuvrir();
  }
});

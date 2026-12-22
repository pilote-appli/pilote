/* Tuiles : choix d'une tuile et réglages de l'accueil. */
"use strict";

/* ── Choisir la tuile d'un emplacement ──────────────────────────── */

function dashWidgetHasData(w) {
  try { return !!w.render(); } catch (e) { return false; }
}

/** slotId : la tuile qu'on remplace, ou null pour en ajouter une à la fin. */
function dashOpenPick(slotId) {
  _dashPickSlot = slotId || null;
  const box = document.getElementById("dash-pick-list");
  if (!box) return;
  const cfg    = dashConfig();
  const actifs = new Set(cfg.filter(c => c.on).map(c => c.id));
  const titre  = document.getElementById("dash-pick-title");
  if (titre) titre.textContent = slotId ? "Afficher ici…" : "Ajouter une tuile";
  // Rangées par module, dans l'ordre de DASH_WIDGETS : un titre à chaque module
  const mods = [...new Set(DASH_WIDGETS.map(w => w.module))];
  // Une pastille par catégorie : un clic fait défiler la liste jusqu'à ses tuiles (21/12/2026, demande d'Arthur)
  const cats = document.getElementById("dash-pick-cats");
  if (cats) {
    cats.innerHTML = mods.map((m, i) => `<button type="button" class="dash-pick-cat" data-g="${i}">${dashIcon({ module: m })}${escHtml(m)}</button>`).join("");
    cats.querySelectorAll(".dash-pick-cat").forEach(b => {
      b.onclick = () => {
        const g = box.querySelector(`.dash-pick-grp[data-g="${b.dataset.g}"]`);
        if (g) box.scrollTo({ top: g.offsetTop, behavior: "smooth" });   // la liste est en position: relative
      };
    });
  }
  const cherche = document.getElementById("dash-pick-cherche");
  if (cherche) cherche.value = "";
  box.scrollTop = 0;
  box.innerHTML = mods.map((m, i) => `<div class="dash-pick-grp" data-g="${i}">${dashIcon({ module: m })}${escHtml(m)}</div>` +
    DASH_WIDGETS.filter(w => w.module === m).map(w => {
    const ici   = (slotId === w.id);
    const actif = actifs.has(w.id);
    let etat = "";
    if (ici)                             etat = "affichée ici";
    else if (actif)                      etat = "déjà affichée";
    else if (!dashModuleReady(w.module)) etat = "chargement…";
    else if (!dashWidgetHasData(w))      etat = "aucune donnée";
    return `<button type="button" class="dash-pick${ici ? " current" : ""}" data-g="${i}"
            data-txt="${escHtml(rgNorm(w.label + " " + m))}"
            ${(actif && !ici) ? "disabled" : ""} onclick="dashPickApply('${w.id}')">
      <span class="dash-pick-lbl">${escHtml(w.label)}</span>
      <span class="dash-pick-state">${escHtml(etat)}</span>
    </button>`;
  }).join("")).join("") + `<div class="m-empty dash-pick-vide" hidden>Aucune tuile ne correspond.</div>`;
  openOvTop("ov-dash-pick");
  if (cherche) setTimeout(() => cherche.focus(), 50);
}

/** Recherche de la fenêtre des tuiles : sans accents ni majuscules, tous les mots
    doivent y être. Une catégorie sans tuile trouvée disparaît, avec sa pastille. */
function dashPickFiltrer(v) {
  const box = document.getElementById("dash-pick-list");
  if (!box) return;
  const mots = rgNorm(v).split(/\s+/).filter(Boolean);
  const vus = new Set();
  box.querySelectorAll(".dash-pick").forEach(b => {
    const ok = mots.every(m => b.dataset.txt.includes(m));
    b.hidden = !ok;
    if (ok) vus.add(b.dataset.g);
  });
  box.querySelectorAll(".dash-pick-grp").forEach(g => { g.hidden = !vus.has(g.dataset.g); });
  document.querySelectorAll("#dash-pick-cats .dash-pick-cat").forEach(c => { c.hidden = !vus.has(c.dataset.g); });
  box.querySelector(".dash-pick-vide").hidden = vus.size > 0;
  box.scrollTop = 0;
}

async function dashPickApply(id) {
  let cfg    = dashConfig();
  const slot = _dashPickSlot;
  const item = cfg.find(c => c.id === id);
  _dashPickSlot = null;
  closeOv("ov-dash-pick");
  if (!item) return;
  if (slot && slot !== id) {
    // Remplacement : la nouvelle prend exactement la place de l'ancienne
    const old = cfg.find(c => c.id === slot);
    if (old) old.on = false;
    item.on = true;
    cfg = cfg.filter(c => c.id !== id);
    const at = cfg.findIndex(c => c.id === slot);
    cfg.splice(at < 0 ? cfg.length : at, 0, item);
  } else if (!slot) {
    // Ajout : la tuile se pose la ou etait le bouton "+", donc a la fin
    item.on = true;
    cfg = cfg.filter(c => c.id !== id);
    cfg.push(item);
  } else {
    item.on = true;
  }
  await dashSaveConfig(cfg);
  dashRender();
  dashRenderConfig();
  if (id === "marches") dashMarchesCharger();
}

/** Glisser-déposer des tuiles directement sur l'accueil (mode édition). */
function dashWireHomeDnd(box) {
  let src = null;
  box.querySelectorAll(".home-card[draggable]").forEach(card => {
    card.addEventListener("dragstart", e => {
      src = card; card.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", card.dataset.id); } catch (err) {}
    });
    card.addEventListener("dragend", () => {
      card.classList.remove("dragging");
      box.querySelectorAll(".home-card").forEach(c => c.classList.remove("over"));
    });
    card.addEventListener("dragover", e => {
      e.preventDefault();
      if (card !== src) card.classList.add("over");
    });
    card.addEventListener("dragleave", () => card.classList.remove("over"));
    card.addEventListener("drop", async e => {
      e.preventDefault();
      e.stopPropagation();
      card.classList.remove("over");
      if (!src || src === card) return;
      const from = src.dataset.id;
      src = null;
      await dashMove(from, card.dataset.id);
    });
  });
}

/** Déplace la tuile `fromId` à la place de `toId`, puis persiste. */
async function dashMove(fromId, toId) {
  const cfg  = dashConfig();
  const from = cfg.findIndex(c => c.id === fromId);
  const to   = cfg.findIndex(c => c.id === toId);
  if (from < 0 || to < 0 || from === to) return;
  cfg.splice(to, 0, cfg.splice(from, 1)[0]);
  await dashSaveConfig(cfg);
  dashRender();
  dashRenderConfig();
}

/* ── Configuration (Paramètres → Accueil) ──────────────────────────────── */

function dashRenderConfig() {
  const box = document.getElementById("dash-cfg");
  if (!box) return;
  const cfg = dashConfig();
  box.innerHTML = cfg.map((c, i) => {
    const w = DASH_WIDGETS.find(x => x.id === c.id);
    return `<div class="dash-cfg-row" draggable="true" data-i="${i}" data-id="${escHtml(c.id)}">
      <span class="dash-cfg-grip">⠿</span>
      <input type="checkbox" ${c.on ? "checked" : ""} onchange="dashToggle('${escHtml(c.id)}', this.checked)">
      <span>${escHtml(w.label)}</span>
      <span class="dash-cfg-mod">${escHtml(w.module)}</span>
    </div>`;
  }).join("");
  dashWireDnd(box);
}

async function dashToggle(id, on) {
  const cfg = dashConfig();
  const c = cfg.find(x => x.id === id);
  if (c) c.on = !!on;
  await dashSaveConfig(cfg);
  dashRender();
  if (id === "marches" && on) dashMarchesCharger();
}

/** Glisser-déposer pour réordonner les tuiles. */
function dashWireDnd(box) {
  let src = null;
  box.querySelectorAll(".dash-cfg-row").forEach(row => {
    row.addEventListener("dragstart", e => {
      src = row; row.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", row.dataset.id); } catch (err) {}
    });
    row.addEventListener("dragend", () => {
      row.classList.remove("dragging");
      box.querySelectorAll(".dash-cfg-row").forEach(r => r.classList.remove("over"));
    });
    row.addEventListener("dragover", e => {
      e.preventDefault();
      if (row !== src) row.classList.add("over");
    });
    row.addEventListener("dragleave", () => row.classList.remove("over"));
    row.addEventListener("drop", async e => {
      e.preventDefault();
      row.classList.remove("over");
      if (!src || src === row) return;
      const cfg = dashConfig();
      const from = cfg.findIndex(c => c.id === src.dataset.id);
      const to   = cfg.findIndex(c => c.id === row.dataset.id);
      if (from < 0 || to < 0) return;
      cfg.splice(to, 0, cfg.splice(from, 1)[0]);
      await dashSaveConfig(cfg);
      dashRenderConfig();
      dashRender();
    });
  });
}

/* Mes comptes : catégories, changements en lot, sources, récurrents, ouverture du module. */
"use strict";

// ════════════════════════════════════════════════════════
// CATÉGORIES
// ════════════════════════════════════════════════════════
function finOpenCategories() {
  _corpsDansFenetre("corps-fin-cats", "ov-fin-cats");
  finCatsFilter("expense");
  document.getElementById("ov-fin-cats").classList.add("open");
}
function finCatsFilter(type) {
  _finCatFilter = type;
  document.getElementById("fin-catf-expense").classList.toggle("active", type === "expense");
  document.getElementById("fin-catf-income").classList.toggle("active",  type === "income");
  finRenderCatsList();
}
function finRenderCatsList() {
  const list = document.getElementById("fin-cats-list");
  const cats = finCatsOrdered(_finCatFilter);
  if (!cats.length) { list.innerHTML = `<div class="fin-empty">Aucune catégorie.</div>`; return; }
  list.innerHTML = cats.map(c => {
    const used = finIsCatUsed(c.id);
    const subsHtml = (c.subs || []).map(s => {
      const subUsed = finIsSubUsed(c.id, s.id);
      return `<div class="fin-sub-row">
        <span class="fin-sub-name">↳ <span class="fin-ico">${_finEsc(finSubIcon(s))}</span> ${_finEsc(s.name)}</span>
        <button class="fin-tx-act-btn" onclick="finChangeSubIcon(${c.id},${s.id})" title="Changer l'emoji"><i class="ph ph-smiley"></i></button>
        <button class="fin-tx-act-btn" onclick="finRenameSub(${c.id},${s.id})" title="Renommer"><i class="ph ph-pencil-simple"></i></button>
        <button class="fin-tx-act-btn" onclick="finMoveSub(${c.id},${s.id})" title="Déplacer dans une autre catégorie, avec ses transactions"><i class="ph ph-arrow-bend-up-right"></i></button>
        <button class="fin-tx-act-btn del" onclick="finDeleteSub(${c.id},${s.id})" title="${subUsed ? 'Supprimer : ses transactions iront ailleurs' : 'Supprimer'}"><i class="ph ph-x"></i></button>
      </div>`;
    }).join("");
    return `<div class="fin-cat-block">
      <div class="fin-cat-head">
        <span class="fin-cat-color-dot" style="background:${c.color || '#a1a1aa'}"></span>
        <span class="fin-ico fin-ico-lg">${_finEsc(finCatIcon(c))}</span>
        <span class="fin-cat-name">${_finEsc(c.name)}</span>
        <span class="fin-cat-type-pill ${c.type}">${c.type === "income" ? "Revenu" : c.epargne ? "Épargne" : "Dépense"}</span>
        <button class="fin-tx-act-btn" onclick="finChangeCatIcon(${c.id})" title="Changer l'emoji"><i class="ph ph-smiley"></i></button>
        <button class="fin-tx-act-btn" onclick="finRenameCat(${c.id})"  title="Renommer"><i class="ph ph-pencil-simple"></i></button>
        <button class="fin-tx-act-btn" onclick="finChangeColor(${c.id})" title="Changer la couleur"><i class="ph ph-palette"></i></button>
        <button class="fin-tx-act-btn del" onclick="finDeleteCat(${c.id})" title="${used ? 'Supprimer ou fusionner : ses transactions iront ailleurs' : 'Supprimer'}"><i class="ph ph-x"></i></button>
      </div>
      ${subsHtml}
      <div class="fin-add-line">
        <input id="fin-newsubico-${c.id}" class="fin-ico-in" type="text" maxlength="4" placeholder="☺"
               style="text-align:center" title="Emoji de la sous-catégorie">
        <input id="fin-newsub-${c.id}" type="text" placeholder="Nouvelle sous-catégorie…">
        <button class="btn btn-ghost btn-sm" onclick="finAddSub(${c.id})"><i class="ph ph-plus"></i> Ajouter</button>
      </div>
    </div>`;
  }).join("");
}
function finIsCatUsed(catId) {
  return F.transactions.some(tx => tx.categoryId === catId) ||
         F.recurrences.some(r => r.categoryId === catId);
}
function finIsSubUsed(catId, subId) {
  return F.transactions.some(tx => tx.categoryId === catId && tx.subcategoryId === subId) ||
         F.recurrences.some(r => r.categoryId === catId && r.subcategoryId === subId);
}
function finAddCategory() {
  const name  = document.getElementById("fin-newcat-name").value.trim();
  const color = document.getElementById("fin-newcat-color").value || "#7c3aed";
  const icoEl = document.getElementById("fin-newcat-icon");
  const icon  = (icoEl && icoEl.value.trim()) || finGuessIcon(name) || FIN_FALLBACK_ICON[_finCatFilter];
  if (!name) return;
  F.categories.push({ id: finUid("cat"), name, icon, type: _finCatFilter, color, subs: [] });
  document.getElementById("fin-newcat-name").value = "";
  if (icoEl) icoEl.value = "";
  finPersist(); finRenderCatsList(); finRefreshFilters();
  showToastModern("Catégorie ajoutée", "ok");
}
/* Une catégorie qui sert encore se supprime en envoyant ses transactions et
   récurrents ailleurs (c'est aussi la façon de fusionner deux catégories). */
async function finDeleteCat(id) {
  const c = finCatById(id); if (!c) return;
  if (!finIsCatUsed(id)) {
    if (!(await confirmer("Supprimer cette catégorie ?", { ok: "Supprimer" }))) return;
    F.categories = F.categories.filter(x => x.id !== id);
    finPersist(); finRenderCatsList(); finRefreshFilters(); finRenderAll();
    return;
  }
  const n = finCompter(t => t.categoryId === id);
  const dest = await finChoisirDest("Supprimer « " + c.name + " »",
    finPhraseCompte(n) + " Où les mettre ? La catégorie sera ensuite supprimée.",
    c.type, { sansCat: id }, "Déplacer et supprimer");
  if (!dest) return;
  const snap = finSnapshot();
  finReclasser(t => t.categoryId === id, dest);
  F.categories = F.categories.filter(x => x.id !== id);
  finApresLot("« " + c.name + " » supprimée, " + finPhraseNb(n) + " déplacé" + finAccord(n) + " vers " + finNomDest(dest), snap);
}
async function finRenameCat(id) {
  const c = finCatById(id); if (!c) return;
  const v = await demander("Nouveau nom de la catégorie", c.name);
  if (!v || !v.trim()) return;
  c.name = v.trim();
  finPersist(); finRenderCatsList(); finRefreshFilters(); finRenderAll();
}
async function finChangeColor(id) {
  const c = finCatById(id); if (!c) return;
  const v = await demander("Couleur de la catégorie", c.color || "#7c3aed", {type: "color"});
  if (!v) return;
  c.color = v.trim();
  finPersist(); finRenderCatsList(); finRenderAll();
}
function finAddSub(catId) {
  const c = finCatById(catId); if (!c) return;
  const inp = document.getElementById("fin-newsub-" + catId);
  const ico = document.getElementById("fin-newsubico-" + catId);
  const name = (inp.value || "").trim(); if (!name) return;
  c.subs = c.subs || [];
  const subId = (c.subs.reduce((m, s) => Math.max(m, s.id || 0), 0)) + 1;
  const parent = (c.icon && c.icon !== FIN_FALLBACK_ICON.expense) ? c.icon : "\u2022";
  c.subs.push({ id: subId, name, icon: (ico && ico.value.trim()) || finGuessIcon(name) || parent });
  inp.value = "";
  if (ico) ico.value = "";
  finPersist(); finRenderCatsList(); finRenderAll();
}

/* ── Changement d'emoji ── */
function finChangeCatIcon(id) {
  const c = finCatById(id); if (!c) return;
  finPickIcon(finCatIcon(c), "Emoji de \u00ab\u00a0" + c.name + "\u00a0\u00bb", v => {
    c.icon = v || FIN_FALLBACK_ICON[c.type];
    finPersist(); finRenderCatsList(); finRefreshFilters(); finRenderAll();
  });
}
function finChangeSubIcon(catId, subId) {
  const sb = finSubById(catId, subId); if (!sb) return;
  finPickIcon(finSubIcon(sb), "Emoji de \u00ab\u00a0" + sb.name + "\u00a0\u00bb", v => {
    sb.icon = v || "\u2022";
    finPersist(); finRenderCatsList(); finRenderAll();
  });
}
async function finRenameSub(catId, subId) {
  const s = finSubById(catId, subId); if (!s) return;
  const v = await demander("Nouveau nom de la sous-catégorie", s.name);
  if (!v || !v.trim()) return;
  s.name = v.trim();
  finPersist(); finRenderCatsList(); finRenderAll();
}
async function finDeleteSub(catId, subId) {
  const c = finCatById(catId), s = finSubById(catId, subId); if (!c || !s) return;
  if (!finIsSubUsed(catId, subId)) {
    if (!(await confirmer("Supprimer cette sous-catégorie ?", { ok: "Supprimer" }))) return;
    c.subs = (c.subs || []).filter(x => x.id !== subId);
    finPersist(); finRenderCatsList();
    return;
  }
  const deLaSub = t => t.categoryId === catId && t.subcategoryId === subId;
  const n = finCompter(deLaSub);
  const dest = await finChoisirDest("Supprimer « " + s.name + " »",
    finPhraseCompte(n) + " Où les mettre ? La sous-catégorie sera ensuite supprimée.",
    c.type, { sansSub: [catId, subId] }, "Déplacer et supprimer");
  if (!dest) return;
  const snap = finSnapshot();
  finReclasser(deLaSub, dest);
  c.subs = (c.subs || []).filter(x => x.id !== subId);
  finApresLot("« " + s.name + " » supprimée, " + finPhraseNb(n) + " déplacé" + finAccord(n) + " vers " + finNomDest(dest), snap);
}

/* Déplace une sous-catégorie (et ce qui l'utilise) dans une autre catégorie
   du même type. Les numéros de sous-catégorie sont propres à chaque
   catégorie : elle y reçoit un nouveau numéro, ou rejoint celle du même nom. */
async function finMoveSub(catId, subId) {
  const c = finCatById(catId), s = finSubById(catId, subId); if (!c || !s) return;
  const autres = finCatsOrdered(c.type).filter(x => x.id !== catId);
  if (!autres.length) { showToastModern("Aucune autre catégorie de " + (c.type === "income" ? "revenus" : "dépenses") + " où la mettre.", "warn"); return; }
  const corps = `<div class="fg"><select data-dest aria-label="Catégorie de destination">${autres.map(x =>
    `<option value="${x.id}">${_finEsc(finCatIcon(x) + "  " + x.name)}</option>`).join("")}</select></div>`;
  const n = finCompter(t => t.categoryId === catId && t.subcategoryId === subId);
  const m = await finFenetre("Déplacer « " + s.name + " »",
    "Dans quelle catégorie ? " + (n.tx + n.rec ? finPhraseNb(n) + (n.tx + n.rec > 1 ? " la suivront." : " la suivra.") : ""), corps, "Déplacer");
  if (!m) return;
  const dc = finCatById(Number(m.querySelector("[data-dest]").value)); if (!dc) return;
  const snap = finSnapshot();
  dc.subs = dc.subs || [];
  let ds = dc.subs.find(x => finNorm(x.name) === finNorm(s.name));
  if (!ds) {
    ds = { ...s, id: dc.subs.reduce((mx, x) => Math.max(mx, x.id || 0), 0) + 1 };
    dc.subs.push(ds);
  }
  finReclasser(t => t.categoryId === catId && t.subcategoryId === subId, { catId: dc.id, subId: ds.id });
  c.subs = c.subs.filter(x => x.id !== subId);
  finApresLot("« " + s.name + " » déplacée dans « " + dc.name + " »" + (n.tx + n.rec ? ", avec " + finPhraseNb(n) : ""), snap);
}

// ════════════════════════════════════════════════════════
// CHANGEMENTS EN LOT : reclasser, cocher plusieurs lignes, « faire pareil »
// Chaque lot se défait par « Annuler » dans le toast qui le suit (l'état
// d'avant est gardé en mémoire, pas sur le disque).
// ════════════════════════════════════════════════════════
function finCompter(pred) {
  return { tx: F.transactions.filter(pred).length, rec: F.recurrences.filter(pred).length };
}
function finPhraseNb(n) {
  const p = [];
  if (n.tx)  p.push(n.tx + " transaction" + (n.tx > 1 ? "s" : ""));
  if (n.rec) p.push(n.rec + " récurrent" + (n.rec > 1 ? "s" : ""));
  return p.join(" et ");
}
/** Accord de « déplacé » : féminin s'il n'y a que des transactions. */
function finAccord(n) {
  return (n.rec ? "" : "e") + (n.tx + n.rec > 1 ? "s" : "");
}
function finPhraseCompte(n) {
  return finPhraseNb(n) + (n.tx + n.rec > 1 ? " l'utilisent." : " l'utilise.");
}
function finNomDest(d) {
  const c = finCatById(d.catId), s = d.subId ? finSubById(d.catId, d.subId) : null;
  return "« " + (c ? c.name : "?") + (s ? " › " + s.name : "") + " »";
}
/** Met dans la catégorie (et sous-catégorie) d → transactions et récurrents choisis. */
function finReclasser(pred, d) {
  [F.transactions, F.recurrences].forEach(arr => arr.forEach(t => {
    if (!pred(t)) return;
    t.categoryId = d.catId;
    t.subcategoryId = d.subId || null;
  }));
}

function finSnapshot() {
  return JSON.stringify({ categories: F.categories, transactions: F.transactions, recurrences: F.recurrences });
}
function finApresLot(msg, snap) {
  _finSel.clear();
  finPersist(); finRefreshFilters(); finRenderAll();
  if (document.getElementById("ov-fin-cats").classList.contains("open")) finRenderCatsList();
  if (typeof dashRender === "function") dashRender();
  finToastAnnuler(msg, snap);
}
/** Toast « … — Annuler » : remet catégories, transactions et récurrents d'avant le lot. */
function finToastAnnuler(msg, snap) {
  showToastModern(msg, "ok", 10000);   // le temps de cliquer « Annuler »
  const stack = document.getElementById("toast-stack");
  const el = stack && stack.lastElementChild; if (!el) return;
  el.classList.add("fin-undo");
  const b = document.createElement("button");
  b.className = "btn btn-ghost btn-sm"; b.textContent = "Annuler";
  b.onclick = () => {
    const o = JSON.parse(snap);
    F.categories = o.categories; F.transactions = o.transactions; F.recurrences = o.recurrences;
    _finSel.clear();
    finPersist(); finRefreshFilters(); finRenderAll();
    if (document.getElementById("ov-fin-cats").classList.contains("open")) finRenderCatsList();
    if (typeof dashRender === "function") dashRender();
    el.remove();
    showToastModern("Annulé", "ok");
  };
  el.appendChild(b);
}

/* Petite fenêtre à champs libres, sur le modèle de demander() : promesse de
   la .modal (pour y lire les champs) ou null si on annule. */
function finFenetre(titre, texte, corpsHtml, ok) {
  return new Promise(resolve => {
    const ov = document.createElement("div");
    ov.className = "ov";
    ov.innerHTML = `<div class="modal" style="max-width:440px"><h2>${escHtml(titre)}</h2>
      ${texte ? `<p style="white-space:pre-line;color:var(--txt2);font-size:13px;margin:0 0 10px">${escHtml(texte)}</p>` : ""}
      ${corpsHtml}
      <div class="mact"><button type="button" class="btn btn-ghost" data-r="0">Annuler</button>
        <button type="button" class="btn btn-primary" data-r="1">${escHtml(ok || "Valider")}</button></div></div>`;
    document.body.appendChild(ov);
    const modal = ov.querySelector(".modal");
    let fini = false;
    const fin = v => {
      if (fini) return; fini = true;
      ov.classList.remove("open");
      setTimeout(() => ov.remove(), 0);
      resolve(v ? modal : null);
    };
    ov.querySelector('[data-r="1"]').onclick = () => fin(true);
    ov.querySelector('[data-r="0"]').onclick = () => fin(false);
    ov.addEventListener("click", e => { if (e.target === ov) fin(false); });
    ov.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fin(false); }
    });
    ov.style.zIndex = 9700;
    ov.classList.add("open");
    setTimeout(() => (modal.querySelector("select, input") || ov.querySelector('[data-r="1"]')).focus(), 40);
  });
}

/** Catégories et sous-catégories d'un type, en <option value="cat:sub">.
    excl.sansCat : catégorie écartée ; excl.sansSub : [cat, sub] écartée. */
function finDestOptions(type, excl) {
  excl = excl || {};
  return finCatsOrdered(type).filter(c => c.id !== excl.sansCat).map(c => {
    const ss = (c.subs || []).filter(s => !(excl.sansSub && excl.sansSub[0] === c.id && excl.sansSub[1] === s.id));
    return `<option value="${c.id}:">${_finEsc(finCatIcon(c) + "  " + c.name)}</option>` +
      ss.map(s => `<option value="${c.id}:${s.id}">${_finEsc("    ↳ " + finSubIcon(s) + " " + s.name + " (" + c.name + ")")}</option>`).join("");
  }).join("");
}
async function finChoisirDest(titre, texte, type, excl, ok) {
  const opts = finDestOptions(type, excl);
  if (!opts) { showToastModern("Aucune autre catégorie où les mettre : crée-la d'abord.", "warn"); return null; }
  const m = await finFenetre(titre, texte,
    `<div class="fg"><select data-dest aria-label="Catégorie de destination">${opts}</select></div>`, ok || "Appliquer");
  if (!m) return null;
  const [c, s] = m.querySelector("[data-dest]").value.split(":");
  return { catId: Number(c), subId: s ? Number(s) : null };
}

/* ── Cases à cocher de la liste ── */
function finSelBasculer(id, on) {
  if (on) _finSel.add(id); else _finSel.delete(id);
  finRenderTxList();
}
function finSelTout(on) {
  _finTxVus.forEach(id => on ? _finSel.add(id) : _finSel.delete(id));
  finRenderTxList();
}
function finSelVider() { _finSel.clear(); finRenderTxList(); }
function finSelTxs() { return F.transactions.filter(t => _finSel.has(t.id)); }

function finRenderSelBar() {
  const bar = document.getElementById("fin-selbar");
  const tout = document.getElementById("fin-tx-chk-tout");
  const n = _finSel.size;
  if (tout) {
    tout.checked = n > 0 && n === _finTxVus.length;
    tout.indeterminate = n > 0 && n < _finTxVus.length;
  }
  if (!bar) return;
  if (!n) { bar.hidden = true; bar.innerHTML = ""; return; }
  const net = finSelTxs().reduce((s, t) => s + (t.type === "income" ? 1 : -1) * (Number(t.amount) || 0), 0);
  bar.hidden = false;
  bar.innerHTML = `<b>${n} cochée${n > 1 ? "s" : ""} · ${finFmtSigned(net)}</b>
    <button class="btn btn-ghost btn-sm" onclick="finSelCategorie()"><i class="ph ph-tag"></i> Catégorie</button>
    <button class="btn btn-ghost btn-sm" onclick="finSelSource()"><i class="ph ph-wallet"></i> Source</button>
    <button class="btn btn-ghost btn-sm" onclick="finSelDate()"><i class="ph ph-calendar-blank"></i> Date</button>
    <button class="btn btn-ghost btn-sm" onclick="finSelSupprimer()"><i class="ph ph-trash"></i> Supprimer</button>
    <button class="fin-tx-act-btn" onclick="finSelVider()" title="Tout décocher" aria-label="Tout décocher"><i class="ph ph-x"></i></button>`;
}

async function finSelCategorie() {
  const txs = finSelTxs(); if (!txs.length) return;
  const types = new Set(txs.map(t => t.type));
  if (types.size > 1) { showToastModern("Coche seulement des dépenses, ou seulement des revenus, pour changer leur catégorie.", "warn"); return; }
  const n = txs.length;
  const dest = await finChoisirDest("Changer la catégorie",
    n + " transaction" + (n > 1 ? "s" : "") + " cochée" + (n > 1 ? "s" : "") + ".", [...types][0], {}, "Appliquer");
  if (!dest) return;
  const snap = finSnapshot();
  const ids = new Set(txs.map(t => t.id));
  F.transactions.forEach(t => { if (ids.has(t.id)) { t.categoryId = dest.catId; t.subcategoryId = dest.subId || null; } });
  finApresLot(n + " transaction" + (n > 1 ? "s" : "") + " mise" + (n > 1 ? "s" : "") + " dans " + finNomDest(dest), snap);
}

async function finSelSource() {
  const txs = finSelTxs(); if (!txs.length) return;
  if (!F.sources.length) { showToastModern("Aucune source enregistrée.", "warn"); return; }
  const m = await finFenetre("Changer la source", txs.length + " transaction" + (txs.length > 1 ? "s" : "") + " cochée" + (txs.length > 1 ? "s" : "") + ".",
    `<div class="fg"><select data-src aria-label="Source">${F.sources.map(s => `<option value="${s.id}">${_finEsc(s.name)}</option>`).join("")}</select></div>`, "Appliquer");
  if (!m) return;
  const src = finSrcById(Number(m.querySelector("[data-src]").value)); if (!src) return;
  const snap = finSnapshot();
  txs.forEach(t => { t.sourceId = src.id; });
  finApresLot(txs.length + " transaction" + (txs.length > 1 ? "s" : "") + " payée" + (txs.length > 1 ? "s" : "") + " avec « " + src.name + " »", snap);
}

/** Même jour, k mois plus tard (ou plus tôt), ramené au dernier jour du mois s'il n'existe pas. */
function finDecalerMois(iso, k) {
  const [y, m, d] = iso.split("-").map(Number);
  const r = new Date(y, m - 1 + k, 1);
  r.setDate(Math.min(d, _finLastDayOfMonth(r.getFullYear(), r.getMonth())));
  return _finDateToISO(r);
}
async function finSelDate() {
  const txs = finSelTxs(); if (!txs.length) return;
  const m = await finFenetre("Changer la date", txs.length + " transaction" + (txs.length > 1 ? "s" : "") + " cochée" + (txs.length > 1 ? "s" : "") + ".",
    `<div class="fg"><select data-mode aria-label="Changement de date"
        onchange="this.closest('.modal').querySelector('[data-jour]').style.display = this.value === 'jour' ? '' : 'none'">
      <option value="1">Un mois plus tard (même jour)</option>
      <option value="-1">Un mois plus tôt (même jour)</option>
      <option value="jour">Toutes au même jour…</option>
    </select></div>
    <div class="fg" data-jour style="display:none"><input type="date" data-date value="${_finDateToISO(new Date())}" aria-label="Nouvelle date"></div>`, "Appliquer");
  if (!m) return;
  const mode = m.querySelector("[data-mode]").value;
  const jour = m.querySelector("[data-date]").value;
  if (mode === "jour" && !jour) { showToastModern("Indique la date.", "err"); return; }
  const snap = finSnapshot();
  txs.forEach(t => { t.date = mode === "jour" ? jour : finDecalerMois(t.date, Number(mode)); });
  const ou = mode === "jour" ? "au " + _finDateToFR(jour) : mode === "1" ? "d'un mois plus tard" : "d'un mois plus tôt";
  finApresLot(txs.length + " transaction" + (txs.length > 1 ? "s" : "") + (mode === "jour" ? " mise" + (txs.length > 1 ? "s " : " ") : " décalée" + (txs.length > 1 ? "s " : " ")) + ou, snap);
}

async function finSelSupprimer() {
  const txs = finSelTxs(); if (!txs.length) return;
  if (!(await confirmer("Supprimer " + txs.length + " transaction" + (txs.length > 1 ? "s" : "") + " ?", { ok: "Supprimer" }))) return;
  const snap = finSnapshot();
  const ids = new Set(txs.map(t => t.id));
  F.transactions = F.transactions.filter(t => !ids.has(t.id));
  finApresLot(txs.length + " transaction" + (txs.length > 1 ? "s" : "") + " supprimée" + (txs.length > 1 ? "s" : ""), snap);
}

/* Après avoir changé la catégorie d'une transaction : proposer la même aux
   autres transactions (et récurrents) du même libellé. Rien sans « Oui ». */
async function finProposerPareil(tx) {
  const k = finNorm(tx.label || ""); if (!k) return;
  const sub = tx.subcategoryId || null;
  const autre = t => t !== tx && t.type === tx.type && finNorm(t.label || "") === k &&
                     (t.categoryId !== tx.categoryId || (t.subcategoryId || null) !== sub);
  const n = finCompter(autre);
  if (!(n.tx + n.rec)) return;
  const dest = { catId: tx.categoryId, subId: sub };
  const tot = n.tx + n.rec;
  const m = await finFenetre("Faire pareil pour les autres ?",
    finPhraseNb(n) + " s'appelle" + (tot > 1 ? "nt" : "") + " aussi « " + tx.label + " ». " +
    (tot > 1 ? "Les" : "La") + " mettre aussi dans " + finNomDest(dest) + " ?", "",
    tot > 1 ? "Oui, les " + tot : "Oui");
  if (!m) return;
  const snap = finSnapshot();
  finReclasser(autre, dest);
  finApresLot(finPhraseNb(n) + " de plus dans " + finNomDest(dest), snap);
}

// ════════════════════════════════════════════════════════
// SOURCES
// ════════════════════════════════════════════════════════
function finOpenSources() {
  _corpsDansFenetre("corps-fin-srcs", "ov-fin-srcs");
  finRenderSrcsList();
  document.getElementById("ov-fin-srcs").classList.add("open");
}
function finRenderSrcsList() {
  const list = document.getElementById("fin-srcs-list");
  if (!F.sources.length) { list.innerHTML = `<div class="fin-empty">Aucune source.</div>`; return; }
  list.innerHTML = F.sources.map(s => {
    const used = finIsSrcUsed(s.id);
    return `<div class="fin-src-row">
      <span>${_finEsc(s.name)}</span>
      <div style="display:flex;gap:4px">
        <button class="fin-tx-act-btn" onclick="finRenameSrc(${s.id})" title="Renommer"><i class="ph ph-pencil-simple"></i></button>
        <button class="fin-tx-act-btn del" onclick="finDeleteSrc(${s.id})" title="${used ? 'Bloqué : source utilisée' : 'Supprimer'}" ${used ? 'disabled style="opacity:.35;cursor:not-allowed"' : ''}><i class="ph ph-x"></i></button>
      </div>
    </div>`;
  }).join("");
}
function finIsSrcUsed(id) {
  return F.transactions.some(t => t.sourceId === id) ||
         F.recurrences.some(r => r.sourceId === id);
}
function finAddSource() {
  const name = document.getElementById("fin-newsrc-name").value.trim();
  if (!name) return;
  F.sources.push({ id: finUid("src"), name });
  document.getElementById("fin-newsrc-name").value = "";
  finPersist(); finRenderSrcsList(); finRefreshFilters();
}
async function finRenameSrc(id) {
  const s = finSrcById(id); if (!s) return;
  const v = await demander("Nouveau nom de la source", s.name);
  if (!v || !v.trim()) return;
  s.name = v.trim();
  finPersist(); finRenderSrcsList(); finRefreshFilters(); finRenderAll();
}
async function finDeleteSrc(id) {
  if (finIsSrcUsed(id)) { showToastModern("Cette source sert encore : change d'abord celle de ses transactions et récurrents.", "err"); return; }
  if (!(await confirmer("Supprimer cette source ?", { ok: "Supprimer" }))) return;
  F.sources = F.sources.filter(s => s.id !== id);
  finPersist(); finRenderSrcsList(); finRefreshFilters();
}

// ════════════════════════════════════════════════════════
// RÉCURRENTS
// ════════════════════════════════════════════════════════
function finOpenRecurrences() {
  _corpsDansFenetre("corps-fin-recs", "ov-fin-recs");
  finRenderRecsList();
  document.getElementById("ov-fin-recs").classList.add("open");
}
function finRenderRecsList() {
  const list = document.getElementById("fin-recs-list");
  if (!F.recurrences.length) {
    list.innerHTML = `<div class="fin-empty">Aucun récurrent. Clique sur « + Nouveau » pour créer un abonnement, un loyer…</div>`;
    return;
  }
  list.innerHTML = F.recurrences.map(r => {
    const cat = finCatById(r.categoryId);
    return `<div class="fin-rec-row">
      <div>
        <div class="fin-rec-name">${r.type === "income" ? "+" : "−"} ${_finEsc(r.label)}</div>
        <div class="fin-rec-meta">${cat ? _finEsc(finCatIcon(cat) + " " + cat.name) : "—"} · ${_finFreqLabel(r)}</div>
      </div>
      <span class="fin-rec-pill ${r.amountMode}">${r.amountMode === "fixed" ? "Fixe" : r.amountMode === "suivi" ? "Suivi" : "Variable"}</span>
      <span class="fin-tx-source">Prochain : ${_finDateToFR(r.nextDue)}</span>
      <span class="fin-tx-amount ${r.type}">${(r.type === "income" ? "+" : "−") + finFmtAbs(Number(r.amount) || 0)}</span>
      <div style="display:flex;gap:4px">
        <button class="fin-tx-act-btn" onclick="finToggleRec(${r.id})" title="${r.status === 'paused' ? 'Réactiver' : 'Mettre en pause'}"><i class="ph ph-${r.status === "paused" ? "play" : "pause"}"></i></button>
        <button class="fin-tx-act-btn" onclick="finOpenRecEdit(${r.id})" title="Modifier"><i class="ph ph-pencil-simple"></i></button>
      </div>
    </div>`;
  }).join("");
}
function _finFreqLabel(r) {
  switch (r.frequency) {
    case "weekly":      return "Hebdomadaire";
    case "monthly":     return "Mensuel";
    case "monthly-dom": return "Mensuel (le " + (r.dayOfMonth || 1) + ")";
    case "quarterly":   return "Trimestriel";
    case "yearly":      return "Annuel";
    default:            return r.frequency || "—";
  }
}
function finOpenRecEdit(id) {
  _finEditingRecId = (typeof id === "number") ? id : null;
  const r = _finEditingRecId ? finRecById(_finEditingRecId) : null;
  document.getElementById("fin-rec-del-btn").style.display = _finEditingRecId ? "" : "none";
  document.getElementById("fin-rec-title").textContent = _finEditingRecId ? "Modifier le récurrent" : "Nouveau récurrent";

  _finRecModalType = r ? r.type : "expense";
  finSetRecType(_finRecModalType);

  document.getElementById("fin-rec-label").value  = r ? r.label : "";
  document.getElementById("fin-rec-amount").value = r ? r.amount : "";
  document.getElementById("fin-rec-mode").value   = r ? r.amountMode : "fixed";
  document.getElementById("fin-rec-note").value   = r ? (r.note || "") : "";
  document.getElementById("fin-rec-freq").value   = r ? r.frequency : "monthly-dom";
  document.getElementById("fin-rec-dom").value    = r ? (r.dayOfMonth || 1) : new Date().getDate();
  document.getElementById("fin-rec-start").value  = r ? (r.startDate || _finDateToISO(new Date())) : _finDateToISO(new Date());
  finOnFreqChange();

  if (r) {
    document.getElementById("fin-rec-cat").value = r.categoryId || "";
    finRefreshSubs("fin-rec-cat","fin-rec-sub");
    document.getElementById("fin-rec-sub").value = r.subcategoryId || "";
    document.getElementById("fin-rec-src").value = r.sourceId || "";
  }
  openOvTop("ov-fin-rec-edit");   // au-dessus des Paramètres aussi (Mes comptes)
}
function finSetRecType(type) {
  _finRecModalType = type;
  document.getElementById("fin-rec-type-expense").classList.toggle("active", type === "expense");
  document.getElementById("fin-rec-type-income").classList.toggle("active",  type === "income");
  const catSel = document.getElementById("fin-rec-cat");
  const cats = finCatsOrdered(type);
  catSel.innerHTML = cats.map(c => `<option value="${c.id}">${_finEsc(finCatIcon(c) + "  " + c.name)}</option>`).join("");
  finRefreshSubs("fin-rec-cat","fin-rec-sub");
  const srcSel = document.getElementById("fin-rec-src");
  srcSel.innerHTML = F.sources.map(s => `<option value="${s.id}">${_finEsc(s.name)}</option>`).join("");
}
function finOnFreqChange() {
  const freq = document.getElementById("fin-rec-freq").value;
  document.getElementById("fin-rec-dom-wrap").style.display = (freq === "monthly-dom") ? "" : "none";
}
function finSaveRec() {
  const label  = document.getElementById("fin-rec-label").value.trim();
  const amount = Number(document.getElementById("fin-rec-amount").value);
  const mode   = document.getElementById("fin-rec-mode").value;
  const catId  = Number(document.getElementById("fin-rec-cat").value);
  const subRaw = document.getElementById("fin-rec-sub").value;
  const subId  = subRaw ? Number(subRaw) : null;
  const srcId  = Number(document.getElementById("fin-rec-src").value);
  const note   = document.getElementById("fin-rec-note").value.trim();
  const freq   = document.getElementById("fin-rec-freq").value;
  const dom    = Number(document.getElementById("fin-rec-dom").value) || 1;
  const startD = document.getElementById("fin-rec-start").value;
  if (!label || !amount || amount <= 0 || !catId || !srcId || !startD) {
    const manque = !label ? "le libellé" : !(amount > 0) ? "un montant supérieur à 0" : !catId ? "la catégorie"
                 : !srcId ? "la source" : "la date de départ";
    showToastModern("Indique " + manque + ".", "err"); return;
  }
  let nextDue = startD;
  if (freq === "monthly-dom") {
    const s = _finParseISO(startD);
    const cand = new Date(s.getFullYear(), s.getMonth(), Math.min(dom, _finLastDayOfMonth(s.getFullYear(), s.getMonth())));
    if (cand < s) cand.setMonth(cand.getMonth() + 1);
    nextDue = _finDateToISO(cand);
  }
  if (_finEditingRecId) {
    const r = finRecById(_finEditingRecId);
    if (r) Object.assign(r, {
      label, amount, amountMode: mode, type: _finRecModalType,
      categoryId: catId, subcategoryId: subId, sourceId: srcId, note,
      frequency: freq, dayOfMonth: (freq === "monthly-dom") ? dom : null,
      startDate: startD
    });
  } else {
    F.recurrences.push({
      id: finUid("rec"), label, amount, amountMode: mode,
      type: _finRecModalType, categoryId: catId, subcategoryId: subId,
      sourceId: srcId, note,
      frequency: freq, dayOfMonth: (freq === "monthly-dom") ? dom : null,
      startDate: startD, nextDue, status: "active",
      createdAt: new Date().toISOString()
    });
  }
  closeOv("ov-fin-rec-edit");
  finPersist();
  finProcessRecurrences();
  finRenderAll();
  finRenderRecsList();
  showToastModern(_finEditingRecId ? "Récurrent modifié" : "Récurrent ajouté", "ok");
  _finEditingRecId = null;
}
async function finDeleteRec() {
  if (!_finEditingRecId) return;
  if (!(await confirmer("Supprimer ce récurrent ?", { texte: "Les transactions déjà créées restent dans l'historique.", ok: "Supprimer" }))) return;
  F.recurrences = F.recurrences.filter(r => r.id !== _finEditingRecId);
  closeOv("ov-fin-rec-edit");
  finPersist();
  finProcessRecurrences();
  finRenderAll();
  finRenderRecsList();
  _finEditingRecId = null;
  showToastModern("Récurrent supprimé", "ok");
}
function finToggleRec(id) {
  const r = finRecById(id); if (!r) return;
  r.status = (r.status === "paused") ? "active" : "paused";
  finPersist();
  finProcessRecurrences();
  finRenderAll();
  finRenderRecsList();
}

// ────────────────────────────────────────────────────────
// Bootstrap : chargé après que pywebview soit prêt
// ────────────────────────────────────────────────────────
async function finBootstrap() {
  if (_finBootstrapped) return;
  const ok = await finLoad();
  if (!ok || !F) return;
  _finBootstrapped = true;
  if (finBackfillIcons()) finPersist();
  finProcessRecurrences();
  finGoToday();   // sets _finMonth and renders
}

// Patch goTab pour rafraîchir le pane quand on entre dans Mes Comptes
(function patchGoTab() {
  const _origGoTab = window.goTab;
  if (typeof _origGoTab !== "function") return;
  window.goTab = function(n) {
    _origGoTab.call(this, n);
    if (n === "fin-month" || n === "fin-year" || n === "fin-analyse") {
      if (!_finBootstrapped) {
        // Tentative tardive si pywebview est dispo entre temps
        finBootstrap().then(() => { if (F) finRenderAll(); });
      } else {
        finProcessRecurrences();
        finRenderAll();
      }
    }
  };
})();

/* PEA : chiffres clés et tableau des positions. */
"use strict";

/* ─── Metrics ─── */
/* Montant brut d'un ordre (parts × cours) arrondi au centime, comme sur le
   relevé de la banque : 13 × 7,675 = 99,775 → 99,78 €. Sans cet arrondi, les
   fractions de centime s'additionnaient : un centime d'espèces de plus qu'à
   la banque (07/10/2026). toPrecision : 13 × 7,675 vaut 99,77499… en
   virgule flottante, comme pacR2. */
function brutOrdre(t) {
  return Math.round(Number(((t.qty || 0) * (t.cours || 0) * 100).toPrecision(12))) / 100;
}

function computeCashBrut() {
  // cashSolde = depots - achats nets + ventes nettes (transactions passees uniquement)
  const cut = todayISO();
  const depSum  = (S.depots||[]).reduce((s,d)=>s+(d.amount||0),0);
  let spent = 0, earned = 0;
  S.transactions.forEach(t => {
    if (normDate(t.date) > cut) return;
    if (t.type === "Achat") spent  += brutOrdre(t) + (t.frais||0);
    if (t.type === "Vente") earned += brutOrdre(t) - (t.frais||0);
  });
  // Only count dividends actually received (date in the past)
  const now = new Date();
  const divRec = (S.divReceived||[]).filter(d=>{
    if (!d.date) return false;
    return new Date(d.date+"T00:00:00") <= now;
  }).reduce((s,d)=>s+(d.montant||0),0);
  // Un estimatif dont la date est passée ne compte qu'une fois confirmé (✓ de
  // l'onglet Dividendes) : jusqu'en 4.4.20, il comptait comme encaissé, et en
  // double si le dividende était aussi saisi comme reçu (FIN-04)
  return depSum - spent + earned + divRec;
}
/* Solde négatif = des achats payés par des versements que Pilote ne connaît
   pas : affiché 0 €, et la plus-value n'est pas calculée tant qu'il manque
   (jusqu'en 4.4.20, l'argent manquant comptait comme un gain). */
function computeCash() { return Math.max(0, computeCashBrut()); }

function renderMetrics() {
  // CTO affiché : ses propres cartes (ctoRenderMetrics), rien vers l'accueil ni
  // vers window._peaPv, qui ne parlent que du PEA
  if (_estCto()) { ctoRenderMetrics(); return; }
  const cut = todayISO();
  let fees = 0, achats = 0;
  S.transactions.forEach(t => {
    if (normDate(t.date) > cut) return;
    fees += (t.frais||0);
    if (t.type === "Achat") achats += t.cours * t.qty + (t.frais||0);
  });
  const depSum = (S.depots||[]).reduce((s,d)=>s+(d.amount||0),0);
  let tv=0, ti=0, nc=0, dv=0;
  S.positions.forEach(p => {
    const e = computePos(p);
    ti += e.inv;
    if (e.val != null) { tv += e.val; nc++; }
    if (p.dividende > 0) dv += e.qty * p.dividende;
  });
  const all = nc === S.positions.length;
  const divRec = (()=>{
    const nowMs = new Date();
    const fromReceived = (S.divReceived||[])
      .filter(d=>d.date && new Date(d.date+"T00:00:00")<=nowMs)
      .reduce((s,d)=>s+(d.montant||0),0);
    return fromReceived;   // estimatifs : seulement une fois confirmés (FIN-04)
  })();
  const cash = computeCash();
  const manque = Math.round(Math.max(0, -computeCashBrut()) * 100) / 100;
  // P&L = valeur des lignes + solde especes - total des versements
  const pv  = (all && !(manque > 0)) ? Math.round((tv + cash - depSum) * 100) / 100 : null;
  const pvP = (pv != null && depSum > 0) ? (pv / depSum) * 100 : null;
  // Total versé : dans le bandeau du haut. La première carte montre la
  // plus-value latente (4.4.60) : lignes détenues − ce qu'elles ont coûté,
  // frais compris. Elle remplace la ligne « Prix de revient des lignes » de la
  // carte Valeur (4.4.6 à 4.4.59). Rien tant qu'un cours manque.
  const fVerse = document.getElementById("f-verse");
  if (fVerse) fVerse.textContent = depSum>0 ? eur(depSum) : "—";
  const lat  = (nc>0 && all) ? Math.round((tv - ti) * 100) / 100 : null;
  const latEl = document.getElementById("m-dep");
  latEl.textContent = lat!=null ? eur(lat,true) : "—";
  latEl.className   = "mc-val " + (lat==null ? "" : lat>=0 ? "c-g" : "c-r");
  document.getElementById("m-dep-sub").textContent = (lat!=null && ti>0) ? pct(lat / ti * 100) : "";
  document.getElementById("m-dep-acc").style.background = lat==null ? "transparent" : lat>=0 ? "var(--g)" : "var(--r)";
  // Valeur du PEA = titres + espèces : la même que window._peaPv.total (tuile
  // « Valeur du PEA », module Patrimoine) et que la courbe « Évolution du
  // capital ». Jusqu'en 4.2.5 la carte n'affichait que les titres, d'où un écart
  // égal au solde espèces avec la courbe. C'est aussi la valeur à laquelle se
  // mesure le rendement : valeur − versements.
  document.getElementById("m-val").textContent  = nc>0 ? eur(Math.round((tv + cash) * 100) / 100) : "—";
  document.getElementById("m-val-sub").innerHTML =
    (nc>0 ? "Titres : " + eur(tv) + (all ? "" : " (partiel : " + (S.positions.length - nc) + " cours manquant" + (S.positions.length - nc > 1 ? "s" : "") + ")") + "<br>" : "") + "Espèces : " + eur(cash);
  const pvEl = document.getElementById("m-pv");
  pvEl.textContent = pv!=null ? eur(pv,true) : "—";
  pvEl.className   = "mc-val " + (pv==null ? "" : pv>=0 ? "c-g" : "c-r");
  document.getElementById("m-pv-sub").textContent = manque > 0
    ? "Versements manquants : " + eur(manque) : pvP!=null ? pct(pvP) : "";
  document.getElementById("mc-pv-acc").style.background = pv==null ? "transparent" : pv>=0 ? "var(--g)" : "var(--r)";
  // Partage avec la page d'accueil pour qu'elle affiche exactement le meme chiffre
  // `total` = valorisation du PEA (lignes + especes). Le module Patrimoine
  // s'en sert pour pre-remplir sa ligne PEA, sans recalculer de son cote.
  window._peaPv = { eur: pv, pct: pvP, total: all ? Math.round((tv + cash) * 100) / 100 : null };
  if (typeof homeRender === "function") homeRender();
  if (typeof smSuivreCours === "function") smSuivreCours();
  document.getElementById("m-fees").textContent = fees>0 ? eur(fees) : "—";
  document.getElementById("m-div").textContent  = divRec>0 ? eur(divRec) : "—";
  // Les cours viennent de changer : la vue d'ensemble suit si elle est affichée
  const paneDash = document.getElementById("pane-dash");
  if (paneDash && paneDash.classList.contains("active") && typeof dashRenderOverview === "function") {
    dashRenderOverview();
    perfSuivreCours();
  }
}

/* ─── Positions ─── */
/* Quantité affichée : telle quelle si entière (le PEA), sinon à la française
   avec au plus 6 décimales (parts fractionnées d'un CTO : 1,234568) */
function fmtQte(q) {
  if (q == null || isNaN(q)) return "—";
  return Number.isInteger(q) ? String(q)
    : q.toLocaleString("fr-FR", {maximumFractionDigits: 6});
}

/* Date du premier achat à venir (daté après aujourd'hui) d'une position, ou "".
   Un tel achat ne compte pas encore dans computePos : sans lui, une ligne créée
   avec un ordre pour demain passait parmi les positions clôturées à 0 € et
   disparaissait pour de bon (corrigé en 4.3.14). */
function _achatAVenir(p) {
  const cut = todayISO();
  return S.transactions
    .filter(t => t.asset === p.ticker && t.type === "Achat" && normDate(t.date) > cut)
    .map(t => normDate(t.date)).sort()[0] || "";
}

function renderPositions() {
  if (!S.closedPositions) S.closedPositions = [];
  let mutated = false;
  S.positions.forEach(p => {
    const e = computePos(p);
    if (e.qty <= 0.0001 && !_achatAVenir(p)) {
      const existing = S.closedPositions.find(c => c.ticker === p.ticker);
      if (existing) {
        existing.realised  += e.realised;
        existing.totalCost += e.totalCost;
        existing.closedAt   = todayISO();
      } else {
        S.closedPositions.push({ticker:p.ticker, name:p.name, totalCost:e.totalCost, realised:e.realised, closedAt:todayISO()});
      }
      mutated = true;
    }
  });
  S.positions = S.positions.filter(p => computePos(p).qty > 0.0001 || _achatAVenir(p));
  if (mutated) persist(false);
  const body = document.getElementById("pos-body");
  const eps  = S.positions.map(p => computePos(p));
  const ti   = eps.reduce((s,e)=>s+e.inv, 0);
  const tv   = eps.reduce((s,e)=>e.val!=null?s+e.val:s, 0);
  // PER et Dividendes : colonnes montrées seulement si au moins un titre a la
  // donnée (Yahoo n'en donne que pour les actions). Avec des ETF seuls, elles
  // ne contenaient que des « n/a » ; une action qui en a les fait réapparaître.
  const avecPER = S.positions.some(p => p.type === "action" && _wsKey[p.ticker]?.trailingPE != null);
  const avecDiv = S.positions.some(p => p.type === "action" && _wsKey[p.ticker]?.divYield != null);
  document.getElementById("pos-th-per").style.display = avecPER ? "" : "none";
  document.getElementById("pos-th-div").style.display = avecDiv ? "" : "none";
  // Aucune ligne : une phrase et les deux façons de commencer (UX-13)
  if (!eps.length) {
    body.innerHTML = `<tr><td colspan="12"><div class="m-empty">${pilouVide("content", "costard")}Aucune ligne pour l'instant. Ajoute ton premier achat, ou importe un relevé de ta banque.
      <div style="margin-top:10px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
        <button type="button" class="btn btn-primary btn-sm" onclick="openAddPos()"><i class="ph ph-plus"></i> Premier achat</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="ctoOuvrirImport()"><i class="ph ph-file-arrow-down"></i> Importer un relevé</button>
      </div></div></td></tr>`;
    renderMetrics();
    return;
  }
  body.innerHTML = eps.map((e,i) => {
    const p  = S.positions[i];
    const rI = ti>0 ? e.inv/ti*100 : 0;
    const rV = (tv>0 && e.val!=null) ? e.val/tv*100 : null;
    const r  = rV!=null ? rV : rI;
    const aVenir = e.qty <= 0.0001 ? _achatAVenir(p) : "";
    return `<tr data-id="${p.id}" draggable="true" tabindex="0" title="Cliquer pour voir ses transactions ; glisser, ou Alt + flèche haut / bas, pour déplacer la ligne">
      <td>
        <div class="tk">${escHtml(p.name)}</div>
        <div class="tk2">${escHtml(p.ticker)}${aVenir ? ` <span style="color:var(--a);font-size:10px">achat prévu le ${new Date(aVenir + "T00:00").toLocaleDateString("fr-FR", {day: "numeric", month: "short"})}</span>` : ""}${p.cours==null ? ' <span title="' + (_estHorsEuro(p.ticker) ? "Cours hors euro sur cette place : choisis une cotation en euros (Positions, modifier la ligne)" : "Cours non chargé : vérifie le ticker") + '" style="color:var(--a);font-size:10px">⚠</span>' : ""}</div>
        <span class="badge ${p.type==="etf"?"be":"ba"}">${p.type==="etf"?"ETF":p.type==="crypto"?"Crypto":"Action"}</span>
      </td>
      <td class="pas-crypto">${sectorBadgeHtml(p.sector)}</td>
      <td>${fmtQte(e.qty)}</td>
      <td>${e.pru>0 ? eur3(e.pru) : "—"}</td>
      <td>${p.cours!=null ? eur3(p.cours) : '<span style="color:var(--txt3)">—</span>'}</td>
      <td>${_renderSparkline(_wsSpark[p.ticker])}</td>
      ${avecPER ? `<td>${p.type === "action" ? _renderPER(p.ticker)   : '<span style="color:var(--txt3);font-size:10px">—</span>'}</td>` : ""}
      ${avecDiv ? `<td>${p.type === "action" ? _renderYield(p.ticker) : '<span style="color:var(--txt3);font-size:10px">—</span>'}</td>` : ""}
      <td>${e.val!=null ? eur(e.val) : "—"}</td>
      <td>${eur(e.inv)}</td>
      <td class="${pcls(e.pv)}"${Math.abs(e.realised || 0) >= 0.005 ? ` title="dont réalisé (lignes déjà vendues) : ${eur(e.realised, true)} ; latent : ${e.val != null ? eur(e.val - e.inv, true) : "—"}"` : ""}>${eur(e.pv,true)}</td>
      <td class="${pcls(e.pvP)}">${pct(e.pvP)}</td>
      <td style="font-size:11px;font-family:var(--mono);font-weight:600">${pctFr(r, 1)}${rV==null?'<span style="color:var(--txt3);font-size:9px"> *</span>':""}</td>
      <td>${ebtn("editPos",p.id)}${dbtn("delPos",p.id)}</td>
    </tr>`;
  }).join("");
  _posBrancherGlisser(body);
  _posBrancherFiche(body);
  renderMetrics();
}

/* Fiche d'une ligne (demande d'un utilisateur, 30/10/2026) : un clic sur une
   position (ou Entrée sur la ligne) montre ses chiffres, puis toutes ses
   transactions et dividendes. Les chiffres viennent de computePos et
   pvAtSale, ceux du tableau : rien n'est recalculé à part. Vaut pour le PEA
   comme pour un CTO (le compte affiché, dans S). */
function _posBrancherFiche(body) {
  if (body._fiche) return;
  body._fiche = true;
  const ouvrir = e => {
    const tr = e.target.closest && e.target.closest("tr[data-id]");
    if (!tr || e.target.closest("button, a, input, select")) return false;
    openPosFiche(+tr.dataset.id);
    return true;
  };
  body.addEventListener("click", ouvrir);
  body.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.altKey && e.target.matches("tr[data-id]") && ouvrir(e)) e.preventDefault();
  });
}

function openPosFiche(id) {
  const p = (S.positions || []).find(x => x.id === id);
  if (!p) return;
  const e = computePos(p);
  const cut = todayISO();
  const txs = (S.transactions || []).filter(t => t.asset === p.ticker);
  const tk = normalizeTicker(p.ticker);
  const divs = (S.divReceived || []).filter(d => normalizeTicker(d.ticker || "") === tk);
  const ordres = txs.filter(t => (t.type === "Achat" || t.type === "Vente") && normDate(t.date) <= cut);
  const frais = ordres.reduce((s, t) => s + (t.frais || 0), 0);
  const totalDiv = divs.reduce((s, d) => s + (d.montant || 0), 0);
  const latente = e.val != null ? e.val - e.inv : null;
  const tv = S.positions.map(x => computePos(x)).reduce((s, x) => x.val != null ? s + x.val : s, 0);

  document.getElementById("pf-titre").textContent = p.name || p.ticker;
  document.getElementById("pf-sous").innerHTML = [
    `<span class="badge ${p.type === "etf" ? "be" : "ba"}">${p.type === "etf" ? "ETF" : p.type === "crypto" ? "Crypto" : "Action"}</span>`,
    `<span>${escHtml(p.ticker)}</span>`, p.isin ? `<span>${escHtml(p.isin)}</span>` : "",
    p.sector ? sectorBadgeHtml(p.sector) : ""].filter(Boolean).join("");
  const kpi = (l, v, cls, sub) => `<div class="mkpi${cls ? " " + cls : ""}"><div class="mkpi-lbl">${l}</div><div class="mkpi-val">${v}</div>${sub ? `<div class="mkpi-sub">${sub}</div>` : ""}</div>`;
  document.getElementById("pf-kpis").innerHTML = [
    kpi("Parts", fmtQte(e.qty)),
    kpi("PRU", e.pru > 0 ? eur3(e.pru) : "—"),
    kpi("Cours", p.cours != null ? eur3(p.cours) : "—"),
    kpi("Valeur", e.val != null ? eur(e.val) : "—", "", tv > 0 && e.val != null ? pctFr(e.val / tv * 100, 1) + " du compte" : ""),
    kpi("Montant investi", eur(e.inv), "", frais ? "frais payés : " + eur(frais) : ""),
    kpi("+/− latente", latente != null ? eur(latente, true) : "—", pcls(latente), e.inv > 0 && latente != null ? pct(latente / e.inv * 100) : ""),
    kpi("+/− réalisée", eur(e.realised || 0, true), Math.abs(e.realised || 0) >= 0.005 ? pcls(e.realised) : ""),
    kpi("Dividendes reçus", eur(totalDiv), "", divs.length ? divs.length + " versement" + (divs.length > 1 ? "s" : "") : ""),
  ].join("");
  const achats = ordres.filter(t => t.type === "Achat"), ventes = ordres.filter(t => t.type === "Vente");
  const premier = ordres.map(t => normDate(t.date)).sort()[0];
  document.getElementById("pf-resume").textContent = ordres.length
    ? `${achats.length} achat${achats.length > 1 ? "s" : ""}, ${ventes.length} vente${ventes.length > 1 ? "s" : ""}`
      + (premier ? `, premier achat le ${dateCourte(premier)}` : "")
      + (e.pv != null ? ` · +/− totale : ${eur(e.pv + totalDiv, true)} dividendes compris` : "")
    : "Aucun achat enregistré pour l'instant.";

  const lignes = [
    ...txs.map(t => ({ date: normDate(t.date), t })),
    ...divs.map(d => ({ date: normDate(d.date), d })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  document.getElementById("pf-ops").innerHTML = lignes.length ? lignes.map(({ date, t, d }) => {
    if (d) return `<tr>
        <td style="text-align:left">${dateCourte(date)}</td>
        <td style="text-align:left"><span class="badge" style="background:var(--g2);color:var(--g)">Dividende</span></td>
        <td>${d.qty ? fmtQte(d.qty) : "—"}</td><td>${d.ppa ? eur3(d.ppa) : "—"}</td><td>—</td>
        <td class="pos">${eur(d.montant || 0)}</td><td></td><td></td></tr>`;
    const vente = t.type === "Vente", futur = date > cut;
    const montant = vente ? brutOrdre(t) - (t.frais || 0) : brutOrdre(t) + (t.frais || 0);
    const pv = vente && !futur ? pvAtSale(t) : null;
    return `<tr class="${futur ? "pf-futur" : ""}">
        <td style="text-align:left">${dateCourte(date)}${futur ? ' <span class="badge bw">FUTUR</span>' : ""}</td>
        <td style="text-align:left">${vente ? `<span class="badge" style="background:var(--r2);color:var(--r)">Vente</span>`
          : `<span class="badge be">${escHtml(t.type)}</span>`}${txOrigineBadge(t)}</td>
        <td>${t.qty ? fmtQte(t.qty) : "—"}</td><td>${t.cours ? eur3(t.cours) : "—"}</td>
        <td>${t.frais ? eur(t.frais) : "—"}</td><td>${montant ? eur(montant) : "—"}</td>
        <td class="${pcls(pv)}">${pv != null ? eur(pv, true) : ""}</td>
        <td><button class="m-iconbtn" title="Modifier" aria-label="Modifier cette transaction" data-id="${t.id}"
          onclick="closeOv('ov-pos-fiche');editTx(+this.dataset.id)"><i class="ph ph-pencil-simple"></i></button></td></tr>`;
  }).join("") : `<tr><td colspan="8"><div class="m-empty">Aucune transaction sur cette ligne.</div></td></tr>`;

  document.getElementById("pf-modifier").onclick = () => { closeOv("ov-pos-fiche"); editPos(id); };
  document.getElementById("pf-voir-tx").onclick = () => {
    closeOv("ov-pos-fiche");
    goTab(_estCto() ? _ongletComplet("cto-tx") : "tx");
    const f = document.getElementById("tx-filter-ticker");
    if (f) { renderTx(); f.value = p.ticker; renderTx(); }
  };
  document.getElementById("ov-pos-fiche").classList.add("open");
}

/* Glisser une ligne pour changer l'ordre des positions (12/10/2026), comme les
   sections de la barre latérale : elle prend sa place sous la souris, les
   autres coulissent ; lâchée hors du tableau (ou Échap), elle revient. L'ordre
   est celui de S.positions, propre au compte affiché (PEA ou chaque CTO) ; les
   listes de titres des fenêtres (transaction, dividende…) le suivent. */
function _posBrancherGlisser(body) {
  if (body._glisser) return;   // le tbody reste, seules ses lignes sont redessinées
  body._glisser = true;
  const zone = body.closest(".card") || body;   // lâcher sur l'en-tête compte aussi
  let src = null, revenir = null;
  body.addEventListener("dragstart", e => {
    const tr = e.target.closest && e.target.closest("tr[data-id]");
    if (!tr) return;
    src = tr;
    revenir = tr.nextElementSibling;
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", tr.dataset.id); } catch (err) {}
    // Après le départ : toucher à la page pendant dragstart annule le glisser
    setTimeout(() => { if (src) src.classList.add("pos-glisse"); }, 0);
  });
  zone.addEventListener("dragover", e => {
    if (!src || !src.isConnected) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    // Positions de mise en page (offsetTop, relatif au tableau) : l'animation ne les fausse pas
    const y = e.clientY - body.closest("table").getBoundingClientRect().top;
    const ref = [...body.children].find(x => x !== src && y < x.offsetTop + x.offsetHeight / 2) || null;
    if (ref === src.nextElementSibling) return;
    const avant = new Map([...body.children].map(x => [x, x.offsetTop]));
    body.insertBefore(src, ref);
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    [...body.children].forEach(x => {
      const dy = avant.get(x) - x.offsetTop;
      if (dy && x.animate) x.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }],
                                     { duration: 160, easing: "ease-out" });
    });
  });
  zone.addEventListener("drop", e => { if (src) e.preventDefault(); });
  body.addEventListener("dragend", e => {
    const tr = src;
    src = null;
    if (!tr) return;
    tr.classList.remove("pos-glisse");
    if (!tr.isConnected) return;   // tableau redessiné pendant le glisser (cours du jour)
    if (e.dataTransfer.dropEffect === "none") { body.insertBefore(tr, revenir); return; }
    const ordre = [...body.children].map(x => x.dataset.id);
    if (ordre.join() === S.positions.map(p => String(p.id)).join()) return;
    pushUndo();
    const rang = p => { const i = ordre.indexOf(String(p.id)); return i < 0 ? ordre.length : i; };
    S.positions = [...S.positions].sort((a, b) => rang(a) - rang(b));
    persist();
  });
}

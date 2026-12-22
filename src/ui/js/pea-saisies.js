/* PEA : saisie et suppression des positions, transactions, dividendes, envies et versements. */
"use strict";

/* Modal Position — nouveau formulaire simplifié */
/* ─── Auto-completion ticker (Yahoo search) ─── */
let _searchTimer = null;
function _wireTickerSearch(opts) {
  opts = opts || {};
  const nameElId = opts.nameId || "f-name";
  const tkElId   = opts.tickerId || "f-ticker";
  const sugId    = opts.suggestId || "f-name-suggest";
  const typeElId = opts.typeId || "f-type";
  const nameEl = document.getElementById(nameElId);
  const tkEl   = document.getElementById(tkElId);
  const sug    = document.getElementById(sugId);
  const typeEl = typeElId ? document.getElementById(typeElId) : null;
  if (!nameEl || !sug) return;

  const yahooToGoogle = sym => {
    if (!sym) return "";
    if (sym.endsWith(".PA")) return "EPA:" + sym.slice(0, -3);
    if (sym.endsWith(".AS")) return "AMS:" + sym.slice(0, -3);
    if (sym.endsWith(".DE")) return "ETR:" + sym.slice(0, -3);
    if (sym.endsWith(".L"))  return "LON:" + sym.slice(0, -2);
    return sym;
  };

  const humanType = t => {
    const x = (t || "").toLowerCase();
    if (/etf|fund/.test(x))           return "ETF";
    if (/equity|stock|action/.test(x)) return "Action";
    if (/index/.test(x))              return "Indice";
    if (/future/.test(x))             return "Future";
    return "";
  };

  const peaBadge = (sym, score) => {
    if (!sym) return "";
    if (sym.endsWith(".PA")) return '<span style="background:var(--g2);color:var(--g);font-size:9px;font-weight:700;padding:1px 5px;border-radius:3px;margin-left:4px">PEA</span>';
    if (score >= 70)         return '<span style="background:var(--b2);color:var(--b);font-size:9px;font-weight:700;padding:1px 5px;border-radius:3px;margin-left:4px">EU</span>';
    return "";
  };

  const closeSuggest = () => { sug.style.display = "none"; };
  document.addEventListener("click", e => {
    if (!nameEl.contains(e.target) && !sug.contains(e.target)) closeSuggest();
  }, true);

  const renderResults = (results, loading) => {
    if (results.length === 0 && !loading) { closeSuggest(); return; }
    const rows = results.map(r => {
      const type  = humanType(r.type);
      const badge = peaBadge(r.symbol, r.peaScore);
      const parts = [r.symbol];
      if (r.exchange) parts.push(r.exchange);
      if (type)       parts.push(type);
      return `<div class="sg-item" data-sym="${escHtml(r.symbol)}" data-name="${escHtml(r.shortname)}" data-type="${escHtml((r.type||"").toLowerCase())}"
          style="padding:8px 10px;cursor:pointer;border-bottom:1px solid var(--brd);font-size:12px">
          <div style="font-weight:600;display:flex;align-items:center">
            <span style="flex:1">${escHtml(r.shortname || r.symbol)}</span>${badge}
          </div>
          <div style="font-size:10px;color:var(--txt2);font-family:var(--mono);margin-top:2px">${escHtml(parts.join(" · "))}</div>
        </div>`;
    });
    if (loading) rows.push('<div style="padding:6px 10px;font-size:10px;color:var(--txt3);font-style:italic">Recherche en ligne…</div>');
    sug.innerHTML = rows.join("");
    sug.querySelectorAll(".sg-item").forEach(item => {
      item.onmouseenter = () => item.style.background = "var(--bg3)";
      item.onmouseleave = () => item.style.background = "";
      item.onclick = () => {
        nameEl.value = item.dataset.name;
        tkEl.value   = yahooToGoogle(item.dataset.sym);
        if (typeEl && /etf|fund/i.test(item.dataset.type)) typeEl.value = "etf";
        closeSuggest();
        if (opts.apresChoix) opts.apresChoix();
      };
    });
    sug.style.display = "block";
  };

  // Compteur de séquence pour ignorer les réponses obsolètes
  let _seq = 0;

  nameEl.oninput = () => {
    const q = nameEl.value.trim();
    // Compte crypto : le catalogue (cotations en euros vérifiées), pas Yahoo,
    // qui rend d'abord les paires en dollars
    if (typeof _estCrypto === "function" && _estCrypto()) {
      const m = q.toLowerCase();
      const res = !m ? [] : CRYPTO_CATALOGUE.filter(c => c.nom.toLowerCase().includes(m) || c.sym.toLowerCase().startsWith(m))
        .map(c => ({ symbol: c.ticker, shortname: c.nom, exchange: "Crypto", type: "" }));
      renderResults(res, false);
      return;
    }
    if (q.length < 2) { closeSuggest(); return; }
    const seq = ++_seq;

    // Passe 1 — résultats locaux immédiats (index ETF/actions, sans appel Yahoo)
    (async () => {
      try {
        const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/search?q=${encodeURIComponent(q)}&local=1`, {cache:"no-store"});
        if (!r.ok || seq !== _seq) return;
        const d = await r.json();
        const results = (d.results || []).filter(x => x.symbol && x.shortname);
        renderResults(results, true);   // affiche avec indicateur "Yahoo en cours…"
      } catch(e) {}
    })();

    // Passe 2 — résultats Yahoo complets après 150 ms de debounce
    if (_searchTimer) clearTimeout(_searchTimer);
    _searchTimer = setTimeout(async () => {
      try {
        const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/search?q=${encodeURIComponent(q)}`, {cache:"no-store"});
        if (!r.ok || seq !== _seq) return;
        const d = await r.json();
        const results = (d.results || []).filter(x => x.symbol && x.shortname);
        renderResults(results, false);  // résultats finaux, sans indicateur
      } catch(e) {}
    }, 150);
  };
}

function openAddPos() {
  const fp = document.getElementById("f-pret");
  if (fp && fp.closest(".fg")) fp.closest(".fg").style.display = _pretParametre() ? "" : "none";
  ["f-name","f-ticker","f-prix","f-qty","f-frais","f-div","f-exdiv"].forEach(id=>{
    const el=document.getElementById(id); if(el) el.value="";
  });
  document.getElementById("f-type").value="action";
  document.getElementById("f-date").value=todayISO();
  document.getElementById("f-pret").checked=false;
  document.getElementById("f-pret-mt").value="";
  document.getElementById("pos-recap").style.display="none";
  document.querySelector("#ov-pos h2").textContent = "Ajouter une position";
  const btn = document.querySelector("#ov-pos .btn-primary");
  btn.textContent="Enregistrer"; btn.onclick=savePos;
  // Re-câbler oninput à chaque ouverture (robustesse)
  ["f-prix","f-qty","f-frais"].forEach(id=>{
    const el=document.getElementById(id);
    if(el){ el.oninput=updatePosRecap; }
  });
  _wireTickerSearch({ apresChoix: posCompoMaj });
  const crypto = _estCrypto();
  document.getElementById("f-name").placeholder = crypto ? "ex : Bitcoin, Ethereum…" : "ex : Airbus, BNP Paribas…";
  document.getElementById("f-ticker").placeholder = crypto ? "ex : BTC-EUR" : "ex : EPA:AIR";
  _posCompoAjout = true;
  document.getElementById("f-type").onchange = posCompoMaj;
  document.getElementById("f-ticker").oninput = posCompoMaj;
  posCompoMaj();
  document.getElementById("ov-pos").classList.add("open");
}

/* ─── « Ajouter une position » : composition d'un ETF ───
   Pour un ETF, Pilote dit s'il connaît sa composition. Sinon « Chercher
   l'ETF » la cherche sur internet (expoChercher : justETF, puis la meilleure
   source), et « Ouvrir justETF » mène à sa fiche quand il ne la trouve pas.
   Rien n'empêche d'enregistrer sans : la recherche repart à l'enregistrement. */
let _posCompoAjout = false;    // fenêtre ouverte pour un ajout, pas « Modifier la position »
function _posCompoTicker() {
  return normalizeTicker(document.getElementById("f-ticker").value || "");
}
function posCompoMaj() {
  const bloc = document.getElementById("f-compo");
  if (!bloc) return;
  const ticker = _posCompoTicker(), cle = expoCle(ticker);
  if (!_posCompoAjout || document.getElementById("f-type").value !== "etf" || !cle || !expoPeutChercher()) {
    bloc.style.display = "none";
    return;
  }
  bloc.style.display = "";
  const txt = document.getElementById("f-compo-txt");
  const bChercher = document.getElementById("f-compo-chercher"), bJustetf = document.getElementById("f-compo-je");
  bChercher.style.display = bJustetf.style.display = "none";
  bChercher.innerHTML = `<i class="ph ph-magnifying-glass"></i> ${(_expoRecherche[cle] || {}).erreur ? "Chercher à nouveau" : "Chercher l'ETF"}`;
  if (!EXPO) {
    txt.textContent = "Lecture des compositions connues…";
    expoCharger().then(posCompoMaj);
    return;
  }
  const c = expoCompo({ ticker, type: "etf", isin: "" });
  const r = _expoRecherche[cle] || {};
  if (c) {
    txt.innerHTML = `<span class="ok"><i class="ph ph-check-circle"></i> ${r.ok ? "Trouvée sur internet" : "Connue de Pilote"}</span>`
      + (c.indice ? ` : indice ${escHtml(c.indice)}` : "");
  } else if (r.enCours) {
    txt.textContent = `Recherche de ${cle} sur justETF et chez les émetteurs…`;
  } else if (r.erreur) {
    txt.innerHTML = `<span class="ko"><i class="ph ph-warning-circle"></i> Introuvable</span> (${escHtml(r.erreur)}).
      Ouvre sa fiche justETF : tu pourras recopier sa composition dans l'onglet Expositions.`;
    bChercher.style.display = bJustetf.style.display = "";
  } else {
    txt.textContent = "Pilote ne connaît pas encore cet ETF.";
    bChercher.style.display = "";
  }
}
function posCompoChercher() {
  const cle = expoCle(_posCompoTicker());
  if (!cle || !EXPO || !expoPeutChercher()) return;
  expoChercher(cle, "");
  posCompoMaj();
}
function posCompoJustetf() {
  const cle = expoCle(_posCompoTicker());
  if (cle) expoOuvrirJustetf(cle, (_expoRecherche[cle] || {}).isin, document.getElementById("f-name").value.trim());
}

function updatePosRecap() {
  const prix  = parseFloat(document.getElementById("f-prix")?.value||"") || 0;
  const qty   = parseFloat(document.getElementById("f-qty")?.value||"")  || 0;
  const frais = parseFloat(document.getElementById("f-frais")?.value||"")||0;
  const recap = document.getElementById("pos-recap");
  if (!recap) return;
  if (prix>0 && qty>0) {
    const cost = prix*qty + frais;
    const pru  = cost/qty;
    document.getElementById("pos-recap-txt").textContent =
      `PRU calculé : ${pru.toFixed(4).replace(".",",")} € · Coût total : ${cost.toFixed(2).replace(".",",")} €`;
    recap.style.display="block";
  } else {
    recap.style.display="none";
  }
}

function savePos() {
  const tickerRaw = document.getElementById("f-ticker").value.trim();
  if (!tickerRaw) return showToastModern("Ticker requis (ex : EPA:AIR)", "warn");
  const ticker = normalizeTicker(tickerRaw.toUpperCase());
  if (!ticker) return showToastModern("Ticker invalide", "warn");
  const name   = document.getElementById("f-name").value.trim();
  const prix   = parseFloat(document.getElementById("f-prix").value||"");
  const qty    = parseFloat(document.getElementById("f-qty").value||"");
  const frais  = parseFloat(document.getElementById("f-frais").value||"")||0;
  const date   = document.getElementById("f-date").value;
  const existingPos = S.positions.find(p => p.ticker === ticker);
  if (!name && !existingPos) return showToastModern("Nom requis pour un nouvel actif", "warn");
  if (isNaN(prix)||prix<=0) return showToastModern("Prix d’achat requis", "warn");
  if (isNaN(qty)||qty<=0)   return showToastModern("Quantité requise", "warn");
  if (!date) return showToastModern("Date requise", "warn");
  const pret = document.getElementById("f-pret").checked;
  const pretMt = pret ? prLireMontantPret("f-pret-mt", brutOrdre({qty, cours: prix}) + frais) : undefined;
  if (pretMt === null) return;

  // Snapshot AVANT toute mutation
  pushUndo();

  // Créer ou trouver la position par TICKER (unique)
  let pos = S.positions.find(p => p.ticker === ticker);
  if (!pos) {
    pos = {
      id: NID.pos++,
      ticker,
      name: name || ticker,
      type:      _estCrypto() ? "crypto" : document.getElementById("f-type").value,
      sector:    _estCrypto() ? null : document.getElementById("f-sector").value || null,
      cours:     null,
      dividende: parseFloat(document.getElementById("f-div").value)||0,
      exdiv:     document.getElementById("f-exdiv").value.trim()||null,
    };
    S.positions.push(pos);
  }

  // Créer la transaction associée
  const tx = {
    id:    NID.tx++,
    date,
    asset: ticker,
    type:  "Achat",
    cours: prix,
    qty,
    frais
  };
  // Payé avec le prêt : le module Prêt étudiant lit ce drapeau (prPeaOrdres),
  // et pretMontant quand le prêt n'en a payé qu'une partie
  if (pret) tx.pret = true;
  if (pretMt !== undefined) tx.pretMontant = pretMt;
  S.transactions.push(tx);

  persist();
  closeOv("ov-pos");
  renderPositions();
  renderTx();
  if (document.getElementById("pane-dash")?.classList.contains("active")) renderPerf();
  if (document.getElementById("pane-sector")?.classList.contains("active")) renderSectors();
  expoChercherInconnus(true);   // un nouvel ETF : sa composition, prête quand on ouvrira Expositions
  // Actualiser les cours immédiatement pour la nouvelle position
  applyCoursData();
  // Et sa courbe 30j, son PER, son rendement : sans ça, ils n'apparaissaient
  // qu'au rafraîchissement suivant (3 min)
  fetchSparklines();
  fetchKeystats();
}

function editPos(id) {
  const p = S.positions.find(x=>x.id===id); if(!p) return;
  /* Remplir les champs modifiables */
  document.getElementById("f-name").value   = p.name||"";
  document.getElementById("f-type").value   = p.type||"action";
  document.getElementById("f-sector").value = p.sector||"";
  document.getElementById("f-div").value    = p.dividende||"";
  document.getElementById("f-exdiv").value  = p.exdiv||"";
  /* Ticker figé */
  const tkEl = document.getElementById("f-ticker");
  tkEl.value    = p.ticker;
  tkEl.readOnly = true;
  tkEl.style.opacity = "0.5";
  /* Masquer les champs transactionnels (prix, qty, frais, date, prêt) */
  ["f-prix","f-qty","f-frais","f-date","f-pret"].forEach(id=>{
    const el=document.getElementById(id); if(el){ el.closest(".fg").style.display="none"; }
  });
  document.getElementById("pos-recap").style.display="none";
  document.querySelector("#ov-pos h2").textContent = "Modifier la position";
  _posCompoAjout = false;
  posCompoMaj();
  const btn = document.querySelector("#ov-pos .btn-primary");
  btn.textContent = "Mettre à jour";
  btn.onclick = ()=>saveEditPos(id);
  document.getElementById("ov-pos").classList.add("open");
}
function saveEditPos(id) {
  const p = S.positions.find(x=>x.id===id); if(!p) return;
  pushUndo();
  p.name      = document.getElementById("f-name").value.trim()||p.name;
  p.type      = document.getElementById("f-type").value;
  p.sector    = document.getElementById("f-sector").value || null;
  p.dividende = parseFloat(document.getElementById("f-div").value)||0;
  p.exdiv     = document.getElementById("f-exdiv").value.trim()||null;
  persist(); closeOv("ov-pos"); renderPositions(); renderDividends();
  if (document.getElementById("pane-sector")?.classList.contains("active")) renderSectors();
  fetchKeystats();   // une ligne passée d'ETF à action a maintenant un PER à charger
}


async function delPos(id) {
  const p = S.positions.find(x=>x.id===id);
  if (!(await confirmer("Supprimer la position " + (p?p.name:id) + " ?", { texte: "Ses transactions restent.", ok: "Supprimer" }))) return;
  pushUndo();
  S.positions = S.positions.filter(p=>p.id!==id);
  persist(); renderPositions();
  if (document.getElementById("pane-dash")?.classList.contains("active")) renderPerf();
}

/* Case « argent du prêt » : un dividende n'en a pas, et pour une vente ce sont
   les parts achetées avec le prêt qu'on vend. */
/* Le prêt est-il paramétré ? Sinon, la case « Payé avec l'argent du prêt »
   n'a rien à faire dans les fenêtres d'un utilisateur neuf (UX-09). */
function _pretParametre() {
  return typeof PR !== "undefined" && !!PR && !!PR.pret && prN(PR.pret.montant) > 0;
}
function _txPretSync() {
  const type = document.getElementById("t-type").value;
  document.getElementById("t-pret-fg").style.display = (type === "Dividende" || !_pretParametre()) ? "none" : "";
  document.getElementById("t-pret-lbl").textContent = type === "Vente"
    ? "Vente de parts achetées avec le prêt"
    : "Payé avec l'argent du prêt";
  document.getElementById("t-pret-mt-lbl").textContent = type === "Vente" ? "rendus au prêt" : "pris sur le prêt";
}
/* Part du prêt dans la transaction saisie : false (pas le prêt), {} (tout
   l'ordre), {pretMontant} (une partie), ou null si la saisie est refusée
   (montant hors de l'ordre, vente de plus de parts que le prêt n'en détient). */
function _txPretInput(asset, excludeId) {
  const type = document.getElementById("t-type").value;
  if (type === "Dividende" || !document.getElementById("t-pret").checked) return false;
  const t = { type,
    qty:   parseFloat(document.getElementById("t-qty").value)||0,
    cours: parseFloat(document.getElementById("t-cours").value)||0,
    frais: parseFloat(document.getElementById("t-frais").value)||0 };
  const m = prLireMontantPret("t-pret-mt", prTotalOrdre(t));
  if (m === null) return null;
  if (m !== undefined) t.pretMontant = m;
  if (type === "Vente" && !prVentePretOk(asset, t.qty * prPartOrdre(t), excludeId)) return null;
  return m !== undefined ? { pretMontant: m } : {};
}

/* Modal Transaction */
function openAddTx() {
  document.getElementById("t-date").value=todayISO();
  ["t-cours","t-qty","t-frais"].forEach(id=>document.getElementById(id).value="");
  document.getElementById("t-type").value="Achat";
  document.getElementById("t-pret").checked=false;
  document.getElementById("t-pret-mt").value="";
  _txPretSync();
  // Populate ticker select
  const sel = document.getElementById("t-asset");
  sel.innerHTML = '<option value="">— Choisir —</option>' +
    S.positions.map(p=>`<option value="${escHtml(p.ticker)}">${escHtml(p.ticker)} – ${escHtml(p.name)}</option>`).join("");
  document.getElementById("ov-tx").classList.add("open");
}
/* Contrôle d'une transaction avant de l'enregistrer : jusqu'en 4.4.20, un champ
   vide devenait 0 et une vente de plus de parts que détenues passait sans un
   mot (la ligne disparaissait, une moins-value fausse apparaissait). Rend le
   message d'erreur, ou "" si tout va bien. `ignoreId` : la transaction modifiée. */
function _txErreur(ignoreId) {
  const date  = document.getElementById("t-date").value;
  const asset = document.getElementById("t-asset").value;
  const type  = document.getElementById("t-type").value;
  const val = id => document.getElementById(id).value.trim();
  const cours = parseFloat(val("t-cours")), qty = parseFloat(val("t-qty"));
  const frais = val("t-frais") === "" ? 0 : parseFloat(val("t-frais"));
  if (!date)  return "Indique la date de l'opération.";
  if (!asset) return "Choisis le titre.";
  if (type === "Achat" || type === "Vente") {
    if (!(qty > 0))   return "La quantité doit être un nombre supérieur à 0.";
    if (!(cours > 0)) return "Le cours doit être un nombre supérieur à 0.";
  }
  if (!(frais >= 0)) return "Les frais ne peuvent pas être négatifs.";
  if (type === "Vente") {
    let detenu = 0;
    S.transactions.forEach(t => {
      if (t.id === ignoreId || t.asset !== asset || normDate(t.date) > normDate(date)) return;
      if (t.type === "Achat") detenu += t.qty || 0;
      else if (t.type === "Vente") detenu -= t.qty || 0;
    });
    if (qty > detenu + 1e-6)
      return "Tu ne détenais que " + fmtQte(Math.round(detenu * 1e6) / 1e6) + " part(s) de ce titre le " +
        new Date(date + "T00:00").toLocaleDateString("fr-FR") + " : vente impossible de " + fmtQte(qty) + ".";
  }
  return "";
}
function saveTx() {
  const date  = document.getElementById("t-date").value;
  const asset = document.getElementById("t-asset").value;
  const err = _txErreur(null);
  if (err) { showToastModern(err, "warn"); return; }
  const pret = _txPretInput(asset, null);
  if (pret === null) return;
  pushUndo();
  const tx = {
    id: NID.tx++, date, asset,
    type:  document.getElementById("t-type").value,
    cours: parseFloat(document.getElementById("t-cours").value)||0,
    qty:   parseFloat(document.getElementById("t-qty").value)||0,
    frais: parseFloat(document.getElementById("t-frais").value)||0
  };
  if (pret) Object.assign(tx, { pret: true }, pret);
  S.transactions.push(tx);
  persist(); closeOv("ov-tx"); renderPositions(); renderTx();
  if (document.getElementById("pane-dash")?.classList.contains("active")) renderPerf();
}
function editTx(id) {
  const t = S.transactions.find(x=>x.id===id); if(!t) return;
  openAddTx();
  document.getElementById("t-date").value  = t.date||"";
  const sel = document.getElementById("t-asset");
  if(![...sel.options].some(o=>o.value===t.asset)){
    const opt=document.createElement("option"); opt.value=t.asset; opt.textContent=t.asset; sel.appendChild(opt);
  }
  sel.value = t.asset;
  document.getElementById("t-type").value  = t.type||"Achat";
  document.getElementById("t-cours").value = t.cours!=null?t.cours:"";
  document.getElementById("t-qty").value   = t.qty!=null?t.qty:"";
  document.getElementById("t-frais").value = t.frais!=null?t.frais:"";
  document.getElementById("t-pret").checked = !!t.pret;
  document.getElementById("t-pret-mt").value = t.pret && t.pretMontant ? t.pretMontant : "";
  _txPretSync();
  document.querySelector("#ov-tx h2").textContent = "Modifier la transaction";
  const btn = document.querySelector("#ov-tx .btn-primary");
  btn.textContent="Mettre à jour"; btn.onclick=()=>saveEditTx(id);
}
function saveEditTx(id) {
  const date  = document.getElementById("t-date").value;
  const asset = document.getElementById("t-asset").value;
  const err = _txErreur(id);
  if (err) { showToastModern(err, "warn"); return; }
  const idx = S.transactions.findIndex(x=>x.id===id); if(idx<0) return;
  const pret = _txPretInput(asset, id);
  if (pret === null) return;
  pushUndo();
  S.transactions[idx] = {
    ...S.transactions[idx], date, asset,
    type:  document.getElementById("t-type").value,
    cours: parseFloat(document.getElementById("t-cours").value)||0,
    qty:   parseFloat(document.getElementById("t-qty").value)||0,
    frais: parseFloat(document.getElementById("t-frais").value)||0
  };
  delete S.transactions[idx].pret; delete S.transactions[idx].pretMontant;
  if (pret) Object.assign(S.transactions[idx], { pret: true }, pret);
  persist(); closeOv("ov-tx"); renderPositions(); renderTx();
  if (document.getElementById("pane-dash")?.classList.contains("active")) renderPerf();
}
async function delTx(id) {
  if (!(await confirmer("Supprimer cette transaction ?", { ok: "Supprimer" }))) return;
  pushUndo(); S.transactions=S.transactions.filter(t=>t.id!==id); persist(); renderPositions(); renderTx();
}

/* Modal Wishlist */
function openAddWish(list, type) {
  document.getElementById("w-list").value = list;
  document.getElementById("w-type").value = type||"action";
  document.getElementById("w-modal-title").textContent = "Ajouter " + (type==="etf"?"un ETF":"une action") + " à la wishlist";
  document.getElementById("w-ticker").placeholder = type==="etf"?"EPA:WPEA":"EPA:AIR";
  document.getElementById("w-name").placeholder   = type==="etf"?"ex : ETF MSCI World":"ex : Airbus";
  ["w-ticker","w-name","w-ter"].forEach(id=>document.getElementById(id).value="");
  document.getElementById("w-stars").value=3;
  document.getElementById("w-sector").value="";
  document.getElementById("w-ter-fg").style.display = type==="etf" ? "" : "none";
  _wishTerHint("");
  // editWish() detourne le bouton vers la mise a jour : on le rend a l'ajout
  const btn = document.querySelector("#ov-wish .btn-primary");
  btn.textContent = "Ajouter";
  btn.onclick = () => saveWish();
  // Auto-completion : meme systeme que pour les positions
  _wireTickerSearch({
    nameId:    "w-name",
    tickerId:  "w-ticker",
    suggestId: "w-name-suggest",
    typeId:    null,   // pas de select type dans la wishlist (deja determine par le bouton +Action / +ETF)
  });
  document.getElementById("ov-wish").classList.add("open");
}
/* Aide sous le champ des frais : dit si Yahoo prendra le relais quand il est vide */
function _wishTerHint(ticker) {
  const k = ticker && _wsKey[ticker];
  document.getElementById("w-ter-hint").textContent = (k && k.expenseRatio != null)
    ? "Laissé vide, Pilote affiche la valeur trouvée sur Internet (" + _fmtTer(k.expenseRatio * 100) + "), à vérifier."
    : "Sur la fiche de l'ETF, sous « frais courants ». Laissé vide, Pilote affiche la valeur trouvée sur Internet quand elle existe.";
}
/* Frais saisis, en % : null si vide, undefined si invalide (deja signale) */
function _wishTerInput() {
  const el = document.getElementById("w-ter");
  if (document.getElementById("w-type").value !== "etf") return null;
  if (el.validity.badInput) { showToastModern("Frais annuels : un nombre, par exemple 0,25", "warn"); return undefined; }
  if (el.value.trim() === "") return null;
  const n = parseFloat(el.value.replace(",", "."));
  if (!isFinite(n) || n < 0 || n > 5) {
    showToastModern("Frais annuels : un pourcentage entre 0 et 5 (0,25 pour 0,25 %)", "warn");
    return undefined;
  }
  return n;
}
function saveWish() {
  const tickerRaw=document.getElementById("w-ticker").value.trim().toUpperCase();
  const name  =document.getElementById("w-name").value.trim();
  if (!tickerRaw||!name) return;
  const ter = _wishTerInput();
  if (ter === undefined) return;
  // Normalize to EPA: format so getVar always matches _wsVar keys
  const ticker = normalizeTicker(tickerRaw);
  pushUndo();
  const w = {
    id:NID.wish++, ticker, name,
    stars:parseInt(document.getElementById("w-stars").value)||3,
    sector:document.getElementById("w-sector").value||"",
    list:document.getElementById("w-list").value,
    wtype:document.getElementById("w-type").value||"action"
  };
  if (ter != null) w.ter = ter;
  S.wishlist.push(w);
  persist(); closeOv("ov-wish"); renderWishlist();
}
function delWish(id) { pushUndo(); S.wishlist=S.wishlist.filter(w=>w.id!==id); persist(); renderWishlist(); }

function editWish(id) {
  const w = S.wishlist.find(x=>x.id===id); if (!w) return;
  openAddWish(w.list, w.wtype);
  document.getElementById("w-modal-title").textContent = "Modifier " + (w.wtype==="etf"?"l'ETF":"l'action");
  document.getElementById("w-name").value   = w.name   || "";
  document.getElementById("w-ticker").value = w.ticker || "";
  document.getElementById("w-stars").value  = w.stars  || 3;
  document.getElementById("w-sector").value = w.sector || "";
  document.getElementById("w-ter").value    = w.ter ?? "";
  _wishTerHint(w.ticker);
  const btn = document.querySelector("#ov-wish .btn-primary");
  btn.textContent = "Mettre à jour";
  btn.onclick = () => saveEditWish(id);
}
function saveEditWish(id) {
  const tickerRaw = document.getElementById("w-ticker").value.trim().toUpperCase();
  const name      = document.getElementById("w-name").value.trim();
  if (!tickerRaw || !name) return;
  const ter = _wishTerInput();
  if (ter === undefined) return;
  const ticker = normalizeTicker(tickerRaw);
  const idx = S.wishlist.findIndex(x=>x.id===id); if (idx<0) return;
  pushUndo();
  const w = {...S.wishlist[idx], ticker, name,
    stars:  parseInt(document.getElementById("w-stars").value) || 3,
    sector: document.getElementById("w-sector").value || ""
  };
  if (ter != null) w.ter = ter; else delete w.ter;
  S.wishlist[idx] = w;
  persist(); closeOv("ov-wish"); renderWishlist();
}

/* Modal Versement */
function openAddDepot() {
  document.getElementById("d-date").value=todayISO();
  ["d-amt","d-note"].forEach(id=>document.getElementById(id).value="");
  document.getElementById("d-retrait").checked = false;
  document.querySelector("#ov-dep h2").textContent = "Ajouter un versement";
  document.getElementById("ov-dep").classList.add("open");
}
/* Lit la fenêtre : {date, amount, note}, montant négatif pour un retrait ; null
   (avec un message qui dit quoi corriger) si la saisie ne va pas. Jusqu'en 4.4.20,
   un montant vide ou négatif était refusé sans un mot, et un retrait ne pouvait
   pas se saisir (UX-02). */
function _lireVersement() {
  const date   = document.getElementById("d-date").value;
  const brut   = parseFloat(document.getElementById("d-amt").value);
  const note   = document.getElementById("d-note").value.trim();
  if (!date) { showToastModern("Indique la date du versement.", "warn"); return null; }
  if (!(brut > 0)) { showToastModern("Montant : un nombre positif. Pour un retrait, coche « C'est un retrait ».", "warn"); return null; }
  return { date, amount: document.getElementById("d-retrait").checked ? -brut : brut, note };
}
function saveDepot() {
  const v = _lireVersement(); if (!v) return;
  const {date, amount, note} = v;
  pushUndo();
  S.depots.push({id:NID.dep++,date,amount,note});
  persist(); closeOv("ov-dep"); renderDepots(); renderMetrics(); renderPeaInfo();
}
function delDepot(id) { pushUndo(); S.depots=S.depots.filter(d=>d.id!==id); persist(); renderDepots(); renderMetrics(); renderPeaInfo(); }

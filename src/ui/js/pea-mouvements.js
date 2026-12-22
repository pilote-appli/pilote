/* PEA : dividendes reçus et prévus, plus-values réalisées, transactions. */
"use strict";

/* ─── Dividendes ─── */
function confirmDivFuture(id) {
  const d = (S.divFuture||[]).find(x=>x.id===id);
  if (!d) return;
  pushUndo();
  if (!S.divReceived) S.divReceived = [];
  if (!NID.div) NID.div = 10;
  S.divReceived.push({id: NID.div++, date: d.date, ticker: d.ticker, qty: d.qty, ppa: d.ppa, montant: d.montant, note: d.note});
  S.divFuture = (S.divFuture||[]).filter(x=>x.id!==id);
  persist(); renderDividends(); renderMetrics();
  showToast("Dividende confirmé comme reçu");
}

function renderDividends() {
  const todayS  = todayISO();

  // Dividendes reçus confirmés
  const received = (S.divReceived||[])
    .filter(d => d.date && normDate(d.date) <= todayS)
    .sort((a,b) => b.date.localeCompare(a.date));

  // divFuture : passés (date <= today) vs à venir
  const futPast = (S.divFuture||[])
    .filter(d => d.date && normDate(d.date) <= todayS)
    .sort((a,b) => b.date.localeCompare(a.date));
  const futUpcoming = (S.divFuture||[])
    .filter(d => d.date && normDate(d.date) > todayS)
    .sort((a,b) => a.date.localeCompare(b.date));

  // Total = reçus confirmés ; les estimatifs passés attendent leur ✓ (FIN-04)
  const totalRec = received.reduce((s,d)=>s+(d.montant||0),0);
  const el = document.getElementById("div-rec-total");
  if (el) el.textContent = totalRec>0 ? "Total reçu : " + eur(totalRec) : "";

  const tbody = document.getElementById("div-rec-body");
  if (tbody) {
    const mkRow = (d, mode) => {
      const pos = S.positions.find(p=>p.ticker===d.ticker);
      const nm  = pos ? pos.name : d.ticker;
      if (mode === "received") return `<tr>
        <td style="text-align:left;font-size:12px;white-space:nowrap">${dateCourte(d.date)}</td>
        <td style="text-align:left"><span style="font-weight:600">${escHtml(nm)}</span><br><span style="font-family:var(--mono);font-size:10px;color:var(--txt2)">${escHtml(d.ticker)}</span></td>
        <td>${d.qty!=null?d.qty:"\u2014"}</td>
        <td>${d.ppa!=null?eur(d.ppa):"\u2014"}</td>
        <td style="font-weight:700">${eur(d.montant)}</td>
        <td style="white-space:nowrap">${ebtn("editDiv",d.id)}${dbtn("delDiv",d.id)}</td>
      </tr>`;
      if (mode === "fut-past") return `<tr title="Estimatif dont la date est passée : clique sur ✓ pour le confirmer">
        <td style="text-align:left;font-size:12px;white-space:nowrap">${dateCourte(d.date)}</td>
        <td style="text-align:left"><span style="font-weight:600">${escHtml(nm)}</span><br><span style="font-family:var(--mono);font-size:10px;color:var(--txt2)">${escHtml(d.ticker)}</span><br><span class="badge" style="background:var(--a2);color:var(--a)">ESTIMATIF</span></td>
        <td>${d.qty!=null?d.qty:"\u2014"}</td>
        <td>${d.ppa!=null?eur(d.ppa):"\u2014"}</td>
        <td style="font-weight:700">${eur(d.montant)}</td>
        <td style="white-space:nowrap">
          <button onclick="confirmDivFuture(${d.id})" style="background:none;border:1px solid var(--g);color:var(--g);cursor:pointer;font-size:10px;padding:2px 6px;border-radius:4px;font-weight:700" title="Confirmer comme reçu"><i class="ph ph-check"></i></button>
          ${ebtn("editDivFuture",d.id)}${dbtn("delDivFuture",d.id)}
        </td>
      </tr>`;
      // fut-upcoming
      return `<tr style="opacity:.42">
        <td style="text-align:left;font-size:12px;white-space:nowrap">${dateCourte(d.date)}</td>
        <td style="text-align:left"><span style="font-weight:600">${escHtml(nm)}</span><br><span style="font-family:var(--mono);font-size:10px;color:var(--txt2)">${escHtml(d.ticker)}</span><br><span class="badge" style="background:var(--b2);color:var(--b)">PRÉVU</span></td>
        <td>${d.qty!=null?d.qty:"\u2014"}</td>
        <td>${d.ppa!=null?eur(d.ppa):"\u2014"}</td>
        <td style="font-weight:600;color:var(--txt2)">${eur(d.montant)}</td>
        <td style="white-space:nowrap">${ebtn("editDivFuture",d.id)}${dbtn("delDivFuture",d.id)}</td>
      </tr>`;
    };
    const rows = [
      ...received.map(d=>mkRow(d,"received")),
      ...futPast.map(d=>mkRow(d,"fut-past")),
      ...futUpcoming.map(d=>mkRow(d,"fut-upcoming"))
    ];
    tbody.innerHTML = rows.length ? rows.join("") :
      `<tr><td colspan="6" style="text-align:center;color:var(--txt2);padding:14px">Aucun dividende saisi</td></tr>`;
  }

  renderDivChart(received);
  renderMetrics();
}

function renderDivChart(received) {
  const c = document.getElementById("c-div");
  if (!c) return;

  // Reçus par année
  const byYearRec = {};
  received.forEach(d => {
    const y = d.date?d.date.slice(0,4):null; if (!y) return;
    byYearRec[y] = (byYearRec[y]||0) + (d.montant||0);
  });

  const allYears = Object.keys(byYearRec).sort();
  if (!allYears.length) {
    if (_ch["c-div"]) { _ch["c-div"].destroy(); delete _ch["c-div"]; }
    return;
  }
  if (_ch["c-div"]) _ch["c-div"].destroy();
  _ch["c-div"] = new Chart(c, {
    type: "bar",
    data: {
      labels: allYears,
      datasets: [
        {
          label: "Reçus (net)",
          data: allYears.map(y=>Math.round((byYearRec[y]||0)*100)/100),
          backgroundColor: "rgba(22,163,74,0.28)",
          borderColor: "#16a34a",
          borderWidth: 2,
          borderRadius: 5,
          borderSkipped: false
        }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: {display: false},
        tooltip: {callbacks:{label: ctx=>" "+eur(ctx.raw)}}
      },
      scales: {
        x: {
          ticks: {color: "#8b8072", font:{size:11, family: "Onest"}},
          grid: {display:false},
          categoryPercentage: 0.5,
          barPercentage: 0.85
        },
        y: {
          ticks: {color: "#8b8072", callback:v=>v+" \u20AC", font:{size:10, family: "Onest"}},
          grid: {color:"rgba(0,0,0,0.04)"},
          beginAtZero: true
        }
      }
    }
  });
}

/* ─── Dividendes futurs (estimatifs) ─── */
function openAddDivFuture(editId) {
  document.getElementById("divf-modal-title").textContent = editId!=null ? "Modifier le dividende estimatif" : "Ajouter un dividende estimatif";
  document.getElementById("divf-save-btn").textContent    = editId!=null ? "Mettre à jour" : "Enregistrer";
  document.getElementById("divf-save-btn").onclick        = editId!=null ? ()=>saveEditDivFuture(editId) : saveDivFuture;

  const sel = document.getElementById("df-asset");
  sel.innerHTML = "<option value=''>— Choisir —</option>" +
    S.positions.map(p=>`<option value="${escHtml(p.ticker)}">${escHtml(p.name)} (${escHtml(p.ticker)})</option>`).join("");

  if (editId!=null) {
    const d = (S.divFuture||[]).find(x=>x.id===editId);
    if (d) {
      document.getElementById("df-date").value    = d.date||"";
      sel.value = d.ticker||"";
      document.getElementById("df-qty").value     = d.qty!=null?d.qty:"";
      document.getElementById("df-ppa").value     = d.ppa!=null?d.ppa:"";
      document.getElementById("df-montant").value = d.montant!=null?d.montant:"";
      document.getElementById("df-note").value    = d.note||"";
      updateDfRecap();
    }
  } else {
    ["df-date","df-qty","df-ppa","df-montant","df-note"].forEach(id=>{
      const el=document.getElementById(id); if(el) el.value="";
    });
    document.getElementById("df-date").value = todayISO();
    document.getElementById("df-recap").style.display="none";
  }

  sel.onchange = function() {
    const pos = S.positions.find(p=>p.ticker===this.value);
    if (pos) {
      const e = computePos(pos);
      if (e.qty>0) document.getElementById("df-qty").value=e.qty;
      updateDfRecap();
    }
  };
  ["df-qty","df-ppa"].forEach(id=>{
    const el=document.getElementById(id);
    if (el) el.oninput=updateDfRecap;
  });

  document.getElementById("ov-divf").classList.add("open");
}
function updateDfRecap() {
  const qty = parseFloat(document.getElementById("df-qty").value||"")||0;
  const ppa = parseFloat(document.getElementById("df-ppa").value||"")||0;
  const recap = document.getElementById("df-recap");
  if (qty>0 && ppa>0) {
    const tot = qty*ppa;
    document.getElementById("df-recap-txt").textContent =
      `Estimé : ${tot.toFixed(2).replace(".",",")} € (${qty} × ${ppa.toFixed(4).replace(".",",")} €)`;
    recap.style.display="block";
    const mEl=document.getElementById("df-montant");
    if (mEl && !mEl.dataset.manual) mEl.value=tot.toFixed(2);
  } else {
    recap.style.display="none";
  }
}
function saveDivFuture() {
  const date    = document.getElementById("df-date").value;
  const ticker  = document.getElementById("df-asset").value;
  const qty     = parseFloat(document.getElementById("df-qty").value||"")||null;
  const ppa     = parseFloat(document.getElementById("df-ppa").value||"")||null;
  const montant = parseFloat(document.getElementById("df-montant").value||"");
  const note    = document.getElementById("df-note").value.trim();
  if (!date||!ticker) return showToastModern("Date et actif requis", "warn");
  if (isNaN(montant)||montant<=0) return showToastModern("Montant estimé requis", "warn");
  if (!S.divFuture) S.divFuture=[];
  if (!NID.divf) NID.divf=10;
  pushUndo();
  const newId=NID.divf++;
  S.divFuture.push({id:newId, date, ticker, qty, ppa, montant, note});
  persist(); closeOv("ov-divf"); renderDividends(); renderMetrics();
}
function saveEditDivFuture(id) {
  const date    = document.getElementById("df-date").value;
  const ticker  = document.getElementById("df-asset").value;
  const qty     = parseFloat(document.getElementById("df-qty").value||"")||null;
  const ppa     = parseFloat(document.getElementById("df-ppa").value||"")||null;
  const montant = parseFloat(document.getElementById("df-montant").value||"");
  const note    = document.getElementById("df-note").value.trim();
  if (!date||!ticker) return showToastModern("Date et actif requis", "warn");
  if (isNaN(montant)||montant<=0) return showToastModern("Montant estimé requis", "warn");
  const idx=(S.divFuture||[]).findIndex(x=>x.id===id);
  if (idx<0) return;
  pushUndo();
  S.divFuture[idx]={...S.divFuture[idx],date,ticker,qty,ppa,montant,note};
  persist(); closeOv("ov-divf"); renderDividends(); renderMetrics();
}
function editDivFuture(id) { openAddDivFuture(id); }
async function delDivFuture(id) {
  if (!(await confirmer("Supprimer cet estimatif ?", { ok: "Supprimer" }))) return;
  pushUndo();
  S.divFuture=(S.divFuture||[]).filter(d=>d.id!==id);
  persist(); renderDividends(); renderMetrics();
}

/* Modal dividende reçu */
function openAddDiv() {
  document.getElementById("dv-date").value = todayISO();
  const sel = document.getElementById("dv-asset");
  sel.innerHTML = "<option value=''>— Choisir —</option>" +
    S.positions.map(p=>`<option value="${escHtml(p.ticker)}">${escHtml(p.name)} (${escHtml(p.ticker)})</option>`).join("");
  ["dv-qty","dv-ppa","dv-montant","dv-note"].forEach(id=>{ const el=document.getElementById(id); if(el) { el.value=""; delete el.dataset.manual; } });
  document.getElementById("dv-recap").style.display="none";
  document.getElementById("ov-div").classList.add("open");
  // wire up auto-calc
  ["dv-qty","dv-ppa"].forEach(id => {
    const el=document.getElementById(id);
    if (el) el.oninput = updateDvRecap;
  });
  // marquer montant comme "manuel" si l'utilisateur le modifie
  const mDv = document.getElementById("dv-montant");
  if (mDv) {
    mDv.oninput = () => { mDv.dataset.manual = "1"; };
    mDv.onfocus = () => { /* rien */ };
  }
  document.getElementById("dv-asset").onchange = function() {
    const ticker = this.value;
    const pos = S.positions.find(p=>p.ticker===ticker);
    if (pos) {
      const e = computePos(pos);
      if (e.qty>0) document.getElementById("dv-qty").value = e.qty;
      if (pos.dividende>0) document.getElementById("dv-ppa").value = pos.dividende;
      updateDvRecap();
    }
  };
}
function updateDvRecap() {
  const qty = parseFloat(document.getElementById("dv-qty").value||"") || 0;
  const ppa = parseFloat(document.getElementById("dv-ppa").value||"") || 0;
  const recap = document.getElementById("dv-recap");
  if (qty>0 && ppa>0) {
    const total = qty * ppa;
    document.getElementById("dv-recap-txt").textContent =
      `Montant brut : ${total.toFixed(2).replace(".",",")} € (${qty} × ${ppa.toFixed(4).replace(".",",")} €/action) — sans prélèvements`;
    recap.style.display="block";
    // auto-fill montant field (toujours mis à jour tant que l'utilisateur ne l'a pas modifié manuellement)
    const mEl = document.getElementById("dv-montant");
    if (mEl && !mEl.dataset.manual) mEl.value = total.toFixed(2);
  } else {
    recap.style.display="none";
  }
}
function saveDiv() {
  const date    = document.getElementById("dv-date").value;
  const ticker  = document.getElementById("dv-asset").value;
  const qty     = parseFloat(document.getElementById("dv-qty").value||"")||null;
  const ppa     = parseFloat(document.getElementById("dv-ppa").value||"")||null;
  const montant = parseFloat(document.getElementById("dv-montant").value||"");
  const note    = document.getElementById("dv-note").value.trim();
  if (!date||!ticker) return showToastModern("Date et actif requis", "warn");
  if (isNaN(montant)||montant<=0) return showToastModern("Montant requis", "warn");
  if (!S.divReceived) S.divReceived=[];
  if (!NID.div) NID.div=10;
  pushUndo();
  const divId=NID.div++; S.divReceived.push({ id: divId, date, ticker, qty, ppa, montant, note });
  persist(); closeOv("ov-div"); renderDividends(); renderMetrics();
}
function delDiv(id) {
  pushUndo();
  S.divReceived = (S.divReceived||[]).filter(d=>d.id!==id);
  persist(); renderDividends(); renderMetrics();
}
function editDiv(id) {
  const d = (S.divReceived||[]).find(x=>x.id===id);
  if (!d) return;
  // Re-use the add modal in edit mode
  openAddDiv();
  document.getElementById("dv-date").value    = d.date||"";
  const sel = document.getElementById("dv-asset");
  // ensure option exists
  if (![...sel.options].some(o=>o.value===d.ticker)) {
    const opt=document.createElement("option"); opt.value=d.ticker; opt.textContent=d.ticker; sel.appendChild(opt);
  }
  sel.value = d.ticker;
  document.getElementById("dv-qty").value     = d.qty!=null?d.qty:"";
  document.getElementById("dv-ppa").value     = d.ppa!=null?d.ppa:"";
  const mDvEdit = document.getElementById("dv-montant");
  mDvEdit.value = d.montant!=null?d.montant:"";
  if (d.montant!=null) mDvEdit.dataset.manual = "1";
  document.getElementById("dv-note").value    = d.note||"";
  updateDvRecap();
  // Switch save button to update mode
  const btn = document.querySelector("#ov-div .btn-primary");
  btn.textContent = "Mettre à jour";
  btn.onclick = () => saveEditDiv(id);
}
function saveEditDiv(id) {
  const date    = document.getElementById("dv-date").value;
  const ticker  = document.getElementById("dv-asset").value;
  const qty     = parseFloat(document.getElementById("dv-qty").value||"")||null;
  const ppa     = parseFloat(document.getElementById("dv-ppa").value||"")||null;
  const montant = parseFloat(document.getElementById("dv-montant").value||"");
  const note    = document.getElementById("dv-note").value.trim();
  if (!date||!ticker) return showToastModern("Date et actif requis", "warn");
  if (isNaN(montant)||montant<=0) return showToastModern("Montant requis", "warn");
  const idx = (S.divReceived||[]).findIndex(x=>x.id===id);
  if (idx<0) return;
  pushUndo();
  S.divReceived[idx] = {...S.divReceived[idx], date, ticker, qty, ppa, montant, note};
  persist(); closeOv("ov-div"); renderDividends(); renderMetrics();
  // Reset button
  const btn = document.querySelector("#ov-div .btn-primary");
  btn.textContent="Enregistrer"; btn.onclick=saveDiv;
}

/* ─── PV réalisée sur une vente (PRU FIFO reconstruit) ─── */
function pvAtSale(vente) {
  const asset = vente.asset;
  /* Toutes les transactions sur cet actif jusqu'à cette vente, chrono */
  const txs = S.transactions
    .filter(t => t.asset===asset && normDate(t.date)<=normDate(vente.date))
    .sort((a,b)=>normDate(a.date).localeCompare(normDate(b.date)));
  let qty=0, cost=0;
  for (const t of txs) {
    if (t.type==="Achat") {
      cost += t.cours*t.qty + (t.frais||0);
      qty  += t.qty;
    } else if (t.type==="Vente") {
      const pru   = qty>0 ? cost/qty : 0;
      const basis = pru * t.qty;
      const proceeds = t.cours*t.qty - (t.frais||0);
      if (t.id===vente.id) return Math.round((proceeds-basis)*100)/100;
      /* Vente antérieure : réduire le stock */
      cost -= basis;
      qty  -= t.qty;
      if (qty<0.0001){qty=0;cost=0;}
    }
  }
  return null;
}

/* ─── Toutes les ventes réalisées (FIFO), enrichies ───
   Réplique exactement la logique de pvAtSale (PRU FIFO reconstruit) mais en un
   seul passage par actif, et renvoie pour chaque vente le détail complet. */
function realizedSales() {
  const cut = todayISO();
  const byAsset = {};
  (S.transactions || []).forEach(t => {
    if (!t.asset || normDate(t.date) > cut) return;          // ignore les ordres futurs
    (byAsset[t.asset] = byAsset[t.asset] || []).push(t);
  });
  const nameOf = (ticker) => {
    const p = (S.positions || []).find(x => x.ticker === ticker);
    if (p && p.name) return p.name;
    const c = (S.closedPositions || []).find(x => x.ticker === ticker);
    return (c && c.name) ? c.name : ticker;
  };
  const sales = [];
  Object.keys(byAsset).forEach(asset => {
    const txs = byAsset[asset].sort((a,b)=>normDate(a.date).localeCompare(normDate(b.date)));
    let qty = 0, cost = 0;
    txs.forEach(t => {
      if (t.type === "Achat") {
        cost += t.cours*t.qty + (t.frais||0);
        qty  += t.qty;
      } else if (t.type === "Vente") {
        const pru      = qty > 0 ? cost/qty : 0;
        const basis    = pru * t.qty;
        const proceeds = t.cours*t.qty - (t.frais||0);
        const pv       = Math.round((proceeds - basis) * 100) / 100;
        sales.push({
          id: t.id, date: t.date, asset, name: nameOf(asset),
          qty: t.qty, sellPrice: t.cours, frais: t.frais||0,
          pru, proceeds, pv,
          pvPct: basis > 0 ? (pv / basis) * 100 : null,
          year: (normDate(t.date) || "").slice(0, 4)
        });
        cost -= basis;
        qty  -= t.qty;
        if (qty < 0.0001) { qty = 0; cost = 0; }
      }
    });
  });
  return sales;
}

/* ─── Carte « Plus/moins-values réalisées » (onglet Performance) ───
   Total global + ventilation par année (accordéon) + détail des lignes vendues. */
function renderRealizedPnl() {
  const body  = document.getElementById("realized-body");
  const totEl = document.getElementById("realized-total");
  if (!body) return;

  const sales    = realizedSales();
  const globalPv = Math.round(sales.reduce((s,x)=>s+x.pv, 0) * 100) / 100;

  if (totEl) {
    totEl.textContent = sales.length ? eur(globalPv, true) : "—";
    totEl.className   = sales.length ? pcls(globalPv) : "";
  }

  if (!sales.length) {
    body.innerHTML = '<div style="text-align:center;color:var(--txt2);padding:18px;font-size:12px">Aucune vente réalisée pour l’instant.<br><span style="font-size:11px;color:var(--txt3)">Les plus ou moins-values apparaîtront ici dès qu’une ligne sera vendue.</span></div>';
    return;
  }

  // Regroupe par année (plus récente en premier)
  const byYear = {};
  sales.forEach(s => (byYear[s.year] = byYear[s.year] || []).push(s));
  const years = Object.keys(byYear).sort().reverse();

  body.innerHTML = years.map((y, i) => {
    const ys    = byYear[y].sort((a,b)=>normDate(b.date).localeCompare(normDate(a.date)));
    const yTot  = Math.round(ys.reduce((s,x)=>s+x.pv, 0) * 100) / 100;
    const nSell = ys.length;
    const rows  = ys.map(s => `
      <tr>
        <td style="font-family:var(--mono);color:var(--txt2);font-size:11px;white-space:nowrap">${s.date}</td>
        <td style="text-align:left;font-family:var(--font);font-weight:600">${escHtml(s.name)}</td>
        <td>${s.qty}</td>
        <td>${eur(s.sellPrice)}</td>
        <td>${eur(s.proceeds)}</td>
        <td class="${pcls(s.pv)}">${eur(s.pv, true)}</td>
        <td class="${pcls(s.pvPct)}">${s.pvPct == null ? "—" : pct(s.pvPct)}</td>
      </tr>`).join("");
    return `
    <details class="realized-year"${i === 0 ? " open" : ""} style="border:1px solid var(--brd);border-radius:var(--rad);margin-bottom:8px;overflow:hidden">
      <summary style="display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;background:var(--bg3)">
        <span class="rz-chev">▶</span>
        <span style="font-weight:800;font-size:14px">${y}</span>
        <span style="font-size:10px;color:var(--txt2);font-family:var(--mono)">${nSell} vente${nSell > 1 ? "s" : ""}</span>
        <span class="${pcls(yTot)}" style="margin-left:auto;font-family:var(--mono);font-weight:800;font-size:14px">${eur(yTot, true)}</span>
      </summary>
      <div class="tw" style="border-top:1px solid var(--brd)"><table>
        <thead><tr>
          <th>Date</th>
          <th style="text-align:left">Titre</th>
          <th>Qté</th>
          <th>Prix vente</th>
          <th>Montant net</th>
          <th>+/− €</th>
          <th>+/− %</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </details>`;
  }).join("");
}

/* ─── Transactions ─── */
function renderTx() {
  const cut = todayISO();
  const all = [...S.transactions];

  // Remplit les options des filtres (tickers et annees presents)
  const fT  = document.getElementById("tx-filter-ticker");
  const fY  = document.getElementById("tx-filter-year");
  if (fT) {
    const tickers = [...new Set(all.map(t=>t.asset).filter(Boolean))].sort();
    const cur = fT.value;
    fT.innerHTML = '<option value="">Tous les tickers</option>'
      + tickers.map(t=>`<option value="${escHtml(t)}"${t===cur?" selected":""}>${escHtml(t)}</option>`).join("");
  }
  if (fY) {
    const years = [...new Set(all.map(t=>(t.date||"").slice(0,4)).filter(Boolean))].sort().reverse();
    const cur = fY.value;
    fY.innerHTML = '<option value="">Toutes les années</option>'
      + years.map(y=>`<option value="${y}"${y===cur?" selected":""}>${y}</option>`).join("");
  }

  // Applique les filtres
  const fTicker = fT ? fT.value : "";
  const fYear   = fY ? fY.value : "";
  const fType   = (document.getElementById("tx-filter-type")||{}).value   || "";
  const fAsset  = (document.getElementById("tx-filter-asset")||{}).value  || "";
  const fSector = (document.getElementById("tx-filter-sector")||{}).value || "";

  // Helper : determine si un ticker est action ou ETF (positions ouvertes ou closes)
  const assetTypeOf = (ticker) => {
    const p = (S.positions||[]).find(x => x.ticker === ticker);
    if (p) return p.type || "action";
    const c = (S.closedPositions||[]).find(x => x.ticker === ticker);
    if (c) return c.type || "action";
    return null;
  };
  const sectorOf = (ticker) => {
    const p = (S.positions||[]).find(x => x.ticker === ticker);
    return p ? (p.sector || "") : "";
  };

  // Remplit le filtre secteur
  const fSel = document.getElementById("tx-filter-sector");
  if (fSel) {
    const usedSectors = [...new Set(all.map(t => sectorOf(t.asset)).filter(Boolean))].sort();
    const curSec = fSel.value;
    fSel.innerHTML = '<option value="">Tous secteurs</option>'
      + usedSectors.map(sid => {
          const s = sectorById(sid);
          return `<option value="${sid}"${sid===curSec?" selected":""}>${s.icon} ${s.label}</option>`;
        }).join("");
  }

  const sorted = all
    .filter(t => !fTicker || t.asset === fTicker)
    .filter(t => !fYear   || (t.date||"").startsWith(fYear))
    .filter(t => !fType   || t.type === fType)
    .filter(t => !fAsset  || assetTypeOf(t.asset) === fAsset)
    .filter(t => !fSector || sectorOf(t.asset) === fSector)
    .sort((a,b)=>normDate(b.date).localeCompare(normDate(a.date)));

  const target = document.getElementById("tx-list");
  if (sorted.length === 0) {
    target.innerHTML = '<div style="text-align:center;color:var(--txt2);padding:20px;font-size:12px">Aucune transaction ne correspond aux filtres</div>';
    return;
  }
  target.innerHTML = sorted.map(t=>{
    const pos      = S.positions.find(p=>p.ticker===t.asset);
    const label    = pos ? pos.name+" \u00B7 "+t.asset : t.asset;
    const isSell   = t.type==="Vente";
    const tot      = isSell   // montant net du relevé : brut arrondi au centime (brutOrdre)
      ? brutOrdre(t) - (t.frais||0)
      : brutOrdre(t) + (t.frais||0);
    const isFuture = normDate(t.date) > cut;
    const futureBadge = isFuture
      ? `<span class="badge bw" title="Ordre programme">FUTUR</span> `
      : "";
    /* PV sur les ventes */
    let pvHtml = "";
    if (isSell && !isFuture) {
      const pv = pvAtSale(t);
      if (pv!=null) {
        const cls = pv>=0 ? "pos" : "neg";
        const sign = pv>=0 ? "+" : "\u2212";
        pvHtml = ` <span class="${cls}" style="font-size:10px;margin-left:4px" title="Plus-value r\u00E9alis\u00E9e">${sign}${Math.abs(pv).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})}\u00A0\u20AC PV</span>`;
      }
    }
    const typeBadge = isSell
      ? `<span class="badge" style="background:var(--r2);color:var(--r)">${t.type}</span>`
      : `<span class="badge be">${t.type}</span>`;
    const pretBadge = !t.pret ? ""
      : t.pretMontant
      ? `<span class="badge" style="background:var(--accent-soft);color:var(--accent-text)" title="Dont ${eur(t.pretMontant)} ${isSell ? "rendus au" : "payés avec le"} prêt">Prêt ${eur(t.pretMontant)}</span>`
      : `<span class="badge" style="background:var(--accent-soft);color:var(--accent-text)" title="Payé avec l'argent du prêt">Prêt</span>`;
    const txSectorId   = sectorOf(t.asset);
    const txSectorHtml = txSectorId ? sectorBadgeHtml(txSectorId) : "";
    return `<div class="txr" style="${isFuture ? "opacity:.6;border-left:3px solid var(--a);padding-left:9px" : ""}">
      <span style="color:var(--txt2);font-size:10px;min-width:86px">${dateCourte(t.date)}</span>
      ${futureBadge}<span style="font-weight:600;font-size:12px;min-width:80px">${escHtml(label)}</span>
      ${typeBadge}${pretBadge}${txOrigineBadge(t)}${txFraisBadge(t)}${txSectorHtml}
      <span style="font-family:var(--mono);color:var(--txt2);font-size:10px;flex:1;text-align:right">${t.qty?fmtQte(t.qty)+"\u00A0\u00D7\u00A0"+eur3(t.cours)+(t.frais?" \u00B7 frais "+eur(t.frais):""):""}</span>
      <span style="font-family:var(--mono);font-weight:700;font-size:12px;min-width:80px;text-align:right">${tot?eur(tot):""}${pvHtml}</span>
      ${ebtn("editTx",t.id)}${dbtn("delTx",t.id)}
    </div>`;
  }).join("");
}

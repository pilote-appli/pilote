/* PEA : Wishlist et versements. */
"use strict";

/* ─── Wishlist ─── */
function setStars(id, n) {
  const w = S.wishlist.find(x=>x.id===id); if (!w) return;
  pushUndo();
  w.stars = n; persist(false);
  const el = document.getElementById("sr-"+id);
  if (el) el.innerHTML = [1,2,3,4,5].map(i=>`<span class="star${i<=n?" on":""}" onclick="setStars(${id},${i})">★</span>`).join("");
}

function getVar(ticker) {
  const key = toDotKey(ticker);
  // Try EPA:SGO format, then ticker as-is, then .PA format
  const dotKey = versYahoo(ticker);
  return _wsVar[key] || _wsVar[ticker] || _wsVar[dotKey] || null;
}

/* Tri courant de la wishlist (par tableau action/etf) */
let _wlSort = { action: {key: "stars", dir: "desc"}, etf: {key: "stars", dir: "desc"} };

function setWlSort(wtype, key) {
  const cur = _wlSort[wtype];
  if (cur.key === key) cur.dir = (cur.dir === "desc") ? "asc" : "desc";
  // Les frais se lisent du moins cher au plus cher, le reste du plus haut au plus bas
  else { cur.key = key; cur.dir = (key === "ter") ? "asc" : "desc"; }
  renderWishlist();
}

/* Frais annuels (TER) d'un ETF de la wishlist, en % : la saisie l'emporte,
   sinon la valeur Yahoo quand elle existe (null si aucune). */
function _wishTer(w) {
  if (w.ter != null) return { pct: w.ter, src: "saisie" };
  const k = _wsKey[w.ticker];
  if (k && k.expenseRatio != null) return { pct: k.expenseRatio * 100, src: "yahoo" };
  return null;
}
function _fmtTer(pct) {
  return pct.toLocaleString("fr-FR", {minimumFractionDigits: 2, maximumFractionDigits: 3}) + " %";
}
function _renderTer(w) {
  const t = _wishTer(w);
  if (!t) return '<span style="color:var(--txt3);font-size:11px" title="Frais inconnus&nbsp;: saisis-les avec le crayon">—</span>';
  if (t.src === "yahoo") return `<span title="Valeur trouvée sur Internet, à vérifier. Saisis les frais avec le crayon pour la remplacer." style="font-size:11px;font-family:var(--mono);color:var(--txt2)">${_fmtTer(t.pct)} <span style="font-size:9.5px;color:var(--txt3)">en ligne</span></span>`;
  return `<span style="font-size:11px;font-family:var(--mono);font-weight:600">${_fmtTer(t.pct)}</span>`;
}

function renderWishlist() {
  ["action","etf"].forEach(wtype => {
    const isEtf = w => w.wtype==="etf" || (!w.wtype && ["WPEA","ESE","ETZ","PANX","PAEEM","PEMS","SPEA","IGAS","EMIM","ZPRV","CW8"].some(k=>w.ticker.includes(k)));
    const sort = _wlSort[wtype];
    const items = S.wishlist
      .filter(w => w.list==="pea" && (wtype==="etf" ? isEtf(w) : !isEtf(w)))
      .sort((a,b) => {
        let va, vb;
        if (sort.key === "stars") { va = a.stars; vb = b.stars; }
        else if (sort.key === "ter") { va = _wishTer(a)?.pct; vb = _wishTer(b)?.pct; }
        else {
          // perf : w1 / m1 / y1
          const ka = getVar(a.ticker), kb = getVar(b.ticker);
          va = ka ? ka[sort.key] : null;
          vb = kb ? kb[sort.key] : null;
        }
        // Les nulls toujours en bas
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return sort.dir === "desc" ? (vb - va) : (va - vb);
      });
    // Met a jour les fleches dans les <th> cliquables
    document.querySelectorAll(`#wl-${wtype}-headers th[data-sort]`).forEach(th => {
      const k = th.dataset.sort;
      const arrow = (k === sort.key) ? (sort.dir === "desc" ? " ▼" : " ▲") : "";
      th.dataset.label = th.dataset.label || th.textContent;
      th.textContent = th.dataset.label + arrow;
    });
    const elId = "wl-pea-"+wtype;
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = items.map(w=>{
      const v = getVar(w.ticker);
      const cours = v?.cours!=null ? `<span style="font-family:var(--mono)">${v.cours.toFixed(2).replace(".",",")} €</span>` : `<span class="vz">—</span>`;
      const extraCells = (wtype === "action") ? `<td>${_renderPER(w.ticker)}</td><td>${_renderYield(w.ticker)}</td>` : `<td>${_renderTer(w)}</td>`;
      return `<tr>
        <td><div style="font-weight:600;font-size:13px">${escHtml(w.name)}</div></td>
        <td style="text-align:left"><span style="font-family:var(--mono);font-size:11px;color:var(--txt2)">${escHtml(w.ticker)}</span></td>
        <td style="text-align:left">${sectorBadgeHtml(w.sector)}</td>
        <td style="text-align:center"><div class="star-row" id="sr-${w.id}">${[1,2,3,4,5].map(n=>`<span class="star${n<=w.stars?" on":""}" onclick="setStars(${w.id},${n})">★</span>`).join("")}</div></td>
        <td>${cours}</td>
        <td>${_renderSparkline(_wsSpark[w.ticker])}</td>
        ${extraCells}
        <td>${vfmt(v?.w1)}</td>
        <td>${vfmt(v?.m1)}</td>
        <td>${vfmt(v?.y1)}</td>
        <td style="white-space:nowrap">${ebtn("editWish",w.id)}${dbtn("delWish",w.id)}</td>
      </tr>`;
    }).join("")||`<tr><td colspan="${wtype==="action" ? 12 : 11}" style="text-align:center;color:var(--txt2);padding:14px">Aucun élément</td></tr>`;
  });
}

/* ─── Dépôts ─── */
function renderDepots() {
  const rows  = (S.depots||[]).sort((a,b)=>b.date.localeCompare(a.date));
  const total = rows.reduce((s,d)=>s+(d.amount||0),0);
  document.getElementById("dep-total-lbl").textContent = "Total : "+eur(total);
  document.getElementById("dep-body").innerHTML = rows.map(d=>
    `<tr>
      <td style="text-align:left;font-size:12px;white-space:nowrap">${dateCourte(d.date)}</td>
      <td style="font-family:var(--mono);font-size:12px">${eur(d.amount)}</td>
      <td style="text-align:left;color:var(--txt2);font-size:11px">${escHtml(d.note)}</td>
      <td style="white-space:nowrap">${ebtn("editDepot",d.id)}${dbtn("delDepot",d.id)}</td>
    </tr>`
  ).join("")||`<tr><td colspan="4" style="text-align:center;color:var(--txt2);padding:14px">Aucun dépôt saisi</td></tr>`;
  renderDepPrevus();
}

/* ─── Versements prévus (S.depotsPrevus) ───
   Un versement annoncé, pas encore arrivé : à part de S.depots, pour que ni
   les espèces, ni le total déposé, ni les courbes ne le comptent. Prochain
   achat et le simulateur d'ordres s'en servent en mode « Prévisionnel ».
   Un mois de différé au plus. « Arrivé » ouvre la fenêtre de dépôt pré-remplie :
   rien ne devient un vrai dépôt sans « Enregistrer ». */
function depPrevus() {
  return (S.depotsPrevus || []).slice().sort((a, b) => a.date.localeCompare(b.date));
}
function depPrevuMax() {
  const n = new Date(), j = n.getDate();
  const d = new Date(n.getFullYear(), n.getMonth() + 1, 1);
  d.setDate(Math.min(j, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
/* Un mensuel dit arrivé en avance peut avoir son suivant à plus d'un mois :
   sa date reste acceptée quand on le modifie. */
function depPrevuLimite(d) {
  const m = depPrevuMax();
  return d && d.date > m ? d.date : m;
}
/* Versement mensuel : la même date le mois suivant. `jour` est le jour choisi
   au départ : un 31 passe au 28 février, puis revient au 31 mars. */
function depMoisSuivant(iso, jour) {
  const d = new Date(iso + "T00:00:00");
  const s = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  s.setDate(Math.min(jour || d.getDate(), new Date(s.getFullYear(), s.getMonth() + 1, 0).getDate()));
  return s.getFullYear() + "-" + String(s.getMonth() + 1).padStart(2, "0") + "-" + String(s.getDate()).padStart(2, "0");
}
function depDateFr(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", {day: "2-digit", month: "2-digit", year: "numeric"});
}
function renderDepPrevus() {
  const el = document.getElementById("dep-prevus");
  if (!el) return;
  const L = depPrevus();
  if (!L.length) { el.innerHTML = ""; return; }
  const auj = new Date(todayISO() + "T00:00:00");
  el.innerHTML = `<div class="dep-prev-t">Versements prévus
      <span class="pac-dim">pas encore sur le PEA : ni dans les espèces, ni dans le total déposé</span></div>`
    + L.map(d => {
      const j = Math.round((new Date(d.date + "T00:00:00") - auj) / 86400000);
      const quand = j > 1 ? "dans " + j + " jours" : j === 1 ? "demain" : j === 0 ? "aujourd'hui"
        : "prévu il y a " + (-j) + " jour" + (j < -1 ? "s" : "") + " : arrivé ?";
      return `<div class="dep-prev${j < 0 ? " retard" : ""}">
        <i class="ph ph-${d.mensuel ? "repeat" : "clock"}"></i><b>${eur(d.amount)}</b><span>le ${depDateFr(d.date)}</span>
        ${d.mensuel ? `<span class="m-tag">chaque mois</span>` : ""}
        <span class="pac-dim">${quand}${d.note ? " · " + escHtml(d.note) : ""}</span>
        <span style="flex:1"></span>
        <button class="btn btn-sm btn-ghost" onclick="depPrevuArrive(${d.id})"><i class="ph ph-check"></i> Arrivé</button>
        <button class="m-iconbtn" title="Modifier" aria-label="Modifier ce versement prévu" onclick="openDepPrevu(${d.id})"><i class="ph ph-pencil-simple"></i></button>
        <button class="m-iconbtn danger" title="Supprimer" aria-label="Supprimer ce versement prévu" onclick="delDepPrevu(${d.id})"><i class="ph ph-x"></i></button>
      </div>`;
    }).join("");
}
function openDepPrevu(id) {
  const d = id != null ? (S.depotsPrevus || []).find(x => x.id === id) : null;
  const inp = document.getElementById("dp-date");
  inp.max = depPrevuLimite(d);
  inp.value = d ? d.date : todayISO();
  document.getElementById("dp-amt").value  = d ? d.amount : "";
  document.getElementById("dp-note").value = d ? (d.note || "") : "";
  document.getElementById("dp-mensuel").checked = !!(d && d.mensuel);
  document.getElementById("depp-t").textContent = d ? "Modifier le versement prévu" : "Prévoir un versement";
  document.getElementById("dp-save").onclick = () => saveDepPrevu(d ? d.id : null);
  document.getElementById("ov-depp").classList.add("open");
  setTimeout(() => document.getElementById("dp-amt").focus(), 60);
}
function saveDepPrevu(id) {
  const date   = document.getElementById("dp-date").value;
  const amount = parseFloat(document.getElementById("dp-amt").value);
  const note   = document.getElementById("dp-note").value.trim();
  const mensuel = document.getElementById("dp-mensuel").checked;
  if (!date || isNaN(amount) || amount <= 0) { showToastModern("Date et montant requis", "warn"); return; }
  const lim = depPrevuLimite(id != null ? (S.depotsPrevus || []).find(x => x.id === id) : null);
  if (date > lim) { showToastModern("Un mois de différé au plus : le " + depDateFr(lim) + " au plus tard", "warn"); return; }
  pushUndo();
  S.depotsPrevus = S.depotsPrevus || [];
  // Mensuel : on garde le jour choisi (jour), pas seulement la date
  const rec = mensuel ? {mensuel: true, jour: Number(date.slice(8, 10))} : {};
  if (id != null) {
    const i = S.depotsPrevus.findIndex(x => x.id === id);
    if (i >= 0) {
      const {mensuel: _m, jour: _j, ...ancien} = S.depotsPrevus[i];
      S.depotsPrevus[i] = {...ancien, date, amount, note, ...rec};
    }
  } else {
    if (!NID.depp) NID.depp = 1;
    S.depotsPrevus.push({id: NID.depp++, date, amount, note, ...rec});
  }
  persist(); closeOv("ov-depp"); renderDepPrevus();
  if (typeof pacRender === "function") pacRender();
}
function delDepPrevu(id) {
  pushUndo();
  S.depotsPrevus = (S.depotsPrevus || []).filter(x => x.id !== id);
  persist(); renderDepPrevus();
  if (typeof pacRender === "function") pacRender();
}
/* Arrivé : la fenêtre de dépôt, pré-remplie ; à l'enregistrement, le dépôt
   rejoint S.depots et le versement prévu disparaît. */
function depPrevuArrive(id) {
  const d = (S.depotsPrevus || []).find(x => x.id === id);
  if (!d) return;
  openAddDepot();
  document.getElementById("d-date").value = d.date < todayISO() ? d.date : todayISO();
  document.getElementById("d-amt").value  = d.amount;
  document.getElementById("d-note").value = d.note || "";
  document.querySelector("#ov-dep h2").textContent = "Versement arrivé";
  const btn = document.querySelector("#ov-dep .btn-primary");
  btn.textContent = "Enregistrer le versement";
  btn.onclick = () => {
    const v = _lireVersement(); if (!v) return;
    const {date, amount, note} = v;
    pushUndo();
    S.depots.push({id: NID.dep++, date, amount, note});
    // Mensuel : le prévu passe au mois suivant au lieu de disparaître
    if (d.mensuel) d.date = depMoisSuivant(d.date, d.jour);
    else S.depotsPrevus = (S.depotsPrevus || []).filter(x => x.id !== id);
    persist(); closeOv("ov-dep"); renderDepots(); renderMetrics(); renderPeaInfo();
    if (typeof pacRender === "function") pacRender();
    if (d.mensuel) showToastModern("Versement enregistré. Le prochain est prévu le " + depDateFr(d.date), "ok");
  };
}

function editDepot(id) {
  const d = (S.depots||[]).find(x=>x.id===id); if(!d) return;
  openAddDepot();
  document.getElementById("d-date").value = d.date||"";
  document.getElementById("d-amt").value  = d.amount!=null?Math.abs(d.amount):"";
  document.getElementById("d-retrait").checked = (d.amount || 0) < 0;
  document.getElementById("d-note").value = d.note||"";
  document.querySelector("#ov-dep h2").textContent = (d.amount || 0) < 0 ? "Modifier le retrait" : "Modifier le versement";
  const btn = document.querySelector("#ov-dep .btn-primary");
  btn.textContent="Mettre à jour"; btn.onclick=()=>saveEditDepot(id);
}
function saveEditDepot(id) {
  const v = _lireVersement(); if (!v) return;
  const {date, amount, note} = v;
  const idx = (S.depots||[]).findIndex(x=>x.id===id); if(idx<0) return;
  pushUndo();
  S.depots[idx] = {...S.depots[idx], date, amount, note};
  persist(); closeOv("ov-dep"); renderDepots(); renderMetrics(); renderPeaInfo();
}

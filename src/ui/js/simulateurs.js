/* Onglet Simulateurs (section Patrimoine). */
"use strict";

/* ═══════════════════════════════════════════════════════════════════════════
   SIMULATEURS
═══════════════════════════════════════════════════════════════════════════ */
const _simChartRefs = {};

function _eurFmt(n) {
  if (!isFinite(n)) return "—";
  return n.toLocaleString("fr-FR", {maximumFractionDigits: 0}) + " €";
}

/* 1. Projection DCA — versements réguliers + intérêts composés mensuels */
function runDcaSim() {
  const start = parseFloat(document.getElementById("sim-dca-start").value) || 0;
  const amt   = parseFloat(document.getElementById("sim-dca-amt").value) || 0;
  const years = parseFloat(document.getElementById("sim-dca-years").value) || 0;
  const rate  = (parseFloat(document.getElementById("sim-dca-rate").value) || 0) / 100;
  // Taux mensuel équivalent : 7 % par an donnent bien 7 % sur douze mois
  // (taux / 12 donnait 7,23 %, FIN-13)
  const r = Math.pow(1 + rate, 1 / 12) - 1;
  const n = Math.round(years * 12);
  const labels = [], capital = [], invest = [];
  let cap = start, inv = start;
  // Point initial (t = 0)
  labels.push("0");
  capital.push(Math.round(cap));
  invest.push(Math.round(inv));
  for (let i = 1; i <= n; i++) {
    cap = cap * (1 + r) + amt;
    inv += amt;
    if (i % 12 === 0 || i === n) {
      labels.push((i / 12).toFixed(1) + " an");
      capital.push(Math.round(cap));
      invest.push(Math.round(inv));
    }
  }
  const final = capital[capital.length - 1] || 0;
  const totInv = invest[invest.length - 1] || 0;
  const gain   = final - totInv;
  document.getElementById("sim-dca-result").innerHTML = `
    <div style="display:flex;gap:2rem;flex-wrap:wrap;align-items:baseline">
      <div><div style="font-size:11px;color:var(--txt2)">Capital final</div>
        <div style="font-size:22px;font-weight:800;font-family:var(--mono);color:var(--g)">${_eurFmt(final)}</div></div>
      <div><div style="font-size:11px;color:var(--txt2)">Total investi</div>
        <div style="font-size:18px;font-weight:700;font-family:var(--mono)">${_eurFmt(totInv)}</div></div>
      <div><div style="font-size:11px;color:var(--txt2)">Gain (intérêts composés)</div>
        <div style="font-size:18px;font-weight:700;font-family:var(--mono);color:var(--g)">+${_eurFmt(gain)}</div></div>
    </div>`;
  // Chart
  if (_simChartRefs.dca) _simChartRefs.dca.destroy();
  _simChartRefs.dca = new Chart(document.getElementById("sim-dca-chart"), {
    type: "line",
    data: { labels, datasets: [
      { label: "Capital", data: capital, borderColor: "#16a34a", backgroundColor: "rgba(22,163,74,0.10)", fill: true, tension: 0.2, pointRadius: 0, borderWidth: 2 },
      { label: "Versements cumulés", data: invest, borderColor: "#2563eb", backgroundColor: "transparent", borderDash: [5,4], fill: false, tension: 0, pointRadius: 0, borderWidth: 1.5 }
    ]},
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: true, align: "end", labels: { font: {size: 10, family: "Onest"}, color: "#8b8072" }}},
      scales: { y: { ticks: { callback: v => _eurFmt(v), color: "#8b8072", font:{size:10,family: "Onest"} }, grid: { color: "rgba(0,0,0,0.04)" }}, x: { ticks:{color: "#8b8072", font:{size:10}}, grid:{color:"rgba(0,0,0,0.04)"}}}
    }
  });
}

/* 2. Objectifs long terme */
function runGoalSim() {
  const start = parseFloat(document.getElementById("sim-goal-start").value) || 0;
  const goal  = parseFloat(document.getElementById("sim-goal-amt").value) || 0;
  const month = parseFloat(document.getElementById("sim-goal-month").value) || 0;
  const rate  = (parseFloat(document.getElementById("sim-goal-rate").value) || 0) / 100;
  // Taux mensuel équivalent : 7 % par an donnent bien 7 % sur douze mois
  // (taux / 12 donnait 7,23 %, FIN-13)
  const r = Math.pow(1 + rate, 1 / 12) - 1;
  const out = document.getElementById("sim-goal-result");
  if (goal <= 0) { out.innerHTML = '<span style="color:var(--txt2)">Indique l\'objectif.</span>'; return; }
  if (start >= goal) {
    out.innerHTML = `<div style="font-size:13px;color:var(--g);font-weight:600">🎉 Objectif déjà atteint !</div>`;
    return;
  }
  if (month <= 0 && rate <= 0) {
    out.innerHTML = '<span style="color:var(--r)">Sans versements ni rendement, l\'objectif est inatteignable.</span>'; return;
  }
  let cap = start, n = 0;
  while (cap < goal && n < 12 * 100) { cap = cap * (1 + r) + month; n++; }
  if (cap < goal) { out.innerHTML = `<span style="color:var(--r)">Objectif inatteignable en moins de 100 ans à ce rythme.</span>`; return; }
  const yearsF = (n / 12).toFixed(1);
  const date = new Date(); date.setMonth(date.getMonth() + n);
  const dateStr = date.toLocaleDateString("fr-FR", {month: "long", year: "numeric"});
  out.innerHTML = `
    <div style="font-size:13px;color:var(--txt2);margin-bottom:6px">À partir de ${_eurFmt(start)}, tu atteindras ${_eurFmt(goal)} dans</div>
    <div style="font-size:24px;font-weight:800;font-family:var(--mono);color:var(--g);letter-spacing:-1px">${yearsF} années</div>
    <div style="font-size:12px;color:var(--txt2);margin-top:4px">soit en ${dateStr}</div>`;
}

/* Helpers : utiliser la valeur actuelle du portefeuille comme capital de depart */
function _currentPortfolioValue() {
  return (S.positions || []).reduce((sum, p) => {
    const e = computePos(p);
    return e.val != null ? sum + e.val : sum;
  }, 0);
}
function dcaUseCurrentValue() {
  document.getElementById("sim-dca-start").value = Math.round(_currentPortfolioValue());
  runDcaSim();
}
function goalUseCurrentValue() {
  document.getElementById("sim-goal-start").value = Math.round(_currentPortfolioValue());
  runGoalSim();
}

/* ─── Comparateur d'actifs (graphique normalise au meme capital) ─── */
const CMP_RANGES = [
  {key: "1mo",  label: "1 mois",  days: 22,    yhRange: "1mo"},
  {key: "6mo",  label: "6 mois",  days: 132,   yhRange: "6mo"},
  {key: "ytd",  label: "YTD",     days: null,  yhRange: "ytd"},
  {key: "3y",   label: "3 ans",   days: 756,   yhRange: "5y"},   // 5y daily couvre 3y
  {key: "5y",   label: "5 ans",   days: 1260,  yhRange: "5y"},
  {key: "15y",  label: "15 ans",  days: 3780,  yhRange: "max"},
];
const CMP_PALETTE = ["#7c3aed", "#ea580c", "#0d9488", "#dc2626", "#16a34a"];

let _cmpRange  = "1mo";
let _cmpHist   = {};   // {ticker: {dates, closes}}
let _cmpChart  = null;

function _renderCmpRangeButtons() {
  const wrap = document.getElementById("sim-cmp-range");
  if (!wrap) return;
  wrap.innerHTML = CMP_RANGES.map(r => `
    <button class="btn btn-sm ${r.key === _cmpRange ? "btn-primary" : ""}" type="button"
      data-rg="${r.key}" onclick="setCmpRange('${r.key}')">${r.label}</button>
  `).join("");
}
async function setCmpRange(k) {
  _cmpRange = k;
  _renderCmpRangeButtons();
  // Sauvegarde la plage choisie
  if (typeof _saveSimulators === "function") _saveSimulators();
  // Si on change de granularite Yahoo, on doit refetch
  const cfg = CMP_RANGES.find(r => r.key === k);
  if (cfg && cfg.yhRange !== _cmpHistRange) {
    const tickers = Object.keys(_cmpHist);
    if (tickers.length > 0) {
      const status = document.getElementById("sim-cmp-status");
      if (status) status.textContent = "Rechargement avec granularité daily…";
      await _fetchCmpHist(tickers, cfg.yhRange, status);
    }
  }
  _drawCmpChart();
}

async function runEtfCompare() {
  const tickers = ["sim-cmp-1","sim-cmp-2","sim-cmp-3","sim-cmp-4","sim-cmp-5"]
    .map(id => (document.getElementById(id).value || "").trim())
    .filter(Boolean);
  if (tickers.length === 0) return;
  const status = document.getElementById("sim-cmp-status");
  status.textContent = "Chargement de l'historique…";
  // On force du DAILY sur la plage choisie (max evite les donnees mensuelles
  // de Yahoo pour les longues periodes — sauf 15y ou on prend tout).
  const cfg = CMP_RANGES.find(r => r.key === _cmpRange) || CMP_RANGES[0];
  await _fetchCmpHist(tickers, cfg.yhRange, status);
  status.textContent = "Historique chargé. Choisis une plage.";
  _renderCmpRangeButtons();
  _drawCmpChart();
}

async function _fetchCmpHist(tickers, yhRange, status) {
  try {
    // « max » est désormais journalier : 16 ans suffisent pour « 15 ans »,
    // sans charger 50 ans de S&P 500 jour par jour
    const since = yhRange === "max" ? "&since=" + isoDateMinus(todayISO(), "years", 16) : "";
    const url = `http://127.0.0.1:${_PEA_PORT}/history?tickers=` + encodeURIComponent(tickers.join(",")) + "&range=" + encodeURIComponent(yhRange) + since + "&t=" + Date.now();
    const r = await fetch(url, {cache: "no-store"});
    const d = await r.json();
    if (!d.ok) { if(status) status.innerHTML = '<span style="color:var(--r)">Historique indisponible</span>'; return; }
    _cmpHist = d.history || {};
    _cmpHistRange = yhRange;
  } catch(e) {
    if(status) status.innerHTML = '<span style="color:var(--r)">Erreur : ' + e.message + '</span>';
  }
}

let _cmpHistRange = null;

function _drawCmpChart() {
  const tickers = Object.keys(_cmpHist).filter(t => _cmpHist[t] && _cmpHist[t].closes && _cmpHist[t].closes.length > 1);
  if (tickers.length === 0) return;
  const startCap = parseFloat(document.getElementById("sim-cmp-start").value) || 10000;

  const rangeCfg = CMP_RANGES.find(r => r.key === _cmpRange) || CMP_RANGES[0];
  const today = new Date();
  let cutoff;
  if (_cmpRange === "ytd") {
    cutoff = new Date(today.getFullYear(), 0, 1);
  } else {
    cutoff = new Date(); cutoff.setDate(cutoff.getDate() - (rangeCfg.days * 1.45));
  }
  const cutISO = todayISO(cutoff);

  // Filtre par ticker
  const series = {};
  tickers.forEach(t => {
    const h = _cmpHist[t];
    const filtered = [];
    for (let i = 0; i < h.dates.length; i++) {
      if (h.dates[i] >= cutISO && h.closes[i] != null) {
        filtered.push({date: h.dates[i], close: h.closes[i]});
      }
    }
    series[t] = filtered;
  });

  // *** ALIGNEMENT : tous les actifs partent du meme JOUR ***
  // On prend la PLUS TARDIVE des "premieres dates" comme date de depart commune.
  // Exemple : si WPEA n'existe que depuis 2018, et CAC depuis 2000, sur "15 ans"
  // tout le monde demarre a la 1ere date >= 2018 où WPEA a un cours.
  const validTickers = tickers.filter(t => series[t].length >= 2);
  if (validTickers.length === 0) {
    document.getElementById("sim-cmp-status").innerHTML = '<span style="color:var(--a)">Pas assez d\'historique pour cette plage.</span>';
    return;
  }
  const commonStart = validTickers
    .map(t => series[t][0].date)
    .sort()
    .pop();  // la date max = la plus tardive

  // Re-filtre toutes les series pour qu'elles commencent a commonStart
  const alignedSeries = {};
  validTickers.forEach(t => {
    alignedSeries[t] = series[t].filter(p => p.date >= commonStart);
  });

  // Union des dates restantes
  let unionDates = new Set();
  validTickers.forEach(t => alignedSeries[t].forEach(p => unionDates.add(p.date)));
  const sortedDates = [...unionDates].sort();
  if (sortedDates.length < 2) {
    document.getElementById("sim-cmp-status").innerHTML = '<span style="color:var(--a)">Pas assez d\'historique apres alignement.</span>';
    return;
  }

  // Construit les courbes : tout le monde demarre a startCap a sortedDates[0]
  const datasets = [];
  const stats = [];
  validTickers.forEach((t, i) => {
    const arr = alignedSeries[t];
    const refClose = arr[0].close;
    if (!refClose) return;
    const data = sortedDates.map(d => {
      let bestIdx = -1;
      for (let k = 0; k < arr.length; k++) {
        if (arr[k].date <= d) bestIdx = k;
        else break;
      }
      if (bestIdx < 0) return null;
      return Math.round(startCap * (arr[bestIdx].close / refClose) * 100) / 100;
    });
    const finalVal = data[data.length - 1];
    const perfPct  = ((finalVal - startCap) / startCap) * 100;
    stats.push({ticker: t, finalVal, perfPct, color: CMP_PALETTE[i % CMP_PALETTE.length]});
    datasets.push({
      label:           t,
      data,
      borderColor:     CMP_PALETTE[i % CMP_PALETTE.length],
      backgroundColor: "transparent",
      fill:            false,
      tension:         0.15,
      pointRadius:     0,
      pointHoverRadius: 4,
      borderWidth:     2,
      spanGaps:        true,
    });
  });

  // Format des labels axe X
  const fmtLabel = iso => {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m-1, d);
    if (rangeCfg.days != null && rangeCfg.days < 200)
      return dt.toLocaleDateString("fr-FR", {day:"2-digit", month:"short"});
    return dt.toLocaleDateString("fr-FR", {month:"short", year:"2-digit"});
  };
  const labels = sortedDates.map(fmtLabel);

  // Detruit l'ancien chart
  if (_cmpChart) { _cmpChart.destroy(); _cmpChart = null; }
  _cmpChart = new Chart(document.getElementById("sim-cmp-chart"), {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: {mode: "index", intersect: false},
      plugins: {
        legend: { display: true, align: "end", labels: {color: "#8b8072", font: {size: 10, family: "Onest"}, boxWidth: 14, boxHeight: 3, padding: 12}},
        tooltip: { callbacks: { label: c => " " + c.dataset.label + " : " + (c.raw||0).toLocaleString("fr-FR",{maximumFractionDigits:0}) + " €" }}
      },
      scales: {
        x: { ticks: {color: "#8b8072", maxTicksLimit:10, font:{size:10, family: "Onest"}}, grid:{color:"rgba(0,0,0,0.04)"}},
        y: { ticks: {color: "#8b8072", callback: v => v.toLocaleString("fr-FR",{maximumFractionDigits:0}) + " €", font:{size:10, family: "Onest"}}, grid:{color:"rgba(0,0,0,0.04)"}}
      }
    }
  });

  // Tableau perf en bas
  const summary = document.getElementById("sim-cmp-summary");
  stats.sort((a,b) => b.perfPct - a.perfPct);
  summary.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(160px,1fr));gap:8px">
    ${stats.map(s => `
      <div style="background:var(--bg3);border-left:3px solid ${s.color};border-radius:var(--rad);padding:8px 12px">
        <div style="font-weight:700;font-size:12px">${escHtml(s.ticker)}</div>
        <div style="font-family:var(--mono);font-size:14px;font-weight:700;color:${s.perfPct>=0?'var(--g)':'var(--r)'}">${s.perfPct>=0?"+":""}${s.perfPct.toFixed(2)} %</div>
        <div style="font-size:10px;color:var(--txt2);font-family:var(--mono)">${s.finalVal.toLocaleString("fr-FR",{maximumFractionDigits:0})} €</div>
      </div>`).join("")}
  </div>`;

  // Note si l'alignement a force une date de demarrage plus tardive
  const askedStart = sortedDates[0];
  let alignNote = "";
  if (askedStart > cutISO.slice(0,10)) {
    alignNote = ` · démarrage commun aligné au ${askedStart} (un actif n'existait pas avant)`;
  }
  document.getElementById("sim-cmp-status").textContent =
    `${validTickers.length} actifs sur ${sortedDates.length} jours · capital départ ${startCap.toLocaleString("fr-FR",{maximumFractionDigits:0})} €${alignNote}`;
}

/* ── Sauvegarde / restauration des parametres simulateurs ──────────────── */
const SIM_FIELDS = [
  "sim-dca-start","sim-dca-amt","sim-dca-years","sim-dca-rate",
  "sim-goal-start","sim-goal-amt","sim-goal-month","sim-goal-rate",
  "sim-cmp-1","sim-cmp-2","sim-cmp-3","sim-cmp-4","sim-cmp-5","sim-cmp-start",
];

let _simSaveTimer = null;
function _saveSimulators() {
  if (_simSaveTimer) clearTimeout(_simSaveTimer);
  _simSaveTimer = setTimeout(() => {
    S.uiPrefs = S.uiPrefs || {};
    const sim = {};
    SIM_FIELDS.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.value !== "") sim[id] = el.value;
    });
    sim._cmpRange = _cmpRange;
    S.uiPrefs.simulators = sim;
    persist();
    if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
      window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(()=>{});
    }
  }, 600);
}

function _restoreSimulators() {
  const sim = (S.uiPrefs && S.uiPrefs.simulators) || {};
  SIM_FIELDS.forEach(id => {
    const el = document.getElementById(id);
    if (el && sim[id] != null) el.value = sim[id];
  });
  if (sim._cmpRange && CMP_RANGES.some(r => r.key === sim._cmpRange)) {
    _cmpRange = sim._cmpRange;
  }
}

/* Reset : remet aux valeurs par defaut */
async function resetSimulators() {
  if (!(await confirmer("Réinitialiser tous les simulateurs ?", { ok: "Réinitialiser" }))) return;
  const defaults = {
    "sim-dca-start": "0",     "sim-dca-amt": "200", "sim-dca-years": "20", "sim-dca-rate": "7",
    "sim-goal-start": "0",    "sim-goal-amt": "100000", "sim-goal-month": "200", "sim-goal-rate": "7",
    "sim-cmp-1": "EPA:CW8",   "sim-cmp-2": "EPA:CAC", "sim-cmp-3": "EPA:ESE",
    "sim-cmp-4": "",          "sim-cmp-5": "",
    "sim-cmp-start": "10000",
  };
  Object.entries(defaults).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el) el.value = v;
  });
  _cmpRange = "1mo";
  _cmpHist = {}; _cmpHistRange = null;
  if (_cmpChart) { _cmpChart.destroy(); _cmpChart = null; }
  document.getElementById("sim-cmp-summary").innerHTML = "";
  document.getElementById("sim-cmp-status").textContent = "";
  _renderCmpRangeButtons();
  runDcaSim(); runGoalSim();
  // Sauve les valeurs reset
  if (S.uiPrefs) { delete S.uiPrefs.simulators; }
  _saveSimulators();
  showToastModern("Simulateurs réinitialisés", "ok");
}

/* Wire up : recalcule + sauvegarde a chaque saisie */
function _initSimulateurs() {
  _restoreSimulators();
  SIM_FIELDS.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.oninput = () => {
      if (id.startsWith("sim-dca-"))  runDcaSim();
      if (id.startsWith("sim-goal-")) runGoalSim();
      if (id === "sim-cmp-start" && (_cmpChart || Object.keys(_cmpHist).length > 0)) _drawCmpChart();
      _saveSimulators();
    };
  });
  _renderCmpRangeButtons();
  setTimeout(() => { runDcaSim(); runGoalSim(); }, 50);
}

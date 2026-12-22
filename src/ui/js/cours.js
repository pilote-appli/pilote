/* Cours de Yahoo par le serveur local, mini-courbes, PER et rendements (docs/modules/pea.md). */
"use strict";

/* ─── Serveur local Yahoo Finance (meme origine que la page) ─── */
const _PEA_PORT = location.port || "7438";
const LOCAL_COURS_URL = `http://127.0.0.1:${_PEA_PORT}/cours`;
const LOCAL_HIST_URL  = `http://127.0.0.1:${_PEA_PORT}/history`;

/* Titres vendus aujourd'hui dans un compte (PEA ou CTO) */
function tickersVendusAujourdhui(e) {
  const today = todayISO();
  return (e.transactions || []).filter(x => x.type === "Vente" && x.asset && normDate(x.date) === today)
                               .map(x => x.asset);
}

async function fetchLocalCours() {
  const tickers = [];
  S.positions.forEach(p => { if (p.ticker) tickers.push(p.ticker); });
  if (S.wishlist) S.wishlist.forEach(w => { if (w.ticker) tickers.push(w.ticker); });
  // Lignes vendues en totalité aujourd'hui : le gain du jour (dashPeaDay) a
  // besoin de leur cours du jour, et elles ne sont plus dans les positions
  tickersVendusAujourdhui(S).forEach(t => tickers.push(t));
  // Lignes cibles du « Prochain achat » : leur cours sert même sans position ni wishlist
  if (typeof pacCfg === "function") pacCfg().cibles.forEach(c => { if (c.ticker) tickers.push(c.ticker); });
  // Les comptes non affichés (le PEA pendant un CTO, les autres CTO) : leurs
  // tuiles d'accueil et leurs lignes du Patrimoine suivent les cours aussi
  if (typeof ctoAutresTickers === "function") ctoAutresTickers().forEach(t => tickers.push(t));
  // Indices de la tuile « Marchés du jour », seulement quand elle est affichée
  if (typeof dashMarchesTickers === "function") dashMarchesTickers().forEach(t => tickers.push(t));
  if (tickers.length === 0) return { prices: {}, variations: {}, frais: 0, demandes: 0 };

  const unique = [...new Set(tickers)];
  const url = LOCAL_COURS_URL + "?tickers=" + encodeURIComponent(unique.join(",")) + "&cb=" + Date.now();

  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error("Serveur local HTTP " + r.status);
  const data = await r.json();
  if (!data.ok) throw new Error(data.error || "Erreur inconnue");

  const prices     = {};
  const variations = {};

  _coursHorsEuro = new Set();
  Object.entries(data.prices).forEach(([tk, info]) => {
    const prix = info.prix;
    // Cotation hors euro (CSPX.AS en dollars, LON: en pence) : son cours n'est
    // pas compté comme des euros, la ligne passe en « cours manquant » (FIN-05)
    const horsEuro = info.devise && info.devise !== "EUR";
    if (horsEuro) {
      _coursHorsEuro.add(tk);
      _coursHorsEuro.add(tk.includes(":") ? tk.split(":")[1] : tk);
    }
    if (prix && prix > 0 && !horsEuro) {
      prices[tk] = prix;
      prices[versYahoo(tk)] = prix;
    }
    const varEntry = { name: tk, cours: info.prix, d1: info.d1, w1: info.w1, m1: info.m1, y1: info.y1, t: info.t };
    variations[tk] = varEntry;
    // also store with dotKey so getVar finds it regardless of format saved in wishlist
    variations[versYahoo(tk)] = varEntry;
  });

  // Yahoo injoignable : le serveur rend les derniers cours connus et les liste
  // dans `stale`. `frais` = cours vraiment actualises ; 0 = rien de neuf.
  const stale = new Set(data.stale || []);
  const frais = Object.keys(data.prices).filter(tk => !stale.has(tk)).length;
  // Lignes détenues (tous comptes) dont le cours n'est pas neuf : un seul titre
  // que Yahoo ne rend plus faussait la valeur sans que rien ne le dise
  const detenus = new Set(S.positions.map(p => p.ticker));
  if (typeof ctoAutresTickers === "function") ctoAutresTickers().forEach(t => detenus.add(t));
  const perimes = [...stale].filter(tk => detenus.has(tk));
  return { prices, variations, frais, demandes: unique.length, perimes };
}

/* Etat de la derniere actualisation des cours, lu par le hook de
   applyCoursData : "ok", "perime" (Yahoo injoignable, derniers cours connus)
   ou "erreur" (serveur local en panne). */
let _coursEtat = "ok";
let _coursPerimes = [];   // "partiel" : tickers détenus servis depuis le cache
let _coursHorsEuro = new Set();   // tickers dont Yahoo donne un cours hors euro (FIN-05)
function _estHorsEuro(ticker) {
  return _coursHorsEuro.has(ticker) || _coursHorsEuro.has(ticker.includes(":") ? ticker.split(":")[1] : ticker);
}

async function applyCoursData() {
  try {
    const { prices, variations, frais, demandes, perimes } = await fetchLocalCours();
    _coursPerimes = perimes || [];
    _coursEtat = (frais === 0 && demandes > 0) ? "perime" : _coursPerimes.length ? "partiel" : "ok";

    let changed = false;
    S.positions.forEach(p => {
      const dotKey = versYahoo(p.ticker);
      const bare = p.ticker.includes(":") ? p.ticker.split(":")[1] : p.ticker;
      const v = prices[p.ticker] || prices[dotKey] || prices[bare];
      if (v && v > 0) { p.cours = v; changed = true; }
      else if (_estHorsEuro(p.ticker)) { p.cours = null; changed = true; }
    });
    if (typeof ctoAppliquerCours === "function") ctoAppliquerCours(prices);

    if (Object.keys(variations).length > 0) {
      _wsVar = { ..._wsVar, ...variations };
    }

    const t = new Date().toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"});
    if (_coursEtat === "perime") {
      // Derniers cours connus : ni « mis à jour », ni « aucun ticker »
    } else if (changed) {
      S.lastUpdate = t + " (Yahoo Finance)";
    } else if (S.positions.length > 0) {
      showToast("\u26A0\uFE0F Cours reçus mais aucun ticker correspondant", "warn");
    }

    persist(false);
    renderPositions();
    renderWishlist();
    if (typeof pacRender === "function") pacRender();

  } catch(e) {
    _coursEtat = "erreur";
    console.warn("cours_server:", e.message);
    showToast("\u274C Cours indisponibles \u2014 v\u00E9rifiez la connexion Internet", "err");
  }
}

/* Renvoie la promesse du premier chargement des cours : boot() l'attend
   (5 s au plus) avant d'ouvrir la fenêtre. */
function startCoursRefresh() {
  stopCoursRefresh();
  const premier = applyCoursData();
  fetchSparklines();
  fetchKeystats();
  _coursTimer = setInterval(() => {
    applyCoursData();
    fetchSparklines();
    fetchKeystats();
  }, 3 * 60 * 1000);
  return premier;
}

/* ─── Helper SVG sparkline ─── */
function _renderSparkline(closes, width, height) {
  width  = width  || 70;
  height = height || 22;
  if (!closes || closes.length < 2) return '<span style="color:var(--txt3)">—</span>';
  const min = Math.min(...closes), max = Math.max(...closes);
  const range = (max - min) || 1;
  const stepX = width / (closes.length - 1);
  const points = closes.map((c, i) => {
    const x = (i * stepX).toFixed(1);
    const y = (height - ((c - min) / range) * (height - 4) - 2).toFixed(1);
    return x + "," + y;
  }).join(" ");
  const trend = closes[closes.length - 1] >= closes[0] ? "#16a34a" : "#dc2626";
  const fill  = closes[closes.length - 1] >= closes[0] ? "rgba(22,163,74,0.10)" : "rgba(220,38,38,0.10)";
  // Polygone rempli sous la courbe pour l'effet visuel
  const fillPts = points + ` ${width.toFixed(1)},${height} 0,${height}`;
  return `<svg width="${width}" height="${height}" style="vertical-align:middle;display:inline-block" viewBox="0 0 ${width} ${height}">
    <polygon fill="${fill}" points="${fillPts}"/>
    <polyline fill="none" stroke="${trend}" stroke-width="1.4" points="${points}"/>
  </svg>`;
}

/* ─── Helper PER seul ─── */
/* Nombre à la française (« 17,3 » et non « 17.3 ») */
function _frNum(n, dec) {
  return n.toLocaleString("fr-FR", {minimumFractionDigits: dec, maximumFractionDigits: dec});
}

function _renderPER(ticker) {
  const k = _wsKey[ticker];
  if (!k || k.trailingPE == null) return '<span style="color:var(--txt3);font-size:11px">—</span>';
  const tooltip = [
    "PER (trailing 12m) : " + _frNum(k.trailingPE, 1),
    "Forward PER : "        + (k.forwardPE != null ? _frNum(k.forwardPE, 1) : "?"),
    "Plus haut 52s : "      + (k.fiftyTwoWeekHigh != null ? _frNum(k.fiftyTwoWeekHigh, 2) + " " + (k.currency||"") : "?"),
    "Plus bas 52s : "       + (k.fiftyTwoWeekLow  != null ? _frNum(k.fiftyTwoWeekLow, 2)  + " " + (k.currency||"") : "?"),
    "Capitalisation : "     + (k.marketCap != null ? _frNum(k.marketCap/1e9, 2) + " Md " + (k.currency||"") : "?"),
  ].join("\n");
  return `<span title="${tooltip.replace(/"/g,'&quot;')}" style="font-size:11px;font-family:var(--mono);font-weight:600">${_frNum(k.trailingPE, 1)}</span>`;
}

/* ─── Helper dividend yield seul ─── */
function _renderYield(ticker) {
  const k = _wsKey[ticker];
  if (!k || k.divYield == null) return '<span style="color:var(--txt3);font-size:11px">—</span>';
  const pct = k.divYield * 100;
  return `<span title="Rendement annuel du dividende" style="font-size:11px;font-family:var(--mono);font-weight:600;color:var(--p)">${_frNum(pct, 2)}&nbsp;%</span>`;
}

/* ─── Fetch sparklines (positions + wishlist actions/ETF) ─── */
async function fetchSparklines() {
  const tickers = new Set();
  (S.positions || []).forEach(p => p.ticker && tickers.add(p.ticker));
  (S.wishlist  || []).forEach(w => w.ticker && tickers.add(w.ticker));
  if (tickers.size === 0) return;
  try {
    const url = `http://127.0.0.1:${_PEA_PORT}/sparkline?tickers=` + encodeURIComponent([...tickers].join(",")) + "&t=" + Date.now();
    const r = await fetch(url, {cache: "no-store"});
    if (!r.ok) return;
    const d = await r.json();
    if (!d.ok) return;
    Object.entries(d.sparklines || {}).forEach(([tk, closes]) => { _wsSpark[tk] = closes; });
    if (typeof renderPositions === "function") renderPositions();
    if (typeof renderWishlist  === "function") renderWishlist();
  } catch(e) { console.warn("sparkline:", e.message); }
}

/* ─── Fetch keystats (PER, yield des actions ; frais des ETF de la wishlist) ─── */
async function fetchKeystats() {
  const tickers = new Set();
  (S.positions || []).forEach(p => { if (p.ticker && p.type === "action") tickers.add(p.ticker); });
  (S.wishlist  || []).forEach(w => { if (w.ticker) tickers.add(w.ticker); });
  if (tickers.size === 0) return;
  try {
    const url = `http://127.0.0.1:${_PEA_PORT}/keystats?tickers=` + encodeURIComponent([...tickers].join(",")) + "&t=" + Date.now();
    const r = await fetch(url, {cache: "no-store"});
    if (!r.ok) return;
    const d = await r.json();
    if (!d.ok) return;
    Object.entries(d.keystats || {}).forEach(([tk, info]) => { _wsKey[tk] = info; });
    if (typeof renderPositions === "function") renderPositions();
    if (typeof renderWishlist  === "function") renderWishlist();
  } catch(e) { console.warn("keystats:", e.message); }
}

function stopCoursRefresh() {
  if (_coursTimer) { clearInterval(_coursTimer); _coursTimer = null; }
}


/* ─── Toast messages ─── */
function showToast(msg, type) {
  const b = document.getElementById("sbadge");
  b.textContent = msg;
  b.style.background = type === "err" ? "var(--r)" : type === "warn" ? "var(--a)" : "var(--g)";
  b.classList.add("show");
  setTimeout(() => {
    b.classList.remove("show");
    b.textContent = "\u2713 Sauvegardé";
    b.style.background = "var(--g)";
  }, 4000);
}

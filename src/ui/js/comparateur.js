/* Section Simulateurs, onglet « Comparer » : actifs et comptes sur une même courbe (docs/modules/simulateurs.md). */
"use strict";

/* Six couleurs au plus, vérifiées en clair et en sombre (contraste, daltonisme).
   Un actif garde la sienne quand on en retire un autre. */
const CMP_COULEURS = ["#7c3aed", "#ea580c", "#0d9488", "#2563eb", "#ca8a04", "#db2777"];
const CMP_MAX = CMP_COULEURS.length;
const CMP_PERIODES = [["1mo", "1M", "months", 1], ["6mo", "6M", "months", 6], ["ytd", "YTD"], ["1y", "1 an", "years", 1],
  ["3y", "3 ans", "years", 3], ["5y", "5 ans", "years", 5], ["10y", "10 ans", "years", 10], ["15y", "15 ans", "years", 15]];

const _cmpHist = {};       // ticker -> {dates, closes}, dividendes réinvestis, 16 ans
let _cmpChart = null, _cmpDessin = null, _cmpSeq = 0, _cmpTout = false;

function cmpNom(a) {
  if (a.c === "pea") return "Mon PEA";
  if (a.c) { const c = ctoCompte(a.c); return c ? (c.crypto ? "Ma crypto" : "Mon " + ctoNomSection(c)) : "Compte supprimé"; }
  return rtNomCourt(a.n || a.s);
}
/** Les noms à l'écran ; deux noms courts égaux : le ticker les distingue. */
function _cmpNoms(actifs) {
  const n = actifs.map(cmpNom);
  return n.map((x, i) => n.filter(y => y === x).length > 1 && actifs[i].s ? x + " (" + actifs[i].s.split(".")[0] + ")" : x);
}
const _cmpCle = a => a.c ? "c:" + a.c : a.s;

function cmpOuvrir() { cmpRemplir(); }

function cmpRemplir() {
  const p = smPrefs().comparer;
  rtChamp(document.getElementById("cmp-champ"), {
    placeholder: "Ajoute un actif : un nom suffit (Airbus, or, MSCI World…)", choisir: cmpAjouter });
  [["cmp-capital", "capital"], ["cmp-versement", "versement"]].forEach(([id, k]) => {
    const el = document.getElementById(id);
    el.value = p[k];
    el.oninput = () => { p[k] = Math.max(0, +el.value || 0); _cmpTracer(); smSauver(); };
  });
  const per = document.getElementById("cmp-periode");
  per.innerHTML = CMP_PERIODES.map(x => `<button type="button" data-k="${x[0]}">${x[1]}</button>`).join("");
  per.querySelectorAll("button").forEach(b => {
    b.onclick = () => { p.periode = b.dataset.k; _cmpPeriode(); _cmpTracer(); smSauver(); };
  });
  _cmpPeriode();
  smBarre("comparer");
  _cmpCompleterNoms();
  cmpActualiser();
}
function _cmpPeriode() {
  const k = smPrefs().comparer.periode;
  document.querySelectorAll("#cmp-periode button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.k === k)));
}

/** Les actifs repris de l'ancien comparateur n'avaient que leur ticker. */
async function _cmpCompleterNoms() {
  const sans = smPrefs().comparer.actifs.filter(a => a.s && a.n === a.s);
  if (!sans.length) return;
  try {
    const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/titres?noms=${encodeURIComponent(sans.map(a => a.s).join(","))}`, { cache: "no-store" });
    const d = await r.json();
    let vu = false;
    sans.forEach(a => { if (d.noms && d.noms[a.s]) { a.n = d.noms[a.s]; vu = true; } });
    if (vu) { smSauver(); cmpActualiser(); }
  } catch (e) {}
}

function cmpAjouter(a) {
  const l = smPrefs().comparer.actifs;
  if (l.some(x => _cmpCle(x) === _cmpCle(a))) { showToastModern("Déjà dans la comparaison", "warn"); return; }
  if (l.length >= CMP_MAX) { showToastModern(`${CMP_MAX} actifs au plus : retires-en un d'abord`, "warn"); return; }
  const prises = l.map(x => x.coul);
  l.push(Object.assign({}, a, { coul: CMP_COULEURS.findIndex((_, i) => !prises.includes(i)) }));
  smSauver();
  cmpActualiser();
}
function cmpRetirer(cle) {
  const p = smPrefs().comparer;
  p.actifs = p.actifs.filter(x => _cmpCle(x) !== cle);
  smSauver();
  cmpActualiser();
}

/** Ce qu'on ajoute en un clic : ses comptes, ses lignes, sa wishlist. */
function _cmpMesTitres() {
  const vis = _modulesVisibles(), out = [], vus = new Set();
  const ajouter = (l, groupe) => (l || []).forEach(p => {
    const s = p.ticker ? versYahoo(p.ticker) : "";
    if (!s || vus.has(s)) return;
    vus.add(s);
    out.push({ s, n: p.name || p.ticker, groupe });
  });
  if (vis.has("sec-pea")) ajouter((S.positions || []).map(p => ({ p, v: computePos(p).val || 0 })).sort((a, b) => b.v - a.v).map(x => x.p), "titres");
  if (vis.has("sec-cto")) ctoComptesTitres().forEach(c => ajouter(c.positions, "titres"));
  if (vis.has("sec-crypto") && cryptoCompte()) ajouter(cryptoCompte().positions, "titres");
  if (vis.has("sec-pea")) ajouter(S.wishlist, "wishlist");
  if (vis.has("sec-cto")) ctoComptesTitres().forEach(c => ajouter(c.wishlist, "wishlist"));
  return out;
}

function _cmpPuces() {
  const p = smPrefs().comparer, noms = _cmpNoms(p.actifs);
  const box = document.getElementById("cmp-actifs");
  box.innerHTML = p.actifs.map((a, i) => `<span class="sim-puce on" title="${escHtml(a.n || noms[i])}">
      <i class="sim-pt" style="background:${CMP_COULEURS[a.coul] || CMP_COULEURS[0]}"></i>${escHtml(noms[i])}
      <button type="button" data-i="${i}" aria-label="Retirer ${escHtml(noms[i])}"><i class="ph ph-x"></i></button></span>`).join("");
  box.querySelectorAll("button").forEach(b => { b.onclick = () => cmpRetirer(_cmpCle(p.actifs[+b.dataset.i])); });

  const pris = new Set(p.actifs.map(_cmpCle));
  const choix = smComptes().map(c => ({ c: c.id })).filter(a => !pris.has(_cmpCle(a)));
  const titres = _cmpMesTitres().filter(a => !pris.has(a.s));
  const peu = titres.length > 7 ? 5 : 7;                 // une ligne, et jamais « 1 autre »
  const montres = _cmpTout ? titres : titres.slice(0, peu);
  const puce = (a, i, t) => `<button type="button" class="sim-puce" data-t="${t}" data-i="${i}" title="${escHtml(a.n || "")}"><i class="ph ph-plus"></i>${escHtml(cmpNom(a))}</button>`;
  const rapides = document.getElementById("cmp-rapides");
  rapides.innerHTML =
    (choix.length ? `<div class="sim-rapide"><span class="sim-lbl">Mes comptes</span><div class="sim-puces">${choix.map((a, i) => puce(a, i, "c")).join("")}</div></div>` : "")
    + (titres.length ? `<div class="sim-rapide"><span class="sim-lbl">Mes titres</span><div class="sim-puces">${montres.map((a, i) => puce(a, i, "s")).join("")}
        ${titres.length > peu ? `<button type="button" class="btn btn-ghost btn-sm" data-tout>${_cmpTout ? "Réduire" : "Voir les " + (titres.length - peu) + " autres"}</button>` : ""}</div></div>` : "");
  rapides.querySelectorAll("[data-t]").forEach(b => {
    b.onclick = () => { const a = (b.dataset.t === "c" ? choix : montres)[+b.dataset.i]; cmpAjouter(a.c ? { c: a.c } : { s: a.s, n: a.n }); };
  });
  const tout = rapides.querySelector("[data-tout]");
  if (tout) tout.onclick = () => { _cmpTout = !_cmpTout; _cmpPuces(); };
}

/* ═══ Données ═══ */
async function _cmpCharger(s) {
  if (_cmpHist[s]) return _cmpHist[s];
  const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/history?tickers=${encodeURIComponent(s)}&range=max&since=${isoDateMinus(todayISO(), "years", 16)}&dividendes=1`, { cache: "no-store" });
  const d = await r.json(), h = d.ok && d.history && d.history[s];
  if (!h || !h.closes || h.closes.length < 2) return null;
  const dates = [], closes = [];
  h.dates.forEach((x, i) => { if (h.closes[i] > 0) { dates.push(normDate(x)); closes.push(h.closes[i]); } });
  return (_cmpHist[s] = { dates, closes });
}

/** Un compte ramené à un « cours » : le rendement de chaque jour, sans l'effet
    des versements. Un versement compte dès le matin, un retrait (ou, sur un
    CTO, une vente) le soir : une vente au-dessus du cours de la veille ne
    fausse rien. serie : [{date, val}], flux : [{date, amount}]. */
function cmpIndice(serie, flux) {
  const f = flux.map(x => ({ date: normDate(x.date), amount: x.amount })).sort((a, b) => a.date.localeCompare(b.date));
  const dates = [], closes = [];
  let ind = 100, prec = null, k = 0;
  serie.forEach(p => {
    const d = normDate(p.date);
    let entre = 0, sort = 0;
    for (; k < f.length && f[k].date <= d; k++) { if (f[k].amount > 0) entre += f[k].amount; else sort -= f[k].amount; }
    if (prec == null) { if (!(p.val > 0)) return; }
    else if (prec + entre > 0.01 && p.val + sort > 0) ind *= (p.val + sort) / (prec + entre);
    prec = p.val;
    dates.push(d); closes.push(ind);
  });
  return dates.length > 1 ? { dates, closes } : null;
}
async function _cmpCompte(id) {
  if (id === "pea") {
    const s = await perfSeriesAsync();
    return s ? cmpIndice(s, _fluxCompte(S.transactions)) : null;
  }
  if (!ctoCompte(id)) return null;
  let s = dashCtoSerie(id);
  if (s === undefined) { await _dashCtoHistP[id]; s = dashCtoSerie(id); }
  return s ? cmpIndice(s, ctoDepotsDeduits(ctoCompte(id))) : null;
}

async function cmpActualiser() {
  const moi = ++_cmpSeq, actifs = smPrefs().comparer.actifs.slice();
  _cmpPuces();
  const etat = document.getElementById("cmp-etat");
  if (actifs.length) etat.textContent = "Chargement de l'historique…";
  const donnees = await Promise.all(actifs.map(a => (a.c ? _cmpCompte(a.c) : _cmpCharger(a.s)).catch(() => null)));
  if (moi !== _cmpSeq) return;
  _cmpDessin = { actifs, donnees };
  _cmpTracer();
}

/** Valeur, à chaque date, d'un capital de départ et d'un versement tous les
    mois (le même jour du mois, au dernier cours connu). */
function cmpValeurs(h, dates, capital, versement) {
  const prix = d => _benchPriceAt(h, d);
  const debut = dates[0], fin = dates[dates.length - 1];
  let parts = capital / prix(debut), verse = capital, n = 1, suivant = versement > 0 ? cmpPlusMois(debut, n) : "";
  const vals = [], verses = [];
  dates.forEach(d => {
    while (suivant && suivant <= d && suivant <= fin) { parts += versement / prix(suivant); verse += versement; suivant = cmpPlusMois(debut, ++n); }
    vals.push(parts * prix(d));
    verses.push(verse);
  });
  return { vals, verses, verse, perf: prix(fin) / prix(debut) - 1 };
}
/** AAAA-MM-JJ + n mois ; le 31 devient le dernier jour d'un mois plus court. */
function cmpPlusMois(iso, n) {
  const [a, m, j] = iso.split("-").map(Number);
  const dernier = new Date(a, m - 1 + n + 1, 0).getDate();
  return todayISO(new Date(a, m - 1 + n, Math.min(j, dernier)));
}

function _cmpTracer() {
  if (!_cmpDessin) return;
  const p = smPrefs().comparer, noms = _cmpNoms(_cmpDessin.actifs);
  const etat = document.getElementById("cmp-etat"), graphe = document.getElementById("cmp-graphe");
  const table = document.getElementById("cmp-table"), note = document.getElementById("cmp-note");
  const l = _cmpDessin.actifs.map((a, i) => ({ a, nom: noms[i], h: _cmpDessin.donnees[i], coul: CMP_COULEURS[a.coul] || CMP_COULEURS[0] }));
  const sans = l.filter(x => !x.h), ok = l.filter(x => x.h);
  const vide = msg => {
    if (_cmpChart) { _cmpChart.destroy(); _cmpChart = null; }
    graphe.hidden = true; table.innerHTML = ""; note.textContent = ""; etat.textContent = msg;
  };
  if (!l.length) return vide("Ajoute un premier actif : la courbe apparaît tout de suite.");
  if (!ok.length) return vide("Historique indisponible pour l'instant. Vérifie ta connexion à internet.");
  if (!(p.capital > 0 || p.versement > 0)) return vide("Indique un capital de départ ou un versement par mois.");

  // Départ commun : le début de la période, ou le premier cours du plus jeune
  const per = CMP_PERIODES.find(x => x[0] === p.periode) || CMP_PERIODES[5], auj = todayISO();
  const voulu = per[0] === "ytd" ? (+auj.slice(0, 4) - 1) + "-12-31" : isoDateMinus(auj, per[2], per[3]);
  const jeune = ok.reduce((m, x) => x.h.dates[0] > m.h.dates[0] ? x : m, ok[0]);
  const debut = jeune.h.dates[0] > voulu ? jeune.h.dates[0] : voulu;
  const toutes = new Set([debut]);
  ok.forEach(x => x.h.dates.forEach(d => { if (d > debut) toutes.add(d); }));
  let dates = [...toutes].sort();
  if (dates.length < 2) return vide("Pas assez d'historique sur cette période.");
  // 500 points suffisent à l'écran ; le premier et le dernier restent
  const pas = Math.ceil(dates.length / 500);
  if (pas > 1) dates = dates.filter((_, i) => i === 0 || (dates.length - 1 - i) % pas === 0);

  graphe.hidden = false;
  const capital = p.capital || 0;
  const res = ok.map(x => Object.assign({}, x, cmpValeurs(x.h, dates, capital, p.versement || 0)));
  const fr = iso => new Date(iso + "T00:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const jours = (new Date(dates[dates.length - 1]) - new Date(debut)) / 864e5;
  const coupe = (new Date(debut) - new Date(voulu)) / 864e5 > 7;
  etat.textContent = `Du ${fr(debut)} au ${fr(dates[dates.length - 1])}.`
    + (coupe ? ` Départ commun plus tardif : pas d'historique avant pour ${jeune.nom}.` : "")
    + (sans.length ? ` Sans historique : ${sans.map(x => x.nom).join(", ")}.` : "");

  const col = carnetChartColors(), court = jours < 250;
  const ds = res.map(x => ({ label: x.nom, data: x.vals, borderColor: x.coul, backgroundColor: "transparent", fill: false,
                             tension: 0.1, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2 }));
  if (p.versement > 0) ds.push({ label: "Versé", data: res[0].verses, borderColor: col.txt2, backgroundColor: "transparent", fill: false,
                                 borderDash: [4, 4], pointRadius: 0, pointHoverRadius: 4, borderWidth: 1.3 });
  if (_cmpChart) _cmpChart.destroy();
  _cmpChart = new Chart(document.getElementById("cmp-chart"), {
    type: "line",
    data: { labels: dates, datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: true, align: "end", labels: { font: { size: 11 }, padding: 14 } },
        tooltip: { itemSort: (a, b) => b.raw - a.raw,
          callbacks: { title: it => it.length ? fr(dates[it[0].dataIndex]) : "", label: c => ` ${c.dataset.label} : ${smEur(c.raw)}` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 9, maxRotation: 0, font: { size: 10.5 },
             callback: (v, i) => new Date(dates[i] + "T00:00:00").toLocaleDateString("fr-FR", court ? { day: "numeric", month: "short" } : { month: "short", year: "2-digit" }) } },
        y: { ticks: { maxTicksLimit: 6, font: { size: 10.5 }, callback: v => smEur(v) } },
      },
    },
  });

  const an = jours > 366;
  const pc = x => { const t = (Math.round(x * 1000) / 10).toLocaleString("fr-FR", { minimumFractionDigits: 1 });
                    return `<span class="${x >= 0 ? "c-g" : "c-r"}">${x >= 0 ? "+" : ""}${t.replace("-", "−")} %</span>`; };
  res.sort((a, b) => b.perf - a.perf);
  table.innerHTML = `<table class="sim-table"><thead><tr><th>Actif</th><th>Performance</th>${an ? "<th>Par an</th>" : ""}<th>Valeur finale</th><th>Gain</th></tr></thead><tbody>
    ${res.map(x => { const v = x.vals[x.vals.length - 1], g = v - x.verse;
      return `<tr><td title="${escHtml(x.a.n || x.nom)}"><i class="sim-pt" style="background:${x.coul}"></i>${escHtml(x.nom)}</td><td>${pc(x.perf)}</td>
        ${an ? `<td>${pc(Math.pow(1 + x.perf, 365.25 / jours) - 1)}</td>` : ""}<td><b>${smEur(v)}</b></td>
        <td>${g >= 0 ? "+" : "−"}${smEur(Math.abs(g))}</td></tr>`; }).join("")}</tbody></table>`;
  const n = [`Pour ${smEur(res[0].verse)} versés${p.versement > 0 ? ` (${smEur(capital)}, puis ${smEur(p.versement)} par mois)` : ""}.`,
             "Dividendes réinvestis, sans frais de courtage ni impôts. Les performances passées ne disent rien des prochaines."];
  if (ok.some(x => x.a.c)) n.splice(1, 0, "Un compte est suivi jour par jour, sans l'effet de tes versements : son chiffre peut différer de celui de sa vue d'ensemble.");
  note.textContent = n.join(" ");
}

function cmpRedessiner() {
  const el = document.getElementById("pane-sim-cmp");
  if (_cmpChart && el && el.classList.contains("active")) _cmpTracer();
}

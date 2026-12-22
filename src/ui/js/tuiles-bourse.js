/* Tuiles : mini-graphiques et performances des comptes de bourse. */
"use strict";

/* ── Mini-graphiques des tuiles (maquette « Carnet ») ────────────────────────
   Uniquement là où le module a de vraies données : une tuile sans historique
   garde son chiffre, sans graphique inventé. SVG et HTML simples colorés par le
   CSS (--accent) : ils suivent le thème et l'accent sans être redessinés. */

/** Courbe miniature d'une suite de nombres (au moins deux). */
function dashSpark(vals, depuis) {
  const v = (vals || []).map(Number).filter(x => isFinite(x));
  if (v.length < 2) return "";
  const mn = Math.min(...v), mx = Math.max(...v), d = (mx - mn) || 1;
  const pts = v.map((x, i) => (i / (v.length - 1) * 100).toFixed(2) + "," + (28 - (x - mn) / d * 26).toFixed(2));
  const trace = p => p.map((xy, i) => (i ? "L" : "M") + xy).join("");
  // `depuis` : indice à partir duquel le trait prend l'accent, estompé avant
  const avant = depuis > 0 ? `<path class="dash-spark-ctx" d="${trace(pts.slice(0, depuis + 1))}"/>` : "";
  return `<svg class="dash-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">${avant}<path d="${trace(pts.slice(depuis > 0 ? depuis : 0))}"/></svg>`;
}

/** Graisse et muscle depuis la même pesée que le poids : le poids seul ne dit
    pas si c'est du gras ou du muscle qui a bougé. Vert ou rouge selon le sens
    voulu (saDeltaClass, comme la grille de l'onglet Suivi) ; une mesure
    absente de l'une des deux pesées est simplement omise. */
function dashSanteCompo(last, ref) {
  if (!ref) return "";
  const num = x => (x === "" || x == null) ? null : Number(x);
  const parts = [["graisse", "Graisse"], ["masse_musculaire", "Muscle"]].map(([id, lbl]) => {
    const a = num(last[id]), b = num(ref[id]);
    const d = saDelta(id, a, b);
    if (!d) return "";
    const cls = saDeltaClass(id, a, b);
    return `${lbl} <b class="${cls === "down" ? "c-g" : cls === "up" ? "c-r" : ""}">${escHtml(d)}</b>`;
  }).filter(Boolean);
  return parts.join(" · ");
}

/** Mini-courbe du poids : au moins les 12 dernières pesées, et toujours depuis
    la pesée de référence. Le trait prend l'accent à partir d'elle : il montre
    le même écart que le chiffre de la tuile. */
function dashSanteSpark(ref) {
  const l = saSorted().filter(m => m.poids != null && m.poids !== "");
  const cle = m => m.date + (m.time || "");
  const i = ref ? Math.max(0, l.findIndex(m => cle(m) >= cle(ref))) : 0;
  const debut = Math.max(0, Math.min(i, l.length - 12));
  return dashSpark(l.slice(debut).map(m => Number(m.poids)), i - debut);
}

/** Barre de progression, avec deux libellés facultatifs dessous. */
function dashProgress(pct, gauche, droite) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  const lib = (gauche || droite)
    ? `<div class="dash-prog-l"><span>${escHtml(gauche || "")}</span><span>${escHtml(droite || "")}</span></div>` : "";
  return `<div class="dash-prog" role="img" aria-label="${Math.round(p)} %"><i style="width:${p.toFixed(1)}%"></i></div>${lib}`;
}

/** Numéro de semaine ISO (1 à 53) d'une date locale. */
function dashIsoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

/** Heures de sport des quatre dernières semaines ; la semaine en cours en plein. */
function dashSportWeeks() {
  if (typeof SP === "undefined" || !SP) return "";
  const now = new Date();
  const lundi = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7);
  const sem = [];
  for (let k = 3; k >= 0; k--) {
    const a = new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() - 7 * k);
    const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
    const du = spDateISO(a), au = spDateISO(b);
    const min = spSessions().filter(x => x.date >= du && x.date <= au)
                            .reduce((t, x) => t + spNum(x.duration), 0);
    sem.push({ min, lbl: "S" + dashIsoWeek(a) });
  }
  const max = Math.max(...sem.map(x => x.min));
  if (!max) return "";
  return `<div class="dash-bars">${sem.map(x =>
      `<span title="${x.lbl} : ${spFmtDur(x.min)}" style="height:${Math.max(6, x.min / max * 100).toFixed(0)}%"></span>`).join("")}</div>`
    + `<div class="dash-bars-l">${sem.map(x => `<span>${x.lbl}</span>`).join("")}</div>`;
}

/** Série de la courbe « Évolution du capital ». Au premier affichage
    l'historique n'est pas encore chargé : on le demande une seule fois, et
    l'accueil se redessine quand il arrive.
    undefined : en cours de chargement ; null : pas d'historique. */
let _dashPerfAsked = false, _dashPerfDone = false;
function dashPeaSeries() {
  if (!_perfFullSeries && _perfHistory) _perfFullSeries = buildTwrSeries(_perfHistory);
  if (_perfFullSeries) return _perfFullSeries;
  if (!_dashPerfAsked) {
    _dashPerfAsked = true;
    perfSeriesAsync().then(() => { _dashPerfDone = true; dashRender(); });
  }
  return _dashPerfDone ? null : undefined;
}

/* ── Tuile « Performance du PEA » ────────────────────────────────────────────
   La période se choisit sur la tuile et se retient dans S.uiPrefs.dashPeaRange
   (par défaut Max : le rendement total, l'accueil d'avant). Mêmes libellés que
   les pastilles de la courbe. Aucun chiffre n'est recalculé à part :
   - Jour : les cours en direct, variation depuis la clôture précédente ;
   - 1S, 1M, YTD : computePnl sur la série de la courbe, le même résumé que
     ses pastilles ;
   - Max : window._peaPv, la carte « Plus-value » de la vue d'ensemble. */
const DASH_PEA_RANGES = [["J", "Jour"], ["1W", "1S"], ["1M", "1M"], ["YTD", "YTD"], ["MAX", "Max"]];

function dashPeaRange() {
  const r = (typeof S !== "undefined" && S && S.uiPrefs) ? S.uiPrefs.dashPeaRange : null;
  return DASH_PEA_RANGES.some(x => x[0] === r) ? r : "MAX";
}

function dashSetPeaRange(r) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.dashPeaRange = r;
  dashRender();
  if (window.pywebview && pywebview.api && pywebview.api.save_ui_prefs)
    pywebview.api.save_ui_prefs(S.uiPrefs).catch(() => {});
}

/** Variation du PEA depuis la clôture précédente, d'après les cours en direct
    (variation de la séance d1 et heure de la séance t, par ligne).
    Titres détenus la veille : quantité × (cours − clôture de la veille) ;
    achetés ou vendus aujourd'hui : comptés depuis leur prix d'exécution.
    Le % se rapporte à la valeur du PEA (titres + espèces) à la clôture
    précédente. null tant que les cours de la séance ne sont pas arrivés.
    total : la valeur du compte dans S (un CTO, par dashAvecCto) ; par défaut
    celle du PEA. */
function dashPeaDay(total = (window._peaPv || {}).total) {
  const pv = { total };
  if (pv.total == null) return null;
  const today = todayISO();
  let gain = 0, t = 0, lignes = 0;
  for (const p of S.positions) {
    const e = computePos(p);
    const ops = S.transactions.filter(x => x.asset === p.ticker && normDate(x.date) === today
                                           && (x.type === "Achat" || x.type === "Vente"));
    const veille = e.qty - ops.reduce((s, x) => s + (x.type === "Achat" ? x.qty : -x.qty), 0);
    if (veille <= 0 && !ops.length) continue;
    const v = getVar(p.ticker);
    // Sans t, la variation vient d'un ancien cache : on attend les cours du jour
    if (!v || v.d1 == null || !v.t || p.cours == null) return null;
    const cloture = p.cours / (1 + v.d1 / 100);
    gain += veille * (p.cours - cloture);
    ops.forEach(x => {
      gain += (x.type === "Achat" ? x.qty * (p.cours - x.cours) : x.qty * (x.cours - p.cours))
              - (x.frais || 0);
    });
    t = Math.max(t, v.t);
    lignes++;
  }
  // Ligne vendue en totalité aujourd'hui et sortie des positions : sa vente
  // compte quand même dans le gain du jour (cours de vente − clôture de la
  // veille), sinon elle disparaissait du calcul (FIN-15)
  const suivis = new Set(S.positions.map(p => p.ticker));
  for (const x of S.transactions) {
    if (x.type !== "Vente" || normDate(x.date) !== today || suivis.has(x.asset)) continue;
    const v = getVar(x.asset);
    if (!v || v.d1 == null || !v.cours) return null;
    const cloture = v.cours / (1 + v.d1 / 100);
    gain += x.qty * (x.cours - cloture) - (x.frais || 0);
    lignes++;
  }
  if (!lignes) return null;
  // Un versement du jour gonfle les espèces sans rien rapporter : hors base
  const versements = (S.depots || []).filter(d => normDate(d.date) === today)
                                     .reduce((s, d) => s + (d.amount || 0), 0);
  const avant = pv.total - gain - versements;
  // Le week-end ou avant l'ouverture, la dernière séance n'est pas aujourd'hui
  const seance = new Date(t * 1000);
  const quand = seance.toDateString() === new Date().toDateString() ? "aujourd'hui"
    : "séance du " + seance.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  return { eur: Math.round(gain * 100) / 100, pct: avant > 0 ? gain / avant * 100 : null, quand, avant };
}

function dashPeaPerf() {
  // PEA vide (utilisateur neuf) : pas de tuile « +0,00 € » en vert (UX-09)
  if (_estCto() ? false : !(S.positions || []).length && !(S.depots || []).length) return null;
  return dashPerfTuile({
    lbl: "Performance du PEA", range: dashPeaRange(), clic: k => `dashSetPeaRange('${k}')`,
    jour: () => dashPeaDay(),
    max: () => { const pv = window._peaPv || {};
                 return pv.eur == null ? null : { eur: pv.eur, pct: pv.pct, quand: "depuis l'ouverture" }; },
    serie: dashPeaSeries,
    calcul: fn => fn(),
  });
}

/** Contenu des tuiles « Performance » du PEA et des CTO : les pastilles de
    période, puis le gain de la période choisie et sa mini-courbe.
    o.clic(k) : l'appel JS d'une pastille ; o.jour(), o.max() ; o.serie() :
    la série de la courbe du compte (undefined : en chargement, null : pas
    d'historique) ; o.calcul(fn) : fn exécutée avec le compte de la tuile
    dans S (le PEA y est déjà ; un CTO y passe par dashAvecCto). */
function dashPerfTuile(o) {
  const r = o.range;
  const pills = `<div class="rng dash-rng" role="group" aria-label="Période">${DASH_PEA_RANGES.map(([k, l]) =>
    `<button type="button" aria-pressed="${k === r}" onclick="event.stopPropagation();${o.clic(k)}">${l}</button>`
  ).join("")}</div>`;
  const base  = { lbl: o.lbl, go: "Voir l'évolution" };
  const vide  = sub => ({ ...base, val: "—", sub, viz: pills });
  const plein = (e, p, quand, spark) => ({ ...base, val: eur(e, true), cls: e >= 0 ? "c-g" : "c-r",
    sub: (p != null ? pct(p) + " · " : "") + quand, viz: pills + (spark || "") });

  if (r === "J") {
    const d = o.calcul(o.jour);
    return d ? plein(d.eur, d.pct, d.quand) : vide("En attente des cours du jour");
  }
  // Plusieurs comptes (toute ma bourse) : leurs résultats déjà additionnés
  if (o.periode) {
    const p = o.periode(r);
    if (p === undefined) return vide("Chargement de l'historique…");
    if (!p) return vide(r === "MAX" ? "En attente des cours" : "Pas encore assez d'historique");
    return plein(p.eur, p.pct, p.quand, p.spark);
  }
  const full = o.serie();
  if (r === "MAX") {
    const m = o.max();
    return !m ? vide("En attente des cours")
              : plein(m.eur, m.pct, m.quand, full ? o.calcul(() => dashPeaSpark("pv", undefined, full)) : "");
  }
  if (full === undefined) return vide("Chargement de l'historique…");
  const res = o.calcul(() => {
    const serie = full ? filterByRange(full, r) : null;
    return (serie && serie.length >= 2) ? computePnl(serie, r) : null;
  });
  if (!res || res.pnlEur == null) return vide("Pas encore assez d'historique");
  const quand = r === "1W" ? "sur 7 jours" : r === "1M" ? "sur 1 mois" : "depuis le 1ᵉʳ janvier";
  return plein(res.pnlEur, res.pnlPct, quand, o.calcul(() => dashPeaSpark("pv", r, full)));
}

/** Courbe du PEA sur six mois (ou sur `range`), tirée de la même série.
    "pv" : plus-value (valeur − versements) ; "val" : valeur du portefeuille.
    full : la série d'un CTO (dans dashAvecCto) ; par défaut celle du PEA. */
function dashPeaSpark(kind, range, full = dashPeaSeries()) {
  if (!full) return "";
  if (kind === "pv") return dashSpark(dashPvPoints(full, range).map(p => p.pv));
  let serie = filterByRange(full, range || "6M");
  if (!serie || serie.length < 2) serie = full;
  return dashSpark(serie.map(p => p.val));
}

/** Plus-value jour par jour (valeur − versements) sur six mois ou `range`,
    pour le compte dans S : les points de la mini-courbe « pv ». */
function dashPvPoints(full, range) {
  let serie = filterByRange(full, range || "6M");
  if (!serie || serie.length < 2) serie = full;
  const dep = buildDepositSeries(serie.map(p => p.date));
  return serie.map((p, i) => ({ date: p.date, pv: p.val - dep[i] }));
}

/* ── Tuile « Performance » d'un CTO (une par CTO, ctoSyncWidgets) ────────────
   Mêmes pastilles et mêmes calculs que la tuile du PEA, sur le CTO :
   - Jour : dashPeaDay sur ses lignes et ses ordres ;
   - 1S, 1M, YTD : computePnl sur sa série, comme les pastilles de sa courbe ;
   - Max : ctoResume, la carte « Plus-value » de sa vue d'ensemble. */

/** fn() calculée avec le CTO `id` dans S, comme si sa section était ouverte,
    puis le PEA remis. Les calculs de la courbe (buildTwrSeries, computePnl,
    buildDepositSeries, dashPeaDay) lisent S et _estCto() : la tuile d'un CTO
    les reprend tels quels au lieu de les recopier. Ses versements sont ceux
    que sa vue d'ensemble déduit des ordres (ctoDepotsDeduits).
    fn doit rester synchrone et ne rien écrire : JavaScript ne s'interrompt
    pas pendant l'échange, aucun autre code ne voit le CTO dans S. */
function dashAvecCto(id, fn) {
  const c = ctoCompte(id);
  if (!c || _estCto()) return null;
  const vue = Object.assign({}, c, { depots: ctoDepotsDeduits(c) });
  const sS = S, sA = _compteActif;
  S = vue; _compteActif = id;
  try { return fn(); }
  finally { S = sS; _compteActif = sA; }
}

/* Historique des cours d'un CTO pour sa tuile, demandé une fois par session
   (comme celui de la tuile du PEA), à part de _perfHistory qui est celui du
   compte affiché. Hors ligne : la copie locale que garde la courbe du CTO. */
const _dashCtoHist = {};     // id -> "attente" | historique | null
const _dashCtoHistP = {};    // id -> la lecture en cours (le bilan de la semaine l'attend)

function dashCtoChargerHist(id) {
  const c = ctoCompte(id);
  if (!c) return;
  const copie = () => { try { return JSON.parse(localStorage.getItem(LS_HIST + "_" + id)).history || null; }
                        catch (e) { return null; } };
  const tickers = [...new Set([...(c.positions || []).map(p => p.ticker),
                               ...(c.closedPositions || []).map(x => x.ticker)].filter(Boolean))];
  if (!tickers.length) { _dashCtoHist[id] = null; return; }
  _dashCtoHist[id] = "attente";
  _dashCtoHistP[id] = fetch(LOCAL_HIST_URL + "?tickers=" + tickers.map(encodeURIComponent).join(",")
        + (dashAvecCto(id, _perfDepuisParam) || ""), { cache: "no-store" })
    .then(r => r.ok ? r.json() : null)
    .then(d => { _dashCtoHist[id] = (d && d.ok && d.history && Object.keys(d.history).length) ? d.history : copie(); })
    .catch(() => { _dashCtoHist[id] = copie(); })
    .finally(() => dashRender());
}

/** Série de la courbe du CTO (undefined : en chargement ; null : pas d'historique). */
function dashCtoSerie(id) {
  const h = _dashCtoHist[id];
  if (h === undefined) { dashCtoChargerHist(id); return _dashCtoHist[id] === null ? null : undefined; }
  if (h === "attente") return undefined;
  return h ? dashAvecCto(id, () => buildTwrSeries(h)) : null;
}

/* La période se retient par CTO : S.uiPrefs.dashCtoRange = {id: "1M"} */
function dashCtoRange(id) {
  const r = ((S.uiPrefs || {}).dashCtoRange || {})[id];
  return DASH_PEA_RANGES.some(x => x[0] === r) ? r : "MAX";
}
function dashSetCtoRange(id, r) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.dashCtoRange = Object.assign({}, S.uiPrefs.dashCtoRange, { [id]: r });
  dashRender();
  dashSauverPrefs();
}

function dashCtoPerf(id) {
  const c = ctoCompte(id), res = ctoResume(id);
  if (!c || !res || !res.n) return null;    // CTO sans ligne : rien à dire
  return dashPerfTuile({
    lbl: "Performance du " + ctoNomSection(c), range: dashCtoRange(id),
    clic: k => `dashSetCtoRange('${escHtml(id)}','${k}')`,
    jour: () => dashPeaDay(res.valeur),
    max: () => res.pv == null ? null : { eur: res.pv, pct: res.pvPct, quand: "depuis le premier achat" },
    serie: () => dashCtoSerie(id),
    calcul: fn => dashAvecCto(id, fn),
  });
}

/* ── Tuile « Performance de toute ma bourse » (demandée par Arthur, 12/10/2026)
   Le PEA et chaque CTO qui a des lignes, additionnés période par période.
   Chaque compte est calculé comme sa propre tuile (dashPeaDay, computePnl sur
   sa série, _peaPv ou ctoResume pour Max) ; le % rapporte la somme des gains à
   la somme de leurs capitaux engagés, le dénominateur de chacun (versements
   pour Max, computePnl.engage pour une période, valeur de la veille pour
   Jour). */

/** Les comptes de la bourse : le PEA, puis les CTO qui ont des lignes. */
function dashBourseComptes() {
  const l = [{ calcul: fn => fn(), serie: dashPeaSeries, jour: () => dashPeaDay(),
               max: () => { const pv = window._peaPv || {};
                            return pv.total == null ? null : { eur: pv.eur, base: peaTotalVerse(), valeur: pv.total }; } }];
  // Sans le portefeuille crypto : la tuile dit « PEA + n CTO »
  (typeof ctoComptesTitres === "function" ? ctoComptesTitres() : []).forEach(c => {
    const res = ctoResume(c.id);
    if (!res || !res.n) return;
    l.push({ calcul: fn => dashAvecCto(c.id, fn), serie: () => dashCtoSerie(c.id),
             jour: () => dashPeaDay(res.valeur),
             max: () => res.valeur == null ? null : { eur: res.pv, base: res.achats, valeur: res.valeur } });
  });
  return l;
}

/** Valeur et plus-value de toute la bourse depuis le début (null tant qu'un
    cours manque) : la tuile « Toute ma bourse » et la période Max. */
function dashBourseMax() {
  const l = dashBourseComptes(), out = { valeur: 0, eur: 0, base: 0, nCto: l.length - 1 };
  for (const c of l) {
    const m = c.max();
    if (!m || m.valeur == null) return null;
    out.valeur += m.valeur;
    out.eur = (out.eur == null || m.eur == null) ? null : out.eur + m.eur;
    out.base += m.base || 0;
  }
  return out;
}

/** Mini-courbe de la plus-value additionnée : chaque compte suit ses propres
    jours de cotation ; un compte sans point à une date garde sa dernière
    valeur (la première avant son début), pour ne pas créer de marche. */
function dashBourseSpark(points) {
  const dates = [...new Set(points.flatMap(l => l.map(p => p.date)))].sort();
  if (dates.length < 2) return "";
  const idx = points.map(() => 0);
  return dashSpark(dates.map(d => points.reduce((s, l, k) => {
    while (idx[k] + 1 < l.length && l[idx[k] + 1].date <= d) idx[k]++;
    return s + (l.length ? l[idx[k]].pv : 0);
  }, 0)));
}

/** Une période (1W, 1M, YTD ou MAX) pour toute la bourse : undefined tant
    qu'une série charge, null sans rien à montrer. */
function dashBoursePeriode(r) {
  const comptes = dashBourseComptes();
  const series = comptes.map(c => c.serie());
  const charge = series.some(s => s === undefined);
  const spark = range => charge ? "" : dashBourseSpark(comptes.map((c, k) =>
    series[k] ? c.calcul(() => dashPvPoints(series[k], range)) || [] : []));
  if (r === "MAX") {
    const m = dashBourseMax();
    if (!m || m.eur == null) return null;
    return { eur: Math.round(m.eur * 100) / 100, pct: m.base > 0 ? m.eur / m.base * 100 : null,
             quand: "depuis le début", spark: spark() };
  }
  if (charge) return undefined;
  let eurT = 0, engage = 0, n = 0;
  comptes.forEach((c, k) => {
    const res = series[k] ? c.calcul(() => {
      const s = filterByRange(series[k], r);
      return (s && s.length >= 2) ? computePnl(s, r) : null;
    }) : null;
    if (!res || res.pnlEur == null) return;
    eurT += res.pnlEur; engage += res.engage || 0; n++;
  });
  if (!n) return null;
  return { eur: Math.round(eurT * 100) / 100, pct: engage > 0 ? eurT / engage * 100 : null,
           quand: r === "1W" ? "sur 7 jours" : r === "1M" ? "sur 1 mois" : "depuis le 1ᵉʳ janvier",
           spark: spark(r) };
}

/** Jour : la variation de chaque compte depuis la clôture précédente. */
function dashBourseJour() {
  let eurT = 0, avant = 0, quand = null;
  for (const c of dashBourseComptes()) {
    const d = c.calcul(c.jour);
    if (!d) return null;        // un cours du jour manque encore
    eurT += d.eur; avant += d.avant || 0; quand = quand || d.quand;
  }
  return { eur: Math.round(eurT * 100) / 100, pct: avant > 0 ? eurT / avant * 100 : null, quand };
}

function dashBourseRange() {
  const r = (S.uiPrefs || {}).dashBourseRange;
  return DASH_PEA_RANGES.some(x => x[0] === r) ? r : "MAX";
}
function dashSetBourseRange(r) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.dashBourseRange = r;
  dashRender();
  dashSauverPrefs();
}

function dashBoursePerf() {
  if (!window._peaPv || window._peaPv.total == null) return null;
  return dashPerfTuile({
    // Plus court que son nom dans la liste : « … de toute ma bourse » passait
    // sur deux lignes à 1024 px de large (fenêtre du test Mac)
    lbl: "Performance de ma bourse", range: dashBourseRange(), clic: k => `dashSetBourseRange('${k}')`,
    jour: dashBourseJour, calcul: fn => fn(), periode: dashBoursePeriode,
  });
}

/** Bouton des tuiles « Ajouter une dépense » et « Ajouter un revenu » : la
    fenêtre de saisie de Mes comptes, ouverte depuis l'accueil. */
async function dashAddExpense(type) {
  if (!_finBootstrapped && typeof finBootstrap === "function") await finBootstrap();
  if (typeof F === "undefined" || !F) {
    showToastModern("Mes comptes n'est pas encore chargé", "warn");
    return;
  }
  finOpenTx(type || "expense");
}

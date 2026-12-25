/* Bilan de l'année avec Pilou, son image et sa vidéo (docs/accueil.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   BILAN DE L'ANNÉE AVEC PILOU (12/11/2026, décidé avec Arthur) — docs/accueil.md
   Des cartes au format story (1080 × 1920), présentées par Pilou, à garder
   ou à partager : AUCUN montant en euros, seulement des heures, des % et des
   mois. Une carte à la fois, comme une story (un clic : la suivante) ; à la
   fin, « Télécharger la vidéo » (les cartes en vidéo MP4, dans le fichier
   choisi, Api.video_debut) et « Partager » (la vidéo, partage du système). Chaque carte est un SVG dessiné dans un canvas. Du 1er décembre au 31 janvier : une tuile d'accueil et Pilou le
   propose une fois ; le reste de l'année, Paramètres → Général. En janvier,
   c'est l'année d'avant. Les chiffres viennent des mêmes calculs que leurs
   modules (computePnl pour le PEA, finComputeYearTotals pour Mes comptes).
   ══════════════════════════════════════════════════════════════════════════ */

let _anCartes = [], _anPolices = null;

/** 2026, première année du bilan, se suit en direct (choix d'Arthur, 13/11/2026).
    Ensuite, une année n'a son bilan qu'à partir du 1er janvier suivant. */
const AN_DIRECT = 2026;
function anDisponible(an) {
  const c = new Date().getFullYear();
  return an < c || (an === c && an === AN_DIRECT);
}
/** L'année annoncée sur l'accueil : celle qui vient de finir */
function anAnnee() { return new Date().getFullYear() - 1; }
/** Bilan d'une année terminée déjà ouvert (le message de l'accueil disparaît) */
function anVu(an) { return ((S.uiPrefs && S.uiPrefs.anVus) || []).includes(an); }

function anPct(v, signe) {
  const t = Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0).replace(".", ",");
  return (signe ? (v >= 0 ? "+" : "−") : "") + t + " %";
}
/** « 1 234 € », « +1 234 € » ; espaces insécables classiques (l'espace fine
    de toLocaleString n'est pas dans toutes les polices de l'image) */
function anEur(v, signe) {
  const t = Math.round(Math.abs(v)).toLocaleString("fr-FR").replace(/\s/g, " ") + " €";
  return (Math.round(v) < 0 ? "−" : signe ? "+" : "") + t;
}
function anKg(v, signe) {
  return (v < 0 ? "−" : signe ? "+" : "") + Math.abs(v).toFixed(1).replace(".", ",") + " kg";
}
function anHeures(min) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h >= 10 || !m ? h + " h" : h + " h " + String(m).padStart(2, "0");
}
function anMoisNom(m) { return ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
  "septembre", "octobre", "novembre", "décembre"][m]; }
/** « 14 mars », « 1ᵉʳ mai » */
function anDate(iso) {
  const d = spParseISO(String(iso).slice(0, 10));
  return d.getDate() + (d.getDate() === 1 ? "ᵉʳ" : "") + " " + anMoisNom(d.getMonth());
}
function anLundi(iso) {
  const d = spParseISO(iso), j = new Date(d);
  j.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return spDateISO(j);
}

/** Tous les chiffres de l'année : une entrée par page qui a quelque chose à dire.
    Seulement les modules affichés de l'utilisateur, et jamais une page vide. */
async function anCalculer(an) {
  const vis = _modulesVisibles(), ys = String(an), finAn = ys + "-12-31", cur = new Date().getFullYear();
  const moisEcoules = an < cur ? 12 : new Date().getMonth() + 1;
  // Les chiffres « à ce jour » (cours actuels) ne valent que pour l'année en
  // cours ou celle qui vient de finir
  const recent = an >= cur - 1;
  const res = { an, sport: null, sportObj: [], pea: null, cto: [], crypto: null, budget: null,
                patri: null, pret: null, sante: null, mois: null };

  // Sport : heures (le chiffre qui compte, docs/modules/sports.md), séances,
  // sports, mois record, records de l'année, objectifs atteints
  if (vis.has("sec-sport") && SP && SP.sessions) {
    const nomSport = id => ((typeof spSportById === "function" && spSportById(id)) || {}).label || "Autre";
    const l = SP.sessions.filter(s => String(s.date || "").startsWith(ys));
    const min = l.reduce((t, s) => t + (Number(s.duration) || 0), 0);
    if (l.length && min > 0) {
      const parSport = {}, parMois = Array(12).fill(0), rec = {};
      l.forEach(s => {
        const d = Number(s.duration) || 0, km = spDistKm(s), el = Number(s.elevation) || 0;
        parSport[s.sport] = (parSport[s.sport] || 0) + d;
        parMois[Number(s.date.slice(5, 7)) - 1] += d;
        if (d > 0 && (!rec.duree || d > rec.duree.v)) rec.duree = { v: d, sport: nomSport(s.sport), date: s.date };
        if (km > 0 && (!rec.km || km > rec.km.v)) rec.km = { v: km, sport: nomSport(s.sport), date: s.date };
        if (el > 0 && (!rec.elev || el > rec.elev.v)) rec.elev = { v: el, sport: nomSport(s.sport), date: s.date };
      });
      const sports = Object.entries(parSport).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([id, d]) => ({ nom: nomSport(id), pct: d / min * 100 }));
      const mr = parMois.indexOf(Math.max(...parMois));
      // La plus longue suite de semaines avec au moins une séance
      let serie = 0, suite = 0, avant = null;
      [...new Set(l.map(s => anLundi(s.date)))].sort().forEach(x => {
        const d = spParseISO(x);
        suite = avant && Math.round((d - avant) / 864e5) === 7 ? suite + 1 : 1;
        avant = d; serie = Math.max(serie, suite);
      });
      res.sport = { min, seances: l.length, sports, moisRecord: anMoisNom(mr), minRecord: parMois[mr], parMois,
                    rec, serie, km: l.reduce((t, s) => t + spDistKm(s), 0) };
    }
    res.sportObj = spGoals().filter(g => g.status === "done" && String(g.doneAt || "").startsWith(ys))
      .sort((a, b) => String(a.doneAt).localeCompare(String(b.doneAt)))
      .map(g => ({ titre: g.title || "Objectif", date: g.doneAt }));
  }

  // PEA : la performance de l'année sur la courbe du capital (même calcul que
  // la tuile, période YTD), les versements, la ligne de l'année, puis les
  // journées : meilleure, records battus, et les dividendes
  if (vis.has("sec-pea") && !_estCto() && (S.transactions || []).length) {
    let full = null;
    try { full = await perfSeriesAsync(); } catch (e) {}
    if (_estCto()) full = null;
    if (Array.isArray(full) && full.length >= 2) {
      let i0 = -1, i1 = -1;
      full.forEach((p, i) => { const d = normDate(p.date); if (d <= (an - 1) + "-12-31") i0 = i; if (d <= finAn) i1 = i; });
      const s = i1 >= 0 ? full.slice(Math.max(i0, 0), i1 + 1) : [];
      const r = s.length >= 2 ? computePnl(s, "YTD") : null;
      const mois = new Set((S.depots || []).filter(d => String(normDate(d.date)).startsWith(ys) && (d.amount || 0) > 0)
        .map(d => normDate(d.date).slice(5, 7)));
      // La ligne qui a le plus monté sur l'année (cours du 31/12 d'avant au dernier connu)
      let star = null;
      const h = _perfHistory;
      if (h && typeof h === "object") S.positions.forEach(p => {
        const m = h[p.ticker] ? buildSortedPriceMap(h[p.ticker]) : null;
        const a = m && priceAt(m, (an - 1) + "-12-31"), z = m && priceAt(m, finAn);
        if (a > 0 && z > 0 && (!star || z / a > star.r)) star = { nom: p.name || p.ticker, r: z / a };
      });
      // Rendement de chaque jour, versements retirés : la meilleure journée, les
      // jours où le PEA bat son record (indice des rendements), et le mois par mois
      const deps = (S.depots || []).filter(d => d.date && d.amount).map(d => ({ date: normDate(d.date), a: Number(d.amount) || 0 }));
      let meilleur = null, records = 0, indice = 1, haut = 1;
      const moisR = Array(12).fill(null);
      for (let i = 1; i < full.length; i++) {
        const a = full[i - 1], b = full[i], da = normDate(a.date), db = normDate(b.date);
        if (db > finAn) break;
        if (!(a.val > 50)) continue;
        const flux = deps.reduce((t, d) => (d.date > da && d.date <= db ? t + d.a : t), 0);
        const rj = (b.val - a.val - flux) / a.val;
        if (!isFinite(rj) || Math.abs(rj) > 0.3) continue;   // point aberrant (cours manquant)
        indice *= 1 + rj;
        if (db.startsWith(ys)) {
          if (indice > haut * (1 + 1e-9)) records++;
          if (!meilleur || rj > meilleur.r) meilleur = { r: rj, date: db };
          const m = Number(db.slice(5, 7)) - 1;
          moisR[m] = (moisR[m] == null ? 1 : moisR[m]) * (1 + rj);
        }
        haut = Math.max(haut, indice);
      }
      const divs = (S.divReceived || []).filter(d => d.date && String(normDate(d.date)).startsWith(ys) && (d.montant || 0) > 0);
      if (r && r.pnlPct != null)
        res.pea = { pct: r.pnlPct, eur: r.pnlEur, mois: mois.size, moisEcoules,
                    star: star && star.r > 1.005 ? { nom: star.nom, pct: (star.r - 1) * 100 } : null,
                    meilleur: meilleur && meilleur.r > 0 ? { pct: meilleur.r * 100, date: meilleur.date } : null,
                    records, divN: divs.length, divEur: divs.reduce((t, d) => t + d.montant, 0),
                    moisPct: moisR.map(x => (x == null ? null : (x - 1) * 100)) };
    }
  }

  // CTO et Crypto : achats de l'année, dividendes, plus-value à ce jour
  // (ctoResume, le seul calcul des chiffres d'un compte) et la ligne star
  try {
    if (CTO && typeof ctoComptesTitres === "function") {
      const lire = (c, crypto) => {
        const e = ctoEtat(c.id);
        if (!e) return null;
        const achats = (e.transactions || []).filter(t => t.type === "Achat" && String(normDate(t.date)).startsWith(ys));
        const z = recent ? ctoResume(c.id) : null;
        if (!achats.length && !(z && z.n)) return null;
        let star = null;
        if (z) (e.positions || []).forEach(p => {
          const x = computePos(p, e.transactions || []);
          if (x.qty > 0.0001 && x.val != null && x.inv > 0) {
            const pc = (x.val / x.inv - 1) * 100;
            if (!star || pc > star.pct) star = { nom: p.name || p.ticker, pct: pc };
          }
        });
        const div = (e.divReceived || []).filter(d => d.date && String(normDate(d.date)).startsWith(ys))
          .reduce((t, d) => t + (d.montant || 0), 0);
        return { nom: c.nom || (crypto ? "Crypto" : "CTO"), achats: achats.length,
                 investi: achats.reduce((t, x) => t + brutOrdre(x) + (x.frais || 0), 0), div,
                 pv: z ? z.pv : null, pvPct: z ? z.pvPct : null, star: star && star.pct > 0.5 ? star : null };
      };
      if (vis.has("sec-cto")) res.cto = ctoComptesTitres().map(c => lire(c, false)).filter(Boolean).slice(0, 3);
      const cc = vis.has("sec-crypto") ? cryptoCompte() : null;
      if (cc) res.crypto = lire(cc, true);
    }
  } catch (e) { console.warn("[bilan annuel] CTO", e); }

  // Mes comptes : revenus moins dépenses de l'année (l'épargne n'est pas une dépense), mois « dans le vert » (revenus ≥ dépenses),
  // meilleur mois, catégorie qui a le plus baissé sur l'an dernier
  if (vis.has("sec-comptes") && typeof F !== "undefined" && F && F.transactions) {
    const t = finComputeYearTotals(an);
    const suivis = t.monthly.filter(m => m.income || m.expense);
    if (suivis.length) {
      const vert = t.monthly.map(m => (m.income || m.expense) ? m.income >= m.expense : null);
      const p = finComputeYearTotals(an - 1);
      let eco = null;
      if (p.monthly.filter(m => m.income || m.expense).length >= 6 && p.expense > 0) {
        Object.entries(p.byCatExpense).forEach(([id, avant]) => {
          if (avant < p.expense * 0.03) return;   // une petite catégorie ne dit rien
          const r = ((t.byCatExpense[id] || 0) / suivis.length) / (avant / p.monthly.filter(m => m.income || m.expense).length) - 1;
          if (r < -0.05 && (!eco || r < eco.r)) eco = { nom: (finCatById(id) || {}).name || "Une catégorie", r };
        });
      }
      const parMois = t.monthly.map(m => (m.income || m.expense) ? m.income - m.expense : null);
      const bm = parMois.reduce((b, v, i) => (v != null && v > 0 && (b < 0 || v > parMois[b]) ? i : b), -1);
      res.budget = { vert: vert.filter(v => v).length, suivis: suivis.length, mois: vert, net: t.income - t.expense, parMois,
                     meilleur: bm >= 0 ? { mois: anMoisNom(bm), eur: parMois[bm] } : null,
                     eco: eco ? { nom: eco.nom, pct: eco.r * 100 } : null };
    }
  }

  // Patrimoine : la valeur nette du début à la fin de l'année (série mensuelle
  // calculée par patrimoine.py), et le plus beau mois
  if (vis.has("sec-patri") && Array.isArray(_paSerie) && _paSerie.length) {
    const avant = _paSerie.filter(p => p.date < ys + "-01-01"), dans = _paSerie.filter(p => String(p.date).startsWith(ys));
    const depart = avant.length ? avant[avant.length - 1] : dans[0], fin = dans[dans.length - 1];
    if (dans.length && depart && fin && fin !== depart) {
      const parMois = Array(12).fill(null);
      let prec = avant.length ? avant[avant.length - 1].net : null;
      dans.forEach(p => { if (prec != null) parMois[Number(p.date.slice(5, 7)) - 1] = p.net - prec; prec = p.net; });
      const bm = parMois.reduce((b, v, i) => (v != null && v > 0 && (b < 0 || v > parMois[b]) ? i : b), -1);
      res.patri = { depart: depart.net, fin: fin.net, eur: fin.net - depart.net,
                    pct: depart.net > 0 ? (fin.net / depart.net - 1) * 100 : null, parMois,
                    meilleur: bm >= 0 ? { mois: anMoisNom(bm), eur: parMois[bm] } : null };
    }
  }

  // Prêt : la part du capital remboursée à la fin de l'année, les mensualités
  // payées dans l'année (même règle que prCapitalDu : la part de capital
  // quand elle est saisie, sinon tout le montant)
  if (vis.has("sec-pret") && typeof PR !== "undefined" && PR && PR.pret && prN(PR.pret.montant) > 0) {
    const rb = (PR.remboursements || []).filter(x => x.date && x.date <= finAn && prPasse(x));
    const dansAn = rb.filter(x => x.date.startsWith(ys));
    if (dansAn.length) {
      const capital = rb.reduce((t, x) => t + (x.capital != null ? prN(x.capital) : prN(x.montant)), 0);
      const duree = prN(PR.pret.duree_remboursement);
      res.pret = { nom: prNom(), pct: Math.min(100, capital / prN(PR.pret.montant) * 100), n: dansAn.length,
                   eur: dansAn.reduce((t, x) => t + prN(x.montant), 0),
                   restantes: duree > 0 && recent ? Math.max(0, duree - rb.length) : null };
    }
  }

  // Santé : seulement avec un objectif de poids (choix d'Arthur : « 12 pesées »
  // ne dit rien). Le chemin fait (saGoalProgress, comme l'onglet Objectifs),
  // le poids du début à la fin de l'année, la date où l'objectif est atteint
  if (vis.has("sec-sante") && SA) {
    const gs = saGoals().filter(g => (g.metric || "poids") === "poids" && g.target != null && g.target !== "");
    const l = saSorted().filter(m => String(m.date || "").startsWith(ys) && m.poids != null && m.poids !== "");
    if (gs.length && l.length) {
      const g = Object.assign({}, gs.filter(x => x.status !== "done").pop() || gs[gs.length - 1], { metric: "poids" });
      let atteint = null;
      gs.forEach(x => {
        const baisse = x.start == null || x.start === "" || Number(x.start) >= Number(x.target);
        const m = l.find(y => baisse ? Number(y.poids) <= Number(x.target) : Number(y.poids) >= Number(x.target));
        if (m && (!atteint || m.date < atteint)) atteint = m.date;
      });
      const p = saGoalProgress(g);
      res.sante = { cible: Number(g.target), pct: recent ? p.pct : null, atteint,
                    debut: Number(l[0].poids), fin: Number(l[l.length - 1].poids), mesures: l.length };
    }
  }

  // Le mois de l'année : celui où tout s'est le mieux passé. Chaque module
  // donne une note au mois (sa valeur rapportée à son meilleur mois), on additionne
  const series = [];
  if (res.sport) series.push({ v: res.sport.parMois, dit: v => anHeures(v) + " de sport" });
  if (res.budget) series.push({ v: res.budget.parMois, dit: v => anEur(v, true) + " de budget" });
  if (res.pea) series.push({ v: res.pea.moisPct, dit: v => anPct(v, true) + " pour le PEA" });
  if (res.patri) series.push({ v: res.patri.parMois, dit: v => anEur(v, true) + " de patrimoine" });
  if (series.length >= 2) {
    const note = Array(12).fill(0);
    series.forEach(s => {
      const max = Math.max(0, ...s.v.filter(v => v != null));
      if (max > 0) s.v.forEach((v, i) => { if (v > 0) note[i] += v / max; });
    });
    let best = 0;
    for (let i = 1; i < moisEcoules; i++) if (note[i] > note[best]) best = i;
    const lignes = series.filter(s => s.v[best] > 0).map(s => s.dit(s.v[best]));
    if (note[best] > 0 && lignes.length >= 2) res.mois = { nom: anMoisNom(best), lignes };
  }
  return res;
}

/* ── Les cartes (SVG 1080 × 1920) ───────────────────────────────────────── */

function anMelange(a, b, t) {
  const h = x => { x = String(x).trim().replace("#", ""); if (x.length === 3) x = x.split("").map(c => c + c).join("");
    return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) || 0); };
  const A = h(a), B = h(b);
  return "#" + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, "0")).join("");
}

function anCouleurs() {
  let acc = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  if (!/^#[0-9a-f]{3,8}$/i.test(acc)) acc = "#c026d3";
  acc = acc.slice(0, 7);
  return { acc, fonce: anMelange(acc, "#150c13", 0.84), clair: anMelange(acc, "#fff9fc", 0.9),
           accD: anMelange(acc, "#1b0f18", 0.3), accL: anMelange(acc, "#fff8f2", 0.8),
           cuir: anMelange(acc, "#2a1822", 0.45), verre: anMelange(acc, "#e4f2fb", 0.75),
           txtF: "#f6ecf2", txtC: "#2a1822" };
}

/** Pilou dans une carte : son SVG, placé et dimensionné */
function anPilou(humeur, x, y, l) {
  return pilouSvg(humeur).replace("<svg ", `<svg x="${x}" y="${y}" width="${l}" height="${Math.round(l * 212 / 200)}" `);
}

function anTexte(x, y, t, taille, o) {
  o = o || {};
  return `<text x="${x}" y="${y}" font-size="${taille}" ${o.serif ? 'class="an-serif"' : ""}
    ${o.poids ? `font-weight="${o.poids}"` : ""} ${o.op ? `opacity="${o.op}"` : ""} ${o.esp ? `letter-spacing="${o.esp}"` : ""}
    ${o.fin ? 'text-anchor="end"' : o.milieu ? 'text-anchor="middle"' : ""} fill="${o.c || "currentColor"}">${escHtml(t)}</text>`;
}

/** Coupe une phrase en lignes d'au plus n caractères */
function anLignes(t, n) {
  const out = [];
  String(t).split(" ").forEach(m => {
    if (out.length && (out[out.length - 1] + " " + m).length <= n) out[out.length - 1] += " " + m; else out.push(m);
  });
  return out;
}
/** Une ligne d'au plus n caractères, avec « … » si elle est coupée */
function anCourt(t, n) { t = String(t); return t.length <= n ? t : t.slice(0, n - 1).trim() + "…"; }

/** Le fond d'une carte. Plus de « Fait avec Pilote · 2026 » en bas : l'année
    est déjà en haut de chaque carte (demande d'Arthur, 13/11/2026). */
function anCarte(sombre, corps) {
  const k = anCouleurs(), fond = sombre ? k.fonce : k.clair, txt = sombre ? k.txtF : k.txtC;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" width="1080" height="1920" color="${txt}">
    <style>${_anPolices || ""}
      text { font-family: Onest, "Segoe UI", system-ui, sans-serif; }
      text.an-serif { font-family: Newsreader, Georgia, serif; }
      .pl-b { fill: ${k.acc}; } .pl-d { fill: ${k.accD}; } .pl-l { fill: ${k.accL}; } .pl-k { fill: #2a1822; }
      .pl-trait { fill: none; stroke: #2a1822; stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round; }
      .pl-joue { fill: #ff8fa8; opacity: .45; }
      .pl-verre { fill: ${k.verre}; fill-opacity: .38; stroke: #c79a55; stroke-width: 4.5; }
      .pl-cuir { fill: none; stroke: ${k.cuir}; stroke-width: 8; stroke-linecap: round; }
      .pl-z { fill: ${txt}; opacity: .6; font: italic 500 22px Newsreader, serif; }
    </style>
    <rect width="1080" height="1920" rx="0" fill="${fond}"/>
    <circle cx="980" cy="120" r="260" fill="${k.acc}" opacity="${sombre ? 0.18 : 0.08}"/>
    ${corps}
  </svg>`;
}

function anBarre(x, y, l, pct, k, sombre) {
  return `<rect x="${x}" y="${y}" width="${l}" height="22" rx="11" fill="${sombre ? "#ffffff" : "#2a1822"}" opacity="0.12"/>
    <rect x="${x}" y="${y}" width="${Math.max(22, l * Math.min(100, pct) / 100)}" height="22" rx="11" fill="${sombre ? anMelange(k.acc, "#ffffff", 0.3) : k.acc}"/>`;
}

function anPuce(x, y, t, k) {
  const l = Math.round(t.length * 23 + 64);
  return `<rect x="${x}" y="${y}" width="${l}" height="76" rx="38" fill="${k.acc}"/>
    ${anTexte(x + 32, y + 50, t, 38, { c: "#ffffff", poids: 500 })}`;
}

/** Les cartes de l'année : [{id, nom, svg}] */
function anComposer(r, prenom) {
  const k = anCouleurs(), cartes = [], an = r.an;
  const enCours = an === new Date().getFullYear() && new Date().getMonth() < 11;
  let n = 0, s;
  const sombre = () => (n++ % 2) === 0;
  const vif = () => (s ? anMelange(k.acc, "#ffffff", 0.45) : k.acc);   // l'accent, lisible sur les deux fonds
  const tete = t => anTexte(96, 200, t + " · " + an, 36, { esp: 6, op: 0.75 });
  const pl = x => (x > 1 ? "s" : "");
  const ajoute = (id, nom, corps) => cartes.push({ id, nom, svg: anCarte(s, corps) });

  // 1. Couverture : « Voici ton année 2026 » en grand
  s = sombre();
  ajoute("couverture", "Couverture", `
    ${anTexte(96, 200, "PILOTE · " + an, 36, { esp: 6, op: 0.75 })}
    ${anTexte(96, 450, "Voici ton", 160, { serif: true })}
    ${anTexte(96, 620, "année " + an, 160, { serif: true, c: vif() })}
    ${anTexte(96, 760, (prenom ? prenom + ", " : "") + (enCours ? (prenom ? "voici" : "Voici") + " où tu en es." : "Pilou a tout relu."), 46, { op: 0.85 })}
    ${anTexte(96, 830, "On fait le tour ?", 46, { op: 0.85 })}
    ${anPilou("salut", 230, 1000, 620)}`);

  // 2. Sport
  if (r.sport) {
    const sp = r.sport; s = sombre();
    let y = 860;
    const barres = sp.sports.map(x => {
      const b = anTexte(96, y, x.nom, 42) + anTexte(984, y, anPct(x.pct), 42, { fin: true, poids: 500 }) + anBarre(96, y + 26, 888, x.pct, k, s);
      y += 130; return b;
    }).join("");
    ajoute("sport", "Sport", `
      ${tete("SPORT")}
      ${anTexte(96, 480, anHeures(sp.min), 210, { serif: true })}
      ${anTexte(96, 580, "de sport, en " + sp.seances + " séance" + pl(sp.seances), 48, { op: 0.85 })}
      ${barres}
      ${anPuce(96, y + 10, "Mois record : " + sp.moisRecord + ", " + anHeures(sp.minRecord), k)}
      ${anPilou("content", 640, 1400, 340)}`);
  }

  // 2 bis. Objectifs de sport atteints dans l'année
  if (r.sportObj.length) {
    const o = r.sportObj; s = sombre();
    const liste = o.slice(0, 5).map((x, i) => {
      const y = 760 + i * 150;
      return anTexte(96, y, anCourt(x.titre, 30), 58, { serif: true }) + anTexte(96, y + 52, "le " + anDate(x.date), 36, { op: 0.7 });
    }).join("") + (o.length > 5 ? anTexte(96, 760 + 5 * 150, "et " + (o.length - 5) + " autre" + pl(o.length - 5) + "…", 40, { op: 0.75 }) : "");
    ajoute("sport-objectifs", "Objectifs de sport", `
      ${tete("SPORT")}
      ${anTexte(96, 480, String(o.length), 210, { serif: true, c: vif() })}
      ${anTexte(96, 580, "objectif" + pl(o.length) + " atteint" + pl(o.length) + " cette année", 48, { op: 0.85 })}
      ${liste}
      ${anPilou("joyeux", 640, 1460, 320)}`);
  }

  // 2 ter. Records de l'année
  if (r.sport && r.sport.seances >= 3) {
    const sp = r.sport, rc = sp.rec; s = sombre();
    const lignes = [];
    if (rc.duree) lignes.push(["Plus longue séance", anHeures(rc.duree.v), rc.duree.sport + ", le " + anDate(rc.duree.date)]);
    if (rc.km) lignes.push(["Plus longue distance", rc.km.v.toFixed(rc.km.v < 100 ? 1 : 0).replace(".", ",") + " km", rc.km.sport + ", le " + anDate(rc.km.date)]);
    if (rc.elev) lignes.push(["Plus gros dénivelé", Math.round(rc.elev.v).toLocaleString("fr-FR").replace(/\s/g, " ") + " m", rc.elev.sport + ", le " + anDate(rc.elev.date)]);
    if (sp.serie >= 2) lignes.push(["Semaines d'affilée", sp.serie + " semaines", "avec au moins une séance"]);
    if (sp.km >= 1) lignes.push(["Distance totale", Math.round(sp.km).toLocaleString("fr-FR").replace(/\s/g, " ") + " km", "sur toute l'année"]);
    if (lignes.length >= 2) {
      const corps = lignes.slice(0, 5).map(([t, v, d], i) => {
        const y = 560 + i * 240;
        return anTexte(96, y, t, 38, { op: 0.7 }) + anTexte(96, y + 88, v, 84, { serif: true }) + anTexte(96, y + 140, anCourt(d, 44), 36, { op: 0.75 });
      }).join("");
      ajoute("sport-records", "Records", `
        ${tete("SPORT")}
        ${anTexte(96, 400, "Tes records", 150, { serif: true })}
        ${corps}`);
    }
  }

  // 3. Bourse : la performance du PEA, les versements, la ligne de l'année
  if (r.pea) {
    const p = r.pea; s = sombre();
    cartes.push({ id: "bourse", nom: "Bourse", svg: anCarte(s, `
      ${tete("BOURSE")}
      ${anTexte(96, 480, anPct(p.pct, true), 210, { serif: true })}
      ${anTexte(96, 580, "pour ton PEA " + (enCours ? "depuis le 1ᵉʳ janvier" : "sur l'année"), 48, { op: 0.85 })}
      ${p.eur != null ? anTexte(96, 660, "soit " + anEur(p.eur, true) + (p.eur >= 0 ? " de gain" : " de perte"), 48, { poids: 500, c: vif() }) : ""}
      ${anTexte(96, 800, p.mois + " versement" + pl(p.mois) + " sur " + p.moisEcoules + " mois", 52, { poids: 500 })}
      ${anTexte(96, 870, p.mois >= p.moisEcoules ? "Pas un mois oublié." : p.mois ? "La régularité, ça paie." : "Aucun versement cette année.", 46, { op: 0.85 })}
      ${p.star ? anTexte(96, 1020, "Ta ligne de l'année", 40, { op: 0.75 }) + anLignes(p.star.nom, 30).slice(0, 2).map((l, i) => anTexte(96, 1090 + i * 64, l, 56, { serif: true })).join("")
                 + anPuce(96, 1210, anPct(p.star.pct, true) + " sur l'année", k) : ""}
      ${anPilou("pensif", 640, 1400, 340)}`) });
  }

  // 3 bis. Les journées du PEA : meilleure, records battus, dividendes
  if (r.pea && (r.pea.meilleur || r.pea.divN)) {
    const p = r.pea; s = sombre();
    let y = 330, corps = "";
    if (p.meilleur) {
      corps += anTexte(96, y, "Ta meilleure journée", 40, { op: 0.75 })
             + anTexte(96, y + 200, anPct(p.meilleur.pct, true), 190, { serif: true, c: vif() })
             + anTexte(96, y + 280, "le " + anDate(p.meilleur.date), 48, { op: 0.85 });
      y += 420;
    }
    if (p.records > 0) {
      corps += anTexte(96, y + 100, String(p.records), 130, { serif: true })
             + anTexte(96, y + 170, "jour" + pl(p.records) + " où ton PEA a battu son record", 44, { op: 0.85 });
      y += 280;
    }
    if (p.divN) {
      corps += anTexte(96, y + 100, String(p.divN), 130, { serif: true })
             + anTexte(96, y + 170, "dividende" + pl(p.divN) + " reçu" + pl(p.divN) + ", " + anEur(p.divEur) + " au total", 44, { op: 0.85 });
    }
    ajoute("bourse-jours", "Tes journées en bourse", `${tete("BOURSE")}${corps}${anPilou("content", 640, 1440, 320)}`);
  }

  // 3 ter. Chaque CTO, puis le portefeuille crypto
  const compte = (c, titre, id) => {
    s = sombre();
    const pv = c.pvPct != null && c.pv != null;
    const lignes = [];
    if (c.achats) lignes.push(c.achats + " achat" + pl(c.achats) + " en " + an + ", " + anEur(c.investi) + " investis");
    if (c.div > 0) lignes.push(anEur(c.div) + " de dividendes reçus");
    ajoute(id, titre, `
      ${tete(titre.toUpperCase())}
      ${id === "crypto" ? "" : anTexte(96, 330, anCourt(c.nom, 26), 64, { serif: true, op: 0.9 })}
      ${pv ? anTexte(96, 560, anPct(c.pvPct, true), 210, { serif: true }) + anTexte(96, 650, (c.pv >= 0 ? "soit " + anEur(c.pv, true) + " de gain" : "soit " + anEur(c.pv, true)) + " à ce jour", 48, { op: 0.85 })
           : anTexte(96, 560, String(c.achats), 210, { serif: true }) + anTexte(96, 650, "achat" + pl(c.achats) + " en " + an, 48, { op: 0.85 })}
      ${lignes.map((l, i) => anTexte(96, 820 + i * 80, anCourt(l, 38), 44, { poids: i ? 400 : 500 })).join("")}
      ${c.star ? anTexte(96, 1040, id === "crypto" ? "Ta crypto star" : "Ta ligne star", 40, { op: 0.75 })
                 + anTexte(96, 1110, anCourt(c.star.nom, 28), 58, { serif: true }) + anPuce(96, 1150, anPct(c.star.pct, true) + " à ce jour", k) : ""}
      ${anPilou("pensif", 640, 1400, 340)}`);
  };
  r.cto.forEach((c, i) => compte(c, "CTO", "cto" + (i ? "-" + (i + 1) : "")));
  if (r.crypto) compte(r.crypto, "Crypto", "crypto");

  // 4. Budget : l'année dans le vert ou dans le rouge, les mois, le meilleur
  // mois, la plus belle économie (pas de taux d'épargne : une dépense peut
  // être un versement sur un CTO, choix d'Arthur)
  if (r.budget) {
    const b = r.budget; s = sombre();
    const vertAn = b.net >= 0;
    const cases = b.mois.map((v, i) => `<rect x="${96 + i * 76}" y="760" width="62" height="120" rx="14"
      fill="${v ? (s ? anMelange(k.acc, "#ffffff", 0.3) : k.acc) : (s ? "#ffffff" : "#2a1822")}" opacity="${v ? 1 : v === false ? 0.14 : 0.05}"/>`).join("");
    const lettres = "JFMAMJJASOND".split("").map((l, i) => anTexte(127 + i * 76, 930, l, 30, { milieu: true, op: 0.6 })).join("");
    ajoute("budget", "Budget", `
      ${tete("BUDGET")}
      ${anTexte(96, 420, vertAn ? "Dans le vert" : "Dans le rouge", 150, { serif: true, c: vertAn ? vif() : null })}
      ${anTexte(96, 520, anEur(b.net, true) + " sur l'année", 56, { poids: 500 })}
      ${anTexte(96, 680, b.vert + " mois sur " + b.suivis + " où tu as gagné plus que dépensé", 40, { op: 0.85 })}
      ${cases}${lettres}
      ${b.meilleur ? anTexte(96, 1040, "Ton meilleur mois", 40, { op: 0.75 }) + anPuce(96, 1070, b.meilleur.mois + " : " + anEur(b.meilleur.eur, true), k) : ""}
      ${b.eco ? anTexte(96, 1240, "Ta plus belle économie", 40, { op: 0.75 }) + anTexte(96, 1310, anCourt(b.eco.nom, 26), 60, { serif: true })
                + anPuce(96, 1345, anPct(b.eco.pct, true) + " sur l'an dernier", k) : ""}
      ${anPilou("content", 680, 1480, 300)}`);
  }

  // 5. Patrimoine
  if (r.patri) {
    const p = r.patri; s = sombre();
    ajoute("patrimoine", "Patrimoine", `
      ${tete("PATRIMOINE")}
      ${anTexte(96, 480, p.pct != null ? anPct(p.pct, true) : anEur(p.eur, true), p.pct != null ? 210 : 150, { serif: true })}
      ${anTexte(96, 580, "pour ton patrimoine net " + (enCours ? "depuis janvier" : "sur l'année"), 46, { op: 0.85 })}
      ${anTexte(96, 760, "De " + anEur(p.depart) + " à " + anEur(p.fin), 52, { poids: 500 })}
      ${p.pct != null ? anTexte(96, 830, anEur(p.eur, true) + (enCours ? " depuis janvier" : " en un an"), 46, { op: 0.85, c: vif() }) : ""}
      ${p.meilleur ? anTexte(96, 990, "Ton plus beau mois", 40, { op: 0.75 }) + anPuce(96, 1020, p.meilleur.mois + " : " + anEur(p.meilleur.eur, true), k) : ""}
      ${anPilou("content", 640, 1400, 340)}`);
  }

  // 6. Prêt
  if (r.pret) {
    const p = r.pret; s = sombre();
    ajoute("pret", p.nom || "Prêt", `
      ${tete(anCourt(p.nom || "Prêt", 24).toUpperCase())}
      ${anTexte(96, 480, anPct(p.pct), 210, { serif: true })}
      ${anTexte(96, 580, "du capital remboursé", 48, { op: 0.85 })}
      ${anBarre(96, 640, 888, p.pct, k, s)}
      ${anTexte(96, 800, p.n + " mensualité" + pl(p.n) + " payée" + pl(p.n) + " en " + an, 52, { poids: 500 })}
      ${anTexte(96, 870, anEur(p.eur) + " remboursés cette année", 46, { op: 0.85 })}
      ${p.restantes != null ? anPuce(96, 960, p.restantes ? "Encore " + p.restantes + " mensualité" + pl(p.restantes) : "Prêt remboursé !", k) : ""}
      ${anPilou("content", 640, 1400, 340)}`);
  }

  // 7. Santé : seulement avec un objectif de poids
  if (r.sante) {
    const h = r.sante; s = sombre();
    const ecart = h.fin - h.debut;
    const haut = h.atteint
      ? anTexte(96, 400, "Objectif de poids", 96, { serif: true }) + anTexte(96, 510, "atteint le " + anDate(h.atteint), 96, { serif: true, c: vif() })
      : h.pct != null
        ? anTexte(96, 480, anPct(h.pct), 210, { serif: true }) + anTexte(96, 580, "du chemin vers ton objectif de " + anKg(h.cible), 46, { op: 0.85 })
          + anBarre(96, 640, 888, h.pct, k, s)
        : anTexte(96, 480, anKg(ecart, true), 190, { serif: true }) + anTexte(96, 580, "vers ton objectif de " + anKg(h.cible), 46, { op: 0.85 });
    ajoute("sante", "Santé", `
      ${tete("SANTÉ")}
      ${haut}
      ${h.mesures >= 2 && Math.abs(ecart) >= 0.1 ? anTexte(96, 800, "Sur l'année : " + anKg(ecart, true), 52, { poids: 500 })
            + anTexte(96, 870, "de " + anKg(h.debut) + " à " + anKg(h.fin), 46, { op: 0.85 }) : ""}
      ${anPilou("joyeux", 260, 1000, 560)}`);
  }

  // 8. Le mois de l'année
  if (r.mois) {
    s = sombre();
    ajoute("mois", "Ton mois de l'année", `
      ${tete("TON MOIS DE L'ANNÉE")}
      ${anTexte(96, 520, r.mois.nom.charAt(0).toUpperCase() + r.mois.nom.slice(1), 190, { serif: true, c: vif() })}
      ${anTexte(96, 620, "Le mois où tout a souri :", 46, { op: 0.85 })}
      ${r.mois.lignes.map((l, i) => anPuce(96, 700 + i * 110, l, k)).join("")}
      ${anPilou("joyeux", 600, 1340, 380)}`);
  }

  // 9. Le récap : les quatre meilleurs chiffres des pages présentes
  const chiffres = [];
  if (r.sport) chiffres.push([anHeures(r.sport.min), "de sport"]);
  if (r.pea) chiffres.push([anPct(r.pea.pct, true), "pour le PEA"]);
  if (r.budget) chiffres.push([anEur(r.budget.net, true), "de budget"]);
  if (r.patri && r.patri.pct != null) chiffres.push([anPct(r.patri.pct, true), "de patrimoine"]);
  if (r.sportObj.length) chiffres.push([String(r.sportObj.length), "objectif" + pl(r.sportObj.length) + " atteint" + pl(r.sportObj.length)]);
  if (r.sante && r.sante.mesures >= 2 && Math.abs(r.sante.fin - r.sante.debut) >= 0.1) chiffres.push([anKg(r.sante.fin - r.sante.debut, true), "sur la balance"]);
  if (r.pret) chiffres.push([anPct(r.pret.pct), "du prêt remboursé"]);
  if (r.crypto && r.crypto.pvPct != null) chiffres.push([anPct(r.crypto.pvPct, true), "en crypto"]);
  r.cto.forEach(c => { if (c.pvPct != null) chiffres.push([anPct(c.pvPct, true), anCourt(c.nom, 16)]); });
  if (chiffres.length >= 2) {
    s = sombre();
    const grille = chiffres.slice(0, 4).map(([v, l], i) => {
      const x = 96 + (i % 2) * 460, y = 470 + Math.floor(i / 2) * 260;
      return anTexte(x, y, v, v.length > 8 ? 76 : 100, { serif: true }) + anTexte(x, y + 64, l, 40, { op: 0.75 });
    }).join("");
    ajoute("recap", "Ton année en chiffres", `
      ${anTexte(96, 200, "TON ANNÉE EN " + Math.min(4, chiffres.length) + " CHIFFRES", 36, { esp: 6, op: 0.75 })}
      ${grille}
      ${anPilou("joyeux", 300, 1120, 480)}
      ${anTexte(540, 1720, "@pilote.appli", 40, { milieu: true, op: 0.8 })}`);
  }
  return cartes;
}

/* ── Fenêtre du bilan ───────────────────────────────────────────────────── */

/** Les deux polices de Pilote, embarquées dans chaque carte : une image SVG
    n'a pas accès aux polices de la page. */
async function anChargerPolices() {
  if (_anPolices !== null) return;
  const lire = async (f, famille, style) => {
    const b = await (await fetch("/vendor/fonts/" + f)).blob();
    const url = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
    return `@font-face { font-family: ${famille}; font-style: ${style}; font-weight: 300 800; src: url(${url}) format("woff2"); }`;
  };
  try {
    _anPolices = (await Promise.all([lire("onest-latin.woff2", "Onest", "normal"),
                                      lire("newsreader-latin.woff2", "Newsreader", "normal")])).join("\n");
  } catch (e) { _anPolices = ""; console.warn("[bilan annuel] polices", e); }
}

let _anIndex = 0;

async function anOuvrir(an) {
  const cur = new Date().getFullYear();
  an = an || (anDisponible(cur) ? cur : anAnnee());
  // Les chiffres du PEA se lisent dans S : un CTO affiché laisse sa place
  if (_estCto() && typeof goTab === "function") goTab("home");
  let ov = document.getElementById("ov-anbilan");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "ov-anbilan";
    ov.className = "ov";
    ov.addEventListener("click", e => { if (e.target === ov) closeOv("ov-anbilan"); });
    ov.addEventListener("keydown", e => {
      if (e.key === "ArrowRight" || e.key === " " || e.key === "Enter") { if (e.target.closest(".an-pied")) return; e.preventDefault(); anAller(_anIndex + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); anAller(_anIndex - 1); }
      else if (e.key === "Escape") closeOv("ov-anbilan");
    });
    document.body.appendChild(ov);
  }
  // Hauteur de la carte : ce que la fenêtre laisse (barres, pied, marges), au
  // plus 600 px ; largeur au format story (9/16)
  const h = Math.max(320, Math.min(600, window.innerHeight - 190));
  ov.innerHTML = `<div class="modal an-modal" tabindex="-1" role="dialog" aria-modal="true" aria-label="Ton année ${an}"
      style="--an-h:${h}px;--an-l:${Math.round(h * 9 / 16)}px">
    <button type="button" class="m-iconbtn an-fermer" onclick="closeOv('ov-anbilan')" aria-label="Fermer"><i class="ph ph-x"></i></button>
    <div class="an-barres" id="an-barres"></div>
    <div class="an-attente" id="an-scene"><i class="ph ph-circle-notch ac-tourne"></i> Pilou relit ton année…</div>
    <div class="an-pied" id="an-pied"></div>
  </div>`;
  ov.classList.add("open");
  // Une année finie, ouverte une fois : le message de l'accueil disparaît
  S.uiPrefs = S.uiPrefs || {};
  if (an < cur && !anVu(an)) {
    S.uiPrefs.anVus = ((S.uiPrefs.anVus) || []).concat([an]);
    _enregistrerUiPrefs();
    if (typeof dashRender === "function") dashRender();
    const fl = document.getElementById("pilou-anbilan");
    if (fl) fl.remove();
  }
  await anChargerPolices();
  const r = await anCalculer(an);
  _anCartes = anComposer(r, (S.config && S.config.prenom) || "");
  _anCartes.an = an;
  _anVideo = null;
  const scene = document.getElementById("an-scene");
  if (!scene) return;
  if (_anCartes.length < 2) {
    scene.className = "an-attente";
    scene.innerHTML = `<div class="m-empty">${pilouVide("pensif")}Pas encore assez de choses notées en ${an} pour raconter ton année.
      Reviens quand tu auras quelques séances, mois de budget ou ordres de bourse.</div>`;
    return;
  }
  scene.className = "an-scene";
  scene.tabIndex = 0;
  scene.setAttribute("role", "button");
  scene.innerHTML = _anCartes.map((c, i) => `<div class="an-feuille" data-i="${i}" aria-label="${escHtml(c.nom)}">${c.svg}</div>`).join("");
  document.getElementById("an-barres").innerHTML = _anCartes.map(() => "<i></i>").join("");
  // Clic à gauche : la carte d'avant ; ailleurs : la suivante
  scene.onclick = e => {
    const b = scene.getBoundingClientRect();
    anAller(_anIndex + (e.clientX - b.left < b.width * 0.28 ? -1 : 1));
  };
  anAller(0);
  // Le focus dans la fenêtre (pour les flèches du clavier), sans contour sur la carte
  scene.closest(".an-modal").focus();
}

/** Montre la carte i : celles d'avant partent sur la gauche, la suivante
    attend dessous, comme une pile de feuilles */
function anAller(i) {
  if (!_anCartes.length) return;
  _anIndex = Math.max(0, Math.min(_anCartes.length - 1, i));
  document.querySelectorAll("#an-scene .an-feuille").forEach(f => {
    const k = Number(f.dataset.i);
    f.className = "an-feuille" + (k < _anIndex ? " avant" : k === _anIndex + 1 ? " dessous" : k > _anIndex ? " apres" : "");
    f.style.zIndex = String(100 - k);
    f.setAttribute("aria-hidden", k === _anIndex ? "false" : "true");
  });
  document.querySelectorAll("#an-barres i").forEach((b, k) => b.classList.toggle("vu", k <= _anIndex));
  const pied = document.getElementById("an-pied");
  const dernier = _anIndex === _anCartes.length - 1;
  pied.innerHTML = dernier
    ? `<button type="button" class="btn btn-primary btn-sm" onclick="anTelecharger()"><i class="ph ph-download-simple"></i> Télécharger la vidéo</button>
       <button type="button" class="btn btn-ghost btn-sm" onclick="anPartager()"><i class="ph ph-share-network"></i> Partager</button>
       <button type="button" class="btn btn-ghost btn-sm" onclick="anAller(0)"><i class="ph ph-arrow-counter-clockwise"></i> Revoir</button>`
    : `<span class="an-astuce"><i class="ph ph-hand-tap"></i> Clique sur la carte pour la suivante · ${_anIndex + 1} / ${_anCartes.length}</span>`;
}

/* ── La vidéo de l'année (15/11/2026, demande d'Arthur : une vidéo plutôt
   qu'une image par carte) ── Chaque carte reste AN_VIDEO_CARTE ms, la suivante
   glisse depuis la droite (30 images/s ; une image toutes les 0,5 s quand
   rien ne bouge, pour encoder vite). Les images sont encodées en H.264
   (WebCodecs) et rangées dans un MP4 écrit ici (anMp4) : MediaRecorder, qui
   filme le canvas en temps réel, sortait une vidéo vide ou tronquée quand les
   images ne bougent pas (mesuré dans WebView2 le 15/11). */
const AN_VIDEO_CARTE = 3000, AN_VIDEO_GLISSE = 450, AN_VIDEO_FIN = 1000, AN_VIDEO_IPS = 30;
let _anVideo = null, _anMontage = null;

/** Une carte (SVG) prête à dessiner dans un canvas */
function anImage(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = e => { URL.revokeObjectURL(url); ko(e); };
    img.src = url;
  });
}

/** Le fichier MP4 : une piste vidéo H.264. images : [{ data: Uint8Array,
    cle: bool, duree }] dans l'ordre, duree en 1/3000 s ; avcC : la
    description donnée par l'encodeur. */
function anMp4(images, avcC, l, h) {
  const u32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  const u16 = v => [(v >>> 8) & 255, v & 255];
  const txt = s => Array.from(s, c => c.charCodeAt(0));
  const boite = (type, ...parts) => {
    const corps = [].concat(...parts.map(p => Array.from(p)));
    return [...u32(8 + corps.length), ...txt(type), ...corps];
  };
  const plein = (type, version, flags, ...parts) => boite(type, [version, ...u32(flags).slice(1)], ...parts);
  const matrice = [...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)];
  const n = images.length, total = images.reduce((s, x) => s + x.duree, 0), dureeMs = Math.round(total / 3);
  const stts = [];   // durées à la suite, regroupées
  images.forEach(x => { const d = stts[stts.length - 1]; if (d && d[1] === x.duree) d[0]++; else stts.push([1, x.duree]); });
  const ftyp = boite("ftyp", txt("isom"), u32(512), txt("isomiso2avc1mp41"));
  const tailleDonnees = images.reduce((s, x) => s + x.data.length, 0);
  const debutDonnees = ftyp.length + 8;
  const stbl = boite("stbl",
    plein("stsd", 0, 0, u32(1), boite("avc1", new Array(6).fill(0), u16(1), new Array(16).fill(0), u16(l), u16(h),
      u32(0x480000), u32(0x480000), u32(0), u16(1), new Array(32).fill(0), u16(0x18), u16(0xffff), boite("avcC", avcC))),
    plein("stts", 0, 0, u32(stts.length), [].concat(...stts.map(([c, d]) => [...u32(c), ...u32(d)]))),
    plein("stss", 0, 0, u32(images.filter(x => x.cle).length), [].concat(...images.map((x, i) => x.cle ? u32(i + 1) : []))),
    plein("stsc", 0, 0, u32(1), u32(1), u32(n), u32(1)),
    plein("stsz", 0, 0, u32(0), u32(n), [].concat(...images.map(x => u32(x.data.length)))),
    plein("stco", 0, 0, u32(1), u32(debutDonnees)));
  const moov = boite("moov",
    plein("mvhd", 0, 0, u32(0), u32(0), u32(1000), u32(dureeMs), u32(0x10000), u16(0x100), new Array(10).fill(0), matrice, new Array(24).fill(0), u32(2)),
    boite("trak",
      plein("tkhd", 0, 3, u32(0), u32(0), u32(1), u32(0), u32(dureeMs), new Array(8).fill(0), u16(0), u16(0), u16(0), u16(0), matrice, u32(l * 65536), u32(h * 65536)),
      boite("mdia",
        plein("mdhd", 0, 0, u32(0), u32(0), u32(3000), u32(total), u16(0x55c4), u16(0)),
        plein("hdlr", 0, 0, u32(0), txt("vide"), new Array(12).fill(0), txt("VideoHandler"), [0]),
        boite("minf",
          plein("vmhd", 0, 1, new Array(8).fill(0)),
          boite("dinf", plein("dref", 0, 0, u32(1), plein("url ", 0, 1))),
          stbl))));
  return new Blob([new Uint8Array(ftyp), new Uint8Array([...u32(8 + tailleDonnees), ...txt("mdat")]),
                   ...images.map(x => x.data), new Uint8Array(moov)], { type: "video/mp4" });
}

/** Les cartes du bilan ouvert en vidéo MP4 1080 × 1920 ({ blob, an }) ;
    progres(0..1) suit le montage. Fermer le bilan l'interrompt. */
function anMonterVideo(progres) {
  const cartes = _anCartes;
  if (_anVideo && _anVideo.cartes === cartes) return Promise.resolve(_anVideo);
  if (_anMontage) return _anMontage;
  const ouvert = () => cartes === _anCartes && !!document.querySelector("#ov-anbilan.open");
  _anMontage = (async () => {
    if (typeof VideoEncoder !== "function" || typeof VideoFrame !== "function") throw new Error("vidéo impossible ici");
    const L = 1080, H = 1920, ips = AN_VIDEO_IPS;
    // Baseline d'abord : jamais d'images dans le désordre (le MP4 ci-dessus
    // n'a pas de table de décalage pour elles)
    let config = null;
    for (const codec of ["avc1.42E028", "avc1.4D0028", "avc1.640028"]) {
      const c = { codec, width: L, height: H, bitrate: 6000000, framerate: ips, avc: { format: "avc" } };
      if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; }
    }
    if (!config) throw new Error("H.264 indisponible ici");
    // Chaque SVG rendu une fois en image (le redessiner à chaque image est lent)
    const imgs = await Promise.all(cartes.map(async c => {
      const img = await anImage(c.svg), cv = document.createElement("canvas");
      cv.width = L; cv.height = H;
      cv.getContext("2d").drawImage(img, 0, 0, L, H);
      return cv;
    }));
    const cv = document.createElement("canvas");
    cv.width = L; cv.height = H;
    const cx = cv.getContext("2d");
    const n = imgs.length, D = AN_VIDEO_CARTE, T = AN_VIDEO_GLISSE;
    const dessiner = t => {
      const k = Math.min(n - 1, Math.floor(t / D)), p = t - k * D;
      cx.fillStyle = "#000"; cx.fillRect(0, 0, L, H);
      if (k < n - 1 && p > D - T) {
        const f = (p - (D - T)) / T, e = f < 0.5 ? 2 * f * f : 1 - Math.pow(2 - 2 * f, 2) / 2;
        cx.drawImage(imgs[k], -e * L, 0, L, H);
        cx.drawImage(imgs[k + 1], (1 - e) * L, 0, L, H);
      } else cx.drawImage(imgs[k], 0, 0, L, H);
    };
    const sorties = [];
    let avcC = null, erreur = null, dernier = -1;
    const enc = new VideoEncoder({
      output: (morceau, meta) => {
        if (meta && meta.decoderConfig && meta.decoderConfig.description) avcC = new Uint8Array(meta.decoderConfig.description);
        if (morceau.timestamp <= dernier) erreur = new Error("images dans le désordre");
        dernier = morceau.timestamp;
        const data = new Uint8Array(morceau.byteLength);
        morceau.copyTo(data);
        sorties.push({ data, cle: morceau.type === "key" });
      },
      error: e => { erreur = e; }
    });
    enc.configure(config);
    // Début de chaque image (ms) : une toutes les 0,5 s au plus sur une carte
    // fixe (la première est une image clé), 30 par seconde dans un glissement
    const debuts = [], cles = new Set();
    for (let k = 0; k < n; k++) {
      const fixe = k < n - 1 ? D - T : D + AN_VIDEO_FIN, m = Math.ceil(fixe / 500);
      cles.add(debuts.length);
      for (let j = 0; j < m; j++) debuts.push(k * D + j * fixe / m);
      if (k < n - 1) {
        const g = Math.round(T * ips / 1000);
        for (let j = 0; j < g; j++) debuts.push(k * D + fixe + j * T / g);
      }
    }
    debuts.push(n * D + AN_VIDEO_FIN);
    const nb = debuts.length - 1;
    try {
      for (let i = 0; i < nb; i++) {
        if (erreur) throw erreur;
        if (!ouvert()) throw new DOMException("bilan fermé", "AbortError");
        dessiner(debuts[i]);
        const image = new VideoFrame(cv, { timestamp: Math.round(debuts[i] * 1000), duration: Math.round((debuts[i + 1] - debuts[i]) * 1000) });
        enc.encode(image, { keyFrame: cles.has(i) });
        image.close();
        // L'encodeur garde au plus quelques images d'avance
        while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 5));
        if (i % 5 === 0) { if (progres) progres(i / nb); await new Promise(r => setTimeout(r, 0)); }
      }
      await enc.flush();
    } finally { if (enc.state !== "closed") enc.close(); }
    if (erreur) throw erreur;
    if (!avcC || sorties.length !== nb) throw new Error("encodage incomplet (" + sorties.length + "/" + nb + ")");
    sorties.forEach((x, i) => { x.duree = Math.round(debuts[i + 1] * 3) - Math.round(debuts[i] * 3); });
    _anVideo = { blob: anMp4(sorties, avcC, L, H), an: cartes.an, cartes };
    return _anVideo;
  })().finally(() => { _anMontage = null; });
  return _anMontage;
}

/** Le pied du bilan pendant le montage */
function anProgres(f) {
  const pied = document.getElementById("an-pied");
  if (!pied) return;
  let el = document.getElementById("an-progres");
  if (!el) {
    pied.innerHTML = `<span class="an-astuce" id="an-progres"></span>`;
    el = document.getElementById("an-progres");
  }
  el.innerHTML = `<i class="ph ph-circle-notch ac-tourne"></i> Pilou monte ta vidéo… ${Math.round(f * 100)} %`;
}

function anBase64(blob) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => ko(r.error);
    r.readAsDataURL(blob);
  });
}

/** « Télécharger la vidéo » : où l'enregistrer, puis la vidéo part par
    morceaux au pont (Api.video_debut / video_morceau / video_fin) */
async function anTelecharger() {
  const api = window.pywebview && pywebview.api;
  if (!api || !api.video_debut) { showToastModern("Possible seulement dans l'app", "warn"); return; }
  let enCours = false;
  try {
    anProgres(0);
    const v = await anMonterVideo(anProgres);
    anAller(_anIndex);
    const r = await api.video_debut("Pilote - Mon année " + v.an);
    if (!r || !r.ok) {
      if (!(r && r.cancelled)) showToastModern("Vidéo non enregistrée : " + ((r && r.error) || "?"), "err");
      return;
    }
    enCours = true;
    const MORCEAU = 3 * 512 * 1024;   // multiple de 3 : chaque morceau se code seul en base64
    for (let o = 0; o < v.blob.size; o += MORCEAU) {
      const m = await api.video_morceau(await anBase64(v.blob.slice(o, o + MORCEAU)));
      if (!m || !m.ok) { enCours = false; throw new Error((m && m.error) || "écriture"); }
    }
    enCours = false;
    const f = await api.video_fin(true);
    if (f && f.ok) showToastModern("Vidéo enregistrée", "ok");
    else showToastModern("Vidéo non enregistrée : " + ((f && f.error) || "?"), "err");
  } catch (e) {
    if (enCours) api.video_fin(false);
    if (document.querySelector("#ov-anbilan.open")) anAller(_anIndex);
    if (!(e && e.name === "AbortError")) {
      showToastModern("Vidéo non enregistrée", "err");
      console.warn("[bilan annuel] vidéo", e);
    }
  }
}

/** « Partager » : la vidéo dans la fenêtre de partage du système. Elle ne
    s'ouvre que juste après un clic : si la vidéo vient d'être montée, il
    faut recliquer. Sans partage possible ici : on l'enregistre. */
async function anPartager() {
  const pret = !!(_anVideo && _anVideo.cartes === _anCartes);
  try {
    if (!pret) anProgres(0);
    const v = await anMonterVideo(anProgres);
    if (!pret) anAller(_anIndex);
    const fichier = new File([v.blob], "Pilote - Mon année " + v.an + ".mp4", { type: "video/mp4" });
    if (!(navigator.canShare && navigator.canShare({ files: [fichier] }))) {
      showToastModern("Partage indisponible ici : enregistre la vidéo, puis envoie-la", "warn");
      return anTelecharger();
    }
    try { await navigator.share({ files: [fichier], title: "Mon année avec Pilote" }); }
    catch (e) {
      if (e && e.name === "NotAllowedError" && !pret) showToastModern("Ta vidéo est prête : clique encore sur Partager", "ok");
      else if (!(e && e.name === "AbortError")) throw e;
    }
  } catch (e) {
    if (document.querySelector("#ov-anbilan.open")) anAller(_anIndex);
    if (e && e.name === "AbortError") return;
    showToastModern("Partage impossible ici : utilise « Télécharger la vidéo »", "warn");
    console.warn("[bilan annuel] partage", e);
  }
}

/** Tuile d'accueil : à partir du 1er janvier, le bilan de l'année qui vient de
    finir, jusqu'à ce qu'il ait été ouvert (choix d'Arthur, 13/11/2026). */
function dashAnBilan() {
  const an = anAnnee();
  if (an < AN_DIRECT || !S || anVu(an)) return null;
  return { lbl: "Ton année " + an, val: null, go: null, vizCls: "dash-viz-haut",
           sub: "Pilou a préparé ton bilan de l'année.",
           viz: `<div class="an-tuile"><span class="pilou" aria-hidden="true">${pilouSvg("salut")}</span>
             <button type="button" class="btn btn-primary btn-sm dash-tile-btn" onclick="event.stopPropagation();anOuvrir(${an})">
               <i class="ph ph-sparkle"></i> Voir mon année</button></div>` };
}

/** Au lancement, tant que le bilan de l'année finie n'a pas été ouvert : la
    tuile mise en tête une fois, et Pilou qui le propose (carte flottante). */
function anDemarrer() {
  const an = anAnnee();
  if (an < AN_DIRECT || !S || _estCto() || anVu(an)) return;
  S.uiPrefs = S.uiPrefs || {};
  if (S.uiPrefs.anBilanTuile !== an) {
    S.uiPrefs.anBilanTuile = an;
    S.uiPrefs.dash = [{ id: "an-bilan", on: true }].concat(dashConfig().filter(c => c.id !== "an-bilan"));
    _enregistrerUiPrefs();
    if (typeof dashRender === "function") dashRender();
  }
  if (document.querySelector(".pl-flot, .ov.open")) return;
  const box = document.createElement("div");
  box.id = "pilou-anbilan";
  box.className = "pl-flot";
  box.innerHTML = `<span class="pilou" aria-hidden="true">${pilouSvg("salut")}</span>
    <div class="pp-bulle"><button type="button" class="pl-flot-x" aria-label="Fermer"><i class="ph ph-x"></i></button>
      <div class="pl-flot-t">Ton année ${an} est prête&#8239;!</div>
      J'ai relu toute ton année : des cartes à garder ou à partager.
      <div class="pl-flot-acts"><span class="sp"></span>
        <button type="button" class="btn btn-ghost btn-sm" data-non>Plus tard</button>
        <button type="button" class="btn btn-primary btn-sm" data-ok>Voir mon année</button></div></div>`;
  document.body.appendChild(box);
  box.querySelectorAll("[data-non], .pl-flot-x").forEach(b => { b.onclick = () => box.remove(); });
  box.querySelector("[data-ok]").onclick = () => { box.remove(); anOuvrir(an); };
}

/** Paramètres → Mon année : chaque année qui a des données et un bilan
    disponible, la plus récente en tête */
function anRenderReglages() {
  const box = document.getElementById("cfg-anbilan");
  if (!box) return;
  const cur = new Date().getFullYear(), ans = new Set();
  const note = d => { const y = Number(String(d || "").slice(0, 4)); if (y >= 2000 && y <= cur && anDisponible(y)) ans.add(y); };
  try {
    const pea = _etatPea() || {};
    (pea.transactions || []).forEach(x => note(normDate(x.date)));
    if (SP && SP.sessions) SP.sessions.forEach(x => note(x.date));
    if (typeof F !== "undefined" && F && F.transactions) F.transactions.forEach(x => note(x.date));
    if (SA) saSorted().forEach(x => note(x.date));
    if (Array.isArray(_paSerie)) _paSerie.forEach(x => note(x.date));
    if (CTO) ctoComptes().forEach(c => ((ctoEtat(c.id) || {}).transactions || []).forEach(x => note(normDate(x.date))));
    if (typeof PR !== "undefined" && PR) (PR.remboursements || []).forEach(x => note(x.date));
  } catch (e) { console.warn("[bilan annuel] années", e); }
  const liste = [...ans].sort((a, b) => b - a);
  box.innerHTML = liste.length ? liste.map(y => `<div class="an-annee">
      <span class="an-annee-t">${y}</span>
      <span class="an-annee-s">${y === cur ? "En cours : il se met à jour au fil de l'année" : "Année terminée"}</span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="anOuvrir(${y})"><i class="ph ph-sparkle"></i> Voir</button>
    </div>`).join("")
    : `<div class="m-empty">${pilouVide("pensif")}Rien à raconter pour l'instant : note quelques séances,
        un mois de budget ou des ordres de bourse.</div>`;
}

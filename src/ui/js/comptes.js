/* Mes comptes : état, calculs, écrans du mois et de l'année, saisie (docs/modules/comptes.md). */
"use strict";

/* ════════════════════════════════════════════════════════
   MES COMPTES (FINANCES PERSO) — module
════════════════════════════════════════════════════════ */

let F = null;
let _finMonth = null;
let _finYear = null;
let _finCharts = { pie: null, bar: null, year: null };
let _finPendingList = [];
let _finEditingTxId  = null;
let _finEditingRecId = null;
let _finCatFilter    = "expense";
let _finTxModalType  = "expense";
let _finRecModalType = "expense";
let _finBootstrapped = false;
let _finSaveTimer    = null;
let _finSel          = new Set();   // ids des transactions cochées (changements en lot)
let _finTxVus        = [];          // ids affichés par finRenderTxList, dans l'ordre

async function finLoad() {
  if (!window.pywebview || !window.pywebview.api || !window.pywebview.api.load_finances) {
    return false;
  }
  try {
    const r = await window.pywebview.api.load_finances();
    if (!r || !r.ok) return false;
    F = r.data || {};
    F.categories   = F.categories   || [];
    F.sources      = F.sources      || [];
    F.transactions = F.transactions || [];
    F.recurrences  = F.recurrences  || [];
    F._nid = F._nid || { tx: 1, cat: 1, sub: 1, src: 1, rec: 1 };
    return true;
  } catch (e) { console.warn("[fin] load KO:", e); return false; }
}

function finPersist() {
  if (!F) return;
  if (_finSaveTimer) clearTimeout(_finSaveTimer);
  _finSaveTimer = setTimeout(finSaveNow, 400);
}

/* Écrit tout de suite (fin du délai, ou vidange avant fermeture : voir
   _vidangeurs). Un échec s'affiche : jusqu'à la 4.3.13 il n'allait qu'à la
   console. */
async function finSaveNow() {
  if (_finSaveTimer) { clearTimeout(_finSaveTimer); _finSaveTimer = null; }
  if (!F || !(window.pywebview && window.pywebview.api && window.pywebview.api.save_finances)) return;
  try {
    const r = await window.pywebview.api.save_finances(F);
    if (!r || !r.ok) throw new Error((r && r.error) || "écriture refusée");
  } catch(e) {
    console.warn("[fin] save KO:", e);
    _alerteEnregistrement("Enregistrement de Mes comptes impossible : " + ((e && e.message) || e));
  }
}
_vidangeurs.push(async () => { if (_finSaveTimer) await finSaveNow(); });

// ── Helpers ──
function _finEsc(s) {
  if (!s) return "";
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function _finParseISO(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function _finDateToISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function _finDateToFR(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function _finLastDayOfMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
function _finAdvanceDue(date, rec) {
  const d = new Date(date);
  const freq = rec.frequency;
  if (freq === "weekly")    { d.setDate(d.getDate() + 7); return d; }
  // Mois, trimestre, année : même jour que la date de départ, ramené au dernier
  // jour du mois s'il n'existe pas. setMonth(+1) envoyait le 31 janvier au
  // 3 mars (février sauté), puis la date glissait (FIN-07)
  const jour = rec.startDate ? +String(rec.startDate).slice(8, 10) : d.getDate();
  const plusMois = n => {
    const r = new Date(d.getFullYear(), d.getMonth() + n, 1);
    r.setDate(Math.min(jour, _finLastDayOfMonth(r.getFullYear(), r.getMonth())));
    return r;
  };
  if (freq === "quarterly") return plusMois(3);
  if (freq === "yearly")    return plusMois(12);
  if (freq === "monthly-dom") {
    const dom = rec.dayOfMonth || 1;
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    const last = _finLastDayOfMonth(d.getFullYear(), d.getMonth());
    d.setDate(Math.min(dom, last));
    return d;
  }
  // "monthly" simple
  return plusMois(1);
}
function finFmtAbs(amount) {
  return Math.abs(amount).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
function finFmtSigned(amount) {
  return (amount >= 0 ? "+" : "−") + finFmtAbs(amount);
}
function finUid(kind) {
  F._nid = F._nid || { tx: 1, cat: 1, sub: 1, src: 1, rec: 1 };
  const id = F._nid[kind] || 1;
  F._nid[kind] = id + 1;
  return id;
}
function finMonthLabel(y, m) {
  const months = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
  return months[m] + " " + y;
}
function finTxIsInMonth(tx, y, m) {
  if (!tx.date) return false;
  const [Y, M] = tx.date.split("-").map(Number);
  return Y === y && M === (m + 1);
}
function finCatById(id) { return F.categories.find(c => c.id === id); }

/* « Autres dépenses » et « Autres revenus » ferment toujours la liste : ce
   sont des fourre-tout, et une catégorie créée ensuite (ajoutée en fin de
   tableau) les laissait au milieu. Le tri se fait à l'affichage : le fichier
   garde son ordre, et une catégorie future se range aussi avant « Autres ». */
function finIsCatchAll(c) { return /^autres?\b/i.test(String((c && c.name) || "").trim()); }
function finCatsOrdered(type) {
  const l = F.categories.filter(c => c.type === type);
  return l.filter(c => !finIsCatchAll(c)).concat(l.filter(finIsCatchAll));
}

/* ── Emoji des categories / sous-categories ──
   Chaque entree porte son emoji ; on retombe sur un pictogramme neutre
   pour les categories creees avant la v4.1.2 et jamais personnalisees. */
const FIN_FALLBACK_ICON = { expense: "\u{1F3F7}\u{FE0F}", income: "\u{1F4B0}" };
const FIN_ICON_CHOICES = [
  "\u{1F6D2}", "\u{1F37D}\u{FE0F}", "\u{1F35F}", "\u{2615}", "\u{1F3E0}", "\u{1F511}", "\u{26A1}", "\u{1F4A7}",
  "\u{1F4F6}", "\u{1F4F1}", "\u{1F4FA}", "\u{1F4BB}", "\u{1F697}", "\u{26FD}", "\u{1F687}", "\u{2708}\u{FE0F}",
  "\u{1F6B2}", "\u{1F3E5}", "\u{1F48A}", "\u{1F453}", "\u{1F3AC}", "\u{1F3AE}", "\u{1F3B5}", "\u{1F4DA}",
  "\u{1F455}", "\u{1F45F}", "\u{1F381}", "\u{2764}\u{FE0F}", "\u{1F3CB}\u{FE0F}", "\u{26BD}", "\u{1F3C3}", "\u{1F43E}",
  "\u{1F3E6}", "\u{1F4B3}", "\u{1F4B6}", "\u{1F4B0}", "\u{1F4C8}", "\u{1F31F}", "\u{1F6E0}\u{FE0F}", "\u{1F4E6}"
];

function finCatIcon(c) {
  if (!c) return "\u2022";
  return c.icon || FIN_FALLBACK_ICON[c.type] || "\u{1F3F7}\u{FE0F}";
}
function finSubIcon(sb) { return (sb && sb.icon) || "\u2022"; }

/* Emoji deviné d'après le libellé, pour les catégories et sous-catégories
   créées sans emoji. Mots comparés sans accents ni majuscules ; la première
   règle qui correspond gagne, d'où les plus précises en tête. */
const FIN_ICON_GUESS = [
  [/\b(lessive|laverie|washin|pressing)/, "\u{1F9FA}"],
  [/\b(crous|cantine|resto u)/, "\u{1F393}"],
  [/\b(assurance)/, "\u{1F6E1}\u{FE0F}"],
  [/\b(courses|supermarche|carrefour|leclerc|lidl|auchan|intermarche|epicerie)/, "\u{1F6D2}"],
  [/\b(boulangerie|pain)\b/, "\u{1F956}"],
  [/\b(cafe|coffee)/, "\u{2615}"],
  [/\b(restaurant|resto|repas)/, "\u{1F37D}\u{FE0F}"],
  [/\b(livraison|uber ?eats|deliveroo)/, "\u{1F6F5}"],
  [/\b(alcool|biere|vin|apero)\b/, "\u{1F37A}"],
  [/\b(bar|soiree|sortie|fete)s?\b/, "\u{1F37B}"],
  [/\b(plaisir|loisir)/, "\u{1F389}"],
  [/\b(loyer)/, "\u{1F511}"],
  [/\b(electricite|edf|energie|gaz)\b/, "\u{26A1}"],
  [/\b(internet|box|wifi)\b/, "\u{1F4F6}"],
  [/\b(eau)\b/, "\u{1F6B0}"],
  [/\b(telephone|forfait|mobile)/, "\u{1F4F1}"],
  [/\b(carburant|essence|gasoil)/, "\u{26FD}"],
  [/\b(covoit|blablacar|voiture|auto)/, "\u{1F697}"],
  [/\b(train|sncf|tgv|ter)\b/, "\u{1F686}"],
  [/\b(bus|tram|metro|transports?|mistral|navigo)\b/, "\u{1F687}"],
  [/\b(taxi|vtc|uber)\b/, "\u{1F695}"],
  [/\b(parking|peage)/, "\u{1F17F}\u{FE0F}"],
  [/\b(velo)/, "\u{1F6B2}"],
  [/\b(avion|vol)\b/, "\u{2708}\u{FE0F}"],
  [/\b(vacances|voyage|hotel|airbnb)/, "\u{1F9F3}"],
  [/\b(medecin|docteur|consultation)/, "\u{1FA7A}"],
  [/\b(pharmacie|medicament)/, "\u{1F48A}"],
  [/\b(dentiste)/, "\u{1F9B7}"],
  [/\b(mutuelle|secu|securite sociale|ameli)/, "\u{1F4CB}"],
  [/\b(salle de sport|muscu|fitness|gym)/, "\u{1F3CB}\u{FE0F}"],
  [/\b(sport|bds)/, "\u{1F3C3}"],
  [/\b(cinema|film)/, "\u{1F3AC}"],
  [/\b(jeux?|gaming)\b/, "\u{1F3AE}"],
  [/\b(musique|concert|spotify)/, "\u{1F3B5}"],
  [/\b(livres?|librairie)\b/, "\u{1F4DA}"],
  [/\b(streaming|netflix|disney)/, "\u{1F4FA}"],
  [/\b(abonnement)/, "\u{1F501}"],
  [/\b(cloud|logiciel)/, "\u{2601}\u{FE0F}"],
  [/\b(vetement|habit)/, "\u{1F455}"],
  [/\b(chaussure)/, "\u{1F45F}"],
  [/\b(coiffeur)/, "\u{1F487}"],
  [/\b(hygiene|beaute|cosmetique)/, "\u{1F9F4}"],
  [/\b(electronique|informatique|ordinateur)/, "\u{1F4BB}"],
  [/\b(maison|deco|meuble)/, "\u{1F6CB}\u{FE0F}"],
  [/\b(bricolage|outil)/, "\u{1F527}"],
  [/\b(jardin|plante)/, "\u{1F331}"],
  [/\b(animaux|animal|chat|chien|veto)\b/, "\u{1F43E}"],
  [/\b(cadeau)/, "\u{1F381}"],
  [/\b(dons?|associations?|asso)\b/, "\u{2764}\u{FE0F}"],
  [/\b(ecole|etudes?|fac|universite|scolarite|fournitures|bde)\b/, "\u{1F393}"],
  [/\b(impots?|taxes?)\b/, "\u{1F9FE}"],
  [/\b(rembourse)/, "\u{21A9}\u{FE0F}"],
  [/\b(carte)/, "\u{1F4B3}"],
  [/\b(banque|bancaires?|agios)\b/, "\u{1F3E6}"],
  [/\b(potes?|amis?|copains?)\b/, "\u{1F465}"],
  [/\b(famille|parents?)\b/, "\u{1F46A}"],
  [/\b(epargne|livret)/, "\u{1F416}"],
  [/\b(pea)\b/, "\u{1F4C8}"],
  [/\b(cto|compte-titres|actions?)\b/, "\u{1F4CA}"],
  [/\b(crypto|bitcoin)/, "\u{1FA99}"],
  [/\b(invest)/, "\u{1F4B9}"],
  [/\b(interets?)\b/, "\u{1FA99}"],
  [/\b(salaire|paie)\b/, "\u{1F4B6}"],
  [/\b(primes?|bonus)\b/, "\u{1F31F}"],
  [/\b(aides?|caf|apl)\b/, "\u{1F91D}"],
];

function finNorm(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function finGuessIcon(name) {
  const n = finNorm(name);
  const r = n && FIN_ICON_GUESS.find(([re]) => re.test(n));
  return r ? r[1] : "";
}

/** Complète l'emoji des catégories et sous-catégories qui n'en ont pas (ou
    qui ont gardé le pictogramme générique 🏷️ / • posé par défaut). Une
    sous-catégorie au libellé inconnu prend l'emoji de sa catégorie.
    Renvoie true si quelque chose a changé (à enregistrer). */
function finBackfillIcons() {
  let n = 0;
  F.categories.forEach(c => {
    if (!c.icon || c.icon === FIN_FALLBACK_ICON.expense) {
      const g = finGuessIcon(c.name);
      if (g) { c.icon = g; n++; }
    }
    const parent = (c.icon && c.icon !== FIN_FALLBACK_ICON.expense) ? c.icon : "";
    (c.subs || []).forEach(s => {
      if (s.icon && s.icon !== "\u2022") return;
      const g = finGuessIcon(s.name) || parent;
      if (g) { s.icon = g; n++; }
    });
  });
  return n > 0;
}

/* Selecteur d'emoji : palette cliquable + saisie libre.
   finPickIcon() ouvre la modale et rappelle le callback avec l'emoji choisi. */
let _finIconCb = null;

function finPickIcon(current, title, onPick) {
  _finIconCb = onPick || null;
  document.getElementById("fin-icon-title").textContent = title || "Emoji";
  document.getElementById("fin-icon-free").value = current || "";
  document.getElementById("fin-icon-grid").innerHTML = FIN_ICON_CHOICES.map(e => `
    <button type="button" onclick="finIconPick('${e}')"
      style="width:34px;height:34px;border-radius:8px;font-size:18px;cursor:pointer;background:var(--bg3);
             border:2px solid ${e === current ? "var(--accent)" : "var(--brd2)"}">${e}</button>`).join("");
  openOvTop("ov-fin-icon");
}

function finIconPick(e) {
  document.getElementById("fin-icon-free").value = e;
  finIconConfirm();
}

function finIconConfirm() {
  const v = (document.getElementById("fin-icon-free").value || "").trim().slice(0, 4);
  closeOv("ov-fin-icon");
  const cb = _finIconCb;
  _finIconCb = null;
  if (cb) cb(v);
}
function finSubById(catId, subId) {
  const c = finCatById(catId);
  if (!c) return null;
  return (c.subs || []).find(s => s.id === subId);
}
function finSrcById(id) { return F.sources.find(s => s.id === id); }
function finRecById(id) { return F.recurrences.find(r => r.id === id); }

// ── Récurrents : process + pending list ──
function finProcessRecurrences() {
  if (!F || !F.recurrences) return;
  const today = new Date(); today.setHours(0,0,0,0);
  let mutated = false;

  // 1. Auto-crée les fixes en retard et avance leur nextDue
  for (const r of F.recurrences) {
    if (r.status === "paused") continue;
    if (!r.nextDue) {
      r.nextDue = r.startDate || _finDateToISO(today);
      mutated = true;
    }
    // Suivi par les relevés : rien n'est créé (l'opération arrive par
    // l'import). Seuls l'échéance et le dernier prix vu avancent (finAbo*)
    if (r.amountMode === "suivi") { if (_finAboAvancer(r, today)) mutated = true; continue; }
    if (r.amountMode !== "fixed") continue;
    let due = _finParseISO(r.nextDue);
    while (due <= today) {
      finCreateTxFromRec(r, _finDateToISO(due), r.amount);
      const next = _finAdvanceDue(due, r);
      r.nextDue = _finDateToISO(next);
      due = next;
      mutated = true;
    }
  }
  if (mutated) finPersist();

  // 2. Liste des occurrences variables en attente (sans persister)
  _finPendingList = [];
  for (const r of F.recurrences) {
    if (r.status === "paused" || r.amountMode !== "variable") continue;
    if (!r.nextDue) continue;
    let due = _finParseISO(r.nextDue);
    // Limite défensive : max 12 occurrences en attente par récurrent
    let n = 0;
    while (due <= today && n < 12) {
      _finPendingList.push({
        recurrenceId: r.id,
        scheduledDate: _finDateToISO(due),
        defaultAmount: r.amount,
      });
      due = _finAdvanceDue(due, r);
      n++;
    }
  }
  // Sort by date asc
  _finPendingList.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
}

function finCreateTxFromRec(rec, date, amount) {
  F.transactions.push({
    id: finUid("tx"), date,
    label: rec.label,
    amount: Number(amount) || 0,
    type: rec.type,
    categoryId: rec.categoryId,
    subcategoryId: rec.subcategoryId || null,
    sourceId: rec.sourceId,
    note: rec.note || "",
    recurrenceId: rec.id,
    createdAt: new Date().toISOString(),
  });
}

// ── Navigation mensuelle ──
function finChangeMonth(delta) {
  if (!_finMonth) { finGoToday(); return; }
  let y = _finMonth.year, m = _finMonth.month + delta;
  while (m < 0)  { m += 12; y--; }
  while (m > 11) { m -= 12; y++; }
  _finMonth = { year: y, month: m };
  finRenderAll();
}
function finGoToday() {
  const now = new Date();
  _finMonth = { year: now.getFullYear(), month: now.getMonth() };
  finRenderAll();
}

// ── Navigation annuelle (récap année indépendant du mois affiché) ──
function finChangeYear(delta) {
  if (_finYear == null) _finYear = new Date().getFullYear();
  _finYear += delta;
  finRenderYearRecap();
}
function finGoCurrentYear() {
  _finYear = new Date().getFullYear();
  finRenderYearRecap();
}

// ── Calculs ──
/** Catégorie de dépense cochée « épargne » (onglet Analyse) : l'argent est mis
    de côté, il ne compte ni dans les dépenses ni dans leurs catégories. */
function finEstEpargne(catId) {
  const c = finCatById(Number(catId));
  return !!(c && c.epargne && c.type === "expense");
}
/* net = ce qui reste : revenus − dépenses − épargne */
function finComputeMonthTotals(y, m) {
  let income = 0, expense = 0, epargne = 0, incC = 0, expC = 0;
  for (const tx of F.transactions) {
    if (!finTxIsInMonth(tx, y, m)) continue;
    const v = Number(tx.amount) || 0;
    if (tx.type === "income") { income += v; incC++; }
    else if (finEstEpargne(tx.categoryId)) epargne += v;
    else                      { expense += v; expC++; }
  }
  return { income, expense, epargne, net: income - expense - epargne, incCount: incC, expCount: expC };
}

// ── Calculs annuels (récap année) ──
function finComputeYearTotals(year) {
  let income = 0, expense = 0, epargne = 0;
  const monthly = Array.from({length: 12}, () => ({ income: 0, expense: 0, epargne: 0 }));
  const byCatExpense = {};   // categoryId -> sum
  for (const tx of F.transactions) {
    if (!tx.date) continue;
    const [Y, M] = tx.date.split("-").map(Number);
    if (Y !== year) continue;
    const v = Number(tx.amount) || 0;
    if (tx.type === "income") {
      income += v;
      monthly[M - 1].income += v;
    } else if (finEstEpargne(tx.categoryId)) {
      epargne += v;
      monthly[M - 1].epargne += v;
    } else {
      expense += v;
      monthly[M - 1].expense += v;
      if (tx.categoryId) byCatExpense[tx.categoryId] = (byCatExpense[tx.categoryId] || 0) + v;
    }
  }
  return { income, expense, epargne, net: income - expense - epargne, monthly, byCatExpense };
}

// ── Render orchestrator ──
function finRenderAll() {
  if (!F || !_finMonth) return;
  if (_finYear == null) _finYear = new Date().getFullYear();
  finRenderHeader();
  finRenderPending();
  finRenderKpis();
  finRefreshFilters();
  finRenderTxList();
  finRenderCharts();
  finRenderYearRecap();
  faRender();   // onglet Analyse, s'il est ouvert
}

function finRenderYearRecap() {
  if (!F || _finYear == null) return;
  const lbl = document.getElementById("fin-year-lbl");
  if (lbl) lbl.textContent = _finYear;
  const t = finComputeYearTotals(_finYear);
  finRenderYearKpis(t);
  finRenderYearChart(t);
  finRenderYearTop(t);
}

function finRenderYearKpis(t) {
  // Moyenne mensuelle calculée sur les mois "avec activité" pour rester pertinent
  let active = 0;
  for (const m of t.monthly) if (m.income > 0 || m.expense > 0 || m.epargne > 0) active++;
  const avgI = active ? t.income / active : 0;
  const avgE = active ? t.expense / active : 0;
  const avgN = active ? t.net / active : 0;

  document.getElementById("fin-year-kpi-income").textContent      = finFmtAbs(t.income);
  document.getElementById("fin-year-kpi-income-sub").textContent  = active ? `moy ${finFmtAbs(avgI)} / mois (${active} mois)` : "—";
  document.getElementById("fin-year-kpi-expense").textContent     = finFmtAbs(t.expense);
  document.getElementById("fin-year-kpi-expense-sub").textContent = active ? `moy ${finFmtAbs(avgE)} / mois (${active} mois)` : "—";

  const netEl = document.getElementById("fin-year-kpi-net");
  netEl.textContent = finFmtSigned(t.net);
  netEl.style.color = t.net > 0 ? "var(--g)" : t.net < 0 ? "var(--r)" : "var(--txt2)";
  document.getElementById("fin-year-kpi-net-sub").textContent = active ? `moy ${finFmtSigned(avgN)} / mois` + (t.epargne ? `, après ${finFmtAbs(t.epargne)} mis de côté` : "") : "—";
}

/** L'épargne dans les graphiques : la couleur d'accent, comme dans Analyse. */
function finCouleurEpargne() {
  return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c026d3";
}

function finRenderYearChart(t) {
  const canvas = document.getElementById("fin-chart-year");
  if (!canvas) return;
  const months = ["Jan","Fév","Mar","Avr","Mai","Juin","Juil","Août","Sep","Oct","Nov","Déc"];
  const txtColor  = getComputedStyle(document.body).getPropertyValue("color") || "#18181b";
  const gridColor = getComputedStyle(document.documentElement).getPropertyValue("--brd").trim() || "rgba(0,0,0,0.07)";

  if (_finCharts.year) _finCharts.year.destroy();
  _finCharts.year = new Chart(canvas, {
    type: "bar",
    data: {
      labels: months,
      datasets: [
        { label: "Revenus",  data: t.monthly.map(m => m.income),  backgroundColor: "#16a34a", borderRadius: 4, maxBarThickness: 28 },
        { label: "Dépenses", data: t.monthly.map(m => m.expense), backgroundColor: "#dc2626", borderRadius: 4, maxBarThickness: 28 },
        ...(t.epargne ? [{ label: "Épargne", data: t.monthly.map(m => m.epargne), backgroundColor: finCouleurEpargne(), borderRadius: 4, maxBarThickness: 28 }] : []),
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", labels: { color: txtColor, boxWidth: 12, font: { size: 11 } } },
        tooltip: { callbacks: { label: ctx => ctx.dataset.label + ": " + Number(ctx.raw).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €" } }
      },
      scales: {
        x: { ticks: { color: txtColor }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { color: txtColor, callback: v => Number(v).toLocaleString("fr-FR") + " €" }, grid: { color: gridColor } }
      }
    }
  });
}

function finRenderYearTop(t) {
  const list = document.getElementById("fin-year-top-list");
  if (!list) return;
  const total = Object.values(t.byCatExpense).reduce((a, b) => a + b, 0);
  if (!total) { list.innerHTML = `<div class="fin-empty">Aucune dépense cette année.</div>`; return; }

  const sorted = Object.entries(t.byCatExpense)
    .map(([id, amount]) => ({ id: Number(id), amount, pct: (amount / total) * 100 }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  list.innerHTML = sorted.map((entry, i) => {
    const cat = finCatById(entry.id);
    if (!cat) return "";
    const color = cat.color || "#a1a1aa";
    return `<div class="fin-top-row">
      <span class="fin-top-rank">${i + 1}</span>
      <span class="fin-top-color" style="background:${color}"></span>
      <span class="fin-top-name"><span class="fin-ico">${_finEsc(finCatIcon(cat))}</span> ${_finEsc(cat.name)}</span>
      <div class="fin-top-bar-wrap"><div class="fin-top-bar" style="width:${entry.pct.toFixed(1)}%;background:${color}"></div></div>
      <span class="fin-top-pct">${entry.pct.toFixed(1)}%</span>
      <span class="fin-top-amount">${finFmtAbs(entry.amount)}</span>
    </div>`;
  }).join("");
}

function finRenderHeader() {
  document.getElementById("fin-month-lbl").textContent = finMonthLabel(_finMonth.year, _finMonth.month);
  const { net } = finComputeMonthTotals(_finMonth.year, _finMonth.month);
  const valEl = document.getElementById("fin-balance-val");
  valEl.textContent = finFmtSigned(net);
  valEl.classList.remove("pos","neg","neu");
  valEl.classList.add(net > 0 ? "pos" : net < 0 ? "neg" : "neu");
}

function finRenderKpis() {
  const t = finComputeMonthTotals(_finMonth.year, _finMonth.month);
  document.getElementById("fin-kpi-income").textContent = finFmtAbs(t.income);
  document.getElementById("fin-kpi-expense").textContent = finFmtAbs(t.expense);
  document.getElementById("fin-kpi-income-sub").textContent  = t.incCount + (t.incCount > 1 ? " entrées" : " entrée");
  document.getElementById("fin-kpi-expense-sub").textContent = t.expCount + (t.expCount > 1 ? " entrées" : " entrée");
  const netEl = document.getElementById("fin-kpi-net");
  netEl.textContent = finFmtSigned(t.net);
  netEl.style.color = t.net > 0 ? "var(--g)" : t.net < 0 ? "var(--r)" : "var(--txt2)";
  document.getElementById("fin-kpi-net-sub").textContent =
    (t.net > 0 ? "Bénéficiaire" : t.net < 0 ? "Déficitaire" : "Équilibré")
    + (t.epargne ? ", après " + finFmtAbs(t.epargne) + " mis de côté" : "");
}

function finRenderPending() {
  const card = document.getElementById("card-fin-pending");
  const list = document.getElementById("fin-pending-list");
  // Respecte le masquage manuel via le bouton œil
  const hidden = (S && S.uiPrefs && S.uiPrefs.hiddenCards) || [];
  if (hidden.includes("card-fin-pending") || !_finPendingList.length) {
    card.style.display = "none";
    return;
  }
  card.style.display = "";
  document.getElementById("fin-pending-count").textContent = "(" + _finPendingList.length + ")";

  list.innerHTML = _finPendingList.map((p, idx) => {
    const r = finRecById(p.recurrenceId); if (!r) return "";
    const cat = finCatById(r.categoryId);
    const catName = cat ? cat.name : "—";
    const typeIcon = r.type === "income" ? "+" : "−";
    return `<div class="fin-pending-row">
      <span class="fin-tx-date">${_finDateToFR(p.scheduledDate)}</span>
      <div>
        <div class="fin-tx-label">${typeIcon} ${_finEsc(r.label)}</div>
        <div class="fin-tx-meta">${_finEsc(catName)} · variable · estimé ${finFmtAbs(p.defaultAmount || 0)}</div>
      </div>
      <input type="number" step="0.01" value="${p.defaultAmount || ''}" class="fin-pending-amount-input" id="fin-pa-${idx}" placeholder="Montant réel">
      <button class="btn btn-primary btn-sm" onclick="finValidatePending(${idx})"><i class="ph ph-check"></i> Valider</button>
      <button class="btn btn-ghost btn-sm" onclick="finSkipPending(${idx})" title="Reporter (passer au prochain)"><i class="ph ph-arrow-bend-up-right"></i> Reporter</button>
    </div>`;
  }).join("");
}

function finValidatePending(idx) {
  const p = _finPendingList[idx]; if (!p) return;
  const r = finRecById(p.recurrenceId); if (!r) return;
  const inp = document.getElementById("fin-pa-" + idx);
  const amount = Number(inp.value);
  if (!amount || amount <= 0) { showToastModern("Indique un montant supérieur à 0.", "err"); inp.focus(); return; }
  finCreateTxFromRec(r, p.scheduledDate, amount);
  const next = _finAdvanceDue(_finParseISO(r.nextDue), r);
  r.nextDue = _finDateToISO(next);
  finPersist();
  finProcessRecurrences();
  finRenderAll();
  showToastModern("Transaction ajoutée (" + finFmtAbs(amount) + ")", "ok");
}

function finSkipPending(idx) {
  const p = _finPendingList[idx]; if (!p) return;
  const r = finRecById(p.recurrenceId); if (!r) return;
  const next = _finAdvanceDue(_finParseISO(r.nextDue), r);
  r.nextDue = _finDateToISO(next);
  finPersist();
  finProcessRecurrences();
  finRenderAll();
}

// ── Filtres ──
function finRefreshFilters() {
  const catSel = document.getElementById("fin-filter-cat");
  if (catSel) {
    const cur = catSel.value;
    const nAc = F.transactions.filter(finAClasser).length;   // opérations importées sans catégorie
    catSel.innerHTML = `<option value="">Toutes catégories</option>` +
      (nAc || cur === "aclasser" ? `<option value="aclasser">À classer (${nAc})</option>` : "") +
      finCatsOrdered("expense").concat(finCatsOrdered("income")).map(c =>
        `<option value="${c.id}">${_finEsc(finCatIcon(c) + "  " + c.name)} (${c.type === "income" ? "Rev" : "Dép"})</option>`
      ).join("");
    catSel.value = cur;
  }
  const srcSel = document.getElementById("fin-filter-src");
  if (srcSel) {
    const cur = srcSel.value;
    srcSel.innerHTML = `<option value="">Toutes sources</option>` +
      F.sources.map(s => `<option value="${s.id}">${_finEsc(s.name)}</option>`).join("");
    srcSel.value = cur;
  }
}

// ── Liste transactions ──
function finRenderTxList() {
  const list = document.getElementById("fin-tx-list");
  if (!list) return;
  const search   = (document.getElementById("fin-search").value || "").toLowerCase().trim();
  const catFilt  = document.getElementById("fin-filter-cat").value;
  const srcFilt  = document.getElementById("fin-filter-src").value;
  const perEl    = document.getElementById("fin-filter-periode");
  const tousMois = !!(perEl && perEl.value === "tout");
  const titre = document.getElementById("fin-tx-titre");
  if (titre) titre.textContent = tousMois ? "Toutes les transactions" : "Transactions du mois";

  let txs = tousMois ? F.transactions.slice()
                     : F.transactions.filter(tx => finTxIsInMonth(tx, _finMonth.year, _finMonth.month));
  if (catFilt === "aclasser") txs = txs.filter(finAClasser);
  else if (catFilt) txs = txs.filter(tx => String(tx.categoryId) === String(catFilt));
  // Bandeau : des opérations importées attendent une catégorie
  const bandeau = document.getElementById("fin-aclasser-bar");
  if (bandeau) {
    const nAc = F.transactions.filter(finAClasser).length;
    bandeau.hidden = !nAc || catFilt === "aclasser";
    bandeau.innerHTML = nAc ? `<i class="ph ph-tag"></i> <span><b>${nAc}</b> opération${nAc > 1 ? "s" : ""} importée${nAc > 1 ? "s" : ""}
      attend${nAc > 1 ? "ent" : ""} une catégorie.</span> <button type="button" class="btn btn-ghost btn-sm" onclick="finVoirAClasser()">Les classer</button>` : "";
  }
  finAboRenderBar();
  if (srcFilt) txs = txs.filter(tx => String(tx.sourceId)   === String(srcFilt));
  if (search) {
    txs = txs.filter(tx => {
      const cat = finCatById(tx.categoryId);
      const sub = finSubById(tx.categoryId, tx.subcategoryId);
      const src = finSrcById(tx.sourceId);
      const hay = ((tx.label || "") + " " + (tx.note || "") + " " +
                   (cat ? cat.name : "") + " " + (sub ? sub.name : "") + " " +
                   (src ? src.name : "")).toLowerCase();
      return hay.includes(search);
    });
  }
  txs.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });

  // Une action groupée ne touche que ce qu'on voit : une case cochée puis
  // cachée par un filtre ou un autre mois est décochée
  const vus = new Set(txs.map(tx => tx.id));
  [..._finSel].forEach(id => { if (!vus.has(id)) _finSel.delete(id); });
  _finTxVus = txs.map(tx => tx.id);
  finRenderSelBar();

  if (!txs.length) {
    list.innerHTML = `<div class="fin-empty">${pilouVide("endormi", "gilet")}Aucune transaction.</div>`;
    return;
  }

  list.innerHTML = txs.map(tx => {
    const cat = finCatById(tx.categoryId);
    const sub = finSubById(tx.categoryId, tx.subcategoryId);
    const src = finSrcById(tx.sourceId);
    const aClasser = finAClasser(tx);
    const catName = aClasser ? "À classer" : cat ? (finCatIcon(cat) + " " + cat.name) : "—";
    const subPart = sub && !aClasser ? " · " + finSubIcon(sub) + " " + sub.name : "";
    const pillStyle = aClasser ? "background:var(--accent-soft);color:var(--accent-text)"
                    : cat ? `background:${cat.color}22;color:color-mix(in srgb, ${cat.color} 45%, var(--txt))` : "";
    const amountStr = (tx.type === "income" ? "+" : "−") + finFmtAbs(Number(tx.amount) || 0);
    const recIcon = tx.recurrenceId ? ` <span title="Issue d'un récurrent" style="color:var(--txt3);font-size:10px">↻</span>` : "";
    const coche = _finSel.has(tx.id);
    return `<div class="fin-tx-row${coche ? " sel" : ""}">
      <input type="checkbox" class="fin-tx-chk" ${coche ? "checked" : ""} onchange="finSelBasculer(${tx.id}, this.checked)" aria-label="Cocher ${_finEsc(tx.label)}">
      <span class="fin-tx-date">${_finDateToFR(tx.date)}</span>
      <div>
        <div class="fin-tx-label">${_finEsc(tx.label)}${recIcon}</div>
        ${tx.note ? `<div class="fin-tx-meta">${_finEsc(tx.note)}</div>` : ""}
      </div>
      <span class="fin-tx-cat-pill" style="${pillStyle}">${_finEsc(catName + subPart)}</span>
      <span class="fin-tx-source">${_finEsc(src ? src.name : "—")}</span>
      <span class="fin-tx-amount ${tx.type}">${amountStr}</span>
      <div class="fin-tx-actions">
        <button class="fin-tx-act-btn"     onclick="finEditTx(${tx.id})"   title="Modifier"><i class="ph ph-pencil-simple"></i></button>
        <button class="fin-tx-act-btn del" onclick="finDeleteTx(${tx.id})" title="Supprimer"><i class="ph ph-x"></i></button>
      </div>
    </div>`;
  }).join("");
}

// ── Graphiques ──
function finRenderCharts() {
  const cy = _finMonth.year, cm = _finMonth.month;
  const txtColor = getComputedStyle(document.body).getPropertyValue("color") || "#18181b";
  const gridColor = getComputedStyle(document.documentElement).getPropertyValue("--brd").trim() || "rgba(0,0,0,0.07)";

  // Camembert dépenses par catégorie
  const expByCat = {};
  for (const tx of F.transactions) {
    if (tx.type !== "expense") continue;
    if (!finTxIsInMonth(tx, cy, cm)) continue;
    const cat = finCatById(tx.categoryId);
    if (!cat || finEstEpargne(cat.id)) continue;
    expByCat[cat.id] = (expByCat[cat.id] || 0) + (Number(tx.amount) || 0);
  }
  const ids = finCatsOrdered("expense").map(c => String(c.id)).filter(id => expByCat[id] != null);
  const pieCanvas = document.getElementById("fin-chart-pie");
  const pieEmpty  = document.getElementById("fin-chart-pie-empty");
  if (!ids.length) {
    if (_finCharts.pie) { _finCharts.pie.destroy(); _finCharts.pie = null; }
    pieCanvas.style.display = "none";
    pieEmpty.style.display  = "";
  } else {
    pieCanvas.style.display = "";
    pieEmpty.style.display  = "none";
    const labels = ids.map(id => {
      const c = finCatById(Number(id));
      return finCatIcon(c) + "  " + c.name;
    });
    const values = ids.map(id => expByCat[id]);
    const colors = ids.map(id => finCatById(Number(id)).color || "#a1a1aa");
    if (_finCharts.pie) _finCharts.pie.destroy();
    _finCharts.pie = new Chart(pieCanvas, {
      type: "doughnut",
      data: { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: getComputedStyle(document.documentElement).getPropertyValue("--bg2") || "#fff" }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { position: "right", labels: { color: txtColor, font: { size: 11 } } },
          tooltip: { callbacks: { label: ctx => ctx.label + ": " + Number(ctx.raw).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €" } }
        }
      }
    });
  }

  // Barres revenus vs dépenses vs solde
  const t = finComputeMonthTotals(cy, cm);
  const barCanvas = document.getElementById("fin-chart-bar");
  if (_finCharts.bar) _finCharts.bar.destroy();
  _finCharts.bar = new Chart(barCanvas, {
    type: "bar",
    data: {
      labels: ["Revenus", "Dépenses", ...(t.epargne ? ["Épargne"] : []), "Solde net"],
      datasets: [{
        data: [t.income, t.expense, ...(t.epargne ? [t.epargne] : []), t.net],
        backgroundColor: ["#16a34a", "#dc2626", ...(t.epargne ? [finCouleurEpargne()] : []), t.net >= 0 ? "#16a34a" : "#dc2626"],
        borderRadius: 6,
        maxBarThickness: 80,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => Number(ctx.raw).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €" } }
      },
      scales: {
        x: { ticks: { color: txtColor }, grid: { display: false } },
        y: { ticks: { color: txtColor, callback: v => Number(v).toLocaleString("fr-FR") + " €" }, grid: { color: gridColor } }
      }
    }
  });
}

// ════════════════════════════════════════════════════════
// MODALE TRANSACTION
// ════════════════════════════════════════════════════════
function finOpenTx(type) {
  _finEditingTxId = null;
  _finTxModalType = type || "expense";
  document.getElementById("fin-tx-title").textContent = (type === "income") ? "Nouveau revenu" : "Nouvelle dépense";
  document.getElementById("fin-tx-date").value   = _finDateToISO(new Date());
  document.getElementById("fin-tx-amount").value = "";
  document.getElementById("fin-tx-label").value  = "";
  document.getElementById("fin-tx-note").value   = "";
  finSetTxType(_finTxModalType);
  document.getElementById("fin-tx-save-btn").textContent = "Enregistrer";
  document.getElementById("ov-fin-tx").classList.add("open");
  setTimeout(() => document.getElementById("fin-tx-label").focus(), 80);
}

function finEditTx(id) {
  const tx = F.transactions.find(t => t.id === id); if (!tx) return;
  _finEditingTxId = id;
  _finTxModalType = tx.type || "expense";
  document.getElementById("fin-tx-title").textContent = "Modifier la transaction";
  document.getElementById("fin-tx-date").value   = tx.date || _finDateToISO(new Date());
  document.getElementById("fin-tx-amount").value = tx.amount || "";
  document.getElementById("fin-tx-label").value  = tx.label || "";
  document.getElementById("fin-tx-note").value   = tx.note || "";
  finSetTxType(_finTxModalType);
  document.getElementById("fin-tx-cat").value = tx.categoryId || "";
  finRefreshSubs("fin-tx-cat","fin-tx-sub");
  document.getElementById("fin-tx-sub").value = tx.subcategoryId || "";
  document.getElementById("fin-tx-src").value = tx.sourceId || "";
  document.getElementById("fin-tx-save-btn").textContent = "Enregistrer les modifications";
  document.getElementById("ov-fin-tx").classList.add("open");
}

function finSetTxType(type) {
  _finTxModalType = type;
  document.getElementById("fin-tx-type-expense").classList.toggle("active", type === "expense");
  document.getElementById("fin-tx-type-income").classList.toggle("active",  type === "income");
  const catSel = document.getElementById("fin-tx-cat");
  const cats = finCatsOrdered(type);
  catSel.innerHTML = cats.map(c => `<option value="${c.id}">${_finEsc(finCatIcon(c) + "  " + c.name)}</option>`).join("");
  finRefreshSubs("fin-tx-cat","fin-tx-sub");
  const srcSel = document.getElementById("fin-tx-src");
  srcSel.innerHTML = F.sources.map(s => `<option value="${s.id}">${_finEsc(s.name)}</option>`).join("");
  finAcClose();
  finRenderFreq();
}

function finRefreshSubs(catSelId, subSelId) {
  const catId = Number(document.getElementById(catSelId).value);
  const cat = finCatById(catId);
  const sel = document.getElementById(subSelId);
  if (!cat || !cat.subs || !cat.subs.length) { sel.innerHTML = `<option value="">—</option>`; return; }
  sel.innerHTML = `<option value="">—</option>` +
    cat.subs.map(s => `<option value="${s.id}">${_finEsc(finSubIcon(s) + "  " + s.name)}</option>`).join("");
}

/* ── Aide à la saisie : dépenses fréquentes et suggestions ──
   Les deux lisent l'historique : un libellé déjà saisi (du même type) revient
   avec le montant, la catégorie, la sous-catégorie et la source de sa
   dernière saisie. Ça ne fait que pré-remplir : rien n'est enregistré sans
   « Enregistrer », et tout reste modifiable, saisie libre comprise. */
let _finAc = { items: [], i: -1 };
let _finFreq = [];

/** Un modèle par libellé (sans accents ni majuscules) : {n, tx}, tx = la
    saisie la plus récente. `depuis` (ISO) limite l'historique lu. */
function finTxModels(type, depuis) {
  const m = new Map();
  F.transactions.forEach(tx => {
    if (tx.type !== type || !tx.label || !tx.date) return;
    if (depuis && tx.date < depuis) return;
    const k = finNorm(tx.label);
    const cur = m.get(k);
    const recent = !cur || (tx.date + (tx.createdAt || "")) > (cur.tx.date + (cur.tx.createdAt || ""));
    m.set(k, { key: k, n: (cur ? cur.n : 0) + 1, tx: recent ? tx : cur.tx });
  });
  return [...m.values()];
}

function finModelIcon(tx) {
  const sub = finSubById(tx.categoryId, tx.subcategoryId);
  return sub ? finSubIcon(sub) : finCatIcon(finCatById(tx.categoryId));
}

/** Remplit le formulaire avec une saisie passée ; la date reste celle du jour. */
function finApplyModel(tx) {
  document.getElementById("fin-tx-label").value = tx.label;
  document.getElementById("fin-tx-amount").value = tx.amount || "";
  const cat = finCatById(tx.categoryId);
  if (cat && cat.type === _finTxModalType) {
    document.getElementById("fin-tx-cat").value = cat.id;
    finRefreshSubs("fin-tx-cat", "fin-tx-sub");
    document.getElementById("fin-tx-sub").value = finSubById(cat.id, tx.subcategoryId) ? tx.subcategoryId : "";
  }
  if (finSrcById(tx.sourceId)) document.getElementById("fin-tx-src").value = tx.sourceId;
  finAcClose();
}

/** Les libellés les plus saisis des douze derniers mois (nouvelle saisie seulement). */
function finRenderFreq() {
  const wrap = document.getElementById("fin-tx-freq-wrap");
  if (!wrap) return;
  const depuis = _finDateToISO(new Date(Date.now() - 365 * 86400000));
  _finFreq = _finEditingTxId ? [] : finTxModels(_finTxModalType, depuis)
    .sort((a, b) => b.n - a.n || b.tx.date.localeCompare(a.tx.date))
    .slice(0, 8);
  wrap.style.display = _finFreq.length ? "" : "none";
  document.getElementById("fin-tx-freq-lbl").textContent =
    _finTxModalType === "income" ? "Revenus fréquents" : "Dépenses fréquentes";
  document.getElementById("fin-tx-freq").innerHTML = _finFreq.map((m, i) =>
    `<button type="button" class="fin-freq-chip" onclick="finPickFreq(${i})"
       title="Pré-remplir : ${_finEsc(m.tx.label)}, ${finFmtAbs(Number(m.tx.amount) || 0)}">
       <span class="fin-ico">${_finEsc(finModelIcon(m.tx))}</span>${_finEsc(m.tx.label)}
       <b>${finFmtAbs(Number(m.tx.amount) || 0)}</b></button>`).join("");
}

function finPickFreq(i) {
  const m = _finFreq[i]; if (!m) return;
  finApplyModel(m.tx);
  // Le montant change souvent (courses) : sélectionné, il se remplace d'une frappe
  const amt = document.getElementById("fin-tx-amount");
  amt.focus(); amt.select();
}

/** Suggestions sous le libellé : ceux qui commencent par la saisie d'abord,
    puis ceux dont un mot commence par elle. */
function finAcUpdate() {
  const inp = document.getElementById("fin-tx-label");
  const q = finNorm(inp.value);
  if (!q) { finAcClose(); return; }
  const found = [];
  finTxModels(_finTxModalType).forEach(m => {
    const rang = m.key.startsWith(q) ? 0 : m.key.split(/[\s'’()\/-]+/).some(w => w.startsWith(q)) ? 1 : -1;
    if (rang >= 0) found.push({ ...m, rang });
  });
  found.sort((a, b) => a.rang - b.rang || b.n - a.n || b.tx.date.localeCompare(a.tx.date));
  _finAc = { items: found.slice(0, 5), i: -1 };
  const box = document.getElementById("fin-tx-ac");
  if (!_finAc.items.length) { finAcClose(); return; }
  box.innerHTML = _finAc.items.map((m, i) => {
    const cat = finCatById(m.tx.categoryId);
    const sub = finSubById(m.tx.categoryId, m.tx.subcategoryId);
    const ou  = (cat ? cat.name : "") + (sub ? " › " + sub.name : "");
    return `<div class="fin-ac-item" role="option" id="fin-ac-${i}" aria-selected="false"
              onmousedown="event.preventDefault();finAcPick(${i})">
      <span class="fin-ico">${_finEsc(finModelIcon(m.tx))}</span>
      <span class="fin-ac-lbl">${_finEsc(m.tx.label)}</span>
      <span class="fin-ac-meta">${_finEsc(ou)} · ${finFmtAbs(Number(m.tx.amount) || 0)}</span>
    </div>`;
  }).join("");
  box.hidden = false;
  inp.setAttribute("aria-expanded", "true");
}

function finAcPick(i) {
  const m = _finAc.items[i]; if (!m) return;
  finApplyModel(m.tx);
  const amt = document.getElementById("fin-tx-amount");
  amt.focus(); amt.select();
}

function finAcClose() {
  const box = document.getElementById("fin-tx-ac");
  if (box) box.hidden = true;
  const inp = document.getElementById("fin-tx-label");
  if (inp) { inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); }
  _finAc = { items: [], i: -1 };
}

/** ↑ ↓ pour choisir, Entrée pour remplir, Échap ferme la liste (pas la fenêtre). */
function finAcKey(e) {
  const box = document.getElementById("fin-tx-ac");
  if (!box || box.hidden || !_finAc.items.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const n = _finAc.items.length;
    _finAc.i = (_finAc.i + (e.key === "ArrowDown" ? 1 : n - 1 + (_finAc.i < 0 ? 1 : 0))) % n;
    box.querySelectorAll(".fin-ac-item").forEach((el, i) => {
      el.classList.toggle("on", i === _finAc.i);
      el.setAttribute("aria-selected", i === _finAc.i ? "true" : "false");
    });
    e.target.setAttribute("aria-activedescendant", "fin-ac-" + _finAc.i);
  } else if (e.key === "Enter" && _finAc.i >= 0) {
    e.preventDefault();
    finAcPick(_finAc.i);
  } else if (e.key === "Escape") {
    e.stopPropagation();
    finAcClose();
  }
}

function finSaveTx() {
  const date   = document.getElementById("fin-tx-date").value;
  const amount = Number(document.getElementById("fin-tx-amount").value);
  const label  = document.getElementById("fin-tx-label").value.trim();
  const catId  = Number(document.getElementById("fin-tx-cat").value);
  const subRaw = document.getElementById("fin-tx-sub").value;
  const subId  = subRaw ? Number(subRaw) : null;
  const srcId  = Number(document.getElementById("fin-tx-src").value);
  const note   = document.getElementById("fin-tx-note").value.trim();
  if (!date || !amount || amount <= 0 || !label || !catId || !srcId) {
    // Le champ qui manque, nommé (UX-05)
    const manque = !date ? "la date" : !(amount > 0) ? "un montant supérieur à 0" : !label ? "le libellé"
                 : !catId ? "la catégorie" : "la source";
    showToastModern("Indique " + manque + ".", "err"); return;
  }
  let pareil = null;   // catégorie changée : proposée ensuite aux autres du même libellé
  if (_finEditingTxId) {
    const tx = F.transactions.find(t => t.id === _finEditingTxId);
    if (tx) {
      const avant = { categoryId: tx.categoryId, subcategoryId: tx.subcategoryId || null };
      Object.assign(tx, { date, amount, label, type: _finTxModalType, categoryId: catId, subcategoryId: subId, sourceId: srcId, note });
      delete tx.aClasser;   // catégorie validée par l'utilisateur, même « Autres »
      if (avant.categoryId !== catId || avant.subcategoryId !== subId) pareil = tx;
    }
  } else {
    F.transactions.push({
      id: finUid("tx"), date, amount, label,
      type: _finTxModalType, categoryId: catId, subcategoryId: subId,
      sourceId: srcId, note,
      createdAt: new Date().toISOString(),
    });
  }
  closeOv("ov-fin-tx");
  finPersist();
  finRenderAll();
  if (typeof dashRender === "function") dashRender();   // tuile « Ajouter une dépense »
  showToastModern(_finEditingTxId ? "Transaction modifiée" : "Transaction enregistrée", "ok");
  _finEditingTxId = null;
  if (pareil) finProposerPareil(pareil);
}

async function finDeleteTx(id) {
  if (!(await confirmer("Supprimer cette transaction ?", { ok: "Supprimer" }))) return;
  F.transactions = F.transactions.filter(t => t.id !== id);
  finPersist();
  finRenderAll();
  showToastModern("Transaction supprimée", "ok");
}

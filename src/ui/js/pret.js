/* Module Prêt (docs/modules/pret.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE PRÊT ÉTUDIANT
   Donnees : <app_dir>/pret.json via pywebview (load_pret / save_pret)
   Cours   : serveur local /cours?tickers=… (meme proxy Yahoo que le PEA)
   ══════════════════════════════════════════════════════════════════════════ */

let PR = null;
let _prBootstrapped = false;
let _prQuotes   = {};     // { "WPEA.PA": {prix, d1, ts} } — memoire seulement
let _prChart    = null;
let _prSubmitFn = null;

/* ── Formatters ──────────────────────────────────────────────────────────── */

const PR_EUR  = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PR_NUM  = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PR_NUM4 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 4, maximumFractionDigits: 4 });

function prEur(n) { return (n == null || isNaN(n)) ? "—" : PR_EUR.format(n); }
function prNum(n, d) { return (n == null || isNaN(n)) ? "—" : (d === 4 ? PR_NUM4 : PR_NUM).format(n); }
function prPct(n) { return (n == null || isNaN(n)) ? "—" : (n >= 0 ? "+" : "") + PR_NUM.format(n) + " %"; }
function prN(v) { const n = Number(v); return isFinite(n) ? n : 0; }
function prCls(n) { return n == null ? "" : (n > 0 ? "pos" : (n < 0 ? "neg" : "")); }

/** Nom du prêt, libre (Paramètres du prêt) : « Prêt » tant qu'il n'est pas
    donné. Le module s'appelait « Prêt étudiant » jusqu'à la 4.3.33 ; pret.py
    garde ce nom à un prêt déjà saisi. */
function prNom() {
  const n = (typeof PR !== "undefined" && PR && PR.pret) ? String(PR.pret.nom || "").trim() : "";
  return n || "Prêt";
}

/** Reporte le nom du prêt là où il est écrit en dur : section de la barre
    latérale, fil d'Ariane, fenêtre Paramètres (éléments .pr-nom). */
function prMajNom() {
  const nom = prNom();
  const sec = NAV_SECTIONS.find(s => s.id === "sec-pret");
  if (sec) sec.label = nom;
  const lbl = document.querySelector('.sb-sec-btn[data-sec-btn="sec-pret"] > span:not(.sb-dot)');
  if (lbl) lbl.textContent = nom;
  document.querySelectorAll(".pr-nom").forEach(el => { el.textContent = nom; });
  const actif = document.querySelector('[id^="pane-pr-"].active');
  if (actif) _updateCrumb(actif.id.slice(5));
}

function prDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + "/" + m[2] + "/" + m[1] : (iso || "—");
}
function prISO(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function prToday() { return prISO(new Date()); }
function prDaysBetween(a, b) {
  return Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
}
/** Meme jour du mois, borne a la fin du mois (31 janvier -> 28/29 fevrier). */
function prAddMonths(iso, n) {
  const p = String(iso).split("-").map(Number);
  const target = new Date(p[0], p[1] - 1 + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(p[2], last));
  return prISO(target);
}
function prSumBy(arr, key) { return (arr || []).reduce((s, x) => s + prN(x[key]), 0); }
function prNewId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

/* ── Chargement / sauvegarde ─────────────────────────────────────────────── */

async function prLoad() {
  if (!(window.pywebview && window.pywebview.api && window.pywebview.api.load_pret)) return false;
  try {
    const r = await window.pywebview.api.load_pret();
    if (!r || !r.ok) { console.warn("[pret] load KO", r); return false; }
    PR = r.data;
    return true;
  } catch (e) { console.warn("[pret] load KO", e); return false; }
}

async function prPersist() {
  if (!PR) return;
  if (!(window.pywebview && window.pywebview.api && window.pywebview.api.save_pret)) return;
  try {
    const r = await window.pywebview.api.save_pret(PR);
    if (r && !r.ok) showToastModern("Sauvegarde prêt échouée : " + (r.error || "?"), "err");
  } catch (e) { showToastModern("Sauvegarde prêt échouée", "err"); }
}

/** Instantané du prêt dans la même pile que le PEA : depuis l'onglet Prêt, le
    bouton Retour annule la dernière action, qu'elle vienne de l'un ou de
    l'autre (voir _undoModulesOuverts). */
function prPushUndo() {
  if (!PR) return;
  _undoStack.push(JSON.stringify({ PR }));
  if (_undoStack.length > UNDO_MAX) _undoStack.shift();
  _majBoutonRetour();
}

async function prSave(msg) {
  await prPersist();
  prRenderAll();
  if (msg) showToastModern(msg, "ok");
}

/* ── Calculs : Assurance Vie (capitalisation annuelle, par contrat) ──────── */

function prAvContrats() { return (PR && PR.av && Array.isArray(PR.av.contrats)) ? PR.av.contrats : []; }
function prAvContrat(id) { return prAvContrats().find(c => String(c.id) === String(id)); }

function prRateForYear(year, schedule) {
  if (!Array.isArray(schedule) || !schedule.length) return 0;
  const sorted = schedule.slice().sort((a, b) => prN(a.annee) - prN(b.annee));
  let taux = 0;
  for (const s of sorted) {
    if (prN(s.annee) <= year) taux = prN(s.taux);
    else break;
  }
  return taux;
}

function prAVDepositInterest(depot, schedule, asOf) {
  const start = depot.date;
  if (!start || start >= asOf) return 0;
  const initial = prN(depot.montant);
  if (initial <= 0) return 0;
  let capital = initial;
  const y0 = parseInt(start.slice(0, 4), 10), y1 = parseInt(asOf.slice(0, 4), 10);
  for (let y = y0; y <= y1; y++) {
    const yStart = (y === y0) ? start : (y + "-01-01");
    const yEnd   = (y === y1) ? asOf  : ((y + 1) + "-01-01");
    const days = prDaysBetween(yStart, yEnd);
    if (days <= 0) continue;
    // Divisé par la vraie durée de l'année (366 jours une année bissextile, FIN-14)
    const jAn = prDaysBetween(y + "-01-01", (y + 1) + "-01-01");
    capital += capital * (prRateForYear(y, schedule) / 100) * days / jAn;
  }
  return capital - initial;
}

/** Frais sur versement d'un dépôt : `frais_versement` % du montant versé, pris
    par l'assureur avant de placer l'argent (Afer : 0,5 % sur le fonds euros,
    0 % en unités de compte ; 20 000 € versés → 19 900 € investis). Arrondis au
    centime par dépôt, comme sur le relevé. */
function prAvFraisDepot(c, d) {
  return Math.round(Number((prN(d.montant) * prN(c.frais_versement)).toPrecision(12))) / 100;
}

/** Ce que le dépôt a réellement placé : c'est lui qui rapporte des intérêts. */
function prAvDepotInvesti(c, d) {
  return { date: d.date, montant: prN(d.montant) - prAvFraisDepot(c, d) };
}

/** Totaux d'un contrat d'assurance vie. `depose` = argent sorti du prêt (frais
    compris), `investi` = ce qu'il en reste une fois les frais sur versement pris. */
function prAvContratTotals(c) {
  const asOf = prToday();
  let depose = 0, frais = 0, interets = 0;
  for (const d of (c.depots || [])) {
    if (!prPasse(d, asOf)) continue;   // un dépôt daté plus tard n'est pas encore versé
    depose   += prN(d.montant);
    frais    += prAvFraisDepot(c, d);
    interets += prAVDepositInterest(prAvDepotInvesti(c, d), c.taux_annuels, asOf);
  }
  const investi = depose - frais;
  // L'année en cours sans taux saisi est comptée au dernier taux connu : on le
  // dit à l'écran au lieu de le taire (FIN-14)
  const an = parseInt(asOf.slice(0, 4), 10);
  const estime = depose > 0 && !(c.taux_annuels || []).some(t => prN(t.annee) === an);
  return { depose, frais, investi, interets, valeur: investi + interets, estime,
           perf: investi > 0 ? (interets / investi) * 100 : null };
}

/* ── Calculs : Livret A (taux date, capitalisation au 1er janvier) ───────── */

function prRateOnDate(iso, history) {
  if (!Array.isArray(history) || !history.length) return 0;
  const sorted = history.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let taux = 0;
  for (const h of sorted) {
    if (h.date <= iso) taux = prN(h.taux);
    else break;
  }
  return taux;
}

/* Quinzaines du Livret A : du 1er au 15 et du 16 à la fin du mois. */
function prQuinzaine(iso) { return iso.slice(0, 8) + (Number(iso.slice(8, 10)) >= 16 ? "16" : "01"); }
function prQuinzaineSuivante(q) {
  if (q.slice(8, 10) === "01") return q.slice(0, 8) + "16";
  const y = Number(q.slice(0, 4)), m = Number(q.slice(5, 7));
  return (m === 12 ? y + 1 : y) + "-" + String(m === 12 ? 1 : m + 1).padStart(2, "0") + "-01";
}

/**
 * Livret A, règle officielle des quinzaines : un dépôt rapporte à partir de la
 * quinzaine qui SUIT (déposé le 10 → à partir du 16 ; le 16 → à partir du 1er
 * du mois suivant), un retrait cesse de rapporter dès le début de SA quinzaine
 * (retiré le 20 → plus rien depuis le 16). Chaque quinzaine terminée rapporte
 * solde × taux / 24 ; les intérêts s'ajoutent au capital le 1er janvier.
 * La quinzaine en cours ne rapporte rien tant qu'elle n'est pas finie.
 */
function prLivretState(mouvements, history, asOf) {
  const ZERO = { capital: 0, interets_courus: 0, interets_total: 0, valeur: 0, depose: 0, retire: 0 };
  const movs = (mouvements || []).filter(m => m.date && m.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!movs.length) return ZERO;

  let depose = 0, retire = 0;
  const flux = movs.map(m => {
    const amt = prN(m.montant), sortie = m.type === "retrait";
    if (sortie) retire += amt; else depose += amt;
    // Date à partir de laquelle la somme compte (ou cesse de compter) dans le solde qui rapporte
    return { valeur: sortie ? prQuinzaine(m.date) : prQuinzaineSuivante(prQuinzaine(m.date)),
             delta: sortie ? -amt : amt };
  });

  let capitalise = 0, pending = 0;
  for (let q = prQuinzaine(movs[0].date); q <= asOf; q = prQuinzaineSuivante(q)) {
    if (q.endsWith("-01-01")) { capitalise += pending; pending = 0; }
    if (prQuinzaineSuivante(q) > asOf) break;            // quinzaine en cours
    const solde = Math.max(0, capitalise + flux.filter(f => f.valeur <= q).reduce((s, f) => s + f.delta, 0));
    const rate = prRateOnDate(q, history);
    if (rate > 0 && solde > 0) pending += solde * (rate / 100) / 24;
  }
  const capital = Math.max(0, depose - retire) + capitalise;
  return {
    capital, interets_courus: pending,
    interets_total: capitalise + pending,
    valeur: capital + pending, depose, retire
  };
}

/* ── Calculs : frais recurrents ──────────────────────────────────────────── */

/** Montant d'un frais récurrent à une date : le dernier palier (nouveau tarif
    « à partir du ») daté de ce jour ou avant, sinon le montant de départ.
    Changer de tarif ne réécrit donc pas les prélèvements passés. */
function prTarif(tpl, date) {
  let m = prN(tpl.montant), depuis = "";
  for (const p of (tpl.paliers || [])) {
    if (p.date && p.date <= date && p.date >= depuis) { m = prN(p.montant); depuis = p.date; }
  }
  return m;
}

/** Prélèvements d'un frais récurrent, chacun au tarif de sa date. Sans nombre
    d'occurrences (0 ou vide), le frais court sans fin : on s'arrête à `jusqua`. */
function prExpandRecurrent(tpl, jusqua) {
  const out = [];
  if (!tpl || !tpl.date_debut) return out;
  const n = parseInt(tpl.nb_occurrences, 10) || 0;
  if (!n && !jusqua) return out;
  const step = tpl.frequence === "annuelle" ? 12 : 1;
  for (let i = 0; !n || i < n; i++) {
    const date = prAddMonths(tpl.date_debut, i * step);
    if (jusqua && date > jusqua) break;
    out.push({ id: tpl.id + "::" + i, recurrent_id: tpl.id, date,
               montant: prTarif(tpl, date), label: tpl.label || "",
               virtual: true, idx: i + 1, total: n || null });
  }
  return out;
}

/** Frais prélevés jusqu'à `jusqua` inclus (ponctuels + récurrents). Les frais
    se comptent au fil des mois : un prélèvement à venir n'est pas encore payé. */
function prAllFrais(jusqua) {
  let all = (PR.frais || []).filter(f => !jusqua || (f.date && f.date <= jusqua));
  for (const tpl of (PR.frais_recurrents || [])) all = all.concat(prExpandRecurrent(tpl, jusqua));
  return all.sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/* ── Ordres du PEA payés avec le prêt ────────────────────────────────────── */

/** « EPA:WPEA » (notation du PEA) → « WPEA.PA » (notation Yahoo de ce module),
    comme to_yahoo() dans server.py. */
function prYahoo(asset) {
  return versYahoo(String(asset || "").trim().toUpperCase());
}

/**
 * Achats et ventes du PEA faits avec l'argent du prêt.
 * Un tel ordre n'existe qu'UNE fois : dans les transactions du PEA, case
 * « argent du prêt » cochée (`pret: true`). Ce module le lit sans le recopier,
 * donc sans doublon possible, et une modification ou une suppression dans le
 * PEA se voit ici tout de suite. Les ordres non cochés n'entrent jamais dans
 * les calculs du prêt. S'y ajoutent les ordres saisis directement dans ce
 * module avant qu'il lise le PEA (PR.pea.achats / ventes), s'il y en a.
 */
function prPeaOrdres() {
  const achats = ((PR && PR.pea.achats) || []).slice();
  const ventes = ((PR && PR.pea.ventes) || []).slice();
  const txs = (typeof S !== "undefined" && S && S.transactions) || [];
  for (const t of txs) {
    if (!t.pret || (t.type !== "Achat" && t.type !== "Vente")) continue;
    const total = prTotalOrdre(t), part = prPartOrdre(t);
    // Ordre payé en partie avec le prêt : le prêt en détient la même part
    // (60 € sur un achat de 150 € → 40 % des parts et des frais)
    const o = { id: "pea-" + t.id, peaTxId: t.id, date: normDate(t.date),
                ticker: prYahoo(t.asset), quantite: prN(t.qty) * part,
                montant: part < 1 ? prN(t.pretMontant) : total };
    if (part < 1) o.ordre = { montant: total, quantite: prN(t.qty) };
    if (t.type === "Achat") achats.push(Object.assign(o, { cours_achat: prN(t.cours) }));
    else                    ventes.push(Object.assign(o, { cours_vente: prN(t.cours) }));
  }
  return { achats, ventes };
}

/** Ce qu'un ordre du PEA débite (achat) ou crédite (vente), frais compris :
    mêmes montants que la trésorerie du PEA (computeCash), brut arrondi au centime. */
function prTotalOrdre(t) {
  const brut = brutOrdre(t), frais = prN(t.frais);
  return t.type === "Vente" ? brut - frais : brut + frais;
}

/** Part d'un ordre coché « prêt » qui concerne le prêt, de 0 à 1. `pretMontant`
    (€ pris sur le prêt, ou rendus au prêt pour une vente) n'existe que pour un
    ordre payé en partie avec le prêt : absent, c'est l'ordre entier. */
function prPartOrdre(t) {
  const m = prN(t.pretMontant), total = prTotalOrdre(t);
  return m > 0 && total > 0 && m < total ? m / total : 1;
}

/** Lit le champ « dont … € pris sur le prêt » d'une fenêtre d'ordre. Rend
    undefined (vide ou égal à l'ordre : l'ordre entier), le montant, ou null
    si la saisie est refusée. */
function prLireMontantPret(id, total) {
  const s = document.getElementById(id).value.trim();
  if (!s) return undefined;
  const m = Math.round(parseFloat(s) * 100) / 100;
  if (!(m > 0) || m > total + 0.005) {
    showToastModern(`Part du prêt : un montant entre 0 et ${prEur(total)}, le montant de l'ordre`, "err");
    return null;
  }
  return m >= total - 0.005 ? undefined : m;
}

/** Vente cochée « prêt » dans le PEA : pas plus de parts que le prêt n'en a
    achetées sur ce titre (hors la transaction en cours de modification). */
function prVentePretOk(asset, qty, excludeTxId) {
  const t = prYahoo(asset), skip = "pea-" + excludeTxId;
  const o = prPeaOrdres();
  const parts = o.achats.filter(a => a.ticker === t && a.id !== skip).reduce((s, a) => s + prN(a.quantite), 0)
              - o.ventes.filter(v => v.ticker === t && v.id !== skip).reduce((s, v) => s + prN(v.quantite), 0);
  if (qty <= parts + 0.00001) return true;
  showToastModern(`Le prêt ne détient que ${prNum(Math.max(0, parts), 4)} parts de ${asset}`, "err");
  return false;
}

/* ── Calcul global ───────────────────────────────────────────────────────── */

/** Une ligne datée compte à partir de sa date : un versement annoncé pour le
    5 octobre n'est pas encore sur le compte le 28 septembre. */
function prPasse(x, auj) { return !!(x && x.date && x.date <= (auj || prToday())); }
function prAVenir(x, auj) { return !!(x && x.date && x.date > (auj || prToday())); }

/** Capital dû à une date : ce que la banque a VERSÉ moins ce qui a été
    remboursé, datés de ce jour ou avant. Une tranche pas encore reçue n'est pas
    une dette. Seul calcul du capital dû : le module, Patrimoine et la tuile
    d'accueil passent tous par ici. */
function prCapitalDu(auj) {
  const cumul = l => prSumBy((l || []).filter(x => prPasse(x, auj)), "montant");
  // Un remboursement ne retire du capital dû que sa part de capital, quand elle
  // est saisie (le reste est de l'intérêt) ; sans elle, tout son montant (FIN-03)
  const capital = (PR.remboursements || []).filter(x => prPasse(x, auj))
    .reduce((t, x) => t + (x.capital != null ? prN(x.capital) : prN(x.montant)), 0);
  return Math.max(0, cumul(PR.versements) - capital);
}

function prOverview() {
  const auj          = prToday();
  const versements   = prSumBy((PR.versements || []).filter(x => prPasse(x, auj)), "montant");
  const versements_a_venir = (PR.versements || []).filter(x => prAVenir(x, auj))
                             .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const remb_total   = prSumBy((PR.remboursements || []).filter(x => prPasse(x, auj)), "montant");
  // Frais au fil des mois : prélevés à ce jour, moins ce que la banque a rendu
  const allFrais     = prAllFrais(auj);
  const frais_payes  = prSumBy(allFrais, "montant");
  const frais_rembourses = prSumBy((PR.frais_rembourses || []).filter(x => prPasse(x, auj)), "montant");
  const frais_banque = frais_payes - frais_rembourses;
  // Ordres du PEA : comme le PEA lui-même (computePos), un ordre daté plus tard ne compte pas encore
  const po           = prPeaOrdres();
  const ordres       = { achats: po.achats.filter(a => prPasse(a, auj)), ventes: po.ventes.filter(v => prPasse(v, auj)) };

  // Regroupement achats + ventes par ticker
  const byTicker = {};
  const slot = t => (byTicker[t] = byTicker[t] || { ticker: t, debite: 0, qteA: 0, investA: 0, qteV: 0, credite: 0, ev: [] });
  for (const a of ordres.achats) {
    const e = slot((a.ticker || "").toUpperCase() || "—");
    e.debite  += prN(a.montant);
    e.qteA    += prN(a.quantite);
    e.investA += prN(a.quantite) * prN(a.cours_achat);
    // Coût = ce que le prêt a débité, frais d'ordre compris, comme le PRU du PEA
    // (computePos) : les frais sont aussi de l'argent du prêt (demande d'Arthur, 03/12/2026)
    e.ev.push({ date: String(a.date || ""), achat: true, q: prN(a.quantite), c: prN(a.montant) });
  }
  for (const v of ordres.ventes) {
    const e = slot((v.ticker || "").toUpperCase() || "—");
    e.qteV    += prN(v.quantite);
    e.credite += prN(v.montant);
    e.ev.push({ date: String(v.date || ""), achat: false, q: prN(v.quantite), m: prN(v.montant) });
  }
  // Prix moyen pondéré glissant, ordres rejoués dans l'ordre des dates (achats
  // d'abord le même jour), comme computePos pour le PEA : la moyenne de tous les
  // achats donnait un autre PRU après une vente (FIN-12)
  for (const t in byTicker) {
    const e = byTicker[t];
    let qte = 0, cout = 0, realise = 0, pmp = null;
    e.ev.sort((x, y) => x.date.localeCompare(y.date) || (y.achat - x.achat)).forEach(o => {
      if (o.achat) { qte += o.q; cout += o.c; pmp = qte > 0 ? cout / qte : pmp; }
      else if (pmp != null) {
        const q = Math.min(o.q, qte);
        realise += o.m - o.q * pmp; cout -= q * pmp; qte -= q;
        if (qte <= 0.00001) { qte = 0; cout = 0; }
      }
    });
    e.pmp = pmp; e.cout = cout; e.realiseGlissant = realise;
  }

  const positions = [];
  let pea_debite = 0, pea_invest = 0, pea_credite = 0, pea_realise = 0, pea_frais = 0;
  let valSum = 0, pvSum = 0, anyVal = false;

  for (const t in byTicker) {
    const e   = byTicker[t];
    const pru = e.pmp;
    const qte = e.qteA - e.qteV;                       // parts encore detenues
    const investRestant = (pru != null) ? e.cout : 0;
    const realise = (pru != null) ? e.realiseGlissant : 0;
    const q = prCours(t);
    const cours  = q ? q.prix : null;
    const valeur = (cours != null && qte > 0) ? qte * cours : null;
    const pv     = (valeur != null) ? valeur - investRestant : null;

    positions.push({
      ticker: t, debite: e.debite, qte, qteV: e.qteV, invest: investRestant,
      frais: e.debite - e.investA, pru, cours, d1: q ? q.d1 : null,
      valeur, pv, realise, credite: e.credite,
      pv_pct: (pv != null && investRestant > 0) ? (pv / investRestant) * 100 : null,
      closed: qte <= 0.00001 && e.qteA > 0,
    });
    pea_debite  += e.debite;
    pea_invest  += investRestant;
    pea_credite += e.credite;
    pea_realise += realise;
    pea_frais   += e.debite - e.investA;   // frais d'ordre payes a l'achat
    if (valeur != null) { valSum += valeur; anyVal = true; }
    if (pv != null) pvSum += pv;
  }
  positions.sort((a, b) => (a.closed - b.closed) || a.ticker.localeCompare(b.ticker));

  const pea_valeur = anyVal ? valSum : null;
  const pea_pv     = anyVal ? pvSum : null;
  const pea_pv_pct = (pea_pv != null && pea_invest > 0) ? (pea_pv / pea_invest) * 100 : null;

  // Assurance vie : somme des contrats. Les frais sur versement sont des frais
  // payés (comme ceux d'un ordre du PEA) : hors de l'investi, dans frais_total.
  let av_depose = 0, av_frais = 0, av_investi = 0, av_interets = 0;
  const av_details = prAvContrats().map(c => {
    const t = prAvContratTotals(c);
    av_depose   += t.depose;
    av_frais    += t.frais;
    av_investi  += t.investi;
    av_interets += t.interets;
    return Object.assign({ id: c.id, label: c.label }, t);
  });
  const av_valeur   = av_investi + av_interets;
  const av_perf_pct = av_investi > 0 ? (av_interets / av_investi) * 100 : null;

  const liv = prLivretState(PR.liv.mouvements, PR.liv.taux_history, prToday());
  const liv_net = liv.depose - liv.retire;
  const liv_perf_pct = liv_net > 0 ? (liv.interets_total / liv_net) * 100 : null;

  const capital_du      = prCapitalDu(auj);
  const capital_attente = versements + pea_credite - pea_debite - av_depose - liv_net - remb_total - frais_banque;
  const frais_total     = frais_banque + pea_frais + av_frais;
  const valeur_portefeuille = (pea_valeur != null ? pea_valeur : 0) + av_valeur + liv.valeur;
  // Les frais d'ordre du PEA sont déjà dans le PRU, donc dans pea_pv et pea_realise :
  // ne les retirer qu'une fois (frais_total les garde pour « Frais payés à ce jour »)
  const benefice_net    = (pea_pv != null ? pea_pv : 0) + pea_realise + av_interets + liv.interets_total - frais_banque - av_frais;
  const mensualite      = prN(PR.pret.mensualite);

  return {
    versements, remb_total, frais_banque, frais_payes, frais_rembourses, allFrais,
    positions, pea_debite, pea_invest, pea_frais, pea_valeur, pea_pv, pea_pv_pct,
    pea_credite, pea_realise,
    av_details, av_depose, av_frais, av_investi, av_interets, av_valeur, av_perf_pct,
    liv_depose: liv.depose, liv_retire: liv.retire, liv_net,
    liv_capital: liv.capital, liv_interets_courus: liv.interets_courus,
    liv_interets: liv.interets_total, liv_valeur: liv.valeur, liv_perf_pct,
    capital_du, capital_attente, frais_total, valeur_portefeuille, benefice_net,
    // Sur le montant emprunté, pas sur le capital dû : avant la 2e tranche, celui-ci
    // n'en compte que la moitié et diviserait les mensualités restantes par deux
    // La durée moins les mensualités payées, comme la tuile de l'accueil (les deux
    // donnaient deux nombres différents) ; à défaut de durée, l'ancien calcul (FIN-03)
    mensualites_restantes: prN(PR.pret.duree_remboursement) > 0
      ? Math.max(0, prN(PR.pret.duree_remboursement) - (PR.remboursements || []).filter(x => prPasse(x, auj)).length)
      : (mensualite > 0 ? Math.ceil(Math.max(0, prN(PR.pret.montant) - remb_total) / mensualite) : 0),
    mensualites_payees: (PR.remboursements || []).filter(x => prPasse(x, auj)).length,
    versements_a_venir,
  };
}

/* ── Cours (proxy Yahoo du serveur local) ────────────────────────────────── */

/** Cours d'un titre du prêt : celui du PEA d'abord (getVar, rafraîchi toutes
    les 3 minutes pour tout le PEA), sinon celui chargé par ce module pour un
    titre que le PEA ne suit pas. Un seul cours pour un même titre partout. */
function prCours(t) {
  const v = typeof getVar === "function" ? getVar(t) : null;
  if (v && v.cours > 0) return { prix: v.cours, d1: v.d1 };
  return _prQuotes[t] || null;
}

function prTickers() {
  const set = new Set();
  for (const a of prPeaOrdres().achats) {
    const t = (a.ticker || "").trim().toUpperCase();
    if (t) set.add(t);
  }
  return [...set];
}

async function prRefreshQuotes(silent) {
  const tous = prTickers();
  if (!tous.length) { if (!silent) showToastModern("Aucun ticker à actualiser", "warn"); return; }
  // Le bouton « Cours » rafraîchit les cours du PEA, ceux que ce module affiche
  if (!silent && typeof applyCoursData === "function") await applyCoursData();
  const list = tous.filter(t => !(typeof getVar === "function" && getVar(t) && getVar(t).cours > 0));
  if (!list.length) {
    prRenderAll();
    if (!silent) showToastModern("Cours actualisés (" + tous.length + ")", "ok");
    return;
  }
  try {
    const r = await fetch("/cours?tickers=" + encodeURIComponent(list.join(",")) + "&t=" + Date.now(), { cache: "no-store" });
    const j = await r.json();
    if (!j || !j.ok) throw new Error(j && j.error ? j.error : "réponse invalide");
    Object.assign(_prQuotes, j.prices || {});
    prRenderAll();
    if (!silent) {
      const got = Object.keys(j.prices || {}).length;
      showToastModern(got ? "Cours actualisés (" + got + ")" : "Aucun cours récupéré", got ? "ok" : "warn");
    }
  } catch (e) {
    if (!silent) showToastModern("Cours indisponibles : " + e.message, "err");
  }
}

/* ── Modale generique ────────────────────────────────────────────────────── */

function prOpenForm(title, bodyHtml, onSubmit, submitLabel) {
  document.getElementById("pr-form-title").textContent = title;
  document.getElementById("pr-form-body").innerHTML = bodyHtml;
  document.getElementById("pr-form-submit").textContent = submitLabel || "Valider";
  _prSubmitFn = onSubmit;
  document.getElementById("ov-pr-form").classList.add("open");
  setTimeout(() => {
    const f = document.querySelector("#pr-form-body input, #pr-form-body select");
    if (f) f.focus();
  }, 80);
}

function prSubmit(ev) {
  ev.preventDefault();
  const data = {};
  document.querySelectorAll("#pr-form-body [name]").forEach(el => { data[el.name] = el.value; });
  prPushUndo();
  const res = _prSubmitFn ? _prSubmitFn(data) : true;
  if (res === false) { _undoStack.pop(); _majBoutonRetour(); }   // saisie refusée : rien n'a changé
  else closeOv("ov-pr-form");
  return false;
}

function prFg(label, name, type, value, attrs) {
  return `<div class="fg"><label>${label}</label>
    <input type="${type}" name="${name}" value="${value == null ? "" : escHtml(String(value))}" ${attrs || ""}></div>`;
}

/* ── Rendu ───────────────────────────────────────────────────────────────── */

function prCard(id, title, bodyHtml, actionsHtml) {
  return `<div class="card"${id ? ` id="${id}"` : ""}>
    <div class="card-h"><span class="card-t">${title}</span>${actionsHtml || ""}</div>
    <div class="card-b">${bodyHtml}</div>
  </div>`;
}
function prEmpty(msg) { return `<div class="m-empty">${msg}</div>`; }

function prRenderAll() {
  if (!PR) return;
  prMajNom();
  const o = prOverview();
  prRenderOverview(o);
  prRenderPEA(o);
  prRenderAV(o);
  prRenderLiv(o);
  prRenderParams(o);
}

/** « 5 000 € versés sur 10 000 € empruntés, 5 000 € attendus le 05/03/2027 ».
    `court` : pour la carte de la vue d'ensemble, seulement le prochain versement. */
function prTranchesTxt(o, court) {
  const montant = prN(PR.pret.montant);
  const aVenir = prSumBy(o.versements_a_venir, "montant");
  const reste = montant - o.versements - aVenir;
  let t = `${prEur(o.versements)} versés sur ${prEur(montant)} empruntés`;
  if (court) return t + (o.versements_a_venir.length ? `, prochain versement le ${prDate(o.versements_a_venir[0].date)}` : "");
  if (o.versements_a_venir.length)
    t += ", " + o.versements_a_venir.map(v => `${prEur(prN(v.montant))} attendus le ${prDate(v.date)}`).join(", ");
  if (montant > 0 && reste > 0.005) t += `, ${prEur(reste)} encore à débloquer`;
  return t;
}

/** Incohérences de saisie qui fausseraient les chiffres du prêt. Chacune se
    retire (« Ce n'est pas une erreur », 4.4.38) : sa clé, montants compris,
    va dans PR.alertesOk ; elle revient si ces montants changent. */
function prAlertesHtml(o) {
  const a = [], montant = prN(PR.pret.montant);
  const versTous = prSumBy(PR.versements, "montant");
  if (montant > 0 && versTous > montant + 0.005)
    a.push(["doublon:" + versTous.toFixed(2) + ":" + montant.toFixed(2),
            `Les versements saisis (${prEur(versTous)}) dépassent le montant emprunté (${prEur(montant)}) : un versement en double ?`]);
  // Les frais bancaires n'entrent pas ici : ils peuvent tomber avant le premier
  // versement (la carte est prélevée dès septembre, le prêt arrive en octobre).
  const place = o.pea_debite - o.pea_credite + o.av_depose + o.liv_net + o.remb_total;
  if (place > o.versements + 0.005)
    a.push(["manque:" + place.toFixed(2) + ":" + o.versements.toFixed(2),
            `Tu as placé ou remboursé ${prEur(place)} alors que la banque n'a versé que ${prEur(o.versements)} à ce jour : un versement manque, ou un placement est daté trop tôt.`]);
  const vues = a.filter(([cle]) => !(PR.alertesOk || []).includes(cle));
  return vues.length ? `<div class="pr-alerts">${vues.map(([cle, t]) => `<div class="pac-alert warn"><i class="ph ph-warning"></i><span>${escHtml(t)}</span>
    <button type="button" class="alerte-ok" data-cle="${escHtml(cle)}" onclick="prAlerteOk(this.dataset.cle)" title="Retirer ce message : il reviendra si ces montants changent"><i class="ph ph-x"></i> Ce n'est pas une erreur</button></div>`).join("")}</div>` : "";
}
function prAlerteOk(cle) {
  prPushUndo();
  // Seules les clés des alertes encore affichées restent : la liste ne grossit pas
  PR.alertesOk = [...(PR.alertesOk || []).filter(k => k.split(":")[0] !== cle.split(":")[0]), cle];
  prSave("Message retiré");
}

function prRenderOverview(o) {
  const box = document.getElementById("pr-overview-body");
  if (!box) return;

  let html = "";
  if (prN(PR.pret.montant) <= 0) {
    html += `<div class="m-note">Le prêt n'est pas encore configuré. Va dans <b>Paramètres</b> pour saisir le montant, la date de déblocage et la mensualité.</div>`;
  }
  html += prAlertesHtml(o);

  html += `<div class="mkpis">
    <div class="mkpi accent"><span class="mkpi-lbl">Montant à rembourser</span>
      <span class="mkpi-val">${prEur(o.capital_du)}</span>
      <span class="mkpi-sub">${prTranchesTxt(o, true)}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Montant remboursé</span>
      <span class="mkpi-val">${prEur(o.remb_total)}</span>
      <span class="mkpi-sub">${o.mensualites_payees} mensualité${o.mensualites_payees > 1 ? "s" : ""} · ${o.mensualites_restantes} restante${o.mensualites_restantes > 1 ? "s" : ""}</span></div>
    <div class="mkpi ${prCls(o.benefice_net)}"><span class="mkpi-lbl">Gains nets</span>
      <span class="mkpi-val">${prEur(o.benefice_net)}</span>
      <span class="mkpi-sub">latents + réalisés + intérêts − frais</span></div>
    <div class="mkpi ${prCls(o.pea_realise)}"><span class="mkpi-lbl">Déjà encaissé (ventes)</span>
      <span class="mkpi-val">${prEur(o.pea_realise)}</span>
      <span class="mkpi-sub">${prEur(o.pea_credite)} de ventes</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Valeur du portefeuille</span>
      <span class="mkpi-val">${prEur(o.valeur_portefeuille)}</span>
      <span class="mkpi-sub">PEA + AV + Livret A</span></div>
  </div>`;

  const cc = carnetChartColors();
  const parts = [
    { lbl: "PEA",        val: o.pea_valeur != null ? o.pea_valeur : o.pea_invest, color: cc.accent },
    { lbl: "Assurance vie", val: o.av_valeur,  color: CLRS[1] },
    { lbl: PR.liv.label || "Livret A", val: o.liv_valeur, color: CLRS[4] },
    { lbl: "En attente", val: Math.max(0, o.capital_attente), color: carnetAlpha(cc.txt2, 0.35) },
  ].filter(p => p.val > 0.005);

  html += `<div class="pr-split">
    ${prCard("", "Répartition du capital", parts.length
      ? `<div class="pr-chart"><canvas id="pr-chart-alloc"></canvas></div>`
      : prEmpty("Aucun capital placé pour l'instant."))}
    ${prCard("", "Synthèse", `<div class="tw"><table><tbody>
        <tr><td>Versements reçus de la banque</td><td>${prEur(o.versements)}</td></tr>
        ${o.versements_a_venir.length ? `<tr><td>Versements à venir</td><td>${o.versements_a_venir.map(v => prEur(prN(v.montant)) + " le " + prDate(v.date)).join(", ")}</td></tr>` : ""}
        <tr><td>Placé en PEA (débité)</td><td>${prEur(o.pea_debite)}</td></tr>
        <tr><td>Récupéré par les ventes</td><td class="${o.pea_credite ? "pos" : ""}">${prEur(o.pea_credite)}</td></tr>
        <tr><td>Placé en assurance vie</td><td>${prEur(o.av_depose)}</td></tr>
        <tr><td>Placé en livret A (net)</td><td>${prEur(o.liv_net)}</td></tr>
        <tr><td>Frais payés à ce jour</td><td class="neg">${prEur(o.frais_total)}</td></tr>
        <tr><td><b>Liquidités en attente</b></td><td class="${prCls(o.capital_attente)}"><b>${prEur(o.capital_attente)}</b></td></tr>
      </tbody></table></div>`)}
  </div>`;

  html += prCard("", "Performance par enveloppe", `<div class="tw"><table>
    <thead><tr><th>Enveloppe</th><th>Investi</th><th>Valeur</th><th>Gain latent</th><th>Réalisé</th><th>Perf.</th></tr></thead>
    <tbody>
      <tr><td class="tk">PEA</td><td>${prEur(o.pea_invest)}</td><td>${o.pea_valeur != null ? prEur(o.pea_valeur) : "—"}</td>
          <td class="${prCls(o.pea_pv)}">${o.pea_pv != null ? prEur(o.pea_pv) : "—"}</td>
          <td class="${prCls(o.pea_realise)}">${prEur(o.pea_realise)}</td>
          <td class="${prCls(o.pea_pv_pct)}">${prPct(o.pea_pv_pct)}</td></tr>
      <tr><td class="tk">Assurance vie</td><td>${prEur(o.av_investi)}</td><td>${prEur(o.av_valeur)}</td>
          <td class="${prCls(o.av_interets)}">${prEur(o.av_interets)}</td><td>—</td>
          <td class="${prCls(o.av_perf_pct)}">${prPct(o.av_perf_pct)}</td></tr>
      <tr><td class="tk">${escHtml(PR.liv.label || "Livret A")}</td><td>${prEur(o.liv_net)}</td><td>${prEur(o.liv_valeur)}</td>
          <td class="${prCls(o.liv_interets)}">${prEur(o.liv_interets)}</td><td>—</td>
          <td class="${prCls(o.liv_perf_pct)}">${prPct(o.liv_perf_pct)}</td></tr>
    </tbody></table></div>`);

  box.innerHTML = html;

  if (parts.length) {
    const txtColor = cc.txt, bg2 = cc.bg2;
    if (_prChart) _prChart.destroy();
    _prChart = new Chart(document.getElementById("pr-chart-alloc"), {
      type: "doughnut",
      data: { labels: parts.map(p => p.lbl),
              datasets: [{ data: parts.map(p => p.val), backgroundColor: parts.map(p => p.color), borderWidth: 2, borderColor: bg2 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { position: "right", labels: { color: txtColor, font: { size: 11 } } },
          tooltip: { callbacks: { label: ctx => ctx.label + " : " + prEur(ctx.raw) } }
        }
      }
    });
  }
}

function prRenderPEA(o) {
  const box = document.getElementById("pr-pea-body");
  if (!box) return;

  const actions = `<div style="display:flex;gap:6px">
    <button class="btn btn-sm btn-ghost" onclick="prRefreshQuotes(false)"><i class="ph ph-arrows-clockwise"></i> Cours</button>
    <button class="btn btn-sm btn-primary" onclick="prAchatViaPea()"><i class="ph ph-plus"></i> Achat</button>
    <button class="btn btn-sm btn-ghost" onclick="prVenteViaPea()"><i class="ph ph-minus"></i> Vente</button>
  </div>`;

  const rows = o.positions.map(p => `
    <tr${p.closed ? ' style="opacity:.55"' : ""}>
      <td><div class="tk">${escHtml(p.ticker)}${p.closed ? ' <span class="m-tag">soldée</span>' : ""}</div>
          <div class="tk2">${prNum(p.qte, 4)} parts</div></td>
      <td>${prEur(p.invest)}</td>
      <td>${eur3(p.pru)}</td>
      <td>${p.cours != null ? eur3(p.cours) : "—"}</td>
      <td>${p.valeur != null ? prEur(p.valeur) : "—"}</td>
      <td class="${prCls(p.pv)}">${p.pv != null ? prEur(p.pv) : "—"}</td>
      <td class="${prCls(p.pv_pct)}">${prPct(p.pv_pct)}</td>
      <td class="${prCls(p.realise)}">${p.qteV ? prEur(p.realise) : "—"}</td>
    </tr>`).join("");

  let html = `<div class="m-note">Seuls les ordres du PEA faits avec l'argent du prêt comptent ici : ceux où la case
    « Payé avec l'argent du prêt » est cochée. Ils ne sont saisis qu'une fois, dans le PEA :
    « + Achat » et « Vente » ouvrent sa fenêtre, case déjà cochée. Un ordre payé en partie avec le prêt
    (« dont … € pris sur le prêt ») ne compte ici que pour cette part, avec la même part des parts et des frais.</div>`;

  html += prCard("", "Positions", rows
    ? `<div class="tw"><table>
        <thead><tr><th>Position</th><th>Investi</th><th>PRU</th><th>Cours</th><th>Valeur</th><th>+/- value</th><th>Perf.</th><th>Réalisé</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr>
          <td><b>Total</b></td><td><b>${prEur(o.pea_invest)}</b></td><td>—</td><td>—</td>
          <td><b>${o.pea_valeur != null ? prEur(o.pea_valeur) : "—"}</b></td>
          <td class="${prCls(o.pea_pv)}"><b>${o.pea_pv != null ? prEur(o.pea_pv) : "—"}</b></td>
          <td class="${prCls(o.pea_pv_pct)}"><b>${prPct(o.pea_pv_pct)}</b></td>
          <td class="${prCls(o.pea_realise)}"><b>${prEur(o.pea_realise)}</b></td>
        </tr></tfoot>
      </table></div>
      <div class="mkpi-sub" style="margin-top:10px">Frais d'ordre cumulés : ${prEur(o.pea_frais)} · Débité au total : ${prEur(o.pea_debite)} · Encaissé : ${prEur(o.pea_credite)}</div>`
    : prEmpty("Aucun ordre payé avec l'argent du prêt. Clique sur « + Achat », ou coche la case en saisissant un ordre dans le PEA."), actions);

  // Historique : achats et ventes fusionnes
  const po = prPeaOrdres();
  const ordres = []
    .concat(po.achats.map(a => ({ kind: "achat", o: a })))
    .concat(po.ventes.map(v => ({ kind: "vente", o: v })))
    .sort((x, y) => String(y.o.date).localeCompare(String(x.o.date)));

  html += prCard("", "Historique des ordres", ordres.length
    ? `<div class="tw"><table>
        <thead><tr><th>Date</th><th>Sens</th><th>Ticker</th><th>Quantité</th><th>Cours</th><th>Montant</th><th>Frais</th><th></th></tr></thead>
        <tbody>${ordres.map(({ kind, o: r }) => {
          const achat = kind === "achat";
          const brut  = prN(r.quantite) * prN(achat ? r.cours_achat : r.cours_vente);
          const frais = achat ? prN(r.montant) - brut : brut - prN(r.montant);
          return `<tr>
            <td>${prDate(r.date)}</td>
            <td><span class="m-tag ${achat ? "" : "accent"}">${achat ? "Achat" : "Vente"}</span></td>
            <td>${escHtml((r.ticker || "").toUpperCase())}</td>
            <td>${prNum(prN(r.quantite), 4)}${r.ordre ? `<div class="tk2">sur ${prNum(r.ordre.quantite, 4)}</div>` : ""}</td>
            <td>${prEur(prN(achat ? r.cours_achat : r.cours_vente))}</td>
            <td class="${achat ? "" : "pos"}">${prEur(prN(r.montant))}${r.ordre ? `<div class="tk2">sur ${prEur(r.ordre.montant)}</div>` : ""}</td>
            <td class="${frais > 0.005 ? "neg" : ""}">${prEur(frais)}</td>
            <td><div class="m-acts">${r.peaTxId != null
              // Ordre du PEA : il se modifie (ou se décoche) là-bas, pas ici
              ? `<button class="m-iconbtn" title="Modifier dans le PEA" aria-label="Modifier dans le PEA" onclick="editTx(${r.peaTxId})"><i class="ph ph-pencil-simple"></i></button>`
              : `<button class="m-iconbtn" title="Modifier" onclick="${achat ? `prPeaModal('${r.id}')` : `prVenteModal('${r.id}')`}"><i class="ph ph-pencil-simple"></i></button>
              <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('${achat ? "achat" : "vente"}','${r.id}')"><i class="ph ph-x"></i></button>`}
            </div></td></tr>`;
        }).join("")}</tbody></table></div>`
    : prEmpty("Aucun ordre."));

  box.innerHTML = html;
}

function prRenderAV(o) {
  const box = document.getElementById("pr-av-body");
  if (!box) return;

  let html = `<div class="mkpis">
    <div class="mkpi"><span class="mkpi-lbl">Déposé (tous contrats)</span><span class="mkpi-val">${prEur(o.av_depose)}</span>
      <span class="mkpi-sub">${o.av_details.length} contrat${o.av_details.length > 1 ? "s" : ""}${o.av_frais > 0 ? ` · dont ${prEur(o.av_frais)} de frais sur versements` : ""}</span></div>
    <div class="mkpi pos"><span class="mkpi-lbl">Intérêts acquis</span><span class="mkpi-val">${prEur(o.av_interets)}</span>
      <span class="mkpi-sub">${prPct(o.av_perf_pct)}</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Valeur actuelle</span><span class="mkpi-val">${prEur(o.av_valeur)}</span>
      <span class="mkpi-sub">capitalisation annuelle</span></div>
  </div>`;

  html += `<div class="m-head" style="margin-bottom:.8rem">
    <div class="m-spacer"></div>
    <button class="btn btn-primary" onclick="prAvContratModal(null)"><i class="ph ph-plus"></i> Contrat</button>
  </div>`;

  const contrats = prAvContrats();
  if (!contrats.length) {
    html += prCard("", "Contrats", prEmpty("Aucun contrat. Ajoute ton premier contrat d'assurance vie, chacun avec ses propres taux et dépôts."));
  }

  for (const c of contrats) {
    const t = prAvContratTotals(c);
    const taux = (c.taux_annuels || []).slice().sort((a, b) => prN(b.annee) - prN(a.annee));
    const depots = (c.depots || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const avecFrais = prN(c.frais_versement) > 0;

    const head = `<div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn btn-sm btn-ghost" onclick="prAvTauxModal('${c.id}', null)"><i class="ph ph-plus"></i> Taux</button>
      <button class="btn btn-sm btn-primary" onclick="prAvDepotModal('${c.id}', null)"><i class="ph ph-plus"></i> Dépôt</button>
      <button class="m-iconbtn" title="Modifier (nom, frais sur versements)" onclick="prAvContratModal('${c.id}')"><i class="ph ph-pencil-simple"></i></button>
      <button class="m-iconbtn danger" title="Supprimer le contrat" onclick="prDeleteAvContrat('${c.id}')"><i class="ph ph-x"></i></button>
    </div>`;

    const body = `
      <div class="mkpis" style="margin-bottom:1rem">
        <div class="mkpi"><span class="mkpi-lbl">Déposé</span><span class="mkpi-val">${prEur(t.depose)}</span>
          <span class="mkpi-sub">${prN(c.frais_versement) > 0 ? `dont ${prEur(t.frais)} de frais (${prNum(prN(c.frais_versement))} %)` : "sans frais sur versements"}</span></div>
        <div class="mkpi pos"><span class="mkpi-lbl">Intérêts</span><span class="mkpi-val">${prEur(t.interets)}</span>
          <span class="mkpi-sub">${prPct(t.perf)}${t.estime ? " · " + new Date().getFullYear() + " estimé au dernier taux connu" : ""}</span></div>
        <div class="mkpi"><span class="mkpi-lbl">Valeur</span><span class="mkpi-val">${prEur(t.valeur)}</span></div>
      </div>
      <div class="pr-split">
        <div>
          <div class="card-t" style="display:block;margin-bottom:8px">Taux annuels</div>
          ${taux.length ? `<div class="tw"><table><thead><tr><th>Année</th><th>Taux</th><th></th></tr></thead>
            <tbody>${taux.map(x => `<tr><td>${escHtml(String(x.annee))}</td><td>${prNum(prN(x.taux))} %</td>
              <td><div class="m-acts">
                <button class="m-iconbtn" title="Modifier" onclick="prAvTauxModal('${c.id}', ${prN(x.annee)})"><i class="ph ph-pencil-simple"></i></button>
                <button class="m-iconbtn danger" title="Supprimer" onclick="prDeleteAvTaux('${c.id}', ${prN(x.annee)})"><i class="ph ph-x"></i></button>
              </div></td></tr>`).join("")}</tbody></table></div>`
            : prEmpty("Aucun taux — les intérêts resteront à zéro.")}
        </div>
        <div>
          <div class="card-t" style="display:block;margin-bottom:8px">Dépôts</div>
          ${depots.length ? `<div class="tw"><table><thead><tr><th>Date</th><th>Montant</th>${avecFrais ? "<th>Frais</th>" : ""}<th>Intérêts</th><th></th></tr></thead>
            <tbody>${depots.map(d => {
              const i = prAVDepositInterest(prAvDepotInvesti(c, d), c.taux_annuels, prToday());
              return `<tr><td>${prDate(d.date)}${prAVenir(d) ? ' <span class="m-tag">à venir</span>' : ""}</td><td>${prEur(prN(d.montant))}</td>${avecFrais ? `<td class="neg">${prEur(prAvFraisDepot(c, d))}</td>` : ""}<td class="pos">${prEur(i)}</td>
                <td><div class="m-acts">
                  <button class="m-iconbtn" title="Modifier" onclick="prAvDepotModal('${c.id}', '${d.id}')"><i class="ph ph-pencil-simple"></i></button>
                  <button class="m-iconbtn danger" title="Supprimer" onclick="prDeleteAvDepot('${c.id}', '${d.id}')"><i class="ph ph-x"></i></button>
                </div></td></tr>`;
            }).join("")}</tbody></table></div>`
            : prEmpty("Aucun dépôt.")}
        </div>
      </div>`;

    html += prCard("", escHtml(c.label), body, head);
  }

  box.innerHTML = html;
}

function prRenderLiv(o) {
  const box = document.getElementById("pr-liv-body");
  if (!box) return;

  let html = `<div class="mkpis">
    <div class="mkpi"><span class="mkpi-lbl">Capital net versé</span><span class="mkpi-val">${prEur(o.liv_net)}</span>
      <span class="mkpi-sub">${prEur(o.liv_depose)} déposés · ${prEur(o.liv_retire)} retirés</span></div>
    <div class="mkpi pos"><span class="mkpi-lbl">Intérêts</span><span class="mkpi-val">${prEur(o.liv_interets)}</span>
      <span class="mkpi-sub">dont ${prEur(o.liv_interets_courus)} courus</span></div>
    <div class="mkpi"><span class="mkpi-lbl">Valeur actuelle</span><span class="mkpi-val">${prEur(o.liv_valeur)}</span>
      <span class="mkpi-sub">${prPct(o.liv_perf_pct)}</span></div>
  </div>`;

  const hist = (PR.liv.taux_history || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  html += prCard("", "Historique des taux", hist.length
    ? `<div class="tw"><table><thead><tr><th>À partir du</th><th>Taux</th><th></th></tr></thead>
       <tbody>${hist.map(h => `<tr><td>${prDate(h.date)}</td><td>${prNum(prN(h.taux))} %</td>
         <td><div class="m-acts">
           <button class="m-iconbtn" title="Modifier" onclick="prLivTauxModal('${h.id}')"><i class="ph ph-pencil-simple"></i></button>
           <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('liv_taux','${h.id}')"><i class="ph ph-x"></i></button>
         </div></td></tr>`).join("")}</tbody></table></div>`
    : prEmpty("Aucun taux renseigné."),
    `<button class="btn btn-sm btn-primary" onclick="prLivTauxModal(null)"><i class="ph ph-plus"></i> Taux</button>`);

  const movs = (PR.liv.mouvements || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  html += prCard("", "Mouvements (dépôts et retraits)", movs.length
    ? `<div class="tw"><table><thead><tr><th>Date</th><th>Type</th><th>Montant</th><th>Note</th><th></th></tr></thead>
       <tbody>${movs.map(m => `<tr>
         <td>${prDate(m.date)}${prAVenir(m) ? ' <span class="m-tag">à venir</span>' : ""}</td>
         <td><span class="m-tag ${m.type === "retrait" ? "neg" : "pos"}">${m.type === "retrait" ? "Retrait" : "Dépôt"}</span></td>
         <td class="${m.type === "retrait" ? "neg" : ""}">${prEur(prN(m.montant))}</td>
         <td style="font-family:var(--font);text-align:left">${escHtml(m.note || "—")}</td>
         <td><div class="m-acts">
           <button class="m-iconbtn" title="Modifier" onclick="prLivMovModal('${m.id}')"><i class="ph ph-pencil-simple"></i></button>
           <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('liv_mov','${m.id}')"><i class="ph ph-x"></i></button>
         </div></td></tr>`).join("")}</tbody></table></div>`
    : prEmpty("Aucun mouvement."),
    `<div style="display:flex;gap:6px">
       <button class="btn btn-sm btn-primary" onclick="prLivMovModal(null,'depot')"><i class="ph ph-plus"></i> Dépôt</button>
       <button class="btn btn-sm btn-ghost" onclick="prLivMovModal(null,'retrait')"><i class="ph ph-minus"></i> Retrait</button>
     </div>`);

  box.innerHTML = html;
}

function prRenderParams(o) {
  const box = document.getElementById("pr-params-body");
  if (!box) return;
  const p = PR.pret;

  let html = prCard("", "Configuration du prêt", `<div class="tw"><table><tbody>
      <tr><td>Nom</td><td>${escHtml(prNom())}</td></tr>
      <tr><td>Montant emprunté</td><td>${prEur(prN(p.montant))}</td></tr>
      <tr><td>1er déblocage</td><td>${prDate(p.date_deblocage)}</td></tr>
      <tr><td>Versé par la banque</td><td style="white-space:normal;text-align:right">${prTranchesTxt(o)}</td></tr>
      <tr><td>Premier remboursement</td><td>${prDate(p.date_premier_remboursement)}</td></tr>
      <tr><td>Durée de remboursement</td><td>${prN(p.duree_remboursement) || "—"} mois</td></tr>
      <tr><td>Mensualité</td><td>${prEur(prN(p.mensualite))}</td></tr>
      <tr><td>Capital restant dû</td><td><b>${prEur(o.capital_du)}</b></td></tr>
    </tbody></table></div>`,
    `<button class="btn btn-sm btn-primary" onclick="prConfigModal()"><i class="ph ph-pencil-simple"></i> Modifier</button>`);

  const vers = (PR.versements || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  html += prCard("", "Versements de la banque", vers.length
    ? `<div class="tw"><table><thead><tr><th>Date</th><th>Montant</th><th></th></tr></thead>
       <tbody>${vers.map(v => `<tr><td>${prDate(v.date)}${prAVenir(v) ? ' <span class="m-tag">à venir</span>' : ""}</td><td>${prEur(prN(v.montant))}</td>
         <td><div class="m-acts">
           <button class="m-iconbtn" title="Modifier" onclick="prVersModal('${v.id}')"><i class="ph ph-pencil-simple"></i></button>
           <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('versement','${v.id}')"><i class="ph ph-x"></i></button>
         </div></td></tr>`).join("")}
       </tbody><tfoot><tr><td><b>Reçu à ce jour</b></td><td><b>${prEur(o.versements)}</b></td><td></td></tr></tfoot></table></div>`
    : prEmpty("Aucun versement."),
    `<button class="btn btn-sm btn-primary" onclick="prVersModal(null)"><i class="ph ph-plus"></i> Versement</button>`);

  const remb = (PR.remboursements || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  html += prCard("", "Remboursements", remb.length
    ? `<div class="tw"><table><thead><tr><th>Date</th><th>Montant</th><th></th></tr></thead>
       <tbody>${remb.map(r => `<tr><td>${prDate(r.date)}${prAVenir(r) ? ' <span class="m-tag">à venir</span>' : ""}</td><td>${prEur(prN(r.montant))}</td>
         <td><div class="m-acts">
           <button class="m-iconbtn" title="Modifier" onclick="prRembModal('${r.id}')"><i class="ph ph-pencil-simple"></i></button>
           <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('remboursement','${r.id}')"><i class="ph ph-x"></i></button>
         </div></td></tr>`).join("")}
       </tbody><tfoot><tr><td><b>Remboursé à ce jour</b></td><td><b>${prEur(o.remb_total)}</b></td><td></td></tr></tfoot></table></div>`
    : prEmpty("Aucun remboursement."),
    `<button class="btn btn-sm btn-primary" onclick="prRembModal(null)"><i class="ph ph-plus"></i> Remboursement</button>`);

  const recs = PR.frais_recurrents || [];
  const auj = prToday();
  let recPaye = 0, recAVenir = 0, recSansFin = false;
  html += prCard("", "Frais récurrents", recs.length
    ? `<div class="tw"><table><thead><tr><th>Libellé</th><th>Montant actuel</th><th>Fréquence</th><th>Prélevé le</th><th>Prélèvements</th><th>Payé à ce jour</th><th>À venir</th><th></th></tr></thead>
       <tbody>${recs.map(r => {
         const jour = parseInt(String(r.date_debut).slice(8, 10), 10) || 1;
         const occ = parseInt(r.nb_occurrences, 10) || 0;
         const passes = prExpandRecurrent(r, auj);
         const tous = occ ? prExpandRecurrent(r) : null;
         const paye = prSumBy(passes, "montant");
         const aVenir = tous ? prSumBy(tous, "montant") - paye : null;
         recPaye += paye;
         if (aVenir != null) recAVenir += aVenir; else recSansFin = true;
         const last = tous && tous.length ? tous[tous.length - 1].date : null;
         const paliers = (r.paliers || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
         const hist = paliers.length
           ? `<div class="tk2">${prEur(prN(r.montant))} au départ${paliers.map(p =>
               `, ${prEur(prN(p.montant))} dès le ${prDate(p.date)}<button class="m-iconbtn danger" style="width:20px;height:20px;font-size:11px" title="Supprimer ce changement de montant" aria-label="Supprimer ce changement de montant" onclick="prDelPalier('${r.id}','${p.id}')"><i class="ph ph-x"></i></button>`).join("")}</div>`
           : "";
         return `<tr>
           <td class="tk">${escHtml(r.label || "—")}</td>
           <td>${prEur(prTarif(r, auj))}${hist}</td>
           <td>${r.frequence === "annuelle" ? "Annuelle" : "Mensuelle"}</td>
           <td>${jour === 1 ? "le 1er" : "le " + jour} du mois<div class="tk2">${prDate(r.date_debut)}${last ? " → " + prDate(last) : " → sans fin"}</div></td>
           <td>${passes.length}${occ ? " / " + occ : ""}</td>
           <td class="neg">${prEur(paye)}</td>
           <td>${aVenir != null ? prEur(aVenir) : "sans fin"}</td>
           <td><div class="m-acts">
             <button class="m-iconbtn" title="Nouveau montant à partir d'une date" aria-label="Nouveau montant à partir d'une date" onclick="prPalierModal('${r.id}')"><i class="ph ph-currency-eur"></i></button>
             <button class="m-iconbtn" title="La banque rembourse un prélèvement" aria-label="La banque rembourse un prélèvement" onclick="prFraisRembModal(null,'${r.id}')"><i class="ph ph-arrow-u-up-left"></i></button>
             <button class="m-iconbtn" title="Modifier" onclick="prRecModal('${r.id}')"><i class="ph ph-pencil-simple"></i></button>
             <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('recurrent','${r.id}')"><i class="ph ph-x"></i></button>
           </div></td></tr>`;
       }).join("")}</tbody></table></div>
       <div class="mkpi-sub" style="margin-top:10px">Prélevé à ce jour : ${prEur(recPaye)} · À venir : ${recSansFin ? (recAVenir ? prEur(recAVenir) + " + frais sans fin" : "frais sans fin") : prEur(recAVenir)}.
         Les frais se comptent au fil des prélèvements, pas d'avance.</div>`
    : prEmpty("Aucun frais récurrent."),
    `<button class="btn btn-sm btn-primary" onclick="prRecModal(null)"><i class="ph ph-plus"></i> Frais récurrent</button>`);

  const frais = (PR.frais || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  html += prCard("", "Frais bancaires ponctuels", frais.length
    ? `<div class="tw"><table><thead><tr><th>Date</th><th>Libellé</th><th>Montant</th><th></th></tr></thead>
       <tbody>${frais.map(f => `<tr><td>${prDate(f.date)}</td>
         <td style="font-family:var(--font);text-align:left">${escHtml(f.label || "—")}</td>
         <td class="neg">${prEur(prN(f.montant))}</td>
         <td><div class="m-acts">
           <button class="m-iconbtn" title="Modifier" onclick="prFraisModal('${f.id}')"><i class="ph ph-pencil-simple"></i></button>
           <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('frais','${f.id}')"><i class="ph ph-x"></i></button>
         </div></td></tr>`).join("")}
       </tbody><tfoot><tr><td colspan="2"><b>Frais à ce jour (ponctuels + récurrents − remboursés)</b></td><td class="neg"><b>${prEur(o.frais_banque)}</b></td><td></td></tr></tfoot></table></div>`
    : prEmpty("Aucun frais ponctuel."),
    `<button class="btn btn-sm btn-primary" onclick="prFraisModal(null)"><i class="ph ph-plus"></i> Frais</button>`);

  // Frais que la banque a rendus (ex. un mois de carte offert) : ils viennent en
  // déduction des frais, donc augmentent les liquidités du prêt.
  const rembs = (PR.frais_rembourses || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  html += prCard("", "Frais remboursés par la banque", rembs.length
    ? `<div class="tw"><table><thead><tr><th>Date</th><th>Libellé</th><th>Montant</th><th></th></tr></thead>
       <tbody>${rembs.map(f => `<tr><td>${prDate(f.date)}${f.date > auj ? ' <span class="m-tag">à venir</span>' : ""}</td>
         <td style="font-family:var(--font);text-align:left">${escHtml(f.label || "—")}</td>
         <td class="pos">${prEur(prN(f.montant))}</td>
         <td><div class="m-acts">
           <button class="m-iconbtn" title="Modifier" onclick="prFraisRembModal('${f.id}')"><i class="ph ph-pencil-simple"></i></button>
           <button class="m-iconbtn danger" title="Supprimer" onclick="prDelete('frais_remb','${f.id}')"><i class="ph ph-x"></i></button>
         </div></td></tr>`).join("")}
       </tbody><tfoot><tr><td colspan="2"><b>Remboursé à ce jour</b></td><td class="pos"><b>${prEur(o.frais_rembourses)}</b></td><td></td></tr></tfoot></table></div>`
    : prEmpty("Aucun frais remboursé. Sur un frais récurrent, le bouton <i class=\"ph ph-arrow-u-up-left\"></i> prépare le remboursement d'un prélèvement."),
    `<button class="btn btn-sm btn-primary" onclick="prFraisRembModal(null)"><i class="ph ph-plus"></i> Remboursement de frais</button>`);

  box.innerHTML = html;
}

/* ── Modales CRUD ────────────────────────────────────────────────────────── */

function prConfigModal() {
  const p = PR.pret;
  prOpenForm("Configuration du prêt", `
    ${prFg("Nom du prêt", "nom", "text", p.nom || "", 'maxlength="40" placeholder="Prêt étudiant, prêt auto…"')}
    ${prFg("Montant emprunté (€)", "montant", "number", p.montant || "", 'step="0.01" min="0" required')}
    <div class="fg-row">
      ${prFg("Date du 1er déblocage", "date_deblocage", "date", p.date_deblocage, "")}
      ${prFg("1er remboursement", "date_premier_remboursement", "date", p.date_premier_remboursement, "")}
    </div>
    <div class="fg-row">
      ${prFg("Durée (mois)", "duree_remboursement", "number", p.duree_remboursement || "", 'step="1" min="0"')}
      ${prFg("Mensualité (€)", "mensualite", "number", p.mensualite || "", 'step="0.01" min="0"')}
    </div>`,
    data => {
      PR.pret = {
        nom: String(data.nom || "").trim(),
        montant: prN(data.montant),
        date_deblocage: data.date_deblocage || "",
        date_premier_remboursement: data.date_premier_remboursement || "",
        duree_remboursement: prN(data.duree_remboursement),
        mensualite: prN(data.mensualite),
      };
      prSave("Configuration enregistrée");
    }, "Enregistrer");
}

/* « + Achat » et « Vente » ouvrent les fenêtres d'ordre du PEA, case « argent
   du prêt » déjà cochée : l'ordre est saisi une fois, et compte à la fois pour
   le PEA entier et pour la part du prêt (voir prPeaOrdres). */
function prAchatViaPea() {
  openAddPos();
  document.getElementById("f-pret").checked = true;
  document.querySelector("#ov-pos h2").textContent = "Achat avec l'argent du prêt";
}
function prVenteViaPea() {
  openAddTx();
  document.getElementById("t-type").value = "Vente";
  document.getElementById("t-pret").checked = true;
  _txPretSync();
  document.querySelector("#ov-tx h2").textContent = "Vente de parts du prêt";
}

/* Ne sert plus qu'à modifier un achat saisi ici avant la lecture du PEA. */
function prPeaModal(id) {
  const a = id ? (PR.pea.achats || []).find(x => x.id === id) : null;
  let defTicker = "";
  if (!a && (PR.pea.achats || []).length) {
    const s = PR.pea.achats.slice().sort((x, y) => String(x.date).localeCompare(String(y.date)));
    defTicker = (s[s.length - 1].ticker || "").toUpperCase();
  }
  prOpenForm(a ? "Modifier l'achat" : "Nouvel achat PEA", `
    <div class="fg"><label>Ticker</label>
      <input type="text" name="ticker" value="${escHtml(a ? (a.ticker || "").toUpperCase() : defTicker)}"
             placeholder="WPEA.PA, CW8.PA, ESE.PA…" style="text-transform:uppercase" required autocomplete="off"></div>
    ${prFg("Date d'achat", "date", "date", a ? a.date : prToday(), "required")}
    <div class="fg-row">
      ${prFg("Montant débité (€)", "montant", "number", a ? a.montant : "", 'step="0.01" min="0" required')}
      ${prFg("Quantité (parts)", "quantite", "number", a ? a.quantite : "", 'step="0.0001" min="0" required')}
    </div>
    ${prFg("Cours d'achat unitaire (€)", "cours_achat", "number", a ? a.cours_achat : "", 'step="0.0001" min="0" required')}
    <div class="m-note" style="margin-bottom:0">Ticker avec le suffixe de place (WPEA.PA pour Paris). Les « : » sont convertis en « . » automatiquement.</div>`,
    data => {
      const ticker = (data.ticker || "").trim().toUpperCase().replace(/[:;\s]/g, ".");
      const montant = prN(data.montant), quantite = prN(data.quantite), cours = prN(data.cours_achat);
      if (!data.date || !ticker || !quantite) { showToastModern("Indique la date, le titre et la quantité de parts.", "err"); return false; }
      if (a) Object.assign(a, { date: data.date, ticker, montant, quantite, cours_achat: cours });
      else PR.pea.achats.push({ id: prNewId(), date: data.date, ticker, montant, quantite, cours_achat: cours });
      prSave(a ? "Achat modifié" : "Achat ajouté");
      prRefreshQuotes(true);
    }, a ? "Enregistrer" : "Ajouter");
}

function prVenteModal(id) {
  PR.pea.ventes = PR.pea.ventes || [];
  const v = id ? PR.pea.ventes.find(x => x.id === id) : null;
  const o = prOverview();
  const dispo = o.positions.filter(p => p.qte > 0.00001 || (v && p.ticker === (v.ticker || "").toUpperCase()));
  if (!dispo.length && !v) { showToastModern("Aucune position à vendre", "warn"); return; }

  const cur = v ? (v.ticker || "").toUpperCase() : dispo[0].ticker;
  const opts = dispo.map(p => `<option value="${escHtml(p.ticker)}"${p.ticker === cur ? " selected" : ""}>
      ${escHtml(p.ticker)} — ${prNum(p.qte, 4)} parts · PRU ${eur3(p.pru)}</option>`).join("");

  prOpenForm(v ? "Modifier la vente" : "Nouvelle vente", `
    <div class="fg"><label>Position</label><select name="ticker">${opts}</select></div>
    ${prFg("Date de vente", "date", "date", v ? v.date : prToday(), "required")}
    <div class="fg-row">
      ${prFg("Quantité vendue", "quantite", "number", v ? v.quantite : "", 'step="0.0001" min="0" required')}
      ${prFg("Cours de vente (€)", "cours_vente", "number", v ? v.cours_vente : "", 'step="0.0001" min="0" required')}
    </div>
    ${prFg("Montant crédité (€)", "montant", "number", v ? v.montant : "", 'step="0.01" min="0" required')}
    <div class="m-note" style="margin-bottom:0">Le montant crédité est net des frais d'ordre. La plus-value réalisée est calculée face au PRU de la position.</div>`,
    data => {
      const ticker = (data.ticker || "").trim().toUpperCase();
      const qte = prN(data.quantite), cours = prN(data.cours_vente), montant = prN(data.montant);
      if (!data.date || !ticker || !qte || !montant) { showToastModern("Indique la date, le titre, la quantité vendue et le montant reçu.", "err"); return false; }
      const pos = o.positions.find(p => p.ticker === ticker);
      const dejaVendu = v && (v.ticker || "").toUpperCase() === ticker ? prN(v.quantite) : 0;
      if (pos && qte > pos.qte + dejaVendu + 0.00001) {
        showToastModern(`Tu ne détiens que ${prNum(pos.qte + dejaVendu, 4)} parts de ${ticker}`, "err");
        return false;
      }
      if (v) Object.assign(v, { date: data.date, ticker, quantite: qte, cours_vente: cours, montant });
      else PR.pea.ventes.push({ id: prNewId(), date: data.date, ticker, quantite: qte, cours_vente: cours, montant });
      prSave(v ? "Vente modifiée" : "Vente enregistrée");
    }, v ? "Enregistrer" : "Vendre");
}

function prAvContratModal(id) {
  const c = id ? prAvContrat(id) : null;
  prOpenForm(c ? "Modifier le contrat" : "Nouveau contrat d'assurance vie", `
    ${prFg("Nom du contrat", "label", "text", c ? c.label : "", 'placeholder="Ex. Assurance vie, contrat de ma banque…" required')}
    ${prFg("Frais sur versements (%)", "frais_versement", "number", c && prN(c.frais_versement) ? c.frais_versement : "", 'step="0.01" min="0" max="99" placeholder="0"')}
    <div class="m-note" style="margin-bottom:0">Pris sur chaque dépôt avant de placer l'argent : le taux figure dans
      les conditions de ton contrat.${c ? "" : " Chaque contrat a ses propres taux annuels et ses propres dépôts."}</div>`,
    data => {
      const label = (data.label || "").trim();
      if (!label) { showToastModern("Donne un nom au contrat", "err"); return false; }
      const frais = prN(String(data.frais_versement || "").replace(",", "."));
      if (frais < 0 || frais >= 100) { showToastModern("Frais sur versements invalides", "err"); return false; }
      if (c) Object.assign(c, { label, frais_versement: frais });
      else {
        PR.av.contrats = prAvContrats().concat([{ id: prNewId(), label, frais_versement: frais, taux_annuels: [], depots: [] }]);
      }
      prSave(c ? "Contrat modifié" : "Contrat ajouté");
    }, "Enregistrer");
}

async function prDeleteAvContrat(id) {
  const c = prAvContrat(id);
  if (!c) return;
  const n = (c.depots || []).length;
  if (!(await confirmer(`Supprimer « ${c.label} »${n ? ` et ses ${n} dépôt${n > 1 ? "s" : ""}` : ""} ?`, { ok: "Supprimer" }))) return;
  prPushUndo();
  PR.av.contrats = prAvContrats().filter(x => String(x.id) !== String(id));
  await prSave("Contrat supprimé");
}

function prAvTauxModal(cid, annee) {
  const c = prAvContrat(cid);
  if (!c) return;
  const t = annee != null ? (c.taux_annuels || []).find(x => prN(x.annee) === prN(annee)) : null;
  prOpenForm((t ? "Modifier le taux" : "Nouveau taux annuel") + " — " + c.label, `
    <div class="fg-row">
      ${prFg("Année", "annee", "number", t ? t.annee : new Date().getFullYear(), 'step="1" min="1990" required')}
      ${prFg("Taux (%)", "taux", "number", t ? t.taux : "", 'step="0.01" required')}
    </div>`,
    data => {
      const y = parseInt(data.annee, 10);
      if (!y) { showToastModern("Indique l'année (par exemple 2026).", "err"); return false; }
      c.taux_annuels = (c.taux_annuels || []).filter(x => prN(x.annee) !== y).concat([{ annee: y, taux: prN(data.taux) }]);
      prSave("Taux enregistré");
    }, "Enregistrer");
}

async function prDeleteAvTaux(cid, annee) {
  const c = prAvContrat(cid);
  if (!c || !(await confirmer("Supprimer ce taux ?", { ok: "Supprimer" }))) return;
  prPushUndo();
  c.taux_annuels = (c.taux_annuels || []).filter(x => prN(x.annee) !== prN(annee));
  await prSave("Taux supprimé");
}

function prAvDepotModal(cid, id) {
  const c = prAvContrat(cid);
  if (!c) return;
  const d = id ? (c.depots || []).find(x => x.id === id) : null;
  prOpenForm((d ? "Modifier le dépôt" : "Nouveau dépôt") + " — " + c.label, `
    <div class="fg-row">
      ${prFg("Date", "date", "date", d ? d.date : prToday(), "required")}
      ${prFg("Montant (€)", "montant", "number", d ? d.montant : "", 'step="0.01" min="0" required')}
    </div>
    ${prFg("Note", "note", "text", d ? d.note : "", 'placeholder="Optionnel"')}`,
    data => {
      const m = prN(data.montant);
      if (!data.date || !m) { showToastModern("Indique la date et un montant supérieur à 0.", "err"); return false; }
      if (d) Object.assign(d, { date: data.date, montant: m, note: data.note || "" });
      else c.depots = (c.depots || []).concat([{ id: prNewId(), date: data.date, montant: m, note: data.note || "" }]);
      prSave(d ? "Dépôt modifié" : "Dépôt ajouté");
    }, "Enregistrer");
}

async function prDeleteAvDepot(cid, id) {
  const c = prAvContrat(cid);
  if (!c || !(await confirmer("Supprimer ce dépôt ?", { ok: "Supprimer" }))) return;
  prPushUndo();
  c.depots = (c.depots || []).filter(x => String(x.id) !== String(id));
  await prSave("Dépôt supprimé");
}

function prLivTauxModal(id) {
  const h = id ? (PR.liv.taux_history || []).find(x => x.id === id) : null;
  prOpenForm(h ? "Modifier le taux" : "Nouveau taux", `
    <div class="fg-row">
      ${prFg("À partir du", "date", "date", h ? h.date : prToday(), "required")}
      ${prFg("Taux (%)", "taux", "number", h ? h.taux : "", 'step="0.01" required')}
    </div>`,
    data => {
      if (!data.date) { showToastModern("Indique la date.", "err"); return false; }
      if (h) Object.assign(h, { date: data.date, taux: prN(data.taux) });
      else PR.liv.taux_history.push({ id: prNewId(), date: data.date, taux: prN(data.taux) });
      prSave("Taux enregistré");
    }, "Enregistrer");
}

function prLivMovModal(id, forcedType) {
  const m = id ? (PR.liv.mouvements || []).find(x => x.id === id) : null;
  const type = m ? m.type : (forcedType || "depot");
  prOpenForm(m ? "Modifier le mouvement" : (type === "retrait" ? "Nouveau retrait" : "Nouveau dépôt"), `
    <div class="fg"><label>Type</label>
      <select name="type">
        <option value="depot"${type === "depot" ? " selected" : ""}>Dépôt</option>
        <option value="retrait"${type === "retrait" ? " selected" : ""}>Retrait</option>
      </select></div>
    <div class="fg-row">
      ${prFg("Date", "date", "date", m ? m.date : prToday(), "required")}
      ${prFg("Montant (€)", "montant", "number", m ? m.montant : "", 'step="0.01" min="0" required')}
    </div>
    ${prFg("Note", "note", "text", m ? m.note : "", 'placeholder="Optionnel"')}`,
    data => {
      const amt = prN(data.montant);
      if (!data.date || !amt) { showToastModern("Indique la date et un montant supérieur à 0.", "err"); return false; }
      const payload = { date: data.date, type: data.type || "depot", montant: amt, note: data.note || "" };
      if (m) Object.assign(m, payload);
      else PR.liv.mouvements.push(Object.assign({ id: prNewId() }, payload));
      prSave("Mouvement enregistré");
    }, "Enregistrer");
}

function prVersModal(id) {
  const v = id ? (PR.versements || []).find(x => x.id === id) : null;
  prOpenForm(v ? "Modifier le versement" : "Nouveau versement", `
    <div class="fg-row">
      ${prFg("Date", "date", "date", v ? v.date : prToday(), "required")}
      ${prFg("Montant (€)", "montant", "number", v ? v.montant : "", 'step="0.01" min="0" required')}
    </div>`,
    data => {
      const m = prN(data.montant);
      if (!data.date || !m) { showToastModern("Indique la date et un montant supérieur à 0.", "err"); return false; }
      if (v) Object.assign(v, { date: data.date, montant: m });
      else PR.versements.push({ id: prNewId(), date: data.date, montant: m });
      prSave("Versement enregistré");
    }, "Enregistrer");
}

function prRembModal(id) {
  const r = id ? (PR.remboursements || []).find(x => x.id === id) : null;
  prOpenForm(r ? "Modifier le remboursement" : "Nouveau remboursement", `
    <div class="fg-row">
      ${prFg("Date", "date", "date", r ? r.date : prToday(), "required")}
      ${prFg("Montant (€)", "montant", "number", r ? r.montant : (prN(PR.pret.mensualite) || ""), 'step="0.01" min="0" required')}
    </div>
    <div class="fg-row">
      ${prFg("Dont capital (€, facultatif)", "capital", "number", r && r.capital != null ? r.capital : "", 'step="0.01" min="0"')}
    </div>
    <p style="font-size:12px;color:var(--txt2);margin:0">Pour un prêt avec intérêts : la part de capital lue sur l'échéancier de la banque. Vide : toute la mensualité rembourse le capital (prêt à 0 %).</p>`,
    data => {
      const m = prN(data.montant);
      const cap = String(data.capital || "").trim() === "" ? null : prN(data.capital);
      if (!data.date || !m) { showToastModern("Indique la date et le montant du remboursement.", "err"); return false; }
      if (cap != null && (cap < 0 || cap > m)) { showToastModern("La part de capital doit être comprise entre 0 et le montant.", "err"); return false; }
      if (r) { Object.assign(r, { date: data.date, montant: m }); if (cap == null) delete r.capital; else r.capital = cap; }
      else PR.remboursements.push(Object.assign({ id: prNewId(), date: data.date, montant: m }, cap == null ? {} : { capital: cap }));
      prSave("Remboursement enregistré");
    }, "Enregistrer");
}

function prFraisModal(id) {
  const f = id ? (PR.frais || []).find(x => x.id === id) : null;
  prOpenForm(f ? "Modifier le frais" : "Nouveau frais bancaire", `
    <div class="fg-row">
      ${prFg("Date", "date", "date", f ? f.date : prToday(), "required")}
      ${prFg("Montant (€)", "montant", "number", f ? f.montant : "", 'step="0.01" min="0" required')}
    </div>
    ${prFg("Libellé", "label", "text", f ? f.label : "", 'placeholder="Ex. frais de tenue de compte"')}`,
    data => {
      const m = prN(data.montant);
      if (!data.date || !m) { showToastModern("Indique la date et un montant supérieur à 0.", "err"); return false; }
      if (f) Object.assign(f, { date: data.date, montant: m, label: data.label || "" });
      else PR.frais.push({ id: prNewId(), date: data.date, montant: m, label: data.label || "" });
      prSave("Frais enregistré");
    }, "Enregistrer");
}

function prRecModal(id) {
  const r = id ? (PR.frais_recurrents || []).find(x => x.id === id) : null;
  prOpenForm(r ? "Modifier le frais récurrent" : "Nouveau frais récurrent", `
    ${prFg("Libellé", "label", "text", r ? r.label : "", 'placeholder="Ex. cotisation carte"')}
    <div class="fg-row">
      ${prFg("Montant (€)", "montant", "number", r ? r.montant : "", 'step="0.01" min="0" required')}
      <div class="fg"><label>Fréquence</label>
        <select name="frequence">
          <option value="mensuelle"${!r || r.frequence !== "annuelle" ? " selected" : ""}>Mensuelle</option>
          <option value="annuelle"${r && r.frequence === "annuelle" ? " selected" : ""}>Annuelle</option>
        </select></div>
    </div>
    <div class="fg-row">
      ${prFg("1er prélèvement", "date_debut", "date", r ? r.date_debut : prToday(), "required")}
      ${prFg("Nombre de prélèvements (vide = sans fin)", "nb_occurrences", "number", r && prN(r.nb_occurrences) ? r.nb_occurrences : "", 'step="1" min="1"')}
    </div>
    <div class="m-note" style="margin-bottom:0">Le prélèvement tombe le <b>même jour de chaque mois</b> que le premier (ramené au dernier jour du mois quand il n'existe pas, ex. le 31 en février).
      Il ne compte qu'une fois passé. ${r ? "Le montant ci-dessus est celui de départ : pour un changement de tarif, utilise le bouton <i class=\"ph ph-currency-eur\"></i> de la ligne, les prélèvements passés gardent leur montant." : ""}</div>`,
    data => {
      const m = prN(data.montant), nb = parseInt(data.nb_occurrences, 10) || 0;
      if (!data.date_debut || !m || nb < 0) { showToastModern("Indique la date de début et un montant positif.", "err"); return false; }
      const payload = { date_debut: data.date_debut, montant: m, label: data.label || "",
                        frequence: data.frequence || "mensuelle", nb_occurrences: nb };
      if (r) Object.assign(r, payload);
      else PR.frais_recurrents.push(Object.assign({ id: prNewId() }, payload));
      prSave("Frais récurrent enregistré");
    }, "Enregistrer");
}

/* Changement de tarif d'un frais récurrent : nouveau montant à partir d'une
   date. Les prélèvements d'avant gardent leur montant (voir prTarif). */
function prPalierModal(recId) {
  const r = (PR.frais_recurrents || []).find(x => x.id === recId);
  if (!r) return;
  prOpenForm("Nouveau montant — " + (r.label || "frais récurrent").trim(), `
    <div class="fg-row">
      ${prFg("À partir du", "date", "date", prToday(), "required")}
      ${prFg("Nouveau montant (€)", "montant", "number", prTarif(r, prToday()), 'step="0.01" min="0" required')}
    </div>
    <div class="m-note" style="margin-bottom:0">Montant actuel : ${prEur(prTarif(r, prToday()))}. Les prélèvements datés d'avant gardent leur montant.</div>`,
    data => {
      if (!data.date || data.montant === "") { showToastModern("Indique la date et le montant.", "err"); return false; }
      r.paliers = (r.paliers || []).filter(p => p.date !== data.date)
        .concat([{ id: prNewId(), date: data.date, montant: prN(data.montant) }]);
      prSave("Nouveau montant enregistré");
    }, "Enregistrer");
}

async function prDelPalier(recId, palierId) {
  const r = (PR.frais_recurrents || []).find(x => x.id === recId);
  if (!r || !(await confirmer("Supprimer ce changement de montant ?", { ok: "Supprimer" }))) return;
  prPushUndo();
  r.paliers = (r.paliers || []).filter(p => p.id !== palierId);
  await prSave("Changement de montant supprimé");
}

/* Frais rendus par la banque. Depuis un frais récurrent (`recId`), la fenêtre
   arrive remplie avec son montant du jour et son libellé. */
function prFraisRembModal(id, recId) {
  const f = id ? (PR.frais_rembourses || []).find(x => x.id === id) : null;
  const rec = recId ? (PR.frais_recurrents || []).find(x => x.id === recId) : null;
  const montant = f ? f.montant : (rec ? prTarif(rec, prToday()) : "");
  const label = f ? f.label : (rec ? (rec.label || "").trim() + " remboursé" : "");
  prOpenForm(f ? "Modifier le remboursement de frais" : "Frais remboursés par la banque", `
    <div class="fg-row">
      ${prFg("Date", "date", "date", f ? f.date : prToday(), "required")}
      ${prFg("Montant rendu (€)", "montant", "number", montant, 'step="0.01" min="0" required')}
    </div>
    ${prFg("Libellé", "label", "text", label, 'placeholder="Ex. frais de carte de septembre remboursés"')}`,
    data => {
      const m = prN(data.montant);
      if (!data.date || !m) { showToastModern("Indique la date et un montant supérieur à 0.", "err"); return false; }
      const payload = { date: data.date, montant: m, label: data.label || "" };
      if (f) Object.assign(f, payload);
      else (PR.frais_rembourses = PR.frais_rembourses || []).push(Object.assign({ id: prNewId() }, payload));
      prSave("Remboursement de frais enregistré");
    }, "Enregistrer");
}

/* ── Suppression ─────────────────────────────────────────────────────────── */

async function prDelete(kind, id) {
  if (!(await confirmer("Supprimer cette ligne ?", { ok: "Supprimer" }))) return;
  prPushUndo();
  const rm = arr => (arr || []).filter(x => String(x.id) !== String(id));
  switch (kind) {
    case "achat":         PR.pea.achats       = rm(PR.pea.achats); break;
    case "vente":         PR.pea.ventes       = rm(PR.pea.ventes); break;
    case "liv_taux":      PR.liv.taux_history = rm(PR.liv.taux_history); break;
    case "liv_mov":       PR.liv.mouvements   = rm(PR.liv.mouvements); break;
    case "versement":     PR.versements       = rm(PR.versements); break;
    case "remboursement": PR.remboursements   = rm(PR.remboursements); break;
    case "frais":         PR.frais            = rm(PR.frais); break;
    case "recurrent":     PR.frais_recurrents = rm(PR.frais_recurrents); break;
    case "frais_remb":    PR.frais_rembourses = rm(PR.frais_rembourses); break;
    default: return;
  }
  await prSave("Ligne supprimée");
}

/* ── Bootstrap ───────────────────────────────────────────────────────────── */

async function prBootstrap() {
  if (_prBootstrapped) return;
  const ok = await prLoad();
  if (!ok || !PR) return;
  _prBootstrapped = true;
  prRenderAll();
  prRefreshQuotes(true);
}

/* Redessine l'onglet Prêt s'il est ouvert, et va chercher le cours d'un titre
   que le prêt vient d'acheter. Appelée par persist() à chaque changement du
   PEA : un ordre coché « prêt » change les chiffres de ce module. */
function prRefreshIfVisible() {
  if (!_prBootstrapped || !document.querySelector('[id^="pane-pr-"].active')) return;
  prRenderAll();
  if (prTickers().some(t => !prCours(t))) prRefreshQuotes(true);
}

(function patchGoTabPret() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  const PR_TABS = ["pr-overview", "pr-pea", "pr-av", "pr-liv", "pr-params"];
  window.goTab = function(n) {
    _prev.call(this, n);
    if (!PR_TABS.includes(n)) return;
    if (!_prBootstrapped) { prBootstrap(); return; }
    prRefreshIfVisible();
  };
})();

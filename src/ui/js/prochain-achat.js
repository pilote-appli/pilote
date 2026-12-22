/* Prochain achat, courtiers et leurs frais, testsProchainAchat(). */
"use strict";

/* ═══════════════════════════════════════════════════════════════════════
   PROCHAIN ACHAT (onglet Stratégie)
   Chaque mois, les ordres à passer pour atteindre puis garder l'allocation
   cible, sans jamais vendre, en payant le moins de courtage possible.
   pacCalcul ne lit ni l'écran ni S : testsProchainAchat() le vérifie sur
   six cas chiffrés (à lancer dans la console).
   Réglages dans S.uiPrefs.prochainAchat (comme les simulateurs). Le budget
   tapé à la main n'est pas enregistré : à la réouverture, ce sont les espèces.
═══════════════════════════════════════════════════════════════════════ */

/* Valeurs d'un nouvel utilisateur : aucune cible, pas d'ordre gratuit, le
   plafond légal de courtage. Jusqu'au 11/10/2026, c'étaient l'allocation et
   les frais de l'auteur, que voyait quiconque installait l'app. Ses propres
   réglages, enregistrés, ne dépendent pas de ces valeurs. */
const PAC_DEFAUT = {
  cibles: [],
  seuilGratuit: 0,     // € : le 1er ordre du mois jusqu'à ce montant est gratuit (0 = jamais)
  taux: 0.5,           // % de courtage, sans minimum (= PAC_TAUX_MAX)
  gratuitForce: null,  // {mois: "AAAA-MM", utilise, vu} : la case touchée à la main
};
const PAC_TAUX_MAX = 0.5;   // % : plafond légal du courtage d'un PEA pour un ordre en ligne
const PAC_EPS = 1e-9;

let _pacBudget  = null;   // null = les espèces du PEA
let _pacDernier = null;   // dernier plan affiché (pour « Saisir » et « Copier »)

/* Arrondi au centime, demi vers le haut : 13 × 7,675 = 99,775 doit donner
   99,78 €. toFixed et toLocaleString partent de la valeur binaire exacte
   (99,77499…) et donneraient 99,77. */
function pacR2(x) { return Math.round(Number((x * 100).toPrecision(12))) / 100; }
function pacR3(x) { return Math.round(Number((x * 1000).toPrecision(12))) / 1000; }
function pacEur(x) { return eur(pacR2(x)); }
function pacPrix(x) {
  return pacR3(x).toLocaleString("fr-FR", {minimumFractionDigits: 3, maximumFractionDigits: 3}) + " €";
}
function pacPct(x, sign) {
  if (x == null) return "—";
  const s = Math.abs(x).toLocaleString("fr-FR", {minimumFractionDigits: 1, maximumFractionDigits: 1});
  return (sign ? (x >= 0.05 ? "+" : x <= -0.05 ? "−" : "") : "") + s;
}

/* ── Courtiers (4.4.0) ──
   Choisir son courtier règle les frais d'un ordre (Prochain achat, simulateur
   d'ordres) et ce que propose la Stratégie : un courtier à plans
   d'investissement gratuits avec parts fractionnées (Trade Republic) reçoit le
   réglage des plans, les autres les ordres du mois. Une grille par courtier,
   pour un ordre sur Euronext ou Xetra :
     paliers : [{max (€, null = au-delà), fixe (€), pct (%)}], le premier dont
               le montant tient sous max s'applique ;
     min, max : bornes des frais d'un ordre (€) ; gratuit : le 1er ordre du mois
               jusqu'à ce montant est gratuit (0 = jamais) ; plan : frais d'une
               exécution de plan programmé (null = pas de plans).
   Sur un PEA, le plafond légal de 0,5 % s'applique toujours (PAC_TAUX_MAX).
   Les tarifs changent : chaque grille est datée, modifiable (« Personnalisé »),
   à revérifier à chaque version, et txFraisBadge signale dans Transactions un
   ordre dont les frais réels ne collent pas. Relevés le 11/10/2026 sur les pages
   des courtiers (Saxo : MoneyVox, sa page n'affichait pas ses chiffres).
   Rangés par ordre alphabétique : Trade Republic et Fortuneo, les courtiers
   d'Arthur, venaient en tête jusqu'à la 4.4.15. */
const COURTIERS = [
  { id: "bourse-direct", nom: "Bourse Direct", comptes: ["cto", "pea"],
    resume: "0,99 € jusqu'à 500 €, 1,90 € jusqu'à 1 000 €, 2,90 € jusqu'à 2 000 €, 3,80 € jusqu'à 4 400 €, puis 0,09 %",
    source: "boursedirect.fr, conditions tarifaires du 06/01/2026", verifie: "2026-10-11",
    tarif: { paliers: [{ max: 500, fixe: 0.99, pct: 0 }, { max: 1000, fixe: 1.9, pct: 0 }, { max: 2000, fixe: 2.9, pct: 0 },
                       { max: 4400, fixe: 3.8, pct: 0 }, { max: null, fixe: 0, pct: 0.09 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "boursobank-decouverte", nom: "BoursoBank · Découverte", comptes: ["cto"],
    resume: "1,99 € jusqu'à 500 €, puis 0,60 %",
    source: "tradingboard.boursobank.com", verifie: "2026-10-11",
    tarif: { paliers: [{ max: 500, fixe: 1.99, pct: 0 }, { max: null, fixe: 0, pct: 0.6 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "degiro", nom: "DEGIRO", comptes: ["cto"],
    resume: "2 € par ordre sur Euronext Paris (1 € de courtage + 1 € de traitement)",
    source: "degiro.fr/tarifs", verifie: "2026-10-11",
    tarif: { paliers: [{ max: null, fixe: 2, pct: 0 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "fortuneo-starter", nom: "Fortuneo · Starter", comptes: ["cto", "pea"],
    resume: "1er ordre du mois jusqu'à 500 € gratuit, puis 0,35 %",
    source: "fortuneo.fr/bourse/tarifs", verifie: "2026-10-11",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.35 }], min: 0, max: 0, gratuit: 500, plan: null } },
  { id: "fortuneo-progress", nom: "Fortuneo · Progress", comptes: ["cto", "pea"],
    resume: "4,90 € jusqu'à 3 000 €, puis 0,15 %",
    source: "fortuneo.fr/bourse/tarifs", verifie: "2026-10-11",
    tarif: { paliers: [{ max: 3000, fixe: 4.9, pct: 0 }, { max: null, fixe: 0, pct: 0.15 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "fortuneo-trader", nom: "Fortuneo · Trader Pro", comptes: ["cto", "pea"],
    resume: "9,50 € jusqu'à 10 000 €, puis 0,10 %",
    source: "fortuneo.fr/bourse/tarifs", verifie: "2026-10-11",
    tarif: { paliers: [{ max: 10000, fixe: 9.5, pct: 0 }, { max: null, fixe: 0, pct: 0.1 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "ibkr", nom: "Interactive Brokers · Tiered", comptes: ["cto"],
    resume: "0,05 %, au moins 1,25 € et au plus 29 € (frais de bourse en plus)",
    source: "interactivebrokers.ie", verifie: "2026-10-11",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.05 }], min: 1.25, max: 29, gratuit: 0, plan: null } },
  { id: "saxo", nom: "Saxo · Classic", comptes: ["cto", "pea"],
    resume: "0,08 %, au moins 2 €",
    source: "moneyvox.fr", verifie: "2026-10-11",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.08 }], min: 2, max: 0, gratuit: 0, plan: null } },
  { id: "trade-republic", nom: "Trade Republic", comptes: ["cto", "pea", "crypto"], fractions: true,
    resume: "1 € par ordre ponctuel, plans d'investissement sans frais",
    source: "support.traderepublic.com", verifie: "2026-10-11",
    tarif: { paliers: [{ max: null, fixe: 1, pct: 0 }], min: 0, max: 0, gratuit: 0, plan: 0 } },
  /* Plateformes crypto (portefeuille crypto seulement, 31/10/2026). Le vrai
     coût est souvent un écart de cours caché dans le prix, que les exports ne
     montrent pas : pas d'alerte « frais ≠ grille » sur la crypto
     (txFraisAttendus). Chiffres concordants de plusieurs comparatifs, relus
     le 31/10/2026 ; la grille sert d'indication. */
  { id: "binance", nom: "Binance", comptes: ["crypto"],
    resume: "0,1 % par ordre au comptant (0,075 % payé en BNB) ; services arrêtés en France depuis juillet 2026 selon plusieurs sources : son historique reste importable",
    source: "cryptoticker.io, cryptoast.fr", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.1 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "bitpanda", nom: "Bitpanda", comptes: ["crypto"],
    resume: "environ 1,49 % compris dans le prix affiché, sans frais à part",
    source: "cryptoast.fr, meilleurtaux.com", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "bitstack", nom: "Bitstack", comptes: ["crypto"],
    resume: "1,49 % par virement, 2,19 % par carte, moins au-delà de 250 € par mois ; vente sans frais",
    source: "coinacademy.fr, cryptoactu.com", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 1.49 }], min: 0, max: 0, gratuit: 0, plan: 1.49 } },
  { id: "bitvavo", nom: "Bitvavo", comptes: ["crypto"],
    resume: "0,25 % (ordre au marché), 0,15 % (ordre à cours limité) jusqu'à 100 000 € par mois",
    source: "cryptoactu.com, capitalo.de", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.25 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "coinbase", nom: "Coinbase", comptes: ["crypto"],
    resume: "achat simple : environ 1,5 à 2 % plus l'écart de cours ; Advanced : 0,40 % à 0,60 %",
    source: "cryptoticker.io, sinvestir.fr", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 1.49 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "coinhouse", nom: "Coinhouse", comptes: ["crypto"],
    resume: "0,69 à 0,99 % par virement, 1,49 à 1,99 % par carte, 1,09 à 1,29 % à la vente",
    source: "connectbanque.com, broker-forex.fr", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.99 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "cryptocom", nom: "Crypto.com", comptes: ["crypto"],
    resume: "environ 0,80 % par achat dans l'application, écart de cours compris dans le prix",
    source: "cryptoticker.io", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0.8 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "delta", nom: "Delta (appli de suivi)", comptes: ["crypto"],
    resume: "appli de suivi, sans frais propres : les frais de tes plateformes sont dans son export CSV",
    source: "support.delta.app", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 0 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "etoro", nom: "eToro", comptes: ["crypto"],
    resume: "1 % à l'achat et 1 % à la vente, plus l'écart de cours",
    source: "cryptoast.fr, ideal-investisseur.fr", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 1 }], min: 0, max: 0, gratuit: 0, plan: null } },
  { id: "kraken", nom: "Kraken", comptes: ["crypto"],
    resume: "application : 1 % (achat immédiat ou programmé) plus l'écart de cours ; Kraken Pro : 0,40 % à 0,80 % depuis juillet 2026",
    source: "kraken.com/features/fee-schedule", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 1 }], min: 0, max: 0, gratuit: 0, plan: 1 } },
  { id: "revolut", nom: "Revolut", comptes: ["crypto"],
    resume: "forfait Standard : 1,49 % jusqu'à 10 000 €, plus l'écart de cours ; moins avec les forfaits payants",
    source: "revolut.com, frais d'échange de cryptos", verifie: "2026-10-31",
    tarif: { paliers: [{ max: null, fixe: 0, pct: 1.49 }], min: 0, max: 0, gratuit: 0, plan: null } },
];
const COURTIER_PERSO = "perso";   // grille saisie à la main

function courtierDe(id) { return COURTIERS.find(c => c.id === id) || null; }
function tarifCopie(t) { return JSON.parse(JSON.stringify(t)); }

/* Frais d'un ordre de montant m (€), au centime, selon une grille. pea :
   plafond légal de 0,5 %. L'ordre gratuit du mois se décide ailleurs
   (pacFrais, soCalcul), ordre par ordre. */
function courtageOrdre(m, tarif, pea) {
  if (!(m > 0) || !tarif) return 0;
  const P = tarif.paliers || [];
  const p = P.find(x => x.max == null || m <= x.max + PAC_EPS) || P[P.length - 1] || {};
  let f = (Number(p.fixe) || 0) + m * (Number(p.pct) || 0) / 100;
  if (tarif.min > 0) f = Math.max(f, tarif.min);
  if (tarif.max > 0) f = Math.min(f, tarif.max);
  if (pea) f = Math.min(f, m * PAC_TAUX_MAX / 100);
  return pacR2(f);
}
/* Frais d'un ordre pour pacFrais et soCalcul : la grille du courtier si le
   compte en a une, sinon l'ancien réglage (taux seul, sans minimum). */
function pacFraisOrdre(m, o) {
  return o.tarif ? courtageOrdre(m, o.tarif, o.pea) : pacR2(m * o.taux);
}

/* Origine d'un ordre importé (plan, Saveback, arrondi, action offerte,
   division du titre) */
const TX_ORIGINES = { plan: "Plan", saveback: "Saveback", arrondi: "Arrondi", offert: "Offert", division: "Division", recu: "Reçu" };
function txOrigineBadge(t) {
  const l = TX_ORIGINES[t.origine];
  const titre = l === "Plan" ? "Ordre d'un plan d'investissement programmé"
    : l === "Division" ? "Division du titre : ni achat ni vente réels, les nouvelles parts reprennent le coût des anciennes"
    : l === "Reçu" ? "Crypto reçue d'un autre portefeuille, comptée au cours du jour de la réception"
    : "Ordre automatique (" + l + ")";
  return l ? `<span class="badge" style="background:var(--bg3);color:var(--txt2)" title="${titre}">${l}</span>` : "";
}
/* Courtage d'un ordre : ses frais sans la taxe sur les transactions
   financières (importée avec les frais, `taxe` à part), seuls comparables à
   la grille du courtier */
function txCourtage(t) {
  return Math.round(((t.frais || 0) - (t.taxe || 0)) * 100) / 100;
}
/* Frais réels qui ne collent pas à la grille du courtier : la grille a peut-être
   changé (les tarifs ne sont pas relus en ligne). Rien sans grille, ni sur un
   ordre à venir, ni sur une division (pas un vrai ordre). Une action offerte
   est un ordre ordinaire (1 € chez Trade Republic, relevé du 11/10/2026). */
function txFraisAttendus(t) {
  const cfg = typeof pacCfg === "function" ? pacCfg() : null;
  const tarif = cfg && cfg.tarif;
  if (!tarif || (t.type !== "Achat" && t.type !== "Vente") || normDate(t.date) > todayISO()) return null;
  // Crypto : l'écart de cours, vrai coût, n'est pas dans les exports
  if (typeof _estCrypto === "function" && _estCrypto()) return null;
  if (t.origine === "division") return null;
  if (t.origine && t.origine !== "offert" && TX_ORIGINES[t.origine]) return tarif.plan == null ? null : tarif.plan;
  const m = brutOrdre(t);
  // L'ordre gratuit du mois : un ordre à 0 € sous le seuil est normal
  if (!(txCourtage(t) > 0) && tarif.gratuit > 0 && m <= tarif.gratuit + PAC_EPS) return 0;
  return courtageOrdre(m, tarif, !_estCto());
}
/* Les frais que donnerait la grille quand ils diffèrent de ceux payés, sinon
   null. Un écart marqué « pas une erreur » (4.4.38) ne compte plus : t.fraisOk
   garde le courtage accepté, l'alerte revient si les frais de l'ordre changent. */
function txFraisEcart(t) {
  const att = txFraisAttendus(t);
  if (att == null || Math.abs(txCourtage(t) - att) < 0.011) return null;
  return t.fraisOk != null && Math.abs(t.fraisOk - txCourtage(t)) < 0.005 ? null : att;
}
function txFraisBadge(t) {
  const att = txFraisEcart(t);
  if (att == null) return "";
  return `<button type="button" class="badge tx-frais-badge" onclick="ouvrirEcartsFrais()" title="La grille du courtier donne ${eur(att)} pour cet ordre : clique pour voir le détail, ou le marquer comme normal"><i class="ph ph-warning"></i> frais ≠ grille</button>`;
}

/* Fenêtre des ordres aux frais différents de la grille (4.4.38, demande
   d'Arthur : l'alerte se clique, montre le détail, et se retire si ce n'est
   pas une erreur). Compte affiché (PEA ou CTO, dans S). */
function ouvrirEcartsFrais() {
  const lignes = (S.transactions || []).map(t => ({ t, att: txFraisEcart(t) })).filter(x => x.att != null)
    .sort((a, b) => normDate(b.t.date).localeCompare(normDate(a.t.date)));
  const nomDe = tk => ((S.positions || []).find(p => p.ticker === tk) || (S.closedPositions || []).find(c => c.ticker === tk) || {}).name || tk;
  document.getElementById("fe-intro").textContent = lignes.length
    ? `Pour ${lignes.length > 1 ? "ces ordres" : "cet ordre"}, les frais payés ne sont pas ceux que donne la grille de ton courtier. `
      + "Causes fréquentes : tarifs changés, ordre à cours limité ou sur une autre place, frais de change, ou faute de frappe. "
      + "Si les frais payés sont les bons, marque l'ordre comme normal : l'alerte disparaît."
    : "Plus aucun ordre à vérifier.";
  document.getElementById("fe-ops").innerHTML = lignes.map(({ t, att }) => {
    const ecart = txCourtage(t) - att;
    return `<tr>
      <td style="text-align:left;white-space:nowrap">${dateCourte(t.date)}</td>
      <td style="text-align:left">${escHtml(t.type)} · ${escHtml(nomDe(t.asset))}</td>
      <td>${eur(brutOrdre(t))}</td>
      <td>${eur(txCourtage(t))}</td>
      <td>${eur(att)}</td>
      <td class="${ecart > 0 ? "neg" : "pos"}">${eur(ecart, true)}</td>
      <td><span class="fe-acts">
        <button class="btn btn-sm btn-ghost" data-id="${t.id}" onclick="closeOv('ov-frais-ecarts');editTx(+this.dataset.id)" title="Corriger les frais de cet ordre" aria-label="Corriger les frais de cet ordre"><i class="ph ph-pencil-simple"></i></button>
        <button class="btn btn-sm btn-ghost" data-id="${t.id}" onclick="fraisEcartOk([+this.dataset.id])"><i class="ph ph-check"></i> Pas une erreur</button>
      </span></td></tr>`;
  }).join("");
  document.getElementById("fe-tout").style.display = lignes.length > 1 ? "" : "none";
  document.getElementById("fe-tout").onclick = () => fraisEcartOk(lignes.map(x => x.t.id));
  openOvTop("ov-frais-ecarts");
}
function fraisEcartOk(ids) {
  pushUndo();
  (S.transactions || []).filter(t => ids.includes(t.id)).forEach(t => { t.fraisOk = txCourtage(t); });
  persist();
  if (typeof renderTx === "function") renderTx();
  if (typeof ctoRenderBarre === "function") ctoRenderBarre();
  ouvrirEcartsFrais();
  if (!(S.transactions || []).some(t => txFraisEcart(t) != null)) closeOv("ov-frais-ecarts");
  showToastModern(ids.length > 1 ? ids.length + " ordres marqués comme normaux" : "Ordre marqué comme normal", "ok");
}

/* Frais d'un jeu de parts (étape 5) : la moins chère de deux variantes.
   a. sans scission : l'ordre gratuit est le plus gros ordre sous le seuil ;
   b. le plus gros ordre, s'il dépasse le seuil, est coupé en une partie
      gratuite (le plus de parts possible sous le seuil) et un reste payant.
   Ordre gratuit déjà utilisé : tout paie, pas de scission.
   Les frais s'arrondissent ordre par ordre, comme sur l'avis d'opéré. */
function pacFrais(lignes, parts, o) {
  const ordres = lignes.filter(l => parts[l.key] > 0).map(l => ({
    key: l.key, label: l.label, n: parts[l.key], pl: l.pl,
    montant: parts[l.key] * l.pl, frais: 0, gratuit: false, scinde: false,
  }));
  const payant = od => { od.frais = pacFraisOrdre(od.montant, o); return od; };
  const somme  = l => l.reduce((s, od) => s + od.frais, 0);
  if (!ordres.length) return { frais: 0, ordres };
  if (o.gratuitUtilise) {
    ordres.forEach(payant);
    return { frais: somme(ordres), ordres };
  }
  // a. sans scission
  const va = ordres.map(od => ({...od}));
  const elig = va.filter(od => od.montant <= o.seuil + PAC_EPS);
  const gratuit = elig.length ? elig.reduce((m, od) => od.montant > m.montant ? od : m) : null;
  va.forEach(od => { if (od === gratuit) od.gratuit = true; else payant(od); });
  let best = { frais: somme(va), ordres: va };
  // b. avec scission du plus gros ordre
  const gros = ordres.reduce((m, od) => od.montant > m.montant ? od : m);
  if (gros.montant > o.seuil + PAC_EPS) {
    const nf = Math.floor(o.seuil / gros.pl + PAC_EPS);
    if (nf > 0 && nf < gros.n) {
      const vb = [];
      ordres.forEach(od => {
        if (od !== gros) { vb.push(payant({...od})); return; }
        vb.push({...od, n: nf, montant: nf * od.pl, gratuit: true, scinde: true});
        vb.push(payant({...od, n: od.n - nf, montant: (od.n - nf) * od.pl, scinde: true}));
      });
      if (somme(vb) < best.frais - PAC_EPS) best = { frais: somme(vb), ordres: vb };
    }
  }
  return best;
}

/* Le plan d'achat : étapes 1 à 8 du cahier des charges, à la lettre.
   lignes : [{key, label, q (parts détenues), p (dernier cours), t (cible, fraction)}]
   o      : {budget (€), taux (fractions), seuil (€), gratuitUtilise}
   Prix de chaque ordre : le dernier cours, sans marge (demande d'Arthur, 07/12/2026). */
function pacCalcul(lignes, o) {
  const B = Math.max(0, o.budget || 0);
  const L = lignes.map(l => ({...l, v: l.q * l.p, pl: pacR3(l.p)}));
  const V = L.reduce((s, l) => s + l.v, 0);
  // 2. Montant visé
  L.forEach(l => { l.a = l.t * (V + B) - l.v; });
  // 3. Ligne en surpoids : rien pour elle, le budget va aux autres au prorata de leur écart
  const surpoids = L.filter(l => l.a < -PAC_EPS).map(l => l.key);
  if (surpoids.length) {
    const ecarts = L.reduce((s, l) => s + (l.a > 0 ? l.a : 0), 0);
    L.forEach(l => { l.a = (l.a > 0 && ecarts > 0) ? B * l.a / ecarts : 0; });
  }
  // 4. Parts entières au prix (dernier cours)
  const parts = {};
  L.forEach(l => { parts[l.key] = l.a > 0 ? Math.floor(l.a / l.pl + PAC_EPS) : 0; });
  const reste = l => l.a - parts[l.key] * l.pl;
  const cout = () => {
    const f = pacFrais(L, parts, o);
    return {...f, total: L.reduce((s, l) => s + parts[l.key] * l.pl, 0) + f.frais};
  };
  // 6. Tenir dans le budget : une part de moins là où on dépasse le plus le montant visé
  while (cout().total > B + PAC_EPS) {
    const c = L.filter(l => parts[l.key] > 0);
    if (!c.length) break;
    parts[c.reduce((m, l) => reste(l) < reste(m) ? l : m).key]--;
  }
  // 7. Compléter : une part de plus au plus grand reste, puis au suivant, tant que ça tient
  for (;;) {
    const c = L.filter(l => !surpoids.includes(l.key) && reste(l) > PAC_EPS)
               .sort((x, y) => reste(y) - reste(x));
    let ajoute = false;
    for (const l of c) {
      parts[l.key]++;
      if (cout().total <= B + PAC_EPS) { ajoute = true; break; }
      parts[l.key]--;
    }
    if (!ajoute) break;
  }
  const res = cout();
  // 8. L'ordre gratuit d'abord, puis les montants décroissants
  res.ordres.sort((x, y) => (y.gratuit - x.gratuit) || (y.montant - x.montant));
  const apres = L.reduce((s, l) => s + (l.q + parts[l.key]) * l.p, 0);
  const lignesRes = L.map(l => {
    const ap = apres > 0 ? (l.q + parts[l.key]) * l.p / apres * 100 : null;
    return {
      key: l.key, label: l.label, cible: l.t * 100, parts: parts[l.key], p: l.p, pl: l.pl,
      avant: V > 0 ? l.v / V * 100 : null, apres: ap, ecart: ap == null ? null : ap - l.t * 100,
      surpoids: surpoids.includes(l.key),
    };
  });
  // Affichage : le reliquat s'arrondit au centime et le total se déduit du
  // budget, pour que les deux fassent toujours le budget à l'écran. C'est la
  // règle des six cas du cahier des charges (T3 : 499,615 € → 499,61 + 0,39).
  const reliquat = pacR2(B - res.total);
  return {
    ordres: res.ordres, lignes: lignesRes, budget: B, frais: res.frais,
    investi: res.ordres.reduce((s, od) => s + od.montant, 0),
    reliquat, total: pacR2(B - reliquat),
  };
}

/* Les six cas du cahier des charges : montants et frais au centime, poids à
   0,1 point. À lancer dans la console : testsProchainAchat() */
function testsProchainAchat() {
  const P = { WPEA: 7.068, PEMS: 7.675, PNAS: 7.053 };
  const T = { WPEA: 0.7, PEMS: 0.2, PNAS: 0.1 };
  // ordres attendus : [ETF, parts, montant, frais (null = gratuit), scindé]
  const CAS = [
    { nom: "T1 Rattrapage", q: [127, 0, 0], B: 500, ordres: [["PEMS", 36, 276.30, null], ["PNAS", 20, 141.06, 0.49], ["WPEA", 11, 77.75, 0.27]],
      total: 495.87, reliquat: 4.13, apres: [70.0, 19.8, 10.1] },
    { nom: "T2 Croisière", q: [138, 36, 20], B: 500, ordres: [["WPEA", 49, 346.33, null], ["PEMS", 13, 99.78, 0.35], ["PNAS", 7, 49.37, 0.17]],
      total: 496.00, reliquat: 4.00, apres: [70.0, 19.9, 10.1] },
    { nom: "T3 Émergents en retard", q: [683, 144, 98], B: 500, ordres: [["PEMS", 42, 322.35, null], ["WPEA", 22, 155.50, 0.54], ["PNAS", 3, 21.16, 0.07]],
      total: 499.61, reliquat: 0.39, apres: [70.0, 20.0, 10.0] },
    { nom: "T4 Nasdaq en surpoids", q: [683, 144, 200], B: 500, ordres: [["WPEA", 41, 289.79, null], ["PEMS", 27, 207.23, 0.73]],
      total: 497.74, reliquat: 2.26, apres: [65.3, 16.7, 18.0], surpoids: "PNAS" },
    { nom: "T5 Ordre gratuit déjà utilisé", q: [138, 36, 20], B: 500, gratuitUtilise: true, ordres: [["WPEA", 49, 346.33, 1.21], ["PEMS", 13, 99.78, 0.35], ["PNAS", 7, 49.37, 0.17]],
      total: 497.21, reliquat: 2.79, apres: [70.0, 19.9, 10.1] },
    { nom: "T6 Budget 1 000 €", q: [138, 36, 20], B: 1000, ordres: [["WPEA", 70, 494.76, null, true], ["WPEA", 29, 204.97, 0.72, true], ["PEMS", 26, 199.55, 0.70], ["PNAS", 14, 98.74, 0.35]],
      total: 999.79, reliquat: 0.21, apres: [70.1, 19.9, 10.0] },
  ];
  const noms = ["WPEA", "PEMS", "PNAS"];
  const bilan = CAS.map(c => {
    const r = pacCalcul(noms.map((k, i) => ({ key: k, label: k, q: c.q[i], p: P[k], t: T[k] })),
      { budget: c.B, seuil: 500, taux: 0.0035, gratuitUtilise: !!c.gratuitUtilise });
    const ecarts = [];
    const obtenu = r.ordres.map(od => [od.label, od.n, pacR2(od.montant), od.gratuit ? null : pacR2(od.frais), od.scinde]);
    if (obtenu.length !== c.ordres.length) ecarts.push(c.ordres.length + " ordres attendus, " + obtenu.length + " obtenus");
    c.ordres.forEach((e, i) => {
      const o = obtenu[i];
      if (!o || o[0] !== e[0] || o[1] !== e[1] || o[2] !== e[2] || o[3] !== e[3] || !!o[4] !== !!e[4])
        ecarts.push("ordre " + (i + 1) + " : attendu " + JSON.stringify(e) + ", obtenu " + JSON.stringify(o));
    });
    if (r.total !== c.total) ecarts.push("total attendu " + c.total + ", obtenu " + r.total);
    if (r.reliquat !== c.reliquat) ecarts.push("reliquat attendu " + c.reliquat + ", obtenu " + r.reliquat);
    r.lignes.forEach((l, i) => {
      if (Math.round(l.apres * 10) / 10 !== c.apres[i]) ecarts.push("poids après " + l.key + " attendu " + c.apres[i] + ", obtenu " + l.apres.toFixed(2));
    });
    const sp = r.lignes.filter(l => l.surpoids).map(l => l.key).join(",");
    if (sp !== (c.surpoids || "")) ecarts.push("surpoids attendu « " + (c.surpoids || "") + " », obtenu « " + sp + " »");
    console.log((ecarts.length ? "✗ " : "✓ ") + c.nom + (ecarts.length ? "\n  " + ecarts.join("\n  ") : ""));
    return { cas: c.nom, ok: !ecarts.length, ecarts };
  });
  const ok = bilan.every(b => b.ok);
  console.log(ok ? "Prochain achat : 6 cas sur 6 conformes" : "Prochain achat : " + bilan.filter(b => !b.ok).length + " cas en échec");
  return { ok, bilan };
}

/* ── Réglages ── */
function pacCfg() {
  const c = (typeof S !== "undefined" && S && S.uiPrefs && _cptPrefs().prochainAchat) || {};
  const num = (v, d) => (typeof v === "number" && isFinite(v)) ? v : d;
  // Grille de frais : celle du CTO affiché (choisie à sa création), ou celle du
  // courtier choisi pour le PEA. null : l'ancien réglage, seuil + taux (un PEA
  // dont le courtier n'a jamais été choisi garde exactement ses frais d'avant).
  const cpt = (_estCto() && typeof ctoCompte === "function") ? ctoCompte(_compteActif) : null;
  const tarif = cpt ? (cpt.tarif || null) : ((c.courtier && c.tarif) ? c.tarif : null);
  return {
    cibles: Array.isArray(c.cibles) ? c.cibles : PAC_DEFAUT.cibles.map(x => ({...x})),
    seuilGratuit: tarif ? (Number(tarif.gratuit) || 0) : num(c.seuilGratuit, PAC_DEFAUT.seuilGratuit),
    taux:         num(c.taux,         PAC_DEFAUT.taux),
    gratuitForce: c.gratuitForce || null,
    budgetMode:   c.budgetMode === "reel" ? "reel" : "prev",
    courtier:     cpt ? (cpt.courtier || COURTIER_PERSO) : (c.courtier || ""),
    tarif,
    // CTO : ses espèces ne sont pas suivies, le budget du mois est saisi et retenu
    budget:       num(c.budget, 0),
  };
}

/* Budget sans saisie à la main : les espèces (Réel), ou les espèces plus les
   versements prévus de l'onglet Dépôts (Prévisionnel, le défaut : sans
   versement prévu, les deux sont égaux). */
function pacPrevusSomme() { return (S.depotsPrevus || []).reduce((s, d) => s + (d.amount || 0), 0); }
function pacBudgetAuto(cfg) {
  if (_estCto()) return pacR2((cfg || pacCfg()).budget || 0);   // pas d'espèces suivies
  const cash = pacR2(computeCash());
  return (cfg || pacCfg()).budgetMode === "reel" ? cash : pacR2(cash + pacPrevusSomme());
}
/* Mois où les ordres partiront : celui du dernier versement prévu en
   Prévisionnel (au plus le mois prochain), sinon le mois en cours. Un autre
   mois a son propre ordre gratuit, encore disponible. */
function pacMoisAchat(cfg) {
  const m = todayISO().slice(0, 7);
  if ((cfg || pacCfg()).budgetMode === "reel") return m;
  return (S.depotsPrevus || []).reduce((x, d) => (d.date || "").slice(0, 7) > x ? d.date.slice(0, 7) : x, m);
}
function pacGratuitEtat(cfg) {
  const mois = pacMoisAchat(cfg);
  if (mois !== todayISO().slice(0, 7)) return { utilise: false, force: false, tx: null, mois, autreMois: true };
  return { ...pacGratuit(cfg), mois };
}
function pacSetMode(m) {
  const cfg = pacCfg();
  cfg.budgetMode = m === "reel" ? "reel" : "prev";
  pacSaveCfg(cfg);
  _pacBudget = null;
  pacRender();
}
function pacSaveCfg(cfg) {
  const x = {...cfg};
  // Le courtier d'un CTO vit sur le compte lui-même (ctoCompte), pas ici
  if (_estCto()) { delete x.courtier; delete x.tarif; }
  _cptPrefs().prochainAchat = x;   // les réglages du compte affiché (PEA ou CTO)
  persist(false);
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs)
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(() => {});
}
function pacLabel(c) { return c.label || c.ticker.replace(/^[A-Z]+:/, ""); }
function pacNum(v) { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; }

/* L'ordre gratuit du mois est-il déjà pris ? Un achat ou une vente du mois,
   sous le seuil et sans frais, l'a consommé. Constaté sur les données
   d'Arthur : ses ordres sans frais font tous moins de 500 €, et les achats
   passés le même jour qu'une vente gratuite ont payé. */
function pacGratuitDetecte(seuil) {
  const cut = todayISO(), mois = cut.slice(0, 7);
  return (S.transactions || [])
    .filter(t => (t.type === "Achat" || t.type === "Vente") && !(t.frais > 0)
      && normDate(t.date).slice(0, 7) === mois && normDate(t.date) <= cut
      && t.qty * t.cours > 0 && t.qty * t.cours <= seuil + PAC_EPS)
    .sort((a, b) => normDate(a.date).localeCompare(normDate(b.date)))[0] || null;
}
/* La case l'emporte sur la détection, pour le mois où on l'a touchée et tant
   que la détection n'a pas changé (`vu`) : l'ordre gratuit saisi après coup
   doit compter, même si on avait décoché la case avant. */
function pacGratuit(cfg) {
  const tx = pacGratuitDetecte(cfg.seuilGratuit);
  const f = cfg.gratuitForce;
  if (f && f.mois === todayISO().slice(0, 7) && (f.vu ?? null) === (tx ? tx.id : null))
    return { utilise: !!f.utilise, force: true, tx };
  return { utilise: !!tx, force: false, tx };
}

/* Heure du cours : pendant la séance, son heure ; sinon, ou s'il date d'un
   autre jour, « cours de clôture du JJ/MM ». Yahoo diffuse Euronext avec
   15 minutes de retard : un cours de 15 min n'est donc pas un cours de clôture. */
function pacCoursInfo(ts) {
  if (!ts) return { txt: "heure du cours inconnue", cloture: true };
  const d = new Date(ts * 1000), now = new Date();
  // Jour et heure à Paris, pas ceux du PC : la séance d'Euronext ne bouge
  // pas avec le fuseau de l'ordinateur (ENV-09)
  const paris = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {timeZone: "Europe/Paris",
    weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"}).formatToParts(now).map(x => [x.type, x.value]));
  const j = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(paris.weekday);
  const mn = +paris.hour * 60 + +paris.minute;
  const seance = j >= 1 && j <= 5 && mn >= 9 * 60 && mn < 17 * 60 + 35;
  if (!seance || d.toDateString() !== now.toDateString())
    return { txt: "cours de clôture du " + d.toLocaleDateString("fr-FR", {day: "2-digit", month: "2-digit"}), cloture: true };
  const age = (now - d) / 60000;
  return { txt: "cours de " + d.toLocaleTimeString("fr-FR", {hour: "2-digit", minute: "2-digit"})
                + (age > 15 ? " (il y a " + Math.round(age) + " min)" : ""), cloture: false };
}

/* Tout ce que la carte et la tuile d'accueil affichent, calculé une fois.
   opts (facultatif, simulateur d'ordres) : {budget, gratuitUtilise} remplacent
   le budget et l'ordre gratuit de la carte, pour comparer à armes égales. */
function pacPlanCourant(opts) {
  if (typeof S === "undefined" || !S || !S.positions) return null;
  opts = opts || {};
  const cfg = pacCfg();
  const especes = pacR2(computeCash());
  const budget = opts.budget != null ? opts.budget : (_pacBudget != null ? _pacBudget : pacBudgetAuto(cfg));
  const g = pacGratuitEtat(cfg);
  const base = { cfg, especes, budget, g, alertes: [], horsAlloc: [] };
  const qte = tk => { const p = S.positions.find(x => x.ticker === tk); return p ? computePos(p).qty : 0; };
  const cib = cfg.cibles.map(c => c.ticker);
  base.horsAlloc = S.positions.filter(p => !cib.includes(p.ticker))
    .map(p => ({ name: p.name || p.ticker, qty: computePos(p).qty })).filter(p => p.qty > 0);

  const somme = cfg.cibles.reduce((s, c) => s + (Number(c.pct) || 0), 0);
  if (!cfg.cibles.length) return {...base, bloque: "Aucune ligne cible : ajoute-en dans les réglages."};
  if (cfg.cibles.some(c => !c.ticker)) return {...base, bloque: "Une ligne cible n'a pas de ticker : complète-la ou supprime-la dans les réglages."};
  if (Math.abs(somme - 100) > 1e-6)
    return {...base, bloque: "Les cibles font " + pacPct(somme) + " % au lieu de 100 % : calcul impossible tant qu'elles ne tombent pas juste."};
  const cours = cfg.cibles.map(c => {
    const v = getVar(c.ticker);
    if (v && v.cours > 0) return { p: v.cours, t: v.t || null };
    const pos = S.positions.find(x => x.ticker === c.ticker);
    return (pos && pos.cours > 0) ? { p: pos.cours, t: null } : null;
  });
  const manquants = cfg.cibles.filter((c, i) => !cours[i]).map(pacLabel);
  if (manquants.length)
    return {...base, bloque: "Cours manquant pour " + manquants.join(", ") + " : calcul impossible. Vérifie le ticker ou la connexion, puis Actualiser."};
  const ts = cours.map(c => c.t).filter(Boolean);
  base.coursInfo = pacCoursInfo(ts.length ? Math.min(...ts) : null);

  const tauxPct = Math.min(cfg.taux, PAC_TAUX_MAX);
  const plan = pacCalcul(cfg.cibles.map((c, i) => ({
    key: c.ticker, label: pacLabel(c), q: qte(c.ticker), p: cours[i].p, t: c.pct / 100,
  })), { budget, seuil: cfg.seuilGratuit, taux: tauxPct / 100,
         tarif: cfg.tarif, pea: !_estCto(),
         gratuitUtilise: opts.gratuitUtilise != null ? opts.gratuitUtilise : g.utilise });

  const A = base.alertes;
  if (!cfg.tarif && cfg.taux > PAC_TAUX_MAX)
    A.push(["warn", "Courtage ramené à 0,5 % : c'est le plafond légal pour un ordre passé en ligne sur un PEA."]);
  if (!plan.ordres.length) {
    const achetables = plan.lignes.filter(l => !l.surpoids);
    const moinsChere = achetables.length ? Math.min(...achetables.map(l => l.pl)) : null;
    A.push(["warn", "Budget de " + pacEur(budget) + " : pas de quoi acheter une part"
      + (moinsChere ? " (la moins chère coûte " + pacPrix(moinsChere) + ")" : "") + "."
      + (_pacBudget == null ? " Saisis ton versement dans Dépôts, ou tape un budget ci-dessus." : "")]);
  }
  const sc = plan.ordres.filter(od => od.scinde);
  if (sc.length)
    A.push(["info", "Ordre " + sc[0].label + " scindé en deux pour profiter de l'ordre gratuit : "
      + sc[0].n + " parts d'abord (gratuit, sous " + pacEur(cfg.seuilGratuit) + "), puis " + sc[1].n + " parts payantes."]);
  return {...base, plan};
}

/* ── Affichage ── */
function pacRender() {
  const res = document.getElementById("pac-res");
  if (!res) return;
  // Le simulateur d'ordres, juste dessous, lit les mêmes cours et réglages :
  // arrivée des cours, ouverture de l'onglet et réglages passent tous par ici.
  if (typeof soRender === "function") soRender();
  // CTO à plans programmés : sa carte « Réglage des plans » suit les mêmes cours
  if (typeof ctoModePlans === "function" && ctoModePlans()) ctoPlansRender();
  const r = pacPlanCourant();
  if (!r) return;
  _pacDernier = r;

  // Contrôles : on ne réécrit pas le budget pendant qu'on le tape
  const inp = document.getElementById("pac-budget");
  if (inp && document.activeElement !== inp) inp.value = r.budget;
  const prev = r.cfg.budgetMode !== "reel";
  document.getElementById("pac-mode-reel").setAttribute("aria-pressed", String(!prev));
  document.getElementById("pac-mode-prev").setAttribute("aria-pressed", String(prev));
  const P = depPrevus();
  if (_estCto()) document.getElementById("pac-especes").textContent =
    "budget retenu pour ce CTO : ses espèces ne sont pas suivies";
  else document.getElementById("pac-especes").innerHTML = "Espèces du PEA : " + pacEur(r.especes)
    + (P.length ? " · prévu : " + P.map(d => pacEur(d.amount) + " le " + depDateFr(d.date).slice(0, 5)).join(", ")
       : (prev ? " · aucun versement prévu (onglet Dépôts)" : ""))
    + (_pacBudget != null ? ` <button class="btn btn-sm btn-ghost" onclick="pacSetBudget('')"><i class="ph ph-arrow-counter-clockwise"></i> Revenir au budget ${prev ? "prévisionnel" : "réel"}</button>` : "");
  document.getElementById("pac-gratuit").checked = r.g.utilise;
  document.getElementById("pac-gratuit").disabled = !!r.g.autreMois;
  const tx = r.g.tx;
  const txLbl = tx ? (tx.type === "Vente" ? "vente " : "achat ") + (tx.asset || "").replace(/^[A-Z]+:/, "")
    + " du " + new Date(normDate(tx.date) + "T00:00:00").toLocaleDateString("fr-FR", {day: "2-digit", month: "2-digit"}) : "";
  const moisLong = r.g.autreMois ? new Date(r.g.mois + "-01T00:00:00").toLocaleDateString("fr-FR", {month: "long"}) : "";
  document.getElementById("pac-gratuit-info").textContent = r.g.autreMois
    ? "achat en " + moisLong + " (versement prévu) : son ordre gratuit est disponible"
    : r.g.force
    ? "réglé à la main pour ce mois" + (tx ? " (détecté : " + txLbl + ")" : "")
    : (tx ? "détecté : " + txLbl : "aucun ordre sans frais ce mois-ci");
  // Sans ordre gratuit chez le courtier (seuil à 0 €), la case n'a rien à dire
  const sansGratuit = !(r.cfg.seuilGratuit > 0);
  document.getElementById("pac-gratuit").closest("label").style.display = sansGratuit ? "none" : "";
  document.getElementById("pac-gratuit-info").style.display = sansGratuit ? "none" : "";
  document.getElementById("pac-cours").textContent = r.coursInfo ? r.coursInfo.txt.charAt(0).toUpperCase() + r.coursInfo.txt.slice(1) : "";

  const ic = { info: "info", warn: "warning", err: "warning-octagon" };
  const alerte = (k, t) => `<div class="pac-alert ${k}"><i class="ph ph-${ic[k]}"></i><span>${escHtml(t)}</span></div>`;
  if (r.bloque) {
    res.innerHTML = `<div class="pac-alerts">${alerte("err", r.bloque)}</div>`;
    return;
  }
  const p = r.plan;
  // Un ETF acheté en deux ordres (scission) : ses poids sur la première ligne seulement
  const vu = new Set();
  const poids = l => `${pacPct(l.avant)} → <b>${pacPct(l.apres)}</b> %`;
  const ligneDe = key => p.lignes.find(l => l.key === key);
  const rows = p.ordres.map((od, i) => {
    const l = ligneDe(od.key), prem = !vu.has(od.key);
    vu.add(od.key);
    const frais = od.gratuit ? `<span class="m-tag pos">gratuit, à passer en premier</span>` : pacEur(od.frais);
    return `<tr>
      <td style="text-align:left">${i + 1}</td>
      <td style="text-align:left;font-weight:600">${escHtml(od.label)}${od.scinde ? ` <span class="m-tag">scindé</span>` : ""}</td>
      <td>${od.n}</td><td>${pacPrix(od.pl)}</td><td>${pacEur(od.montant)}</td><td>${frais}</td>
      <td>${prem ? poids(l) : ""}</td><td>${prem ? pacPct(l.cible) + " %" : ""}</td>
      <td>${prem ? pacPct(l.ecart, true) : ""}</td>
      <td><button class="btn btn-sm btn-ghost" onclick="pacSaisir(${i})" title="Enregistrer l'achat une fois exécuté"><i class="ph ph-note-pencil"></i> Saisir</button></td>
    </tr>`;
  });
  p.lignes.filter(l => !vu.has(l.key)).forEach(l => rows.push(`<tr class="pac-muted">
      <td style="text-align:left">—</td>
      <td style="text-align:left;font-weight:600">${escHtml(l.label)}${l.surpoids ? ` <span class="m-tag neg">surpoids</span>` : ""}</td>
      <td>0</td><td>${pacPrix(l.pl)}</td><td>—</td><td>—</td>
      <td>${poids(l)}</td><td>${pacPct(l.cible)} %</td><td>${pacPct(l.ecart, true)}</td><td></td>
    </tr>`));
  const hors = r.horsAlloc.length
    ? `<div class="pac-dim" style="margin-top:10px">Hors allocation, non comptées dans les poids : `
      + r.horsAlloc.map(h => escHtml(h.name) + " (" + h.qty.toLocaleString("fr-FR") + ")").join(", ") + "</div>"
    : "";
  res.innerHTML = (r.alertes.length ? `<div class="pac-alerts">${r.alertes.map(a => alerte(a[0], a[1])).join("")}</div>` : "")
    + `<div class="tw"><table>
      <thead><tr><th style="text-align:left">N°</th><th style="text-align:left">ETF</th><th>Parts</th><th>Prix</th>
        <th>Montant</th><th>Frais</th><th>Poids actuel → après</th><th>Cible</th><th title="Écart à la cible après achat">Écart après (pts)</th><th></th></tr></thead>
      <tbody>${rows.join("")}</tbody></table></div>
    <div class="pac-tot">
      <span>Investi<b>${pacEur(p.investi)}</b></span>
      <span>Frais<b>${pacEur(p.frais)}</b></span>
      <span>Total débité<b>${pacEur(p.total)}</b></span>
      <span>Reliquat, à reporter au mois prochain<b>${pacEur(p.reliquat)}</b></span>
    </div>${hors}`;
}

function pacSetBudget(v) {
  if (_estCto()) {
    // Pas d'espèces à reprendre sur un CTO : le budget tapé est retenu
    const cfg = pacCfg();
    cfg.budget = Math.max(0, pacNum(v) || 0);
    pacSaveCfg(cfg);
    pacRender();
    if (typeof ctoPlansRender === "function") ctoPlansRender();
    return;
  }
  _pacBudget = (v === "" || v == null) ? null : Math.max(0, pacNum(v) || 0);
  pacRender();
}
function pacSetGratuit(coche) {
  const cfg = pacCfg();
  const tx = pacGratuitDetecte(cfg.seuilGratuit);
  cfg.gratuitForce = { mois: todayISO().slice(0, 7), utilise: !!coche, vu: tx ? tx.id : null };
  pacSaveCfg(cfg);
  pacRender();
}

function pacToggleCfg() {
  const el = document.getElementById("pac-cfg");
  const ouvrir = el.style.display === "none";
  el.style.display = ouvrir ? "" : "none";
  if (ouvrir) pacRenderCfg();
}
function pacRenderCfg() {
  const el = document.getElementById("pac-cfg");
  if (!el) return;
  const cfg = pacCfg();
  el.innerHTML = `<div class="tw"><table>
      <thead><tr><th style="text-align:left">Ticker</th><th style="text-align:left">Libellé</th><th>Cible (%)</th><th></th></tr></thead>
      <tbody>${cfg.cibles.map((c, i) => `<tr>
        <td><input value="${escHtml(c.ticker)}" placeholder="EPA:WPEA" onchange="pacSetCible(${i}, 'ticker', this)"></td>
        <td><input value="${escHtml(c.label || "")}" placeholder="WPEA" onchange="pacSetCible(${i}, 'label', this)"></td>
        <td><input type="number" step="0.1" min="0" max="100" value="${c.pct}" onchange="pacSetCible(${i}, 'pct', this)"></td>
        <td><button class="m-iconbtn danger" title="Supprimer cette ligne" aria-label="Supprimer cette ligne" onclick="pacDelCible(${i})"><i class="ph ph-trash"></i></button></td>
      </tr>`).join("")}</tbody></table></div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
      <button class="btn btn-sm btn-ghost" onclick="pacAddCible()"><i class="ph ph-plus"></i> Ajouter une ligne</button>
      <span class="pac-dim">Total des cibles : <b id="pac-cfg-somme"></b></span>
    </div>
    ${pacCourtierHtml(cfg)}`;
  pacMajSomme();
}

/* ── Courtier et grille de frais (réglages de la Stratégie) ──
   PEA : le courtier vit dans S.uiPrefs.prochainAchat (courtier, tarif) ;
   « Réglage libre » garde l'ancien couple seuil + taux, tel qu'avant la 4.4.0.
   CTO : sur le compte lui-même (ctoCompte), choisi à sa création. */
function pacCourtierHtml(cfg) {
  const cto = _estCto();
  const k = courtierDe(cfg.courtier);
  const opts = COURTIERS.filter(x => x.comptes.includes(_estCrypto() ? "crypto" : cto ? "cto" : "pea"))
    .map(x => `<option value="${x.id}"${x.id === cfg.courtier ? " selected" : ""}>${escHtml(x.nom)}</option>`).join("");
  const sel = `<div class="fg"><label>Courtier</label><select onchange="pacSetCourtier(this.value)">
      ${cto ? "" : `<option value=""${cfg.courtier ? "" : " selected"}>Réglage libre : ordre gratuit et taux</option>`}
      ${opts}<option value="${COURTIER_PERSO}"${cfg.courtier === COURTIER_PERSO ? " selected" : ""}>Personnalisé : grille à saisir</option>
    </select></div>`;
  const champ = (id, lbl, val, pas) => `<div class="fg"><label>${lbl}</label>
    <input type="number" step="${pas}" min="0" value="${val}" onchange="pacSetParam('${id}', this)"></div>`;
  if (!cfg.courtier) {   // PEA, réglage d'avant la 4.4.0
    return sel + `<div class="fg-row">
      ${champ("seuilGratuit", "Ordre gratuit jusqu'à (€)", cfg.seuilGratuit, "1")}
      ${champ("taux", "Courtage (%, plafonné à 0,5)", cfg.taux, "0.01")}
    </div>`;
  }
  if (k) {
    const d = new Date(k.verifie + "T00:00:00").toLocaleDateString("fr-FR");
    return sel + `<div class="pac-dim" style="margin:-4px 0 12px">${escHtml(k.resume)}${cto ? "" : " (plafonné à 0,5 % sur un PEA)"}.
      Tarif relevé le ${d} (${escHtml(k.source)}). Il change ? Choisis « Personnalisé » : la grille reste modifiable.</div>`;
  }
  const t = cfg.tarif || TARIF_VIDE;
  const num = (v) => (v == null ? "" : v);
  return sel + `<div class="tw"><table>
      <thead><tr><th style="text-align:left">Ordre jusqu'à (€)</th><th>Frais fixes (€)</th><th>Pourcentage (%)</th><th></th></tr></thead>
      <tbody>${(t.paliers || []).map((p, i) => `<tr>
        <td><input type="number" min="0" step="1" value="${num(p.max)}" placeholder="au-delà" onchange="pacSetPalier(${i}, 'max', this)"></td>
        <td><input type="number" min="0" step="0.01" value="${num(p.fixe)}" onchange="pacSetPalier(${i}, 'fixe', this)"></td>
        <td><input type="number" min="0" step="0.01" value="${num(p.pct)}" onchange="pacSetPalier(${i}, 'pct', this)"></td>
        <td><button class="m-iconbtn danger" title="Supprimer ce palier" aria-label="Supprimer ce palier" onclick="pacDelPalier(${i})"><i class="ph ph-trash"></i></button></td>
      </tr>`).join("")}</tbody></table></div>
    <div style="margin:6px 0 10px"><button class="btn btn-sm btn-ghost" onclick="pacAddPalier()"><i class="ph ph-plus"></i> Ajouter un palier</button>
      <span class="pac-dim">Le premier palier dont le montant tient sous « jusqu'à » s'applique ; laissé vide : au-delà.</span></div>
    <div class="fg-row">
      <div class="fg"><label>Frais minimum (€)</label><input type="number" min="0" step="0.01" value="${num(t.min)}" onchange="pacSetTarifChamp('min', this)"></div>
      <div class="fg"><label>Frais maximum (€, 0 = aucun)</label><input type="number" min="0" step="0.01" value="${num(t.max)}" onchange="pacSetTarifChamp('max', this)"></div>
    </div>
    <div class="fg-row">
      <div class="fg"><label>1er ordre du mois gratuit jusqu'à (€)</label><input type="number" min="0" step="1" value="${num(t.gratuit)}" onchange="pacSetTarifChamp('gratuit', this)"></div>
      <div class="fg"><label>Frais d'un plan programmé (€, vide = pas de plans)</label><input type="number" min="0" step="0.01" value="${num(t.plan)}" onchange="pacSetTarifChamp('plan', this)"></div>
    </div>`;
}
const TARIF_VIDE = { paliers: [{ max: null, fixe: 0, pct: 0 }], min: 0, max: 0, gratuit: 0, plan: null };

/* Change le courtier du compte affiché. Passer en « Personnalisé » part de la
   grille en place, pour n'avoir qu'à corriger ce qui a changé. */
function pacSetCourtier(id) {
  const cfg = pacCfg();
  const ancien = cfg.tarif || (cfg.courtier ? null
    : { paliers: [{ max: null, fixe: 0, pct: cfg.taux }], min: 0, max: 0, gratuit: cfg.seuilGratuit, plan: null });
  const k = courtierDe(id);
  const tarif = k ? tarifCopie(k.tarif) : id === COURTIER_PERSO ? tarifCopie(ancien || TARIF_VIDE) : null;
  if (_estCto()) ctoSetCourtier(_compteActif, id || COURTIER_PERSO, tarif);
  else { cfg.courtier = id; cfg.tarif = tarif; pacSaveCfg(cfg); }
  pacRenderCfg();
  pacRender();
  if (typeof renderTx === "function") renderTx();   // l'alerte « frais ≠ grille » suit
  if (typeof ctoRenderBarre === "function") ctoRenderBarre();
}
/* Modifie la grille « Personnalisé » du compte affiché, puis l'enregistre */
function pacModifierTarif(fn) {
  const cfg = pacCfg();
  const t = tarifCopie(cfg.tarif || TARIF_VIDE);
  fn(t);
  // Paliers dans l'ordre des montants (courtageOrdre prend le premier qui convient)
  t.paliers.sort((a, b) => (a.max == null) - (b.max == null) || (a.max || 0) - (b.max || 0));
  if (_estCto()) ctoSetCourtier(_compteActif, COURTIER_PERSO, t);
  else { cfg.courtier = COURTIER_PERSO; cfg.tarif = t; pacSaveCfg(cfg); }
  pacRender();
  if (typeof renderTx === "function") renderTx();
}
function pacLireMontant(el, vide) {
  if (el.value === "" && vide !== undefined) return vide;
  const n = pacNum(el.value);
  if (n == null || n < 0) { showToastModern("Valeur invalide : un nombre positif", "warn"); return undefined; }
  return n;
}
function pacSetPalier(i, champ, el) {
  const v = pacLireMontant(el, champ === "max" ? null : 0);
  if (v === undefined) { pacRenderCfg(); return; }
  pacModifierTarif(t => { if (t.paliers[i]) t.paliers[i][champ] = v; });
}
function pacAddPalier() {
  pacModifierTarif(t => t.paliers.push({ max: null, fixe: 0, pct: 0 }));
  pacRenderCfg();
}
function pacDelPalier(i) {
  pacModifierTarif(t => { t.paliers.splice(i, 1); if (!t.paliers.length) t.paliers.push({ max: null, fixe: 0, pct: 0 }); });
  pacRenderCfg();
}
function pacSetTarifChamp(champ, el) {
  const v = pacLireMontant(el, champ === "plan" ? null : 0);
  if (v === undefined) { pacRenderCfg(); return; }
  pacModifierTarif(t => { t[champ] = v; });
}
/* Le total des cibles sous le tableau, sans redessiner les champs qu'on remplit */
function pacMajSomme() {
  const b = document.getElementById("pac-cfg-somme");
  if (!b) return;
  const somme = pacCfg().cibles.reduce((s, c) => s + (Number(c.pct) || 0), 0);
  b.textContent = pacPct(somme) + " %";
  b.className = Math.abs(somme - 100) > 1e-6 ? "c-r" : "";
}
function pacSetParam(id, el) {
  const cfg = pacCfg();
  const n = pacNum(el.value);
  if (n == null || n < 0) { showToastModern("Valeur invalide : un nombre positif", "warn"); el.value = cfg[id]; return; }
  cfg[id] = n;
  pacSaveCfg(cfg);
  pacRender();
}
function pacSetCible(i, champ, el) {
  const cfg = pacCfg();
  const c = cfg.cibles[i];
  if (!c) return;
  if (champ === "ticker") {
    const tk = normalizeTicker(el.value || "");
    if (tk && cfg.cibles.some((x, j) => j !== i && x.ticker === tk)) {
      showToastModern(tk + " est déjà une ligne cible", "warn"); el.value = c.ticker; return;
    }
    c.ticker = el.value = tk;
  } else if (champ === "pct") {
    const n = pacNum(el.value);
    if (n == null || n < 0 || n > 100) { showToastModern("Cible : un pourcentage entre 0 et 100", "warn"); el.value = c.pct; return; }
    c.pct = n;
  } else {
    c.label = String(el.value || "").trim();
  }
  pacSaveCfg(cfg);
  pacMajSomme();
  pacRender();
  if (champ === "ticker" && c.ticker) applyCoursData();   // le cours d'une nouvelle ligne
}
function pacAddCible() {
  const cfg = pacCfg();
  cfg.cibles.push({ ticker: "", label: "", pct: 0 });
  pacSaveCfg(cfg);
  pacRenderCfg();
  pacRender();
}
function pacDelCible(i) {
  const cfg = pacCfg();
  cfg.cibles.splice(i, 1);
  pacSaveCfg(cfg);
  pacRenderCfg();
  pacRender();
}

async function pacCopier() {
  const r = _pacDernier;
  if (!r || r.bloque || !r.plan.ordres.length) { showToastModern("Aucun ordre à copier", "warn"); return; }
  const txt = r.plan.ordres.map((od, i) => (i + 1) + ". " + od.label + " : " + od.n + " parts, prix "
    + pacPrix(od.pl).replace(" ", " ") + (od.gratuit ? " (ordre gratuit, à passer en premier)" : "")).join("\n");
  try {
    await navigator.clipboard.writeText(txt);
    showToastModern("Plan copié dans le presse-papiers", "ok");
  } catch (e) {
    // Le presse-papiers peut être refusé selon le moteur : repli sur la copie classique
    const ta = document.createElement("textarea");
    ta.value = txt; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    showToastModern(ok ? "Plan copié dans le presse-papiers" : "Copie refusée par le système", ok ? "ok" : "warn");
  }
}

/* « Saisir » : la fenêtre « Ajouter une position » déjà remplie. Elle crée la
   ligne si on ne la détient pas encore (PEMS, PNAS), sinon ajoute l'achat à
   celle qui existe. Rien n'est enregistré sans « Enregistrer ». */
function pacSaisir(i) {
  const od = _pacDernier && _pacDernier.plan && _pacDernier.plan.ordres[i];
  if (!od) return;
  openAddPos();
  const pos = S.positions.find(p => p.ticker === od.key);
  const w = (S.wishlist || []).find(x => x.ticker === od.key);
  document.getElementById("f-name").value   = pos ? pos.name : (w ? w.name : od.label);
  document.getElementById("f-ticker").value = od.key;
  document.getElementById("f-type").value   = pos ? (pos.type || "etf") : (w && w.wtype === "action" ? "action" : "etf");
  document.getElementById("f-sector").value = pos ? (pos.sector || "") : ((w && w.sector) || "etf");
  document.getElementById("f-prix").value   = pacR3(od.pl);
  document.getElementById("f-qty").value    = od.n;
  document.getElementById("f-frais").value  = od.gratuit ? 0 : pacR2(od.frais);
  document.querySelector("#ov-pos h2").textContent = "Saisir l'achat de " + od.label;
  updatePosRecap();
  posCompoMaj();
  showToastModern("Corrige le cours et les frais réels de l'avis d'opéré avant d'enregistrer", "info");
}

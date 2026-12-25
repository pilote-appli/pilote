/* Mes comptes : imports (JSON, CSV, relevé de banque) et abonnements repérés. */
"use strict";

// ════════════════════════════════════════════════════════
// IMPORT (JSON ou CSV d'une autre appli de budget)
// Rien n'est enregistré avant « Importer » ; une transaction déjà présente
// (même date, type, montant et libellé) n'est pas ajoutée une seconde fois.
// ════════════════════════════════════════════════════════
let _finImp = null;

// Nom de colonne (sans accents ni casse) -> champ
const FIN_IMP_COLS = {
  date:   /^(date|jour|day|mois|month|date (de l')?operation|date operation|transaction date|booking date)$/,
  amount: /^(montant|amount|somme|valeur|value|prix|price|total)$/,
  debit:  /^(debit|depense|depenses|sortie|expense|outflow)$/,
  credit: /^(credit|revenu|revenus|entree|income|inflow)$/,
  label:  /^(libelle|label|description|nom|name|titre|title|intitule|marchand|merchant|payee|beneficiaire|objet)$/,
  cat:    /^(categorie|category|cat)$/,
  sub:    /^(sous[- ]?categorie|subcategory|sub[- ]?category|sous cat)$/,
  type:   /^(type|sens|nature|kind)$/,
  source: /^(source|compte|account|moyen( de paiement)?|payment( method)?|wallet)$/,
  note:   /^(note|notes|commentaire|comment|memo|remarque)$/,
};

function _finImpChamp(nom) {
  const n = finNorm(nom).replace(/[_]/g, " ").replace(/\s*\([^)]*\)$/, "");   // « Montant (€) »
  return Object.keys(FIN_IMP_COLS).find(k => FIN_IMP_COLS[k].test(n)) || null;
}

function _finImpMontant(v) {
  if (typeof v === "number") return v;
  let s = String(v == null ? "" : v).replace(/[\s  €$£]|EUR/gi, "");
  if (!s) return NaN;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");   // 1.234,56
  else s = s.replace(/,/g, "");                                           // 1,234.56
  if (/^\(.*\)$/.test(s)) s = "-" + s.slice(1, -1);
  return Number(s);
}

function _finImpDate(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") {                       // horodatage (s ou ms)
    const d = new Date(v < 1e11 ? v * 1000 : v);
    return isNaN(d) ? null : todayISO(d);   // date locale : toISOString (UTC) donnait la veille avant 2 h
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
  m = s.match(/^(\d{4})-(\d{1,2})$/);                 // mois seul : le 1er du mois
  if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-01";
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    return y + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  }
  return null;
}

function _finImpType(v) {
  const n = finNorm(v);
  if (/^(revenu|income|credit|entree|recette|in)/.test(n)) return "income";
  if (/^(depense|expense|debit|sortie|out)/.test(n)) return "expense";
  return null;
}

/* Découpe un CSV (séparateur deviné : ; , ou tabulation, guillemets gérés) */
function _finImpCsv(txt) {
  const l1 = txt.split(/\r?\n/)[0] || "";
  const sep = [";", "\t", ","].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
  const lignes = [];
  let cell = "", ligne = [], q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) {
      if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { ligne.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && txt[i + 1] === "\n") i++;
      ligne.push(cell); cell = "";
      if (ligne.some(x => x.trim())) lignes.push(ligne);
      ligne = [];
    } else cell += c;
  }
  ligne.push(cell);
  if (ligne.some(x => x.trim())) lignes.push(ligne);
  if (lignes.length < 2) return [];
  const tete = lignes[0].map(h => h.trim());
  return lignes.slice(1).map(l => Object.fromEntries(tete.map((h, i) => [h, (l[i] || "").trim()])));
}

/* Le premier tableau d'objets trouvé dans le JSON (racine, ou une clé comme
   « transactions »). Un fichier de Pilote garde ses catégories : ses
   categoryId sont traduits en noms. */
function _finImpJson(obj) {
  if (Array.isArray(obj)) return obj.filter(o => o && typeof o === "object");
  if (!obj || typeof obj !== "object") return [];
  const cles = ["transactions", "operations", "opérations", "expenses", "entries", "items", "data", "records"];
  let tab = null;
  for (const k of cles) if (Array.isArray(obj[k])) { tab = obj[k]; break; }
  if (!tab) tab = Object.values(obj).find(v => Array.isArray(v) && v.length && typeof v[0] === "object") || [];
  const cats = Array.isArray(obj.categories) ? obj.categories : null;
  const srcs = Array.isArray(obj.sources) ? obj.sources : null;
  return tab.filter(o => o && typeof o === "object").map(o => {
    if (cats && o.categoryId != null && o.category == null) {
      const c = cats.find(c => c.id === o.categoryId);
      const s = c && (c.subs || []).find(s => s.id === o.subcategoryId);
      o = Object.assign({}, o, { category: c && c.name, subcategory: s && s.name, type: o.type || (c && c.type) });
    }
    if (srcs && o.sourceId != null && o.source == null) {
      const s = srcs.find(s => s.id === o.sourceId);
      o = Object.assign({}, o, { source: s && s.name });
    }
    return o;
  });
}

/* Lignes brutes -> transactions { date, amount, label, type, cat, sub, source, note } */
function _finImpNormaliser(brutes) {
  const ok = [], rejet = [];
  brutes.forEach(o => {
    const v = {};
    Object.keys(o).forEach(k => {
      let x = o[k];
      if (x && typeof x === "object" && !Array.isArray(x)) x = x.name || x.nom || x.label || "";
      const ch = _finImpChamp(k);
      if (ch && v[ch] == null) v[ch] = x;
    });
    const date = _finImpDate(v.date);
    let montant = _finImpMontant(v.amount);
    let type = _finImpType(v.type);
    if (isNaN(montant) || v.amount == null || v.amount === "") {
      const d = _finImpMontant(v.debit), c = _finImpMontant(v.credit);
      if (!isNaN(d) && d) { montant = Math.abs(d); type = type || "expense"; }
      else if (!isNaN(c) && c) { montant = Math.abs(c); type = type || "income"; }
    }
    // Sans type : un négatif est une dépense ; un positif est un revenu si le
    // fichier signe ses montants (colonne Crédit ou montants négatifs), sinon une dépense
    if (!type) type = montant < 0 ? "expense" : (brutes._signe ? "income" : "expense");
    montant = Math.abs(montant);
    const label = String(v.label || v.cat || "").trim();
    if (!date || !(montant > 0) || !label) { rejet.push(o); return; }
    ok.push({ date, amount: Math.round(montant * 100) / 100, label, type,
              cat: String(v.cat || "").trim(), sub: String(v.sub || "").trim(),
              source: String(v.source || "").trim(), note: String(v.note || "").trim() });
  });
  return { ok, rejet };
}

async function finImportLire(input) {
  const fichiers = [...(input.files || [])];
  input.value = "";
  const f = fichiers[0];
  if (!f) return;
  // Relevé de banque (CSV, Excel, OFX, QIF…) : lu et classé par Python
  // (budget_releves.py). Un CSV d'une autre appli de budget, avec sa colonne
  // catégorie, revient ici (finReleveLire répond « texte »).
  const unJson = fichiers.length === 1 && /\.json$/i.test(f.name);
  if (!unJson && window.pywebview && pywebview.api && pywebview.api.budget_lire_releve) {
    if (await finReleveLire(fichiers) !== "texte") return;
  }
  document.getElementById("fin-import-modal").style.maxWidth = "620px";
  document.getElementById("fin-import-titre").textContent = "Importer des transactions";
  let txt;
  try { txt = (await f.text()).replace(/^﻿/, ""); }
  catch (e) { showToastModern("Fichier illisible : " + e, "err"); return; }
  let brutes;
  const json = /\.json$/i.test(f.name) || /^\s*[\[{]/.test(txt);
  try { brutes = json ? _finImpJson(JSON.parse(txt)) : _finImpCsv(txt); }
  catch (e) { showToastModern("Ce fichier n'est pas un JSON valide.", "err"); return; }
  // Montants signés (des négatifs dans le fichier) : un positif sans type est un revenu
  brutes._signe = brutes.some(o => Object.keys(o).some(k => _finImpChamp(k) === "amount" && _finImpMontant(o[k]) < 0));
  const { ok, rejet } = _finImpNormaliser(brutes);
  if (!ok.length) {
    showToastModern("Aucune transaction reconnue : il faut au moins une date, un montant et un libellé par ligne.", "err");
    return;
  }
  const cle = t => [t.date, t.type, t.amount.toFixed(2), finNorm(t.label)].join("|");
  const deja = new Set(F.transactions.map(cle));
  const nouvelles = ok.filter(t => !deja.has(cle(t)));
  _finImp = { nouvelles, doublons: ok.length - nouvelles.length, rejet: rejet.length, nom: f.name };
  finImportApercu();
}

function finImportApercu() {
  const { nouvelles, doublons, rejet, nom } = _finImp;
  const dep = nouvelles.filter(t => t.type === "expense"), rev = nouvelles.filter(t => t.type === "income");
  const somme = a => finFmtAbs(a.reduce((s, t) => s + t.amount, 0));
  const catsNouv = new Set();
  nouvelles.forEach(t => {
    if (t.cat && !F.categories.some(c => c.type === t.type && finNorm(c.name) === finNorm(t.cat))) catsNouv.add(t.cat);
  });
  const dates = nouvelles.map(t => t.date).sort();
  const fd = d => d.split("-").reverse().join("/");
  const lignes = nouvelles.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map(t =>
    `<tr><td>${fd(t.date)}</td><td>${_finEsc(t.label)}</td><td>${_finEsc(t.cat || "—")}</td>
     <td style="text-align:right;color:var(${t.type === "income" ? "--g" : "--r"})">${t.type === "income" ? "+" : "−"}${finFmtAbs(t.amount)}</td></tr>`).join("");
  document.getElementById("fin-import-corps").innerHTML = nouvelles.length ? `
    <p class="m-note">${_finEsc(nom)} : <b>${nouvelles.length}</b> transaction${nouvelles.length > 1 ? "s" : ""} à ajouter,
      du ${fd(dates[0])} au ${fd(dates[dates.length - 1])}.</p>
    <div class="mkpis">
      <div class="mkpi"><span>Dépenses</span><b>${dep.length} · ${somme(dep)}</b></div>
      <div class="mkpi"><span>Revenus</span><b>${rev.length} · ${somme(rev)}</b></div>
    </div>
    ${catsNouv.size ? `<p class="m-note">Catégories créées : ${[...catsNouv].map(_finEsc).join(", ")}.</p>` : ""}
    ${doublons ? `<p class="m-note">${doublons} déjà dans Pilote, ignorée${doublons > 1 ? "s" : ""}.</p>` : ""}
    ${rejet ? `<p class="m-note">${rejet} ligne${rejet > 1 ? "s" : ""} sans date, montant ou libellé, ignorée${rejet > 1 ? "s" : ""}.</p>` : ""}
    <div class="tw"><table><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th style="text-align:right">Montant</th></tr></thead>
      <tbody>${lignes}</tbody></table></div>
    ${nouvelles.length > 8 ? `<p class="m-note">… et ${nouvelles.length - 8} autres.</p>` : ""}`
    : `<p class="m-note">Toutes les transactions de ${_finEsc(nom)} sont déjà dans Pilote (${doublons}).</p>`;
  document.getElementById("fin-import-ok").style.display = nouvelles.length ? "" : "none";
  openOvTop("ov-fin-import");
}

/* Catégorie, sous-catégorie et source retrouvées par leur nom, créées sinon */
function _finImpCat(type, nom) {
  if (!nom) nom = type === "income" ? "Autres revenus" : "Autres dépenses";
  let c = F.categories.find(c => c.type === type && finNorm(c.name) === finNorm(nom));
  if (!c) {
    c = { id: finUid("cat"), name: nom, icon: finGuessIcon(nom) || (type === "income" ? "💰" : "🏷️"),
          type, color: "#64748b", subs: [] };
    F.categories.push(c);
  }
  return c;
}
function _finImpSub(c, nom) {
  if (!nom) return null;
  c.subs = c.subs || [];
  let s = c.subs.find(s => finNorm(s.name) === finNorm(nom));
  if (!s) { s = { id: finUid("sub"), name: nom, icon: finGuessIcon(nom) || c.icon || "•" }; c.subs.push(s); }
  return s.id;
}
function _finImpSrc(nom) {
  if (!nom) return (F.sources[0] && F.sources[0].id) || _finImpSrc("Autre");
  let s = F.sources.find(s => finNorm(s.name) === finNorm(nom));
  if (!s) { s = { id: finUid("src"), name: nom }; F.sources.push(s); }
  return s.id;
}

function finImportValider() {
  if (_finImp && _finImp.mode === "releve") return finReleveValider();
  if (!_finImp || !_finImp.nouvelles.length) return;
  const maintenant = new Date().toISOString();
  _finImp.nouvelles.forEach(t => {
    const c = _finImpCat(t.type, t.cat);
    F.transactions.push({
      id: finUid("tx"), date: t.date, amount: t.amount, label: t.label, type: t.type,
      categoryId: c.id, subcategoryId: _finImpSub(c, t.sub), sourceId: _finImpSrc(t.source),
      note: t.note, createdAt: maintenant,
    });
  });
  const n = _finImp.nouvelles.length;
  _finImp = null;
  closeOv("ov-fin-import");
  finPersist();
  finRenderAll();
  if (typeof dashRender === "function") dashRender();
  showToastModern(n + " transaction" + (n > 1 ? "s" : "") + " importée" + (n > 1 ? "s" : ""), "ok");
}

// ════════════════════════════════════════════════════════
// IMPORT D'UN RELEVÉ DE BANQUE (4.4.70, budget_releves.py)
// Python lit le fichier, nettoie les libellés et propose une catégorie :
// d'abord ce que l'utilisateur a déjà classé, puis les marchands connus,
// la catégorie de la banque, le code commerçant. Ici, l'aperçu : cocher,
// corriger (une correction vaut pour les autres lignes du même marchand),
// puis « Importer ». Rien n'est écrit avant.
// Une opération sans catégorie entre dans « Autres dépenses / revenus » avec
// aClasser = l'id de cette catégorie : elle reste « À classer » tant qu'on ne
// l'a pas rangée ailleurs (finAClasser), sans rien à défaire ailleurs.
// ════════════════════════════════════════════════════════
function finAClasser(tx) { return !!tx.aClasser && tx.categoryId === tx.aClasser; }

/* Mac : pywebview filtre le sélecteur par types MIME, pas par extensions (docs/mac.md) */
function finImportPrep(inp) {
  if (EST_MAC || EST_LINUX) inp.accept = inp.accept.split(",").filter(a => a.startsWith(".")).join(",");
}

/* Ce que l'utilisateur a déjà classé : le libellé saisi, et celui de la
   banque s'il vient d'un relevé (c'est lui qui reviendra au prochain import) */
function _finRelHistorique() {
  const h = [];
  F.transactions.forEach(t => {
    if (finAClasser(t)) return;
    const c = finCatById(t.categoryId); if (!c) return;
    const s = finSubById(t.categoryId, t.subcategoryId);
    const base = { type: t.type, cat: c.name, sub: s ? s.name : null, date: t.date };
    h.push(Object.assign({ label: t.label }, base));
    if (t.libelleBanque && t.libelleBanque !== t.label) h.push(Object.assign({ label: t.libelleBanque }, base));
  });
  return h;
}

/* Lit les fichiers par Python. Renvoie « texte » quand l'ancien import (CSV
   d'une autre appli, avec ses catégories) doit le reprendre. */
async function finReleveLire(fichiers) {
  let r;
  // Une capture d'écran se lit en quelques secondes (moteur de Windows) : on le dit
  const nImages = fichiers.filter(f => /^image\//.test(f.type) || /\.(png|jpe?g|webp|heic)$/i.test(f.name)).length;
  if (nImages) showToastModern("Lecture " + (nImages > 1 ? "des " + nImages + " captures" : "de la capture") + " d'écran… quelques secondes par image", "ok", 4000 * nImages);
  try {
    // date : celle du fichier (une capture d'écran dit « Aujourd'hui », « Hier »)
    const f64 = await Promise.all(fichiers.map(async f => ({ nom: f.name, b64: await _ctoImpBase64(f), date: f.lastModified || 0 })));
    const cats = F.categories.map(c => ({ name: c.name, type: c.type, subs: (c.subs || []).map(s => ({ name: s.name })) }));
    r = await pywebview.api.budget_lire_releve(f64, cats, _finRelHistorique());
  } catch (e) { showToastModern("Lecture impossible : " + e, "err"); return true; }
  const unTexte = fichiers.length === 1 && /\.(csv|tsv|txt)$/i.test(fichiers[0].name);
  if (unTexte && (!r || !r.ok || r.operations.every(o => o.categorieFichier))) return "texte";
  if (!r || !r.ok) { showToastModern((r && r.erreur) || "Aucune opération trouvée.", "err", 9000); return true; }
  // Déjà dans Pilote : même opération d'un relevé déjà importé (empreinte),
  // ou saisie à la main du même montant à trois jours près (décochée)
  const empreintes = new Set(F.transactions.map(t => t.releve).filter(Boolean));
  // Une opération lue sur une capture d'écran revient dans le relevé du mois
  // (et l'inverse) avec un autre libellé : elle compte comme une saisie à la main
  const libres = F.transactions.filter(t => !t.releve || t.capture);
  const tous = F.transactions;
  const pris = new Set();
  let doublons = 0;
  const ops = [];
  r.operations.forEach(o => {
    if (empreintes.has(o.empreinte)) { doublons++; return; }
    const j = _finParseISO(o.date).getTime();
    const deja = (o.banque === "Capture d'écran" ? tous : libres).find(t => !pris.has(t.id) && t.type === o.type && Math.abs(Number(t.amount) - o.montant) < 0.005
                                  && Math.abs(_finParseISO(t.date).getTime() - j) <= 3 * 864e5);
    if (deja) pris.add(deja.id);
    o.deja = deja ? { date: deja.date, label: deja.label } : null;
    o.coche = !deja && !o.interne && !o.doubleCarte;
    o.parToi = false;
    o.capture = o.banque === "Capture d'écran";
    ops.push(o);
  });
  _finImp = { mode: "releve", ops, doublons, docs: r.documents || [], filtre: "" };
  document.getElementById("fin-import-modal").style.maxWidth = "960px";
  document.getElementById("fin-import-titre").textContent = "Importer un relevé";
  finReleveApercu();
  openOvTop("ov-fin-import");
  return true;
}

const FIN_REL_COMMENT = {
  historique: "clock-counter-clockwise", marchand: "storefront", banque: "bank",
  mcc: "credit-card", toi: "user-check",
};

/* Options du choix de catégorie d'une ligne : « À classer », chaque catégorie
   du type et ses sous-catégories ; une catégorie proposée à la création en plus */
function _finRelOptions(o) {
  const egal = (a, b) => finNorm(a) === finNorm(b);
  let trouve = !o.cat;
  const opts = [`<option value="">À classer</option>`];
  finCatsOrdered(o.type).forEach(c => {
    const selC = !!o.cat && egal(o.cat, c.name) && !o.sub;
    trouve = trouve || selC;
    opts.push(`<option value="${_finEsc(c.name + "|")}"${selC ? " selected" : ""}>${_finEsc(finCatIcon(c) + " " + c.name)}</option>`);
    (c.subs || []).forEach(s => {
      const sel = !!o.cat && egal(o.cat, c.name) && !!o.sub && egal(o.sub, s.name);
      trouve = trouve || sel;
      opts.push(`<option value="${_finEsc(c.name + "|" + s.name)}"${sel ? " selected" : ""}>   ${_finEsc(c.name + " › " + s.name)}</option>`);
    });
  });
  if (!trouve) opts.push(`<option value="${_finEsc(o.cat + "|" + (o.sub || ""))}" selected>+ ${_finEsc(o.cat + (o.sub ? " › " + o.sub : ""))} (nouvelle)</option>`);
  return opts.join("");
}

function _finRelNote(o) {
  const fd = d => d.split("-").reverse().join("/");
  if (o.deja) return `Déjà saisie le ${fd(o.deja.date)} (« ${_finEsc(o.deja.label)} ») : pas cochée.`;
  if (o.doubleCarte) return "Total de ta carte à débit différé : ses achats sont déjà dans la liste, pas coché.";
  if (o.interne) return "Virement entre tes comptes ou vers ton épargne : ni dépense ni revenu, pas coché.";
  if (o.totalCarte) return "Total d'une carte à débit différé : importe aussi le détail de la carte pour avoir les catégories.";
  if (o.devise) return "Payé en " + _finEsc(o.devise) + ", montant débité en euros.";
  if (o.capture && o.dateDevinee) return "Pas de date sur la capture : celle du jour de la capture, à vérifier.";
  if (o.capture && o.sensDevine) return "Pas de signe sur la capture : comptée en " + (o.type === "income" ? "revenu" : "dépense") + ", à vérifier.";
  return "";
}

/* Capture d'écran : date, libellé, montant et sens se corrigent dans l'aperçu
   (la lecture d'une image peut se tromper d'un chiffre) */
function finRelChamp(i, champ, v) {
  const o = _finImp.ops[i];
  if (champ === "date") { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { o.date = v; o.dateDevinee = false; } }
  else if (champ === "libelle") { if (v.trim()) o.libelle = v.trim(); }
  else if (champ === "montant") { const n = Math.abs(parseFloat(String(v).replace(",", "."))); if (n > 0) o.montant = Math.round(n * 100) / 100; }
  else if (champ === "sens") { o.type = o.type === "income" ? "expense" : "income"; o.sensDevine = false; o.cat = o.sub = null; o.comment = "aucun"; o.raison = ""; }
  finReleveApercu();
}

function finReleveApercu() {
  const I = _finImp, ops = I.ops;
  const coches = ops.filter(o => o.coche);
  const aClasser = coches.filter(o => !o.cat);
  const dep = coches.filter(o => o.type === "expense"), rev = coches.filter(o => o.type === "income");
  const somme = a => finFmtAbs(a.reduce((s, o) => s + o.montant, 0));
  const fd = d => d.split("-").reverse().join("/");
  const dates = ops.map(o => o.date).sort();
  const banques = [...new Set(I.docs.map(d => d.banque).filter(b => b && !["Tableau", "OFX", "QIF", "CAMT.053"].includes(b)))];
  const erreurs = I.docs.filter(d => d.erreur);
  const ignorees = I.docs.reduce((n, d) => n + Object.values(d.ignorees || {}).reduce((a, b) => a + b, 0), 0);
  // Catégories que Pilote propose de créer (absentes du profil)
  const props = {};
  ops.forEach(o => { if (o.coche && !o.cat && o.propose) { const k = o.propose.cat; (props[k] = props[k] || { p: o.propose, n: 0 }).n++; } });
  const nDecoche = ops.length - coches.length;
  const vis = ops.map((o, i) => [o, i]).filter(([o]) =>
    I.filtre === "aclasser" ? (o.coche && !o.cat) : I.filtre === "decoche" ? !o.coche : true);
  const lignes = vis.map(([o, i]) => {
    const note = _finRelNote(o);
    const ic = FIN_REL_COMMENT[o.comment];
    return `<div class="fin-rel-row${o.coche ? "" : " off"}${o.capture ? " cap" : ""}">
      <input type="checkbox" class="fin-tx-chk" ${o.coche ? "checked" : ""} onchange="finRelCocher(${i}, this.checked)" aria-label="Importer ${_finEsc(o.libelle)}">
      ${o.capture ? `<input type="date" class="fin-input-sm fin-tx-date${o.dateDevinee ? " vide" : ""}" value="${o.date}" onchange="finRelChamp(${i}, 'date', this.value)" aria-label="Date de ${_finEsc(o.libelle)}">`
                  : `<span class="fin-tx-date">${fd(o.date)}</span>`}
      <div class="fin-rel-lib">
        ${o.capture ? `<input type="text" class="fin-input-sm fin-rel-libin" value="${_finEsc(o.libelle)}" onchange="finRelChamp(${i}, 'libelle', this.value)" aria-label="Libellé">`
                    : `<div class="fin-tx-label" title="${_finEsc(o.brut)}">${_finEsc(o.libelle)}</div>`}
        ${note ? `<div class="fin-tx-meta">${note}</div>` : ""}
      </div>
      <span class="fin-rel-how" title="${_finEsc(o.raison || (o.cat ? "" : "Pilote ne reconnaît pas ce libellé"))}">${ic ? `<i class="ph ph-${ic}"></i>` : ""}</span>
      <select class="fin-input-sm fin-rel-cat${o.cat ? "" : " vide"}" onchange="finRelCat(${i}, this.value)" aria-label="Catégorie de ${_finEsc(o.libelle)}">${_finRelOptions(o)}</select>
      ${o.capture ? `<span class="fin-rel-mt"><button type="button" class="fin-rel-sens fin-tx-amount ${o.type}${o.sensDevine ? " vide" : ""}" onclick="finRelChamp(${i}, 'sens')" title="Changer : dépense ou revenu">${o.type === "income" ? "+" : "−"}</button><input type="text" inputmode="decimal" class="fin-input-sm" value="${String(o.montant.toFixed(2)).replace(".", ",")}" onchange="finRelChamp(${i}, 'montant', this.value)" aria-label="Montant de ${_finEsc(o.libelle)}"></span>`
                  : `<span class="fin-tx-amount ${o.type}">${o.type === "income" ? "+" : "−"}${finFmtAbs(o.montant)}</span>`}
    </div>`;
  }).join("");
  const filtre = (f, txt) => `<button type="button" class="fin-rel-filtre${I.filtre === f ? " active" : ""}" onclick="finRelFiltre('${f}')">${txt}</button>`;
  document.getElementById("fin-import-corps").innerHTML = `
    <p class="m-note">${banques.length ? _finEsc(banques.join(", ")) + " · " : ""}<b>${ops.length}</b> opération${ops.length > 1 ? "s" : ""}
      ${dates.length ? "du " + fd(dates[0]) + " au " + fd(dates[dates.length - 1]) : ""}.
      ${I.doublons ? I.doublons + " déjà importée" + (I.doublons > 1 ? "s" : "") + ", ignorée" + (I.doublons > 1 ? "s" : "") + "." : ""}
      ${ignorees ? ignorees + " ligne" + (ignorees > 1 ? "s" : "") + " en attente, refusée" + (ignorees > 1 ? "s" : "") + " ou de solde, ignorée" + (ignorees > 1 ? "s" : "") + "." : ""}</p>
    ${erreurs.map(d => `<p class="m-note" style="color:var(--r)">${_finEsc(d.nom)} : ${_finEsc(d.erreur)}</p>`).join("")}
    ${ops.some(o => o.capture) ? `<p class="m-note"><i class="ph ph-image"></i> Lu sur ${I.docs.filter(d => d.banque === "Capture d'écran").length > 1 ? "des captures" : "une capture"} d'écran :
      vérifie la date, le libellé et le montant de chaque ligne, ils se corrigent ici. Le signe + ou − change le sens.</p>` : ""}
    <div class="mkpis">
      <div class="mkpi"><span>Dépenses cochées</span><b>${dep.length} · ${somme(dep)}</b></div>
      <div class="mkpi"><span>Revenus cochés</span><b>${rev.length} · ${somme(rev)}</b></div>
      <div class="mkpi"><span>Classées par Pilote</span><b>${coches.length - aClasser.length} / ${coches.length}</b></div>
    </div>
    ${Object.values(props).map(({ p, n }) => `<div class="fin-rel-prop">
      <span>${_finEsc(p.icone || "")} ${n} opération${n > 1 ? "s" : ""} ressemble${n > 1 ? "nt" : ""} à « ${_finEsc(p.cat)} », qui n'est pas dans tes catégories.</span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="finRelCreer('${_finEsc(p.cat).replace(/'/g, "\\'")}')"><i class="ph ph-plus"></i> Créer et classer</button></div>`).join("")}
    <div class="fin-rel-barre">
      ${filtre("", "Toutes (" + ops.length + ")")}
      ${filtre("aclasser", "À classer (" + aClasser.length + ")")}
      ${nDecoche ? filtre("decoche", "Pas cochées (" + nDecoche + ")") : ""}
      <span style="flex:1"></span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="finRelTout(true)">Tout cocher</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="finRelTout(false)">Tout décocher</button>
    </div>
    <div class="fin-rel-liste">${lignes || `<div class="fin-empty">Rien ici.</div>`}</div>
    <p class="m-note">Une catégorie changée vaut aussi pour les autres lignes du même libellé, et Pilote s'en souviendra au prochain import.
      Les opérations laissées « À classer » vont dans « Autres », avec le filtre « À classer » de la liste pour les ranger plus tard.</p>`;
  const ok = document.getElementById("fin-import-ok");
  ok.style.display = coches.length ? "" : "none";
  ok.textContent = "Importer " + coches.length + " opération" + (coches.length > 1 ? "s" : "");
}

function finRelCocher(i, on) { _finImp.ops[i].coche = on; finReleveApercu(); }
function finRelFiltre(f) { _finImp.filtre = f; finReleveApercu(); }
/* Coche ou décoche les lignes affichées (le filtre en cours) */
function finRelTout(on) {
  const I = _finImp;
  I.ops.forEach(o => {
    const vu = I.filtre === "aclasser" ? (o.coche && !o.cat) : I.filtre === "decoche" ? !o.coche : true;
    if (vu) o.coche = on;
  });
  finReleveApercu();
}

/* Catégorie choisie pour une ligne : aussi pour les autres lignes du même
   libellé que l'utilisateur n'a pas encore touchées */
function finRelCat(i, v) {
  const I = _finImp, o = I.ops[i];
  const p = v.indexOf("|");
  const cat = p < 0 ? "" : v.slice(0, p), sub = p < 0 ? "" : v.slice(p + 1);
  const poser = x => Object.assign(x, { cat: cat || null, sub: sub || null, comment: cat ? "toi" : "aucun",
                                        raison: cat ? "Choisie par toi" : "" });
  poser(o); o.parToi = true;
  const autres = I.ops.filter(x => x !== o && !x.parToi && x.cle && x.cle === o.cle && x.type === o.type);
  autres.forEach(poser);
  finReleveApercu();
  if (autres.length) showToastModern("Aussi pour " + (autres.length > 1 ? "les " + autres.length + " autres" : "l'autre") + " « " + o.libelle + " »", "ok");
}

/* Crée (à l'import) une catégorie que Pilote propose, et y range ses opérations */
function finRelCreer(nom) {
  _finImp.ops.forEach(o => {
    if (o.cat || !o.propose || o.propose.cat !== nom) return;
    Object.assign(o, { cat: o.propose.cat, sub: o.propose.sub || null, comment: "marchand", raison: o.propose.raison, creer: true });
  });
  finReleveApercu();
}

/* Source d'après le genre de l'opération, si l'utilisateur en a une qui y ressemble */
function _finRelSource(genre) {
  const motif = { carte: /\b(cb|carte)\b/, retrait: /\b(cb|carte|especes)\b/, prelevement: /prelev/,
                  virement: /virement/, cheque: /cheque|virement/ }[genre];
  const s = motif && F.sources.find(s => motif.test(finNorm(s.name)));
  return s ? s.id : _finImpSrc("");
}

function finReleveValider() {
  const I = _finImp;
  const ops = I ? I.ops.filter(o => o.coche) : [];
  if (!ops.length) return;
  const snap = finSnapshot();
  const maintenant = new Date().toISOString();
  let nAc = 0;
  ops.forEach(o => {
    const existait = !!o.cat && F.categories.some(c => c.type === o.type && finNorm(c.name) === finNorm(o.cat));
    const c = _finImpCat(o.type, o.cat || null);
    if (o.cat && !existait && o.creer && o.propose && o.propose.icone) c.icon = o.propose.icone;
    const tx = {
      id: finUid("tx"), date: o.date, amount: o.montant, label: o.libelle, type: o.type,
      categoryId: c.id, subcategoryId: o.cat ? _finImpSub(c, o.sub) : null, sourceId: _finRelSource(o.genre),
      note: o.devise ? "Payé en " + o.devise : "", createdAt: maintenant,
      releve: o.empreinte, libelleBanque: o.brut,
    };
    if (o.capture) tx.capture = true;
    if (!o.cat) { tx.aClasser = c.id; nAc++; }
    F.transactions.push(tx);
  });
  _finImp = null;
  closeOv("ov-fin-import");
  finPersist();
  finRefreshFilters();
  finRenderAll();
  if (typeof dashRender === "function") dashRender();
  const n = ops.length;
  finToastAnnuler(n + " opération" + (n > 1 ? "s" : "") + " importée" + (n > 1 ? "s" : "") +
                  (nAc ? ", dont " + nAc + " à classer" : ", toutes classées"), snap);
}

/* Tuile d'accueil et bandeau : la liste filtrée sur « À classer » */
async function finVoirAClasser() {
  if (typeof goTab === "function") goTab("fin-month");
  if (!_finBootstrapped && typeof finBootstrap === "function") await finBootstrap();
  finRefreshFilters();
  const per = document.getElementById("fin-filter-periode"), cat = document.getElementById("fin-filter-cat");
  if (per) per.value = "tout";
  if (cat) cat.value = "aclasser";
  finRenderTxList();
  const carte = document.getElementById("card-fin-tx");
  if (carte) carte.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ── Abonnements repérés (25/11/2026, docs/modules/comptes.md) ──
   Une dépense au même libellé, une fois par mois, au moins 3 mois de suite
   jusqu'au mois dernier, à ±5 jours du même jour et à ±10 % du même montant.
   Aucune règle à écrire : on Suit (récurrent « suivi », qui ne crée rien :
   l'opération arrive par l'import, sans doublon quand le prix change) ou on
   écarte (F.abonnementsIgnores, la question ne revient plus). Une fois
   suivi : hausse de prix et abonnement qui ne passe plus sont signalés. */
const FIN_ABO = { mois: 3, jours: 5, ecart: 0.10, disparuJours: 62, hausseJours: 45 };
function _finAboCle(label) { return finNorm(label).replace(/\s+/g, " "); }
function _finMoisIdx(iso) { return (+iso.slice(0, 4)) * 12 + (+iso.slice(5, 7)) - 1; }
function _finJoursDepuis(iso) { return Math.round((new Date() - _finParseISO(iso)) / 86400000); }

/* Les dépenses d'un récurrent, de la plus ancienne à la plus récente */
function _finAboTxs(r) {
  const cle = _finAboCle(r.label);
  return F.transactions.filter(t => t.type === "expense" && t.date &&
    (t.recurrenceId === r.id || _finAboCle(t.label) === cle)).sort((a, b) => a.date.localeCompare(b.date));
}

/* Récurrent suivi : son échéance passe au mois suivant, et son montant suit
   le dernier prix vu. Vrai si quelque chose a changé. */
function _finAboAvancer(r, today) {
  let change = false;
  const der = _finAboTxs(r).pop();
  if (der && Math.abs((Number(der.amount) || 0) - (Number(r.amount) || 0)) > 0.004) { r.amount = Number(der.amount); change = true; }
  let due = _finParseISO(r.nextDue);
  while (due <= today) { due = _finAdvanceDue(due, r); r.nextDue = _finDateToISO(due); change = true; }
  return change;
}

function finAboCandidats() {
  if (typeof F === "undefined" || !F) return [];
  const ign = new Set(F.abonnementsIgnores || []);
  const pris = new Set(F.recurrences.map(r => _finAboCle(r.label)));
  const auj = new Date(), ajIdx = auj.getFullYear() * 12 + auj.getMonth();
  const groupes = new Map();
  for (const t of F.transactions) {
    if (t.type !== "expense" || !t.date || t.recurrenceId || !(Number(t.amount) > 0)) continue;
    if (finEstEpargne(t.categoryId)) continue;   // un versement régulier n'est pas un abonnement
    const cle = _finAboCle(t.label);
    if (!cle || ign.has(cle) || pris.has(cle) || ajIdx - _finMoisIdx(t.date) > 13) continue;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(t);
  }
  const res = [];
  for (const [cle, txs] of groupes) {
    if (txs.length < FIN_ABO.mois) continue;
    const parMois = new Map();
    let double = false;
    for (const t of txs) {
      const m = _finMoisIdx(t.date);
      if (parMois.has(m)) double = true; else parMois.set(m, t);
    }
    if (double) continue;                    // plusieurs fois par mois : courses, essence…
    const mois = [...parMois.keys()].sort((a, b) => a - b);
    const dernier = mois[mois.length - 1];
    if (ajIdx - dernier > 1) continue;       // plus vu ni ce mois-ci ni le mois dernier
    let k = mois.length - 1;
    while (k > 0 && mois[k - 1] === mois[k] - 1) k--;
    const suite = mois.slice(k).map(m => parMois.get(m));
    if (suite.length < FIN_ABO.mois) continue;
    const jours = suite.map(t => +t.date.slice(8, 10)).sort((a, b) => a - b);
    const jour = jours[Math.floor(jours.length / 2)];
    if (jours.some(j => Math.abs(j - jour) > FIN_ABO.jours)) continue;
    const der = suite[suite.length - 1], montant = Number(der.amount);
    if (suite.some(t => Math.abs(Number(t.amount) - montant) > montant * FIN_ABO.ecart)) continue;
    res.push({ cle, label: der.label, montant, jour, n: suite.length, derniere: der.date,
               categoryId: der.categoryId, subcategoryId: der.subcategoryId || null, sourceId: der.sourceId });
  }
  return res.sort((a, b) => b.montant - a.montant);
}

/* Ce qui demande un coup d'œil sur les abonnements suivis */
function finAboAlertes() {
  if (typeof F === "undefined" || !F) return [];
  const res = [];
  for (const r of F.recurrences) {
    if (r.amountMode !== "suivi" || r.status === "paused") continue;
    const txs = _finAboTxs(r), der = txs[txs.length - 1], av = txs[txs.length - 2];
    if (!der) continue;
    const depuis = _finJoursDepuis(der.date);
    if (depuis > FIN_ABO.disparuJours) {
      if (r.disparuVu !== der.id) res.push({ r, genre: "disparu", der });
    } else if (av && Number(der.amount) > Number(av.amount) + 0.004 && depuis <= FIN_ABO.hausseJours && r.hausseVue !== der.id) {
      res.push({ r, genre: "hausse", der, avant: Number(av.amount), apres: Number(der.amount) });
    }
  }
  return res;
}

/* Total par mois des dépenses récurrentes actives (tuile, fenêtre) */
function finAboTotalMois() {
  const fact = { weekly: 52 / 12, quarterly: 1 / 3, yearly: 1 / 12 };
  return F.recurrences.filter(r => r.type === "expense" && r.status !== "paused")
    .reduce((s, r) => s + (Number(r.amount) || 0) * (fact[r.frequency] || 1), 0);
}

function _finAboTexteAlerte(a) {
  return a.genre === "hausse"
    ? `${_finEsc(a.r.label)} passe de ${finFmtAbs(a.avant)} à ${finFmtAbs(a.apres)} par mois.`
    : `${_finEsc(a.r.label)} n'est plus passé depuis le ${_finDateToFR(a.der.date)} : résilié ?`;
}

function finAboRenderBar() {
  const bar = document.getElementById("fin-abo-bar");
  if (!bar) return;
  const al = finAboAlertes(), cand = finAboCandidats();
  bar.hidden = !al.length && !cand.length;
  if (bar.hidden) { bar.innerHTML = ""; return; }
  const txt = al.length === 1 && !cand.length ? _finAboTexteAlerte(al[0])
    : cand.length && !al.length ? `Pilote a repéré <b>${cand.length}</b> dépense${cand.length > 1 ? "s" : ""} qui revien${cand.length > 1 ? "nent" : "t"} chaque mois.`
    : `Abonnements : <b>${cand.length + al.length}</b> chose${cand.length + al.length > 1 ? "s" : ""} à regarder.`;
  bar.innerHTML = `<i class="ph ph-repeat"></i> <span>${txt}</span> <button type="button" class="btn btn-ghost btn-sm" onclick="finAboOuvrir()">Voir</button>`;
}

function finAboOuvrir() {
  let ov = document.getElementById("ov-fin-abos");
  if (!ov) {
    ov = document.createElement("div");
    ov.className = "ov"; ov.id = "ov-fin-abos";
    ov.innerHTML = `<div class="modal" style="max-width:620px"><h2>Mes abonnements</h2>
      <div id="fin-abos-corps"></div>
      <div class="mact"><button type="button" class="btn btn-ghost" onclick="closeOv('ov-fin-abos');finOpenRecurrences()">Tous les récurrents</button>
        <button type="button" class="btn btn-primary" onclick="closeOv('ov-fin-abos')">Fermer</button></div></div>`;
    ov.addEventListener("click", e => { if (e.target === ov) closeOv("ov-fin-abos"); });
    document.body.appendChild(ov);
  }
  finAboRenderFenetre();
  openOvTop("ov-fin-abos");
}

function finAboRenderFenetre() {
  const corps = document.getElementById("fin-abos-corps");
  if (!corps) return;
  const cand = finAboCandidats(), al = finAboAlertes();
  const suivis = F.recurrences.filter(r => r.type === "expense" && r.status !== "paused");
  const ligne = (gauche, montant, actes) => `<div class="fin-abo-row"><div>${gauche}</div>
    <span class="fin-tx-amount expense">${montant}</span><div class="fin-abo-acts">${actes}</div></div>`;
  let h = `<p class="m-note" style="margin:0">Pilote repère les dépenses qui reviennent chaque mois (même libellé, à peu près le même jour et le même montant, ${FIN_ABO.mois} mois de suite). Suivre ne crée aucune opération : elles arrivent par tes relevés, et Pilote te prévient si le prix monte ou si l'abonnement ne passe plus.</p>`;
  if (al.length) {
    h += `<div class="fin-abo-sec">À vérifier</div>` + al.map((a, i) => ligne(
      `<div class="fin-rec-name">${_finAboTexteAlerte(a)}</div>`,
      "−" + finFmtAbs(a.genre === "hausse" ? a.apres : Number(a.r.amount) || 0),
      a.genre === "hausse"
        ? `<button type="button" class="btn btn-ghost btn-sm" onclick="finAboVu(${i})">J'ai vu</button>`
        : `<button type="button" class="btn btn-ghost btn-sm" onclick="finAboVu(${i})">Toujours actif</button>
           <button type="button" class="btn btn-primary btn-sm" onclick="finAboPause(${a.r.id})">Résilié</button>`)).join("");
  }
  if (cand.length) {
    h += `<div class="fin-abo-sec">Repérés dans tes dépenses</div>` + cand.map((c, i) => {
      const cat = finCatById(c.categoryId);
      return ligne(`<div class="fin-rec-name">${_finEsc(c.label)}</div>
        <div class="fin-rec-meta">${cat ? _finEsc(finCatIcon(cat) + " " + cat.name) + " · " : ""}vers le ${c.jour} du mois · ${c.n} mois de suite · dernier le ${_finDateToFR(c.derniere)}</div>`,
        "−" + finFmtAbs(c.montant),
        `<button type="button" class="btn btn-ghost btn-sm" onclick="finAboIgnorer(${i})">Pas un abonnement</button>
         <button type="button" class="btn btn-primary btn-sm" onclick="finAboSuivre(${i})">Suivre</button>`);
    }).join("");
  }
  h += `<div class="fin-abo-sec">Tes dépenses récurrentes · ${finFmtAbs(finAboTotalMois())} par mois</div>`;
  h += suivis.length ? suivis.map(r => ligne(`<div class="fin-rec-name">${_finEsc(r.label)}</div>
      <div class="fin-rec-meta">${_finFreqLabel(r)} · ${r.amountMode === "suivi" ? "suivi par les relevés" : r.amountMode === "fixed" ? "créé chaque mois" : "à valider"} · prochain le ${_finDateToFR(r.nextDue)}</div>`,
      "−" + finFmtAbs(Number(r.amount) || 0), "")).join("")
    : `<div class="fin-empty">Aucune pour l'instant.</div>`;
  corps.innerHTML = h;
}

function _finAboApres() {
  finPersist();
  finRenderAll();
  if (document.getElementById("ov-fin-abos")) finAboRenderFenetre();
  if (typeof dashRender === "function") dashRender();
}

function finAboSuivre(i) {
  const c = finAboCandidats()[i];
  if (!c) return;
  const r = { id: finUid("rec"), label: c.label, amount: c.montant, amountMode: "suivi", type: "expense",
              categoryId: c.categoryId, subcategoryId: c.subcategoryId, sourceId: c.sourceId, note: "",
              frequency: "monthly-dom", dayOfMonth: c.jour, startDate: c.derniere, status: "active",
              createdAt: new Date().toISOString() };
  r.nextDue = _finDateToISO(_finAdvanceDue(_finParseISO(c.derniere), r));
  F.recurrences.push(r);
  _finAboApres();
  showToastModern(c.label + " : suivi", "ok");
}

function finAboIgnorer(i) {
  const c = finAboCandidats()[i];
  if (!c) return;
  F.abonnementsIgnores = (F.abonnementsIgnores || []).concat(c.cle);
  _finAboApres();
}

function finAboVu(i) {
  const a = finAboAlertes()[i];
  if (!a) return;
  if (a.genre === "hausse") a.r.hausseVue = a.der.id; else a.r.disparuVu = a.der.id;
  _finAboApres();
}

function finAboPause(id) {
  const r = finRecById(id);
  if (!r) return;
  r.status = "paused";
  _finAboApres();
  showToastModern(r.label + " : mis en pause (Tous les récurrents pour le réactiver)", "ok");
}

async function dashVoirAbos() {
  if (!_finBootstrapped && typeof finBootstrap === "function") await finBootstrap();
  if (typeof F === "undefined" || !F) { showToastModern("Mes comptes n'est pas encore chargé", "warn"); return; }
  finAboOuvrir();
}

async function dashImporterReleve() {
  if (!_finBootstrapped && typeof finBootstrap === "function") await finBootstrap();
  if (typeof F === "undefined" || !F) { showToastModern("Mes comptes n'est pas encore chargé", "warn"); return; }
  const inp = document.getElementById("fin-import-fichier");
  finImportPrep(inp);
  inp.click();
}

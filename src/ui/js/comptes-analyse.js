/* Mes comptes : onglet « Analyse », où va l'argent (docs/modules/comptes.md). */
"use strict";

/* Un schéma de flux (revenus -> épargne, dépenses, reste), ce qui a changé par
   rapport à d'habitude, et ce que donnerait une dépense réduite puis placée.
   Tout vient de F.transactions ; l'épargne est une catégorie de dépense que
   l'utilisateur a cochée (c.epargne, finEstEpargne). */
let _faN = 1;            // durée affichée, en mois
let _faFin = null;       // dernier mois de la période (1er du mois)
let _faOuvert = null;    // catégorie ouverte dans le schéma
let _faAns = 10;
let _faTaux = 5;

const FA_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
                 "septembre", "octobre", "novembre", "décembre"];
const FA_LIGNE = 34;     // hauteur minimale d'une étiquette du schéma
const faEur = v => Math.round(v).toLocaleString("fr-FR") + "\u00a0€";
const faPct = v => Math.round(v * 100) + "\u00a0%";
const faMajuscule = s => s[0].toUpperCase() + s.slice(1);

/** La catégorie, ou « Sans catégorie » si elle n'existe plus. */
function faCat(id) {
  return finCatById(Number(id)) || { id: 0, name: "Sans catégorie", icon: "❔", color: "#8e8e93", subs: [] };
}

/** Moyennes par mois sur n mois finissant à `fin`. Seuls les mois où quelque
    chose est noté comptent. jMax : s'arrêter à ce jour de chaque mois. */
function faSomme(fin, n, jMax) {
  const r = { rev: {}, dep: {}, sub: {}, tr: 0, td: 0, te: 0 };
  const der = fin.getFullYear() * 12 + fin.getMonth(), vus = new Set();
  for (const t of F.transactions) {
    if (!t.date) continue;
    const [y, m, j] = t.date.split("-").map(Number), k = y * 12 + m - 1;
    if (k > der || k <= der - n) continue;
    vus.add(k);
    if (jMax && j > jMax) continue;
    const v = Number(t.amount) || 0, id = faCat(t.categoryId).id;
    if (t.type === "income") { r.rev[id] = (r.rev[id] || 0) + v; r.tr += v; continue; }
    const s = id + ":" + (t.subcategoryId || 0);
    r.dep[id] = (r.dep[id] || 0) + v;
    r.sub[s] = (r.sub[s] || 0) + v;
    if (finEstEpargne(id)) r.te += v; else r.td += v;
  }
  r.mois = vus.size;
  const q = vus.size || 1;
  for (const o of [r.rev, r.dep, r.sub]) for (const k in o) o[k] /= q;
  r.tr /= q; r.td /= q; r.te /= q;
  r.reste = r.tr - r.td - r.te;
  return r;
}

/** Les deux côtés du schéma. À droite : l'épargne, les cinq plus grosses
    dépenses (six s'il n'y en a pas plus), les autres réunies, puis ce qui reste. */
function faColonnes(r) {
  const ligne = ([id, v], coul) => { const c = faCat(id); return { id: c.id, v, nom: c.name, ico: finCatIcon(c), coul: coul || c.color || "#8e8e93" }; };
  const tri = (a, b) => b.v - a.v;
  const ep = Object.entries(r.dep).filter(([id, v]) => v > 0 && finEstEpargne(id)).map(e => ligne(e, "var(--accent)")).sort(tri);
  const dep = Object.entries(r.dep).filter(([id, v]) => v > 0 && !finEstEpargne(id)).map(e => ligne(e)).sort(tri);
  const petits = dep.length > 6 ? dep.splice(5) : [];
  const sorties = [...ep, ...dep];
  if (petits.length) sorties.push({ id: "petits", v: petits.reduce((a, b) => a + b.v, 0), nom: "Petites dépenses", ico: "📦", coul: "#8e8e93", dans: petits });
  const entrees = Object.entries(r.rev).filter(([, v]) => v > 0).map(e => ligne(e, "var(--b)")).sort(tri);
  if (r.reste >= 0.5) sorties.push({ id: "reste", v: r.reste, nom: "Il te reste", ico: "✅", coul: "var(--g)", fixe: true });
  if (r.reste <= -0.5) entrees.push({ id: "reserve", v: -r.reste, nom: "Pris sur tes réserves", ico: "⚠️", coul: "var(--r)" });
  return { entrees, sorties };
}

/** Un trait du schéma, d'épaisseur h, de (x1, y1) à (x2, y2). */
function faTrait(x1, y1, x2, y2, h, coul, cle) {
  const m = (x1 + x2) / 2;
  return `<path data-k="${_finEsc(cle)}" d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}V${y2 + h}C${m} ${y2 + h} ${m} ${y1 + h} ${x1} ${y1 + h}Z" fill="${_finEsc(coul)}" fill-opacity=".3"/>`;
}

/** Range une colonne sur la hauteur H : chaque élément a la place de son
    étiquette (FA_LIGNE), pour que deux noms ne se chevauchent jamais. */
function faRanger(items, H, k, milieu) {
  const pas = items.map(i => Math.max(i.v * k, FA_LIGNE) + 6), tot = pas.reduce((a, b) => a + b, 0);
  let y = milieu == null ? (H - tot) / 2 : Math.max(0, Math.min(H - tot, milieu - tot / 2));
  items.forEach((it, i) => { it.h = it.v * k; it.c = y + pas[i] / 2; y += pas[i]; });
}

function faSousCategories(r, o) {
  if (o.dans) return o.dans.map(d => ({ ...d }));
  return Object.entries(r.sub).filter(([k, v]) => v > 0 && k.split(":")[0] === String(o.id)).map(([k, v]) => {
    const s = finSubById(o.id, Number(k.split(":")[1]));
    return { id: "s" + k, v, nom: s ? s.name : "Sans sous-catégorie", ico: finSubIcon(s), coul: o.coul };
  }).sort((a, b) => b.v - a.v);
}

function faSchema(r) {
  const z = document.getElementById("fa-flux"), W = z.clientWidth;
  if (!W) return;
  const { entrees, sorties } = faColonnes(r);
  const tot = entrees.reduce((a, b) => a + b.v, 0);
  const ouvert = sorties.find(d => d.id === _faOuvert && !d.fixe);
  const subs = ouvert ? faSousCategories(r, ouvert) : [];
  const H = Math.max(400, 44 * Math.max(entrees.length, sorties.length, subs.length));
  let k = (H - 20) / tot;
  const place = l => l.reduce((a, i) => a + Math.max(i.v * k, FA_LIGNE) + 6, 0);
  while (Math.max(place(entrees), place(sorties), place(subs)) > H) k *= 0.98;
  const B = 9, x1 = Math.round(W * (ouvert ? 0.24 : 0.3)), x2 = Math.round(ouvert ? W * 0.66 : W - 262), x3 = W - 232;
  faRanger(entrees, H, k); faRanger(sorties, H, k);
  const hB = tot * k, yB = (H - hB) / 2;
  let traits = "", noms = "", y = yB;
  const barre = (x, i) => { const h = Math.max(2, i.h); return `<rect x="${x}" y="${i.c - h / 2}" width="${B}" height="${h}" rx="${Math.min(4, h / 2)}" fill="${_finEsc(i.coul)}"/>`; };
  const nom = (i, pos, part, clic) => {
    const open = clic && i.id === _faOuvert, t = clic ? "button" : "div";
    return `<${t} class="fa-n" data-k="${_finEsc(i.id)}"${clic ? ` type="button" aria-expanded="${open}" title="${open ? "Refermer" : "Voir le détail"}"` : ""} style="top:${i.c}px;${pos}">
      <span class="fin-ico">${_finEsc(i.ico)}</span><span class="fa-n-nom">${_finEsc(i.nom)}</span><b>${faEur(i.v)}</b>${part ? `<em>${faPct(i.v / part)}</em>` : ""}${clic ? `<i class="ph ph-caret-${open ? "left" : "right"}"></i>` : ""}</${t}>`;
  };
  for (const i of entrees) {
    traits += faTrait(B, i.c - i.h / 2, x1, y, i.h, i.coul, i.id) + barre(0, i); y += i.h;
    noms += nom(i, `left:${B + 4}px;max-width:${x1 - B - 8}px`, 0, false);
  }
  traits += `<rect x="${x1}" y="${yB}" width="${B}" height="${hB}" rx="4" fill="var(--txt2)"/>`;
  y = yB;
  for (const i of sorties) {
    traits += faTrait(x1 + B, y, x2, i.c - i.h / 2, i.h, i.coul, i.id) + barre(x2, i); y += i.h;
    noms += nom(i, ouvert ? `right:${W - x2 + 4}px` : `left:${x2 + B + 4}px`, tot, !i.fixe);
  }
  if (ouvert) {
    faRanger(subs, H, k, ouvert.c);
    y = ouvert.c - ouvert.h / 2;
    for (const i of subs) {
      traits += faTrait(x2 + B, y, x3, i.c - i.h / 2, i.h, i.coul, ouvert.id) + barre(x3, i); y += i.h;
      noms += nom(i, `left:${x3 + B + 4}px`, ouvert.v, false);
    }
  }
  z.innerHTML = `<svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Schéma : des revenus vers l'épargne et les dépenses">${traits}</svg>${noms}`;
  z.querySelectorAll("button.fa-n").forEach(b => b.addEventListener("click", () => {
    const cle = b.dataset.k, id = isNaN(cle) ? cle : Number(cle);
    _faOuvert = _faOuvert === id ? null : id;
    faSchema(r);
    const n = z.querySelector(`button[data-k="${cle}"]`);
    if (n) n.focus({ preventScroll: true });
  }));
  z.querySelectorAll(".fa-n").forEach(e => {
    e.addEventListener("mouseenter", () => {
      const vus = [...z.querySelectorAll("path")].filter(p => p.dataset.k === e.dataset.k);
      if (!vus.length) return;
      z.classList.add("survol");
      z.querySelectorAll("path").forEach(p => p.classList.toggle("vu", vus.includes(p)));
    });
    e.addEventListener("mouseleave", () => z.classList.remove("survol"));
  });
}

/* ── L'onglet ── */
function faRender() {
  const pane = document.getElementById("pane-fin-analyse");
  if (!F || !pane || !pane.classList.contains("active")) return;
  const auj = new Date(), ceMois = new Date(auj.getFullYear(), auj.getMonth(), 1);
  if (!_faFin) _faFin = ceMois;
  const cur = +_faFin === +ceMois, un = _faN === 1;
  const deb = new Date(_faFin.getFullYear(), _faFin.getMonth() - _faN + 1, 1);
  const nomMois = d => FA_MOIS[d.getMonth()];
  document.getElementById("fa-periode").textContent = un
    ? faMajuscule(nomMois(_faFin)) + " " + _faFin.getFullYear()
    : faMajuscule(nomMois(deb)) + (deb.getFullYear() !== _faFin.getFullYear() ? " " + deb.getFullYear() : "")
      + " à " + nomMois(_faFin) + " " + _faFin.getFullYear();
  document.querySelectorAll("#fa-duree button").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.n) === _faN)));
  document.getElementById("fa-suiv").disabled = cur;

  const r = faSomme(_faFin, _faN), vide = !(r.tr + r.td + r.te > 0);
  document.getElementById("fa-vide").innerHTML = vide
    ? `<div class="fin-empty">${pilouVide("pensif")}<br>Rien de noté sur cette période. Ajoute tes revenus et tes dépenses, ou importe un relevé, dans l'onglet Mois.</div>` : "";
  document.getElementById("fa-plein").hidden = vide;
  document.getElementById("fa-duo").hidden = vide;
  if (!vide) {
    const quand = !un ? "En moyenne, chaque mois" : cur ? "Depuis le 1er " + nomMois(_faFin) : "En " + nomMois(_faFin);
    document.getElementById("fa-phrase").innerHTML =
      `${quand}, tu as reçu <b>${faEur(r.tr)}</b>. Tu en as dépensé <b>${faEur(r.td)}</b>`
      + (r.te > 0 ? ` et mis <b>${faEur(r.te)}</b> de côté. ` : ". ")
      + (r.reste >= 0 ? `Il te reste <b class="c-g">${faEur(r.reste)}</b>.` : `Tu as pris <b class="c-r">${faEur(-r.reste)}</b> sur tes réserves.`);
    const epargne = F.categories.filter(c => finEstEpargne(c.id));
    const taux = [];
    if (r.tr > 0 && epargne.length) taux.push(["Taux d'épargne", r.te / r.tr]);
    if (r.tr > 0 && r.reste > 0) taux.push([epargne.length ? "Possible, en plaçant aussi ce qui reste" : "Taux d'épargne possible, en plaçant ce qui reste", (r.te + r.reste) / r.tr]);
    document.getElementById("fa-taux").innerHTML = taux.map(([l, v]) => `<div><span>${l}</span><strong>${faPct(v)}</strong></div>`).join("");
    document.getElementById("fa-ep").textContent = "Clique sur une catégorie pour voir son détail. "
      + (epargne.length ? "Compté comme épargne : " + epargne.map(c => c.name).join(", ") + "." : "Aucune catégorie n'est comptée comme épargne.");
    faSchema(r);
    faChangements(un && cur ? auj.getDate() : 0);
    faRetenir(r, un && cur ? auj.getDate() : 0);
  }
  faPostes(ceMois);
}

/** Écart avec la moyenne des six mois d'avant. Un mois en cours se compare à
    des mois arrêtés au même jour : sinon il aurait toujours l'air économe. */
function faChangements(jMax) {
  const box = document.getElementById("fa-change");
  const h = faSomme(new Date(_faFin.getFullYear(), _faFin.getMonth() - _faN, 1), 6, jMax);
  if (h.mois < 3) { box.innerHTML = `<div class="fin-empty">Il faut au moins trois mois plus anciens pour comparer.</div>`; return; }
  const r = faSomme(_faFin, _faN, jMax);
  const tout = [...new Set([...Object.keys(r.dep), ...Object.keys(h.dep)])].filter(id => !finEstEpargne(id))
    .map(id => ({ c: faCat(id), a: r.dep[id] || 0, b: h.dep[id] || 0 }))
    .sort((x, y) => Math.abs(y.a - y.b) - Math.abs(x.a - x.b));
  const gros = tout.filter(o => Math.abs(o.a - o.b) >= 5).slice(0, 5), nb = tout.length - gros.length;
  const memes = tout.slice(gros.length).every(o => Math.abs(o.a - o.b) < 5);
  box.innerHTML = `<p class="fa-note">Par rapport à ta moyenne des ${h.mois} mois d'avant${jMax ? ", arrêtée elle aussi au " + jMax + " du mois" : ""}.</p>`
    + gros.map(o => {
      const plus = o.a > o.b;
      return `<div class="fa-l"><span><span class="fin-ico">${_finEsc(finCatIcon(o.c))}</span> ${_finEsc(o.c.name)}<small>d'habitude ${faEur(o.b)}</small></span>
        <span>${faEur(o.a)}</span><span class="${plus ? "c-r" : "c-g"}">${faEur(Math.abs(o.a - o.b))} de ${plus ? "plus" : "moins"}</span></div>`;
    }).join("")
    + (nb ? `<div class="fa-l fa-l-reste"><span>${nb} autre${nb > 1 ? "s" : ""} catégorie${nb > 1 ? "s" : ""}</span><span></span><span>${memes ? "comme d'habitude" : "peu de changement"}</span></div>` : "");
}

function faRetenir(r, jours) {
  const l = [], dep = Object.entries(r.dep).filter(([id]) => !finEstEpargne(id)).sort((a, b) => b[1] - a[1]);
  const parNom = re => dep.filter(([id]) => re.test(faCat(id).name)).reduce((a, [, v]) => a + v, 0);
  if (dep.length && r.td > 0) l.push(["chart-pie-slice", `<b>${_finEsc(faCat(dep[0][0]).name)}</b> pèse le plus lourd : ${faPct(dep[0][1] / r.td)} de tes dépenses.`]);
  const abos = parNom(/^abonnement/i), toit = parNom(/logement|loyer|habitation/i);
  if (abos > 0) l.push(["repeat", `Tes <b>abonnements</b> coûtent ${faEur(abos)} par mois, soit ${faEur(abos * 12)} sur un an.`]);
  if (r.td - toit > 0) l.push(["calendar-blank", (toit ? "Hors logement, tu" : "Tu") + (jours
    ? ` as dépensé <b>${faEur((r.td - toit) / jours)} par jour</b> depuis le début du mois.`
    : ` dépenses <b>${faEur((r.td - toit) / 30.4)} par jour</b> en moyenne.`)]);
  if (r.reste > 0 && r.td > 0 && !jours) l.push(["piggy-bank", `Ce qui reste chaque mois couvre <b>${Math.round(r.reste / (r.td / 30.4))} jours</b> de dépenses.`]);
  document.getElementById("fa-retenir").innerHTML = l.map(([i, t]) => `<div class="fa-pt"><i class="ph ph-${i}"></i><span>${t}</span></div>`).join("");
}

/* ── Et si tu dépensais un peu moins ? ── */
/** Les dépenses qu'on peut réduire : sous-catégories d'au moins 10 € par mois
    sur les trois derniers mois complets, loyer et épargne à part. */
function faPostes(ceMois) {
  const r = faSomme(new Date(ceMois.getFullYear(), ceMois.getMonth() - 1, 1), 3);
  const sel = document.getElementById("fa-poste"), garde = sel.value;
  const postes = Object.entries(r.sub).map(([k, v]) => {
    const [c, s] = k.split(":").map(Number);
    const cat = faCat(c), sub = finSubById(c, s);
    return { k, v, c, nom: sub ? sub.name : cat.name };
  }).filter(o => o.v >= 10 && !finEstEpargne(o.c) && !/loyer/i.test(o.nom)).sort((a, b) => b.v - a.v);
  document.getElementById("card-fin-an-si").hidden = !postes.length;
  if (!postes.length) return;
  sel.innerHTML = postes.map(o => `<option value="${o.k}" data-v="${o.v}">${_finEsc(o.nom)} (${faEur(o.v)} par mois)</option>`).join("");
  const envie = postes.find(o => /restaurant|sortie|livraison/i.test(o.nom));
  const garder = postes.some(o => o.k === garde);
  if (garder) sel.value = garde; else if (envie) sel.value = envie.k;
  faSi(!garder);
}

function faSi(neuf) {
  const o = document.getElementById("fa-poste").selectedOptions[0], cur = document.getElementById("fa-montant");
  if (!o) return;
  cur.max = Math.max(5, Math.floor(Number(o.dataset.v) / 5) * 5);
  if (neuf) cur.value = Math.max(5, Math.round(cur.max * 0.6 / 5) * 5);
  const m = Number(cur.value), mois = _faAns * 12;
  const s = smProjeter(0, m, _faTaux, mois);   // même calcul que Simulateurs › Mon projet
  const fin = s[mois], verse = m * mois, an = new Date().getFullYear();
  document.getElementById("fa-montant-v").textContent = faEur(m);
  document.querySelectorAll("#fa-ans button").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.n) === _faAns)));
  const W = 560, H = 120;
  const ligne = f => s.map((v, i) => (i / mois * W).toFixed(1) + " " + (H - f(v, i) / fin * (H - 8)).toFixed(1)).join("L");
  document.getElementById("fa-si-res").innerHTML = `<div class="fa-gros">${faEur(fin)}</div>
    <p class="fa-note">dans ${_faAns} ans : ${faEur(verse)} que tu n'as pas dépensés, et ${faEur(fin - verse)} de gains.</p>
    <svg viewBox="0 0 ${W} ${H + 20}" role="img" aria-label="Courbe jusqu'à ${faEur(fin)} en ${an + _faAns}">
      <path d="M0 ${H}L${ligne(v => v)}L${W} ${H}Z" fill="var(--accent)" fill-opacity=".22"/>
      <path d="M0 ${H}L${ligne((v, i) => m * i)}L${W} ${H}Z" fill="var(--accent)" fill-opacity=".3"/>
      <path d="M${ligne(v => v)}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
      <g fill="var(--txt2)" font-size="12"><text y="${H + 16}">${an}</text><text x="${W}" y="${H + 16}" text-anchor="end">${an + _faAns}</text></g></svg>
    <p class="fa-note">Rien n'est garanti : un placement peut aussi baisser.</p>`;
}
function faDuree(n) { _faN = n; faRender(); }
function faBouger(d) { _faFin = new Date(_faFin.getFullYear(), _faFin.getMonth() + d, 1); faRender(); }
function faAns(n) { _faAns = n; faSi(); }
function faTaux(v) { _faTaux = Math.min(15, Math.max(0, Number(v) || 0)); faSi(); }

/* ── Ce qui est de l'épargne ── */
function faChoisirEpargne() {
  let ov = document.getElementById("ov-fin-epargne");
  if (!ov) {
    ov = document.createElement("div");
    ov.className = "ov"; ov.id = "ov-fin-epargne";
    ov.addEventListener("click", e => { if (e.target === ov) closeOv("ov-fin-epargne"); });
    document.body.appendChild(ov);
  }
  const deja = F.categories.some(c => c.type === "expense" && finNorm(c.name) === "epargne");
  ov.innerHTML = `<div class="modal fa-modal"><h2>Qu'est-ce qui est de l'épargne&#8239;?</h2>
    <p class="fa-note">L'argent de ces catégories est mis de côté : il ne compte plus comme dépensé, ici comme dans Mois et Année.</p>
    <div class="fa-choix-l">${finCatsOrdered("expense").map(c => `<label class="fa-choix"><input type="checkbox" ${finEstEpargne(c.id) ? "checked" : ""}
      onchange="faMarquerEpargne(${Number(c.id)},this.checked)"><span class="fin-ico">${_finEsc(finCatIcon(c))}</span>${_finEsc(c.name)}</label>`).join("")}</div>
    <div class="mact">${deja ? "" : `<button type="button" class="btn btn-ghost" onclick="faCreerEpargne()"><i class="ph ph-plus"></i> Créer la catégorie Épargne</button>`}
      <button type="button" class="btn btn-primary" onclick="closeOv('ov-fin-epargne')">Terminé</button></div></div>`;
  openOvTop("ov-fin-epargne");
}
function faMarquerEpargne(id, oui) {
  const c = finCatById(id);
  if (!c) return;
  if (oui) c.epargne = true; else delete c.epargne;
  finPersist(); finRenderAll();
  if (typeof dashRender === "function") dashRender();
}
function faCreerEpargne() {
  const id = finUid("cat");
  F.categories.push({ id, name: "Épargne", icon: "🌱", type: "expense", color: "#0d9488", epargne: true, subs: [] });
  faMarquerEpargne(id, true);
  faChoisirEpargne();
  showToastModern("Catégorie Épargne créée : range-y tes versements", "ok");
}

/* ── Tuile d'accueil « Où va ton argent » : le mois en cours ── */
function faTuile() {
  if (typeof F === "undefined" || !F) return null;
  const r = faSomme(new Date(), 1), { entrees, sorties } = faColonnes(r), tot = entrees.reduce((a, b) => a + b.v, 0);
  if (!tot) return null;
  const H = 84, k = (H - 3 * (sorties.length - 1)) / tot;
  let y = (H - tot * k) / 2, c = 0, p = `<rect y="${y}" width="8" height="${tot * k}" rx="3" fill="var(--b)"/>`;
  for (const d of sorties) {
    const h = d.v * k;
    p += faTrait(8, y, 232, c, h, d.coul, "") + `<rect x="232" y="${c}" width="8" height="${Math.max(1.5, h)}" rx="${Math.min(2, h / 2)}" fill="${_finEsc(d.coul)}"/>`;
    y += h; c += h + 3;
  }
  const reste = r.reste >= 0 ? "il te reste " + faEur(r.reste) : faEur(-r.reste) + " pris sur tes réserves";
  return { lbl: "Où va ton argent en " + FA_MOIS[new Date().getMonth()], val: r.te > 0 && r.tr > 0 ? faPct(r.te / r.tr) : faEur(r.td),
           sub: (r.te > 0 && r.tr > 0 ? "mis de côté, " : "dépensés, ") + reste, go: "Voir l'analyse",
           viz: `<svg class="fa-mini" viewBox="0 0 240 ${H}" aria-hidden="true">${p}</svg>` };
}

/* Le schéma se dessine à la largeur de la fenêtre */
let _faRedim = 0;
window.addEventListener("resize", () => { clearTimeout(_faRedim); _faRedim = setTimeout(faRender, 120); });

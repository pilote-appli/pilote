/* Champ « trouver un titre par son nom », partagé par Simulateurs et les courbes du PEA et des CTO. */
"use strict";

/* Le serveur cherche dans le catalogue livré avec Pilote (GET /titres, tout de
   suite), puis chez Yahoo si le catalogue a peu de réponses. Un titre choisi :
   { s: "CW8.PA", n: "Amundi MSCI World Swap UCITS ETF EUR Acc" }. */

/** Nom raccourci pour une puce ou une légende. « Dist » reste : c'est ce qui
    distingue deux parts d'un même ETF. */
function rtNomCourt(n) {
  const dist = /\bdist\b|\(dist\)/i.test(n || "");
  const court = String(n || "")
    .replace(/\(\s*(acc|dist|eur|usd|c|d)\s*\)/gi, " ")
    .replace(/\b(UCITS|ETF|ETC|ETP|EUR|USD|Acc|Dist|1C|1D|S\.?A\.?|SE|N\.?V\.?|Inc\.?|Corp(oration)?|plc)(?=\s|$|\))/gi, " ")
    .replace(/\(\s*\)/g, " ").replace(/[\s,–-]+$/g, "").replace(/\s{2,}/g, " ").trim();
  return (court || String(n || "")) + (dist ? " Dist" : "");
}

/** Les cryptos du catalogue de Pilote, absentes du serveur. */
function _rtCryptos(q) {
  const m = q.toLowerCase();
  if (m.length < 2) return [];
  return CRYPTO_CATALOGUE.filter(c => c.nom.toLowerCase().startsWith(m) || c.sym.toLowerCase() === m)
    .map(c => ({ symbol: c.ticker, nom: c.nom, genre: "crypto", place: "" }));
}

const RT_GENRES = { action: "Action", etf: "ETF", etc: "Matière première", etn: "ETN", crypto: "Crypto" };
let _rtNum = 0;

/** Dessine le champ dans `hote`. opts : placeholder, choisir({s, n}). */
function rtChamp(hote, opts) {
  const id = "rt-" + (++_rtNum);
  hote.innerHTML = `<div class="rt">
      <i class="ph ph-magnifying-glass" aria-hidden="true"></i>
      <input type="text" class="rt-in" role="combobox" aria-expanded="false" aria-autocomplete="list"
        aria-controls="${id}" aria-label="Chercher un titre par son nom" autocomplete="off" spellcheck="false"
        placeholder="${escHtml(opts.placeholder || "Nom, ticker ou ISIN")}">
      <div class="rt-liste" id="${id}" role="listbox" hidden></div>
    </div>`;
  const inp = hote.querySelector("input"), liste = hote.querySelector(".rt-liste");
  let res = [], actif = -1, seq = 0, minuteur = null;

  const fermer = () => { liste.hidden = true; inp.setAttribute("aria-expanded", "false"); inp.removeAttribute("aria-activedescendant"); };
  const choisir = r => {
    seq++; clearTimeout(minuteur);
    inp.value = ""; res = []; actif = -1; fermer();
    opts.choisir({ s: r.symbol, n: r.nom });
    inp.focus();
  };
  const marquer = i => {
    actif = i;
    liste.querySelectorAll(".rt-item").forEach((el, k) => {
      el.setAttribute("aria-selected", k === i ? "true" : "false");
      if (k === i) { el.scrollIntoView({ block: "nearest" }); inp.setAttribute("aria-activedescendant", el.id); }
    });
  };
  const dessiner = (attente, panne) => {
    liste.innerHTML = res.map((r, i) => `<div class="rt-item" role="option" id="${id}-${i}" data-i="${i}" aria-selected="false">
        <span class="rt-nom">${escHtml(r.nom)}</span>
        <span class="rt-sous">${escHtml([r.symbol.replace(/\.[A-Z]+$|-EUR$/, ""), RT_GENRES[r.genre], r.place].filter(Boolean).join(" · "))}</span>
      </div>`).join("")
      + (attente ? `<div class="rt-info">Recherche en ligne…</div>`
         : panne ? `<div class="rt-info">La recherche ne répond pas. Réessaie dans un instant.</div>`
         : !res.length ? `<div class="rt-info">Aucun titre coté en euros à ce nom.</div>` : "");
    liste.hidden = false;
    inp.setAttribute("aria-expanded", "true");
    marquer(res.length ? Math.max(0, Math.min(actif, res.length - 1)) : -1);
  };
  const demander_ = async (q, web) => {
    const r = await fetch(`http://127.0.0.1:${_PEA_PORT}/titres?q=${encodeURIComponent(q)}${web ? "&web=1" : ""}`, { cache: "no-store" });
    const d = await r.json();
    if (!d.ok) throw new Error("titres");
    return d.results || [];
  };
  const chercher = async (q, moi) => {
    const cryptos = _rtCryptos(q);
    const avec = l => cryptos.concat(l.filter(x => !cryptos.some(c => c.symbol === x.symbol)));
    let panne = false;
    try { const l = await demander_(q, false); if (moi !== seq) return; res = avec(l); }
    catch (e) { panne = true; res = cryptos; }
    if (moi !== seq) return;
    if (panne || res.length >= 5) { dessiner(false, panne); return; }
    dessiner(true);
    await new Promise(ok => setTimeout(ok, 350));     // on tape encore : pas d'appel à Yahoo
    if (moi !== seq) return;
    try { const l = await demander_(q, true); if (moi !== seq) return; res = avec(l); } catch (e) {}
    if (moi === seq) dessiner(false);
  };

  inp.addEventListener("input", () => {
    const q = inp.value.trim(), moi = ++seq;
    clearTimeout(minuteur);
    actif = -1;
    if (q.length < 2) { fermer(); return; }
    minuteur = setTimeout(() => chercher(q, moi), 120);
  });
  inp.addEventListener("keydown", e => {
    if (liste.hidden) return;
    if (e.key === "ArrowDown" && res.length) { e.preventDefault(); marquer((actif + 1) % res.length); }
    else if (e.key === "ArrowUp" && res.length) { e.preventDefault(); marquer((actif - 1 + res.length) % res.length); }
    else if (e.key === "Enter" && res[actif]) { e.preventDefault(); choisir(res[actif]); }
    else if (e.key === "Escape") { e.stopPropagation(); fermer(); }
  });
  inp.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== inp) fermer(); }, 0));
  liste.addEventListener("mousedown", e => e.preventDefault());    // garder le focus dans le champ
  liste.addEventListener("click", e => {
    const el = e.target.closest(".rt-item");
    if (el) choisir(res[+el.dataset.i]);
  });
  return inp;
}

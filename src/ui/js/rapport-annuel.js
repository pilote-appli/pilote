/* Rapport annuel du PEA, à imprimer. */
"use strict";

/* ─── Rapport annuel ─── */
function renderReportYears() {
  const sel = document.getElementById("cfg-report-year");
  if (!sel) return;
  const years = new Set();
  (S.transactions || []).forEach(t => { if (t.date) years.add(t.date.slice(0,4)); });
  (S.depots      || []).forEach(d => { if (d.date) years.add(d.date.slice(0,4)); });
  if (years.size === 0) years.add(new Date().getFullYear().toString());
  const sorted = [...years].sort().reverse();
  sel.innerHTML = sorted.map(y => `<option value="${y}">${y}</option>`).join("");
}

function openAnnualReport() {
  const year = (document.getElementById("cfg-report-year") || {}).value || new Date().getFullYear().toString();
  // Calculs
  const depots = (S.depots||[]).filter(d => (d.date||"").startsWith(year));
  const txs    = (S.transactions||[]).filter(t => (t.date||"").startsWith(year));
  const divs   = (S.divReceived||[]).filter(d => (d.date||"").startsWith(year));
  const totDep = depots.reduce((s,x)=>s+(x.amount||0),0);
  const totDiv = divs.reduce((s,x)=>s+(x.montant||0),0);
  const totFee = txs.reduce((s,x)=>s+(x.frais||0),0);
  const nbAch  = txs.filter(t=>t.type==="Achat").length;
  const nbVent = txs.filter(t=>t.type==="Vente").length;
  // PV realisees sur ventes de l'annee
  const totPv  = txs.filter(t=>t.type==="Vente").reduce((s,t)=>{
    const pv = (typeof pvAtSale === "function") ? pvAtSale(t) : null;
    return s + (pv || 0);
  }, 0);
  const valNow = (S.positions||[]).reduce((s,p)=>{
    const e = computePos(p); return e.val != null ? s + e.val : s;
  }, 0);
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Rapport annuel ${year} — ${S.prenom || "Pilote"}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: Arial, Helvetica, sans-serif; color:#18181b; max-width:780px; margin:auto; }
  h1 { font-size:24px; border-bottom:3px solid ${getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c026d3"}; padding-bottom:6px; }
  h2 { font-size:14px; margin-top:24px; color:#71717a; text-transform:uppercase; letter-spacing:.08em }
  .kpi { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; margin:14px 0 }
  .kpi-card { border:1px solid #e5e7eb; border-radius:8px; padding:12px; }
  .kpi-lbl { font-size:10px; color:#71717a; text-transform:uppercase; letter-spacing:.07em }
  .kpi-val { font-size:20px; font-weight:700; margin-top:4px }
  .pos { color:#16a34a } .neg { color:#dc2626 }
  table { width:100%; border-collapse:collapse; font-size:12px; margin:8px 0 }
  th,td { padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:right }
  th:first-child, td:first-child { text-align:left }
  th { color:#71717a; font-size:10px; text-transform:uppercase }
  .ftr { margin-top:32px; font-size:10px; color:#9ca3af; text-align:center }
  @media print { .noprint { display:none } }
</style></head><body>
<h1>Rapport annuel ${year}</h1>
<p style="color:#71717a;font-size:13px">${S.prenom||"—"} · ${S.banque||"—"} · PEA ouvert le ${S.ouverture || "—"}</p>

<h2>Synthèse</h2>
<div class="kpi">
  <div class="kpi-card"><div class="kpi-lbl">Versements ${year}</div><div class="kpi-val">${totDep.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</div></div>
  <div class="kpi-card"><div class="kpi-lbl">Dividendes reçus</div><div class="kpi-val pos">${totDiv.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</div></div>
  <div class="kpi-card"><div class="kpi-lbl">Frais cumulés</div><div class="kpi-val">${totFee.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</div></div>
  <div class="kpi-card"><div class="kpi-lbl">Plus-value sur ventes</div><div class="kpi-val ${totPv>=0?'pos':'neg'}">${(totPv>=0?'+':'')}${totPv.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</div></div>
  <div class="kpi-card"><div class="kpi-lbl">Achats / Ventes</div><div class="kpi-val">${nbAch} · ${nbVent}</div></div>
  <div class="kpi-card"><div class="kpi-lbl">Valeur portefeuille (au ${new Date().toLocaleDateString("fr-FR")})</div><div class="kpi-val">${valNow.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</div></div>
</div>

<h2>Versements ${year}</h2>
<table><thead><tr><th>Date</th><th>Montant</th><th>Note</th></tr></thead><tbody>
${depots.length ? depots.sort((a,b)=>a.date.localeCompare(b.date)).map(d=>`<tr><td>${dateCourte(d.date)}</td><td>${(d.amount||0).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</td><td>${escHtml(d.note)}</td></tr>`).join("") : '<tr><td colspan="3" style="text-align:center;color:#9ca3af">Aucun versement</td></tr>'}
</tbody></table>

<h2>Transactions ${year}</h2>
<table><thead><tr><th>Date</th><th>Type</th><th>Actif</th><th>Qté</th><th>Cours</th><th>Frais</th><th>Montant</th></tr></thead><tbody>
${txs.length ? txs.sort((a,b)=>a.date.localeCompare(b.date)).map(t=>`<tr><td>${dateCourte(t.date)}</td><td>${escHtml(t.type)}</td><td>${escHtml(t.asset)}</td><td>${t.qty}</td><td>${(t.cours||0).toFixed(3)} €</td><td>${(t.frais||0).toFixed(2)} €</td><td>${((t.cours||0)*(t.qty||0)).toFixed(2)} €</td></tr>`).join("") : '<tr><td colspan="7" style="text-align:center;color:#9ca3af">Aucune transaction</td></tr>'}
</tbody></table>

<h2>Dividendes reçus ${year}</h2>
<table><thead><tr><th>Date</th><th>Actif</th><th>Qté</th><th>Div / part</th><th>Montant</th></tr></thead><tbody>
${divs.length ? divs.sort((a,b)=>a.date.localeCompare(b.date)).map(d=>`<tr><td>${dateCourte(d.date)}</td><td>${escHtml(d.ticker)}</td><td>${d.qty}</td><td>${(d.ppa||0).toFixed(2)} €</td><td>${(d.montant||0).toFixed(2)} €</td></tr>`).join("") : '<tr><td colspan="5" style="text-align:center;color:#9ca3af">Aucun dividende</td></tr>'}
</tbody></table>

<div class="ftr">Pilote — Rapport généré le ${new Date().toLocaleDateString("fr-FR")} à ${new Date().toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}</div>
<div class="noprint" style="text-align:center;margin-top:20px">
  <button onclick="window.print()" style="padding:10px 20px;font-size:14px;cursor:pointer;background:${getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c026d3"};color:#fff;border:0;border-radius:6px"><i class="ph ph-printer"></i> Imprimer / Sauvegarder en PDF</button>
</div>
</body></html>`;
  // Affichage dans un overlay interne avec iframe (pywebview ne supporte pas window.open)
  let ov = document.getElementById("ov-report");
  if (ov) ov.remove();
  ov = document.createElement("div");
  ov.id = "ov-report";
  ov.style.cssText = "position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,0.5);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px";
  ov.innerHTML = `
    <div style="width:100%;max-width:900px;display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;color:#fff">
      <div style="font-weight:700;font-size:14px"><i class="ph ph-file-text"></i> Rapport annuel ${year}</div>
      <div style="display:flex;gap:8px">
        <button id="rep-print" class="btn btn-primary btn-sm"><i class="ph ph-printer"></i> Imprimer / Sauvegarder en PDF</button>
        <button id="rep-close" class="btn btn-ghost btn-sm" style="background:rgba(255,255,255,0.15);color:#fff;border-color:rgba(255,255,255,0.2)">Fermer</button>
      </div>
    </div>
    <iframe id="rep-frame" style="width:100%;max-width:900px;flex:1;background:#fff;border:0;border-radius:8px;box-shadow:0 20px 60px rgba(0,0,0,0.5)"></iframe>`;
  document.body.appendChild(ov);
  const frame = ov.querySelector("#rep-frame");
  // srcdoc charge l'HTML directement dans l'iframe (pas de window.open)
  frame.srcdoc = html;
  ov.querySelector("#rep-print").onclick = () => _rapportImprimer(frame, html, "Pilote_rapport_" + year);
  ov.querySelector("#rep-close").onclick = () => ov.remove();
  // Fermer aussi en cliquant le fond
  ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
}

/** Imprime (ou enregistre en PDF) la page d'une iframe de rapport : le
    rapport annuel, le bilan de la semaine. */
async function _rapportImprimer(frame, html, nom) {
  // Mac : pywebview n'imprime que la page principale, pas cette iframe. Le
  // rapport s'ouvre donc dans le navigateur, où ⌘P l'imprime ou en fait un PDF.
  // Linux : même chemin (WebKitGTK, impression de l'iframe non essayée)
  if (EST_MAC || EST_LINUX) {
    const r = await pywebview.api.ouvrir_rapport(html, nom);
    if (r && r.ok) showToastModern("Rapport ouvert dans ton navigateur : " + (EST_MAC ? "⌘P" : "Ctrl+P") + " pour l'imprimer ou l'enregistrer en PDF", "ok");
    else showToastModern("Ouverture du rapport impossible : " + ((r && r.error) || ""), "err");
    return;
  }
  try {
    // Imprime UNIQUEMENT le contenu de l'iframe (popup d'impression Windows)
    frame.contentWindow.focus();
    frame.contentWindow.print();
  } catch(e) { showToastModern("Erreur d'impression : " + e.message, "err"); }
}

/* Thème, dessin de Pilou et ses tenues, couleur d'accent, taille de l'affichage (docs/design-carnet.md). */
"use strict";

/* ─── Theme clair / sombre ─── */
function applyTheme(t) {
  // t = "light" | "dark" (anciennes valeurs "auto" -> on map en "light")
  const actual = (t === "dark") ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", actual);
}

function setThemePref(t) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.theme = t;
  applyTheme(t);
  // marque le bouton actif dans Parametres
  document.querySelectorAll("[data-theme-btn]").forEach(b => {
    b.classList.toggle("btn-primary", b.dataset.themeBtn === t);
  });
  persist();
  // Sauvegarde immediate via API dediee
  if (window.pywebview && window.pywebview.api && window.pywebview.api.save_ui_prefs) {
    window.pywebview.api.save_ui_prefs(S.uiPrefs).catch(()=>{});
  }
}

function _wireThemeButtons() {
  const cur = (S.uiPrefs && S.uiPrefs.theme) || "light";
  document.querySelectorAll("[data-theme-btn]").forEach(b => {
    b.classList.toggle("btn-primary", b.dataset.themeBtn === cur);
    b.onclick = () => setThemePref(b.dataset.themeBtn);
  });
  applyPilou(S.uiPrefs && S.uiPrefs.pilou);
  document.querySelectorAll("[data-pilou-btn]").forEach(b => {
    b.onclick = () => setPilouPref(b.dataset.pilouBtn === "on");
  });
}

/* ─── Style : Verre seul (16/11/2026, décidé avec Arthur) ───
   Le choix Verre / Carnet (Paramètres › Général › Style, 03/11/2026) est
   retiré : la classe « verre » posée sur <html> ne s'enlève plus. Une
   ancienne préférence S.uiPrefs.design est ignorée (docs/design-carnet.md). */

/* ─── Pilou, la mascotte (11/11/2026, décidé avec Arthur) ───
   Ourson à la couleur d'accent, lunettes d'aviateur sur les yeux, sans écharpe
   ni nom écrit. Visible par défaut, propre à chaque utilisateur
   (S.uiPrefs.pilou === false le masque, classe « sans-pilou » sur <html>).
   Humeurs : content, salut, joyeux, pensif, endormi, inquiet (14/11/2026 : la
   bourse du jour baisse, voir homePilouBourse).
   Tenues (17/11/2026, choisies par Arthur) : une par section, PILOU_TENUES.
   Les tissus sont des couleurs fixes ; le pelage suit toujours l'accent. */
const PL_OR = "#c79a55";   // la monture des lunettes : cravate, pochette, boutons
const _plVeste = (tissu, revers, chemise) =>
  '<rect x="40" y="130" width="120" height="90" fill="' + tissu + '"/>'
  + '<path d="M78 140 L122 140 L100 192 Z" fill="' + (chemise || "#fff") + '"/>'
  + '<path d="M70 140 L92 140 L100 192 L83 172 L90 165 Z M130 140 L108 140 L100 192 L117 172 L110 165 Z" fill="' + revers + '"/>'
  + '<path d="M100 190 V212" stroke="' + revers + '" stroke-width="1.6"/>';
const _plCravate = (c, d) => '<path d="M95 155 L105 155 L103 162 L97 162 Z" fill="' + d + '"/>'
  + '<path d="M97 162 L103 162 L106.5 181 L100 188 L93.5 181 Z" fill="' + c + '"/>';
/* corps : dans la silhouette du ventre ; dessus : par-dessus (cravate,
   stéthoscope) ; tete : chapeau, bandeau, crayon ; manche + poignet : les bras
   habillés, sinon bras nus (eponge : poignets éponge) */
const PILOU_TENUES = {
  costard: { manche: "#33363f",
    corps: _plVeste("#33363f", "#24262d"),
    dessus: _plCravate(PL_OR, "#a67c3c") + '<circle cx="100" cy="196" r="2.8" fill="#24262d"/>'
      + '<path d="M120 170 L134 168" stroke="#24262d" stroke-width="2" stroke-linecap="round"/>'
      + '<path d="M122 169 l3 -6 l3 5 l3 -5 l2 5" fill="' + PL_OR + '"/>' },
  sport: { eponge: "#fff",
    corps: '<rect x="40" y="130" width="120" height="90" fill="#0f9f9a"/><ellipse class="pl-b" cx="100" cy="146" rx="20" ry="14"/>'
      + '<path d="M40 178 H160" stroke="#fff" stroke-width="6"/><path d="M40 186 H160" stroke="' + PL_OR + '" stroke-width="3"/>',
    tete: '<path d="M50 62 Q100 48 150 62 L155 75 Q100 61 45 75 Z" fill="#fff"/><path d="M48 68.5 Q100 54.5 152 68.5" stroke="#0f9f9a" stroke-width="3" fill="none"/>' },
  sante: { manche: "#f4f6f8", poignet: "#dfe4ea",
    corps: '<rect x="40" y="130" width="120" height="90" fill="#f4f6f8"/><path d="M80 140 L120 140 L100 196 Z" fill="#7cc4d6"/>'
      + '<path d="M72 140 L92 140 L100 196 L84 174 L90 166 Z M128 140 L108 140 L100 196 L116 174 L110 166 Z" fill="#dfe4ea"/>'
      + '<path d="M100 194 V212" stroke="#c9d0d8" stroke-width="1.6"/>'
      + '<rect x="118" y="176" width="16" height="12" rx="2" fill="none" stroke="#c9d0d8" stroke-width="1.6"/>'
      + '<path d="M123 176 v-7" stroke="#3b6fd8" stroke-width="2.4" stroke-linecap="round"/>',
    dessus: '<ellipse cx="100" cy="174" rx="51" ry="33" fill="none" stroke="#d3d9e1" stroke-width="2"/>'
      + '<path d="M80 150 Q78 172 96 178 M120 150 Q122 172 104 178 M96 178 Q100 181 104 178 M100 180 V186" fill="none" stroke="#4a505c" stroke-width="3.2" stroke-linecap="round"/>'
      + '<circle cx="100" cy="190" r="5.5" fill="#cfd5dd" stroke="#8a929e" stroke-width="1.6"/>' },
  gilet: { manche: "#2c3e63", poignet: "#d6e6f7",
    corps: '<rect x="40" y="130" width="120" height="90" fill="#2c3e63"/><path d="M80 140 L120 140 L100 192 Z" fill="#d6e6f7"/>'
      + '<path d="M40 204 H160" stroke="#24344f" stroke-width="5"/>',
    dessus: '<path d="M86 150 L100 160 L96 149 Z M114 150 L100 160 L104 149 Z" fill="#fff"/>'
      + '<circle cx="100" cy="197" r="2.6" fill="' + PL_OR + '"/><circle cx="100" cy="206" r="2.6" fill="' + PL_OR + '"/>',
    tete: '<g transform="rotate(-28 146 40)"><rect x="128" y="36" width="38" height="7" rx="1.5" fill="#f2c14e"/>'
      + '<rect x="128" y="36" width="7" height="7" fill="#e88b9a"/><rect x="134" y="36" width="3" height="7" fill="#b9bec7"/>'
      + '<path d="M166 36 L174 39.5 L166 43 Z" fill="#e8c9a0"/><path d="M171.5 38.3 L174 39.5 L171.5 40.7 Z" fill="#2a1822"/></g>' },
  peignoir: { manche: "#8e2b45", poignet: "#b0506a",
    corps: '<rect x="40" y="130" width="120" height="90" fill="#8e2b45"/><path class="pl-l" d="M84 140 L116 140 L100 182 Z"/>'
      + '<path d="M72 138 L88 138 L104 186 L96 190 Z M128 138 L112 138 L100 182 L94 178 Z" fill="#b0506a"/>'
      + '<path d="M40 186 H160" stroke="#6e1f34" stroke-width="7"/>',
    dessus: '<path d="M112 186 l10 14 M114 186 l4 17" stroke="#6e1f34" stroke-width="5" stroke-linecap="round"/><circle cx="112" cy="186" r="5" fill="#6e1f34"/>' },
  reporter: { manche: "#c8a979", poignet: "#b0915f",
    corps: _plVeste("#c8a979", "#b0915f") + '<path d="M40 184 H160" stroke="#9c7d4b" stroke-width="6"/>',
    dessus: _plCravate("#5a4632", "#45362a") + '<rect x="94" y="180" width="12" height="9" rx="2" fill="none" stroke="' + PL_OR + '" stroke-width="2"/>'
      + '<circle cx="80" cy="172" r="2.4" fill="#8a6c3e"/><circle cx="120" cy="172" r="2.4" fill="#8a6c3e"/>',
    tete: '<path d="M62 50 Q58 18 82 14 Q100 22 118 14 Q142 18 138 50 Z" fill="#8a7458"/>'
      + '<path d="M62 40 Q100 36 138 40 L138 50 L62 50 Z" fill="#3e3226"/><ellipse cx="100" cy="51" rx="62" ry="9" fill="#7a6549"/>' },
};
/* Tenues du 20/11/2026, choisies par Arthur sur planche : une par mois dans
   l'Agenda (le mois affiché), le plâtre dans Sports pendant une blessure en
   cours, le coach dans Montres. Champs en plus : fond (derrière tout), pieds
   (par-dessus les pieds), brasG (remplace le bras gauche), devant (objet
   tenu, après les bras ; PL_PATTE_D redessine la patte droite qui le serre). */
const PL_PATTE_D = '<ellipse class="pl-d" cx="152.5" cy="190" rx="9.5" ry="7.5"/>';
const _plTissu = c => '<rect x="40" y="130" width="120" height="90" fill="' + c + '"/>';
const _plFleur = (x, y, c, r) => {
  let s = "";
  for (let i = 0; i < 5; i++) { const a = i * 72 * Math.PI / 180 - Math.PI / 2;
    s += '<circle cx="' + (x + Math.cos(a) * r).toFixed(1) + '" cy="' + (y + Math.sin(a) * r).toFixed(1) + '" r="' + r + '" fill="' + c + '"/>'; }
  return s + '<circle cx="' + x + '" cy="' + y + '" r="' + (r * .62).toFixed(1) + '" fill="#fff3b8"/>';
};
const _plGoutte = (x, y) => '<path d="M' + x + ' ' + y + ' q-4 6 0 8.5 q4 -2.5 0 -8.5z" fill="#7fb2e8"/>';
const _plNote = (x, y) => '<ellipse class="pl-air" cx="' + x + '" cy="' + y + '" rx="5.5" ry="4.2" transform="rotate(-20 ' + x + ' ' + y + ')"/>'
  + '<path d="M' + (x + 4.8) + ' ' + (y - 1) + ' V' + (y - 22) + ' q6 3 9 10" fill="none" style="stroke:var(--accent)" stroke-width="2.4" stroke-linecap="round"/>';
const _plBonbon = (x, y, c, r) => '<g transform="rotate(' + (r || 0) + ' ' + x + ' ' + y + ')"><path d="M' + (x - 5) + ' ' + y + ' l-5 -4 v8 z M' + (x + 5) + ' ' + y + ' l5 -4 v8 z" fill="' + c + '"/>'
  + '<ellipse cx="' + x + '" cy="' + y + '" rx="6" ry="4.5" fill="' + c + '"/><path d="M' + (x - 2) + ' ' + (y - 2) + ' q2 -1 4 0" stroke="#fff" stroke-width="1.2" fill="none" opacity=".7"/></g>';
const _plSucette = (x, y, c) => '<path d="M' + x + ' ' + y + ' v14" stroke="#f4efe8" stroke-width="2.2"/><circle cx="' + x + '" cy="' + y + '" r="6" fill="' + c + '"/>'
  + '<path d="M' + (x - 3) + ' ' + y + ' a3 3 0 1 1 3 3" stroke="#fff" stroke-width="1.4" fill="none"/>';
const _plCoeur = (x, y) => '<path d="M' + x + ' ' + y + ' c-2 -3 -6 0 -3 3 l3 3 l3 -3 c3 -3 -1 -6 -3 -3z" fill="#e05a7a"/>';
const _plPetitesFleurs = () => {
  let s = "", i = 0; const c = ["#fff4e8", "#ffd34d", "#ff9cc2", "#7fe0c0"];
  for (let y = 146; y <= 212; y += 10) for (let x = 44 + (y % 20 ? 6 : 0); x <= 158; x += 12) {
    s += i % 3 === 2 ? '<ellipse cx="' + x + '" cy="' + y + '" rx="1.6" ry="3.2" fill="#1f9d63" transform="rotate(35 ' + x + ' ' + y + ')"/>' : _plFleur(x, y, c[i % 4], 1.7);
    i++;
  }
  return s;
};
const _plLei = () => {   // collier de fleurs d'août, le long du cou
  let s = "";
  ["#ff4f8b", "#ffb000", "#9b5de5", "#00bbf9", "#ff6b35", "#ffe14d", "#f15bb5", "#00c49a", "#ff4f8b", "#ffb000", "#9b5de5"]
    .forEach((c, i) => { const k = i / 10; s += _plFleur(60 + 80 * k, 146 + 80 * k * (1 - k), c, 3.6); });
  return s;
};
Object.assign(PILOU_TENUES, {
  galette: {
    devant: '<path d="M106 197 L156 176 Q168 192 158 210 Z" fill="#e8b960"/><path d="M156 176 Q168 192 158 210" stroke="#b9802f" stroke-width="5" fill="none" stroke-linecap="round"/>'
      + '<path d="M146 182 Q154 193 148 205" stroke="#f6e2a8" stroke-width="2.4" fill="none"/>',
    tete: '<path d="M68 52 L65 24 L82 37 L91 15 L100 32 L109 15 L118 37 L135 24 L132 52 Q100 42 68 52 Z" fill="' + PL_OR + '"/>'
      + '<path d="M68 52 Q100 42 132 52 L133 44 Q100 33 67 44 Z" fill="#a67c3c"/>'
      + '<circle cx="65" cy="24" r="3" fill="#e2bf7e"/><circle cx="91" cy="15" r="3" fill="#e2bf7e"/><circle cx="109" cy="15" r="3" fill="#e2bf7e"/><circle cx="135" cy="24" r="3" fill="#e2bf7e"/>'
      + '<circle cx="84" cy="44" r="3.2" fill="#d6455d"/><circle cx="100" cy="41" r="3.2" fill="#3b78d8"/><circle cx="116" cy="44" r="3.2" fill="#2e9e6a"/>' },
  ski: { manche: "#2f6fd1", poignet: "#1f4f9c",
    fond: '<g transform="rotate(12 172 118)"><rect x="166" y="16" width="11" height="196" rx="5.5" fill="#e04f3a"/><rect x="169.5" y="22" width="4" height="184" rx="2" fill="#f7d36b"/></g>'
      + '<g transform="rotate(20 186 122)"><rect x="180" y="20" width="11" height="196" rx="5.5" fill="#e04f3a"/><rect x="183.5" y="26" width="4" height="184" rx="2" fill="#f7d36b"/></g>',
    corps: _plTissu("#2f6fd1") + '<path d="M40 166 H160" stroke="#f7d36b" stroke-width="7"/><path d="M40 175 H160" stroke="#fff" stroke-width="3"/>'
      + '<path d="M100 138 V212" stroke="#1f4f9c" stroke-width="3"/><rect x="96.5" y="150" width="7" height="10" rx="2" fill="#d9dee6"/>'
      + '<path d="M80 136 Q100 150 120 136 L120 128 L80 128 Z" fill="#1f4f9c"/>' },
  cire: { manche: "#f2c230", poignet: "#d9a91a",
    corps: _plTissu("#f2c230") + '<path d="M80 136 L100 150 L120 136 L120 128 L80 128 Z" fill="#e0ad1c"/><path d="M100 148 V212" stroke="#c99a12" stroke-width="2"/>'
      + '<rect x="92" y="160" width="16" height="4.5" rx="2" fill="#7a5520"/><rect x="92" y="176" width="16" height="4.5" rx="2" fill="#7a5520"/><rect x="92" y="192" width="16" height="4.5" rx="2" fill="#7a5520"/>',
    pieds: '<path d="M52 204 Q50 186 64 186 H78 Q90 186 89 200 Q89 211 78 211 H60 Q52 211 52 204Z" fill="#3f8f5a"/><path d="M111 204 Q110 186 122 186 H136 Q150 186 148 200 Q148 211 138 211 H120 Q111 211 111 204Z" fill="#3f8f5a"/>'
      + '<path d="M54 192 H88 M112 192 H147" stroke="#2f6e44" stroke-width="3"/>',
    devant: '<path d="M155 192 L172 32" stroke="#4a505c" stroke-width="3.2" stroke-linecap="round"/>'
      + '<path d="M138 36 Q172 -14 206 36 Q197 29 189 36 Q181 29 172 36 Q164 29 155 36 Q147 29 138 36 Z" fill="#3b6fd8"/><path d="M172 -1 v-6" stroke="#4a505c" stroke-width="3" stroke-linecap="round"/>'
      + _plGoutte(196, 52) + _plGoutte(206, 76) + _plGoutte(24, 22) + _plGoutte(8, 50) + _plGoutte(30, 2) + PL_PATTE_D,
    tete: '<path d="M62 54 Q62 22 100 20 Q138 22 138 54 Z" fill="#f2c230"/><path d="M48 56 Q100 40 152 56 Q158 65 147 67 Q100 54 53 67 Q42 65 48 56 Z" fill="#e0ad1c"/>' },
  paques: {
    devant: '<ellipse cx="144" cy="181" rx="7" ry="9" fill="#6b3f22"/><ellipse cx="156" cy="178" rx="7" ry="9" fill="#e86a92"/><ellipse cx="168" cy="181" rx="7" ry="9" fill="#4f8fe0"/>'
      + '<path d="M152 176 H160 M164 180 H172" stroke="#fff" stroke-width="1.6" opacity=".8"/>'
      + '<path d="M136 152 Q156 128 176 152" fill="none" stroke="#8a5a2b" stroke-width="4"/>'
      + '<path d="M134 186 L178 186 L172 210 L140 210 Z" fill="#b07a3c"/><path d="M136 194 H176 M138 202 H174" stroke="#8a5a2b" stroke-width="2"/>'
      + '<path d="M136 152 L135 186 M176 152 L177 186" stroke="#8a5a2b" stroke-width="4"/>' + PL_PATTE_D
      + '<ellipse cx="26" cy="203" rx="8" ry="10" fill="#f2c230"/><path d="M18 202 l4 -3 l4 3 l4 -3 l4 3" stroke="#d6455d" stroke-width="1.8" fill="none"/>',
    tete: '<path d="M100 154 L83 144 Q78 154 83 164 Z M100 154 L117 144 Q122 154 117 164 Z" fill="#f08fb3"/><circle cx="100" cy="154" r="5" fill="#d9658f"/>' },
  jardin: {
    corps: '<rect class="pl-b" x="40" y="130" width="120" height="90"/><path d="M72 148 H128 L136 214 H64 Z" fill="#4f8a4b"/><rect x="87" y="178" width="26" height="17" rx="2.5" fill="#3f733c"/>',
    dessus: '<path d="M118 172 Q120 160 126 152" stroke="#3f8f3a" stroke-width="2" fill="none"/><path d="M117 174 Q109 159 119 150 Q123 163 117 174Z" fill="#6cbf5f"/>'
      + '<circle cx="126.5" cy="154" r="2.9" fill="#fff" stroke="#cdd6cf"/><circle cx="129" cy="158.5" r="2.9" fill="#fff" stroke="#cdd6cf"/><circle cx="130.5" cy="163.5" r="2.9" fill="#fff" stroke="#cdd6cf"/>',
    tete: '<ellipse cx="100" cy="52" rx="68" ry="11" fill="#e6c77a"/><path d="M66 52 Q66 18 100 16 Q134 18 134 52 Z" fill="#efd28d"/>'
      + '<path d="M70 30 Q100 24 130 30 M76 22 Q100 17 124 22" stroke="#d2b25f" stroke-width="1.6" fill="none"/>'
      + '<path d="M66 44 Q100 37 134 44 L134 52 Q100 45 66 52 Z" fill="#4f8a4b"/>' },
  musique: {
    dessus: '<path d="M72 146 Q112 150 140 176" stroke="#5a3a24" stroke-width="4" fill="none"/>'
      + '<path d="M128 176 L60 158" stroke="#6b4226" stroke-width="7" stroke-linecap="round"/><path d="M62 158.5 L48 155" stroke="#3e2616" stroke-width="9" stroke-linecap="round"/>'
      + '<circle cx="114" cy="167" r="11" fill="#d08b45"/><circle cx="128" cy="176" r="14" fill="#d08b45"/><circle cx="117" cy="170" r="4.2" fill="#3e2616"/>'
      + '<rect x="126" y="175" width="9" height="3.6" rx="1" fill="#3e2616" transform="rotate(15 130 177)"/><path d="M56 157 L134 178" stroke="#f2ede6" stroke-width=".9"/>',
    devant: _plNote(176, 40) + _plNote(196, 72) + _plNote(16, 34) },
  tour: { manche: "#f5d000", poignet: "#1d1d1d",
    corps: _plTissu("#f5d000") + '<path d="M84 136 L100 150 L116 136 Z" fill="#1d1d1d"/>'
      + '<g fill="none" stroke="#1d1d1d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="87" cy="180" r="7"/><circle cx="113" cy="180" r="7"/>'
      + '<path d="M87 180 L96 167 H108 L113 180 M96 167 L100 180 H87 M100 180 L108 167 M94 164 H99 M107 167 L106 162 H111"/></g>'
      + '<rect x="40" y="198" width="120" height="22" fill="#1d1d1d"/><path d="M40 196 H160" stroke="#e03a3a" stroke-width="2"/>',
    tete: '<path d="M66 54 Q66 26 100 24 Q134 26 134 54 Z" fill="#fff"/><path d="M89 27 V54" stroke="#2d6bd6" stroke-width="6"/><path d="M111 27 V54" stroke="#e03a3a" stroke-width="6"/>'
      + '<path d="M76 54 Q100 46 124 54 L121 42 Q100 34 79 42 Z" fill="#f5d000"/>' },
  plage: { manche: "#e8433f", poignet: "#c22f2c",
    corps: _plTissu("#e8433f") + _plPetitesFleurs()
      + '<path d="M82 136 L118 136 L100 168 Z" class="pl-l"/><path d="M80 134 L100 168 L92 140 Z M120 134 L100 168 L108 140 Z" fill="#c22f2c"/>'
      + '<circle cx="100" cy="182" r="2" fill="#fff"/><circle cx="100" cy="198" r="2" fill="#fff"/>',
    devant: '<circle cx="150" cy="161" r="7.5" fill="#ff9cc2"/><circle cx="158" cy="157" r="7.5" fill="#9fe3c4"/>'
      + '<path d="M144 166 L162 166 L154 204 Z" fill="#d9a35e"/><path d="M147 172 L159 182 M159 172 L149 183 M150 188 L157 194" stroke="#b9823f" stroke-width="1.2"/>' + PL_PATTE_D,
    tete: _plLei() },
  rentree: {
    fond: '<rect x="34" y="122" width="132" height="82" rx="14" fill="#b8432f"/><path d="M34 140 H166" stroke="#9c3524" stroke-width="5"/>',
    dessus: '<path d="M70 146 Q65 176 72 204" stroke="#7a2a1c" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M130 146 Q135 176 128 204" stroke="#7a2a1c" stroke-width="7" fill="none" stroke-linecap="round"/>'
      + '<rect x="66" y="170" width="8" height="6" rx="1" fill="' + PL_OR + '"/><rect x="126" y="170" width="8" height="6" rx="1" fill="' + PL_OR + '"/>',
    devant: '<g transform="rotate(40 154 186)"><rect x="149" y="124" width="11" height="74" rx="1.5" fill="#f3e2b3" stroke="#cdb57a" stroke-width="1"/>'
      + [130, 138, 146, 154, 162, 170, 178, 186].map((y, i) => '<path d="M149 ' + y + ' h' + (i % 2 ? 3 : 5) + '" stroke="#8a6c3e" stroke-width="1"/>').join("") + '</g>'
      + '<g transform="rotate(12 154 186)"><rect x="150" y="146" width="8" height="42" fill="#f2c230"/><path d="M150 146 L154 135 L158 146 Z" fill="#e8c9a0"/>'
      + '<path d="M152.6 139 L154 135 L155.4 139 Z" fill="#2a1822"/><rect x="150" y="188" width="8" height="6" fill="#b9bec7"/><rect x="150" y="194" width="8" height="6" rx="2.5" fill="#e88b9a"/></g>' + PL_PATTE_D },
  halloween: {
    devant: '<g transform="translate(188 201) scale(1.25) translate(-168 -199)"><path d="M145 186 Q168 150 191 186" fill="none" stroke="#4a505c" stroke-width="2.8"/>'
      + _plSucette(163, 171, "#e8433f") + _plSucette(176, 170, "#3b78d8") + _plBonbon(170, 178, "#9b5de5", -10) + _plBonbon(161, 179, "#3fbf7f", 8) + _plBonbon(178, 179, "#f7d36b", -6)
      + '<path d="M143 199 Q143 179 168 179 Q193 179 193 199 Q193 219 168 219 Q143 219 143 199Z" fill="#f08a24"/>'
      + '<ellipse cx="168" cy="181" rx="17" ry="3.2" fill="#b85a10"/>'
      + '<path d="M168 180 V219 M157 182 Q151 199 157 217 M179 182 Q185 199 179 217" stroke="#d06e12" stroke-width="1.8" fill="none"/>'
      + '<path d="M156 197 l5 -7 l5 7z M170 197 l5 -7 l5 7z M155 205 q13 9 26 0 l-4 4 l-3.5 -3 l-3.5 3 l-3.5 -3 l-3.5 3 l-3.5 -3z" fill="#2a1822"/></g>'
      + _plBonbon(146, 218, "#e8433f", 25) + _plSucette(28, 198, "#9b5de5") + _plBonbon(22, 214, "#f7d36b", -15),
    tete: '<ellipse cx="100" cy="52" rx="60" ry="9.5" fill="#4b2a6e"/><path d="M70 50 L95 -2 Q104 -16 120 -8 Q109 -4 108 8 L130 50 Z" fill="#5e3589"/>'
      + '<path d="M72 44 Q100 37 128 44 L130 50 Q100 43 70 50 Z" fill="#e8862c"/><rect x="94" y="38.5" width="12" height="9" rx="1.5" fill="none" stroke="' + PL_OR + '" stroke-width="2.4"/>'
      + '<path d="M100 20 l1.6 3.4 3.6 .4 -2.7 2.4 .8 3.6 -3.3 -1.9 -3.3 1.9 .8 -3.6 -2.7 -2.4 3.6 -.4z" fill="#f7d36b"/><circle cx="113" cy="30" r="1.8" fill="#f7d36b"/><circle cx="90" cy="34" r="1.5" fill="#f7d36b"/>' },
  pull: { manche: "#d39b2a", poignet: "#b8831d",
    corps: _plTissu("#d39b2a") + [70, 100, 130].map(x => '<path d="M' + x + ' 140 q6 8 0 16 q-6 8 0 16 q6 8 0 16 q-6 8 0 16" stroke="#b8831d" stroke-width="3" fill="none"/>').join("")
      + '<rect x="40" y="198" width="120" height="22" fill="#c48d22"/><path d="M50 198 v20 M62 198 v20 M74 198 v20 M86 198 v20 M98 198 v20 M110 198 v20 M122 198 v20 M134 198 v20 M146 198 v20" stroke="#a8761a" stroke-width="1.6"/>'
      + '<path d="M80 136 Q100 150 120 136 L120 128 L80 128 Z" fill="#c48d22"/>',
    devant: '<path d="M168 182 q9 0 9 7 q0 7 -9 7" fill="none" stroke="#f4efe8" stroke-width="4"/><rect x="146" y="176" width="23" height="25" rx="4" fill="#f4efe8"/>'
      + '<rect x="146" y="188" width="23" height="4" fill="#c0392b"/><ellipse cx="157.5" cy="177.5" rx="10" ry="3" fill="#6b3f22"/>'
      + '<path class="pl-fil" d="M152 170 q-4 -6 0 -12 q4 -6 0 -12 M163 170 q-4 -6 0 -12 q4 -6 0 -12"/>' + PL_PATTE_D,
    tete: '<g transform="rotate(-24 124 40)"><path d="M124 28 Q138 34 133 48 Q124 53 115 46 Q111 34 124 28Z" fill="#d9622b"/><path d="M124 30 L123 52" stroke="#a8461b" stroke-width="1.5"/></g>' },
  noel: { manche: "#c8262c", poignet: "#f5f2ee",
    fond: '<rect x="14" y="84" width="17" height="17" rx="2" fill="#2e8b57"/><path d="M22.5 84 v17 M14 92.5 h17" stroke="' + PL_OR + '" stroke-width="2.4"/>'
      + '<rect x="32" y="78" width="15" height="20" rx="2" fill="#3567d6"/><path d="M39.5 78 v20" stroke="#f7d36b" stroke-width="2.4"/>'
      + '<path d="M6 160 Q-2 108 26 96 Q52 88 62 112 Q70 140 60 172 Z" fill="#8a5a33"/><path d="M16 104 Q34 98 54 106" stroke="#6b4426" stroke-width="3" fill="none"/>',
    corps: _plTissu("#c8262c") + '<rect x="91" y="130" width="18" height="90" fill="#f5f2ee"/><rect x="40" y="182" width="120" height="11" fill="#1d1d1d"/>'
      + '<rect x="91" y="179.5" width="18" height="16" rx="2.5" fill="none" stroke="' + PL_OR + '" stroke-width="3"/>',
    pieds: '<ellipse cx="70" cy="200" rx="20" ry="11" fill="#1d1d1d"/><ellipse cx="130" cy="200" rx="20" ry="11" fill="#1d1d1d"/><path d="M54 194 H86 M114 194 H146" stroke="#f5f2ee" stroke-width="4"/>',
    tete: '<path d="M60 50 Q64 10 104 6 Q142 4 168 32 Q173 42 163 46 Q150 30 136 30 Q142 38 142 50 Z" fill="#c8262c"/>'
      + '<path d="M54 63 Q100 45 146 63 Q151 53 144 46 Q100 30 56 46 Q49 53 54 63Z" fill="#f5f2ee"/><circle cx="168" cy="43" r="10" fill="#f5f2ee"/>' },
  coach: { manche: "#5b3fa8", poignet: "#f2ede6",
    corps: _plTissu("#5b3fa8") + '<path d="M58 130 V220 M142 130 V220" stroke="#f2ede6" stroke-width="5"/><path d="M100 138 V212" stroke="#46308a" stroke-width="3"/>'
      + '<path d="M80 136 Q100 150 120 136 L120 128 L80 128 Z" fill="#46308a"/>',
    dessus: '<path d="M80 150 Q90 172 100 176 Q110 172 120 150" stroke="#e8862c" stroke-width="2.4" fill="none"/>'
      + '<circle cx="100" cy="186" r="10" fill="#d4d9e0" stroke="#8a929e" stroke-width="2"/><circle cx="100" cy="186" r="6.5" fill="#fff"/><path d="M100 186 V181.5 M100 186 L103 188" stroke="#2a1822" stroke-width="1.5" stroke-linecap="round"/>'
      + '<rect x="97.5" y="172.5" width="5" height="4" rx="1" fill="#8a929e"/>' },
});
/* Le coach porte une montre au poignet gauche, écran sur une courbe de cœur */
PILOU_TENUES.coach.brasG = '<g transform="rotate(18 54 172)">' + _plBras(54, 172, 0, 21, PILOU_TENUES.coach)
  + '<rect x="41" y="181" width="26" height="6" rx="3" fill="#2b2f36"/><rect x="45.5" y="176" width="17" height="15" rx="4" fill="#1d1f24"/>'
  + '<rect x="48" y="178.5" width="12" height="10" rx="2.5" fill="#123b33"/><path d="M50 184 l2 -2 l2 3 l2 -4 l2 3" stroke="#3fe0a8" stroke-width="1.3" fill="none"/></g>';
/* Sports, blessure en cours : la tenue de sport, bras plâtré et signé, pansement sur la joue */
PILOU_TENUES.blesse = Object.assign({}, PILOU_TENUES.sport, {
  brasG: '<g transform="rotate(18 54 172)"><ellipse class="pl-d" cx="54" cy="193" rx="9" ry="7"/>'
    + '<rect x="40" y="150" width="28" height="42" rx="13" fill="#f7f7f4" stroke="#d6d8d2" stroke-width="1.5"/>'
    + '<path d="M42 160 H66 M42 182 H66" stroke="#e4e5e0" stroke-width="1.4"/>'
    + _plCoeur(50, 168) + '<path d="M45 177 q3 -4 6 0 t6 0" stroke="#3b78d8" stroke-width="1.5" fill="none"/></g>',
  tete: PILOU_TENUES.sport.tete
    + '<g transform="rotate(-28 143 128)"><rect x="132" y="124" width="22" height="8.5" rx="4.2" fill="#f0c7a0"/><rect x="139.5" y="124" width="7" height="8.5" fill="#e0ad84"/></g>' });
/* Pense-bête (24/11/2026, choisie par Arthur sur planche) : des post-it collés
   sur le ventre, l'oreille et le front, un stylo à la patte */
const _plPostit = (x, y, c, r, coche) => '<g transform="rotate(' + r + ' ' + x + ' ' + y + ')">'
  + '<rect x="' + (x - 10) + '" y="' + (y - 10) + '" width="20" height="20" fill="' + c + '"/>'
  + '<rect x="' + (x - 10) + '" y="' + (y - 10) + '" width="20" height="5" fill="#000" opacity=".07"/>'
  + (coche ? '<path d="M' + (x - 5) + ' ' + (y + 1) + ' l3.5 3.5 l7 -8" stroke="#2a1822" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<path d="M' + (x - 6) + ' ' + (y - 1) + ' h12 M' + (x - 6) + ' ' + (y + 4) + ' h8" stroke="#2a1822" stroke-width="1.4" opacity=".55" stroke-linecap="round"/>')
  + '</g>';
PILOU_TENUES.postits = {
  dessus: _plPostit(76, 166, "#ffe066", -12, true) + _plPostit(124, 170, "#ff9cc2", 10, false) + _plPostit(100, 192, "#8fd3ff", -4, false),
  devant: '<g transform="rotate(-30 156 186)"><rect x="152" y="150" width="8" height="40" rx="2" fill="#3b78d8"/><rect x="152" y="150" width="8" height="8" rx="2" fill="#2a4f9c"/>'
    + '<path d="M152 190 L156 200 L160 190 Z" fill="#e8e3da"/><path d="M155 196 L156 200 L157 196 Z" fill="#2a1822"/><path d="M160 156 v14" stroke="#c9ccd2" stroke-width="2"/></g>' + PL_PATTE_D,
  tete: _plPostit(146, 50, "#a8e6a1", 18, false) + _plPostit(64, 58, "#ffe066", -20, true) };
const PILOU_TENUE_MOIS = ["galette", "ski", "cire", "paques", "jardin", "musique", "tour", "plage", "rentree", "halloween", "pull", "noel"];
/* Section -> tenue. Accueil en costard (choix d'Arthur) ; sections absentes :
   Pilou sans tenue. Agenda : le mois affiché ; Sports : le plâtre tant
   qu'une blessure dure aujourd'hui. */
const PILOU_TENUE_SECTION = { "sec-pea": "costard", "sec-cto": "costard", "sec-crypto": "costard", "sec-simu": "costard",
  "sec-sport": "sport", "sec-sante": "sante", "sec-comptes": "gilet", "sec-patri": "peignoir", "sec-actus": "reporter",
  "sec-garmin": "coach", "sec-taches": "postits" };
function pilouTenueDe(tabId) {
  if (String(tabId || "").split("@")[0] === "home") return "costard";
  const sec = typeof _navSectionOf === "function" ? _navSectionOf(tabId) : null;
  if (sec && sec.id === "sec-agenda" && typeof _agMois !== "undefined") return PILOU_TENUE_MOIS[_agMois.mois];
  if (sec && sec.id === "sec-sport" && typeof spInjuries === "function") {
    const auj = spDateISO(new Date());   // guéri aujourd'hui : plus de plâtre
    if (spInjuries().some(b => b.start && b.start <= auj && spInjuryOngoing(b))) return "blesse";
  }
  return (sec && PILOU_TENUE_SECTION[sec.id]) || "";
}
let _plNum = 0;   // identifiant propre à chaque dessin (clipPath du ventre)
/** Un bras : nu (pelage), ou dans sa manche avec le poignet et la patte au bout */
function _plBras(cx, cy, rot, ry, t, versHaut) {
  const k = versHaut ? -1 : 1, tr = ' transform="rotate(' + rot + ' ' + cx + ' ' + cy + ')"';
  if (!t || !t.manche) {
    return '<ellipse class="pl-d" cx="' + cx + '" cy="' + cy + '" rx="13" ry="' + ry + '"' + tr + '/>'
      + (t && t.eponge ? '<rect x="' + (cx - 13) + '" y="' + (cy + k * (ry - 10) - 4) + '" width="26" height="8" rx="3" fill="' + t.eponge + '"' + tr + '/>' : "");
  }
  return '<g' + tr + '><ellipse cx="' + cx + '" cy="' + cy + '" rx="13" ry="' + ry + '" fill="' + t.manche + '"/>'
    + '<rect x="' + (cx - 11) + '" y="' + (cy + k * (ry - 9) - 2.5) + '" width="22" height="5" rx="2.5" fill="' + (t.poignet || "#fff") + '"/>'
    + '<ellipse class="pl-d" cx="' + cx + '" cy="' + (cy + k * (ry - 2)) + '" rx="10" ry="8"/></g>';
}
function pilouSvg(humeur, tenue) {
  const t = PILOU_TENUES[tenue] || null;
  const salut = humeur === "salut";
  const h = salut ? "content" : humeur;
  let yeux, bouche, extra = "";
  if (h === "inquiet") {
    // Sourcils relevés vers le milieu, au-dessus des lunettes ; bouche qui tombe
    yeux = '<g class="pl-yeux"><circle class="pl-k" cx="76" cy="95" r="6.5"/><circle class="pl-k" cx="124" cy="95" r="6.5"/>'
         + '<circle cx="78.2" cy="92.8" r="2.2" fill="#fff"/><circle cx="126.2" cy="92.8" r="2.2" fill="#fff"/></g>';
    bouche = '<path class="pl-trait" d="M91 126 q9 -7 18 0"/>';
    extra = '<path class="pl-trait" style="stroke-width:4" d="M62 70 L88 63 M138 70 L112 63"/>';
  } else if (h === "joyeux") {
    yeux = '<path class="pl-trait" style="stroke-width:4" d="M68 97 q8 -10 16 0 M116 97 q8 -10 16 0"/>';
    bouche = '<path class="pl-k" d="M88 121 q12 16 24 0 Z"/><ellipse cx="100" cy="127" rx="5" ry="3" fill="#e56a86"/>';
  } else if (h === "pensif") {
    yeux = '<g class="pl-yeux"><circle class="pl-k" cx="78" cy="92" r="6.5"/><circle class="pl-k" cx="126" cy="92" r="6.5"/>'
         + '<circle cx="80" cy="89" r="2.2" fill="#fff"/><circle cx="128" cy="89" r="2.2" fill="#fff"/></g>';
    bouche = '<path class="pl-trait" d="M92 123 q4 -3 8 0 q4 3 8 0"/>';
  } else if (h === "endormi") {
    yeux = '<path class="pl-trait" d="M68 94 q8 7 16 0 M116 94 q8 7 16 0"/>';
    bouche = '<ellipse class="pl-k" cx="100" cy="123" rx="3.5" ry="4"/>';
    extra = '<text class="pl-z" x="160" y="52">z</text><text class="pl-z" x="174" y="34" style="font-size:16px">z</text>';
  } else {
    yeux = '<g class="pl-yeux"><circle class="pl-k" cx="76" cy="94" r="6.5"/><circle class="pl-k" cx="124" cy="94" r="6.5"/>'
         + '<circle cx="78.2" cy="91.8" r="2.2" fill="#fff"/><circle cx="126.2" cy="91.8" r="2.2" fill="#fff"/></g>';
    bouche = '<path class="pl-trait" d="M100 115 v4 M100 119 q-6 6 -11 1 M100 119 q6 6 11 1"/>';
  }
  const clip = "pl-ventre-" + (++_plNum);
  return '<svg viewBox="0 0 200 212" focusable="false" overflow="visible">'
    + (t && t.fond || "")
    // oreilles, corps assis (ou sa tenue), pieds, bras
    + '<circle class="pl-b" cx="56" cy="54" r="24"/><circle class="pl-l" cx="56" cy="56" r="12"/>'
    + '<circle class="pl-b" cx="144" cy="54" r="24"/><circle class="pl-l" cx="144" cy="56" r="12"/>'
    + (t && t.corps
      ? '<clipPath id="' + clip + '"><ellipse cx="100" cy="174" rx="52" ry="34"/></clipPath>'
        + '<g clip-path="url(#' + clip + ')">' + t.corps + '</g>'
      : '<ellipse class="pl-b" cx="100" cy="174" rx="52" ry="34"/><ellipse class="pl-l" cx="100" cy="179" rx="30" ry="22"/>')
    + (t && t.dessus || "")
    + '<ellipse class="pl-d" cx="70" cy="200" rx="19" ry="10"/><ellipse class="pl-d" cx="130" cy="200" rx="19" ry="10"/>'
    + '<ellipse class="pl-l" cx="70" cy="200" rx="8" ry="5"/><ellipse class="pl-l" cx="130" cy="200" rx="8" ry="5"/>'
    + (t && t.pieds || "")
    + (t && t.brasG || _plBras(54, 172, 18, 21, t))
    + (salut
      ? '<g class="pl-salut">' + _plBras(160, 138, 38, 22, t, true) + '</g>'
      : _plBras(146, 172, -18, 21, t) + (t && t.devant || ""))
    // tête et visage
    + '<ellipse class="pl-b" cx="100" cy="98" rx="64" ry="56"/>'
    + '<ellipse class="pl-l" cx="100" cy="116" rx="25" ry="19"/>'
    + '<ellipse class="pl-joue" cx="63" cy="114" rx="9" ry="6"/><ellipse class="pl-joue" cx="137" cy="114" rx="9" ry="6"/>'
    + yeux + '<path class="pl-k" d="M90 105 Q100 99 110 105 Q107 113 100 114 Q93 113 90 105Z"/>' + bouche + extra
    // lunettes d'aviateur sur les yeux (verres transparents : l'humeur se voit)
    + '<path class="pl-cuir" d="M37 89 Q48 92 59 93 M141 93 Q152 92 163 89"/>'
    + '<path d="M93 92 q7 -5 14 0" fill="none" stroke="#c79a55" stroke-width="4.5" stroke-linecap="round"/>'
    + '<circle class="pl-verre" cx="76" cy="94" r="17"/><circle class="pl-verre" cx="124" cy="94" r="17"/>'
    + '<path d="M65 87 q4 -6 11 -6 M113 87 q4 -6 11 -6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/>'
    + (t && t.tete ? t.tete : "")
    + '</svg>';
}
/** Pilou au-dessus du texte d'un écran vide (.m-empty), dans la tenue de sa section */
function pilouVide(humeur, tenue) {
  return '<span class="pilou pilou-vide" aria-hidden="true">' + pilouSvg(humeur || "endormi", tenue) + '</span>';
}
function applyPilou(on) {
  const visible = on !== false;
  document.documentElement.classList.toggle("sans-pilou", !visible);
  document.querySelectorAll("[data-pilou-btn]").forEach(b => {
    const actif = (b.dataset.pilouBtn === "on") === visible;
    b.classList.toggle("btn-primary", actif);
    b.setAttribute("aria-pressed", actif ? "true" : "false");
  });
}
function setPilouPref(on) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.pilou = !!on;
  applyPilou(S.uiPrefs.pilou);
  _enregistrerUiPrefs();
}

/** Chemin du dossier de données de l'utilisateur actif, celui qu'ouvre
    openDataFolder() ; "" hors de l'app. Écrit en clair dans les Premiers pas et
    Paramètres → Données : un nouvel utilisateur sait où vont ses données. */
async function _cheminDonnees() {
  try {
    const api = window.pywebview && window.pywebview.api;
    if (!api || !api.data_folder_path) return "";
    const r = await api.data_folder_path();
    return (r && r.ok && r.path) || "";
  } catch (e) { return ""; }
}

/* ─── Ouverture du dossier de donnees (Explorer Windows) ─── */
async function openDataFolder() {
  if (window.pywebview && window.pywebview.api && window.pywebview.api.open_data_folder) {
    try {
      const r = await window.pywebview.api.open_data_folder();
      if (!r || !r.ok) showToastModern("Impossible d'ouvrir le dossier", "err");
    } catch(e) { showToastModern("" + e.message, "err"); }
  } else {
    showToastModern("Disponible uniquement dans l'app", "warn");
  }
}

/* ─── Couleur d'accent : preset rapide + spectre complet ─── */
/* Accent par defaut : fuchsia depuis le 14/11/2026 (choix d'Arthur, la pastille a
   gauche de la prune de l'identite « Carnet », qui l'etait depuis la 4.2.4). Ne
   ressemble ni au vert des gains, ni au rouge des pertes, ni a l'ambre des alertes.
   Meme valeur que --accent dans :root, DEFAULT_COLOR dans appicon.py et
   _DEFAULT_ACCENT dans splash.py. Un utilisateur qui a deja choisi sa couleur la garde. */
const ACCENT_DEFAULT = "#c026d3";
const ACCENT_PRESETS = [
  "#d97706", "#ea580c", "#dc2626", "#e11d48", "#db2777", ACCENT_DEFAULT,
  "#9333ea", "#7c3aed", "#6366f1", "#2563eb", "#0284c7", "#0891b2",
  "#0d9488", "#059669", "#16a34a", "#65a30d", "#ca8a04", "#a16207",
  "#78716c", "#475569", "#1f2937",
];

/** Renvoie une version "dark" d'une couleur hex pour les hovers. */
function _darken(hex, factor) {
  factor = factor != null ? factor : 0.78;
  const c = hex.replace("#","");
  const r = Math.round(parseInt(c.slice(0,2),16) * factor);
  const g = Math.round(parseInt(c.slice(2,4),16) * factor);
  const b = Math.round(parseInt(c.slice(4,6),16) * factor);
  return "#" + [r,g,b].map(x => x.toString(16).padStart(2,"0")).join("");
}

function applyAccent(color) {
  // Compatibilite ancienne : si on recoit une cle ("orange", "blue"...), on la convertit
  const LEGACY = {orange:"#d97706", blue:"#2563eb", green:"#16a34a", violet:"#7c3aed",
                  rose:"#e11d48", teal:"#0d9488", slate:"#475569"};
  if (LEGACY[color]) color = LEGACY[color];
  if (!color || !/^#[0-9a-fA-F]{6}$/.test(color)) color = ACCENT_DEFAULT;
  const dark = _darken(color, 0.78);
  document.documentElement.style.setProperty("--accent", color);
  document.documentElement.style.setProperty("--accent-dark", dark);
  let style = document.getElementById("accent-style");
  if (!style) {
    style = document.createElement("style");
    style.id = "accent-style";
    document.head.appendChild(style);
  }
  // Texte posé sur l'accent : blanc s'il contraste assez (4,5:1), sinon foncé (A11Y-06)
  const surAccent = _texteSurAccent(color);
  document.documentElement.style.setProperty("--on-accent", surAccent);
  style.textContent = `.btn-primary       { background:${color}; border-color:${color}; color:${surAccent}; }
                       .mkpi.accent .mkpi-lbl, .mkpi.accent .mkpi-sub, .mkpi.accent .mkpi-val { color:${surAccent}; }
                       .btn-primary:hover { background:${dark};  border-color:${dark};  }
                       .titlebar-logo     { background:${color}; }`;
}

/* Couleur du texte posé sur un fond `hex` : blanc si son contraste WCAG est
   d'au moins 4,5:1, sinon un brun presque noir. */
/* Taille du texte de toute l'app (A11Y-16) : la fenêtre ne permet pas Ctrl+molette */
function applyZoom(z) {
  z = [1, 1.15, 1.3].includes(+z) ? +z : 1;
  document.documentElement.style.zoom = z === 1 ? "" : String(z);
  document.querySelectorAll("[data-zoom-btn]").forEach(b => {
    const actif = +b.dataset.zoomBtn === z;
    b.classList.toggle("btn-primary", actif);
    b.setAttribute("aria-pressed", actif ? "true" : "false");
  });
}
function setZoomPref(z) {
  S.uiPrefs = S.uiPrefs || {};
  S.uiPrefs.zoom = z;
  applyZoom(z);
  _enregistrerUiPrefs();
}

function _texteSurAccent(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return "#fff";
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const n = parseInt(m[1], 16);
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (1.05 / (L + 0.05)) >= 4.5 ? "#fff" : "#1f1a14";
}

function _renderAccentPicker() {
  const row = document.getElementById("cfg-accent-row");
  if (!row) return;
  const current = (S.uiPrefs && S.uiPrefs.accent) || ACCENT_DEFAULT;
  // Si l'accent est une vieille cle ("orange"), on l'affiche quand meme
  const LEGACY = {orange:"#d97706", blue:"#2563eb", green:"#16a34a", violet:"#7c3aed",
                  rose:"#e11d48", teal:"#0d9488", slate:"#475569"};
  const curColor = LEGACY[current] || current;

  row.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;width:100%">
      ${ACCENT_PRESETS.map(c => {
        const sel = c.toLowerCase() === curColor.toLowerCase() ? "border-width:3px;border-color:#000;transform:scale(1.1)" : "";
        return `<button type="button" data-accent-color="${c}" title="${c}"
          style="width:26px;height:26px;border-radius:50%;border:2px solid var(--brd2);
                 background:${c};cursor:pointer;padding:0;transition:transform .12s;${sel}"></button>`;
      }).join("")}
    </div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:10px;width:100%">
      <input type="color" id="cfg-accent-custom" value="${curColor}"
        style="width:44px;height:32px;padding:0;border:1px solid var(--brd2);border-radius:6px;cursor:pointer;background:transparent">
      <span style="font-size:11px;color:var(--txt2)">Ou choisis n'importe quelle couleur →</span>
      <span style="font-family:var(--mono);font-size:11px;color:var(--txt2)" id="cfg-accent-hex">${curColor.toUpperCase()}</span>
    </div>`;

  const updateSelection = (color) => {
    row.querySelectorAll("[data-accent-color]").forEach(b => {
      const isSel = b.dataset.accentColor.toLowerCase() === color.toLowerCase();
      b.style.borderWidth = isSel ? "3px" : "2px";
      b.style.borderColor = isSel ? "#000"  : "var(--brd2)";
      b.style.transform   = isSel ? "scale(1.1)" : "scale(1)";
    });
    row.dataset.selected = color;
    const hexEl = document.getElementById("cfg-accent-hex");
    if (hexEl) hexEl.textContent = color.toUpperCase();
    const pickEl = document.getElementById("cfg-accent-custom");
    if (pickEl && pickEl.value.toLowerCase() !== color.toLowerCase()) pickEl.value = color;
    applyAccent(color);
  };

  // Init: marque la couleur actuelle comme selectionnee
  row.dataset.selected = curColor;

  row.querySelectorAll("[data-accent-color]").forEach(btn => {
    btn.onclick = () => updateSelection(btn.dataset.accentColor);
  });
  const customPicker = document.getElementById("cfg-accent-custom");
  if (customPicker) customPicker.oninput = () => updateSelection(customPicker.value);
}

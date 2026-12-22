/* Module Agenda (docs/modules/agenda.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   MODULE AGENDA (agenda.py, docs/modules/agenda.md)
   Section « Agenda » : Calendrier (ag-cal) et iCloud (ag-connexion).
   * Le calendrier reproduit ce qu'il y a dans iCloud, comme le téléphone
     (agenda_icloud, tous les agendas, celui de Pilote compris : une séance
     n'y est que si elle a été envoyée). Seules les notes s'affichent depuis
     Pilote, sans attendre l'aller-retour (Python les saute à la lecture).
   * Les notes vivent dans AG.notes ; save_agenda_notes les écrit, et Python
     les envoie à iCloud dans la seconde. « Mettre à jour le téléphone »
     lance l'envoi tout de suite, puis relit iCloud.
   * L'onglet iCloud règle la connexion et ce qui part sur l'iPhone. Le mot
     de passe pour app entre par save_agenda et ne ressort pas.
   ══════════════════════════════════════════════════════════════════════════ */
const AG = { config: null, calendriers: null, formMdp: false, erreur: "", occupe: false,
             notes: [], icloud: {}, icloudA: {}, icloudErr: "", noteId: null, envoi: false,
             notifCat: "", essaiMsg: "" };
let _agBootstrapped = false;
let _agMois = { annee: new Date().getFullYear(), mois: new Date().getMonth() };
const AG_CHOIX = [
  ["sport",     "Séances de sport", "chacune à son heure, avec sa durée"],
  ["objectifs", "Objectifs de sport à date", "semi-marathon, course, match…"],
  ["pret",      "Mensualités du prêt", "un rappel chaque mois, de la première à la dernière"],
];

function agApi() { return window.pywebview && window.pywebview.api; }

async function agBootstrap() {
  if (_agBootstrapped) return;
  const api = agApi();
  if (!api || !api.load_agenda) return;
  const r = await api.load_agenda();
  if (!r || !r.ok) { console.warn("[agenda] load KO", r); return; }
  AG.config = r;
  AG.notes = Array.isArray(r.notes) ? r.notes : [];
  _agBootstrapped = true;
}

/** Onglet iCloud : relit l'état (dernier envoi) à chaque ouverture. */
async function agOuvrir() {
  const api = agApi();
  const box = document.getElementById("ag-boite");
  if (!box) return;
  if (!api || !api.load_agenda) { box.innerHTML = `<p class="ac-note">Disponible dans l'application.</p>`; return; }
  const r = await api.load_agenda();
  AG.config = (r && r.ok) ? r : { connecte: false, adresse: "", choix: {}, etat: {} };
  AG.formMdp = false;
  agRender();
  if (AG.config.connecte && !AG.calendriers) agChargerCalendriers();
}

async function agChargerCalendriers() {
  const r = await agApi().agenda_calendriers();
  if (r && r.ok) { AG.calendriers = r.calendriers; AG.erreur = ""; }
  else AG.erreur = (r && r.error) || "iCloud ne répond pas.";
  agRender();
}

function agEtatHtml() {
  const e = (AG.config && AG.config.etat) || {};
  if (AG.occupe || e.enCours) return `<i class="ph ph-circle-notch ac-tourne"></i> Envoi à iCloud…`;
  if (AG.erreur || e.erreur) return `<span class="ag-err">${escHtml(AG.erreur || e.erreur)}</span>`
    + (AG.calendriers === null ? ` <button type="button" class="btn btn-ghost btn-sm" onclick="agChargerCalendriers()">Réessayer</button>` : "");
  if (e.quand) return `Envoyé à ${escHtml(e.quand)} : ${e.nb} événement${e.nb > 1 ? "s" : ""} de Pilote dans l'agenda.`;
  return "";
}

function agRender() {
  const box = document.getElementById("ag-boite");
  if (!box || !AG.config) return;
  const cfg = AG.config;
  if (!cfg.connecte || AG.formMdp) {
    box.innerHTML = `
      <ol class="ac-etapes ag-etapes">
        <li><b>Ouvre ton compte Apple</b>, rubrique <b>Connexion et sécurité</b>, puis
          <b>Mots de passe pour app</b>.
          <small>Apple l'exige : Pilote ne peut pas utiliser le mot de passe de ton compte.
            La double authentification doit être activée (elle l'est presque toujours).</small>
          <button type="button" class="btn btn-ghost btn-sm" onclick="agApi().open_url('https://account.apple.com/')"><i class="ph ph-arrow-square-out"></i> Compte Apple</button></li>
        <li><b>Crée un mot de passe</b> nommé «&nbsp;Pilote&nbsp;», puis copie-le
          (16&nbsp;lettres, en quatre groupes).
          <small>Apple ne le remontre plus. Si tu le perds, il suffit d'en créer un autre.</small></li>
        <li><b>Colle-le ci-dessous</b>, avec ton identifiant Apple.</li>
      </ol>
      <div class="fg"><label for="ag-adresse">Identifiant Apple</label>
        <input id="ag-adresse" type="email" autocomplete="off" spellcheck="false"
               placeholder="prenom.nom@icloud.com" value="${escHtml(cfg.adresse || "")}"></div>
      <div class="fg"><label for="ag-mdp">Mot de passe pour app</label>
        <input id="ag-mdp" type="password" autocomplete="off" spellcheck="false"
               placeholder="xxxx-xxxx-xxxx-xxxx"></div>
      <p class="ac-note">Pilote vérifie le mot de passe auprès d'iCloud avant de l'enregistrer, le garde
        <span class="txt-win txt-windows">chiffré par Windows sur ce PC</span><span class="txt-lin">chiffré dans le trousseau de ce PC</span><span class="txt-mac">dans le Trousseau
        de ce Mac</span>, et ne l'envoie qu'à iCloud.</p>
      <div class="ac-btns">
        <button type="button" class="btn btn-primary" id="ag-btn-cnx" onclick="agConnecter()"><i class="ph ph-plug"></i> Connecter</button>
        ${cfg.connecte ? `<button type="button" class="btn btn-ghost" onclick="AG.formMdp=false;agRender()">Annuler</button>` : ""}
      </div>
      <div class="ac-err" id="ag-err">${escHtml(AG.erreur)}</div>`;
    box.querySelectorAll("input").forEach(i => i.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); agConnecter(); }
    }));
    return;
  }
  const cals = AG.calendriers;
  const options = cals === null
    ? `<option value="">Lecture des agendas…</option>`
    : (cfg.calendrierCree ? [] : [`<option value="nouveau"${cfg.calendrier ? "" : " selected"}>Nouvel agenda « Pilote » (conseillé)</option>`])
        .concat(cals.map(c => `<option value="${escHtml(c.url)}"${c.url === cfg.calendrier ? " selected" : ""}>${escHtml(c.nom)}</option>`))
        .join("");
  box.innerHTML = `
    <div class="ac-etat"><i class="ph ph-check-circle"></i><span>Connecté à <b>${escHtml(cfg.adresse)}</b></span></div>
    <div class="fg"><label for="ag-cal">Agenda où Pilote écrit</label>
      <select id="ag-cal" onchange="agRegler()"${cals === null ? " disabled" : ""}>${options}</select></div>
    <div class="fg"><label>Ce que Pilote y met</label>
      <div class="ag-choix">${AG_CHOIX.map(([cle, nom, aide]) => `
        <label class="sv-check"><input type="checkbox" value="${cle}" onchange="agRegler()"${cfg.choix && cfg.choix[cle] ? " checked" : ""}>
          <span><b>${nom}</b> <span class="ag-aide">${aide}</span></span></label>`).join("")}
      </div></div>
    <p class="ac-note" id="ag-etat">${agEtatHtml()}</p>
    <div class="ac-btns">
      <button type="button" class="btn btn-ghost" onclick="agEnvoyer()"${cfg.calendrier ? "" : " disabled"}><i class="ph ph-arrows-clockwise"></i> Envoyer maintenant</button>
      <button type="button" class="btn btn-ghost" onclick="AG.formMdp=true;AG.erreur='';agRender()">Changer de mot de passe</button>
      <button type="button" class="btn btn-ghost" onclick="agDeconnecter()">Déconnecter</button>
    </div>`;
}

async function agConnecter() {
  const btn = document.getElementById("ag-btn-cnx");
  if (!btn || btn.disabled) return;
  const adresse = document.getElementById("ag-adresse").value.trim();
  const mdp = document.getElementById("ag-mdp").value;
  btn.disabled = true;
  btn.innerHTML = `<i class="ph ph-circle-notch ac-tourne"></i> Connexion à iCloud…`;
  let r = null;
  try { r = await agApi().save_agenda(adresse, mdp); }
  catch (e) { r = { ok: false, error: String(e) }; }
  if (r && r.gele) return;
  if (!r || !r.ok) {
    AG.erreur = (r && r.error) || "Connexion impossible.";
    agRender();
    const champ = document.getElementById(r && r.code === "saisie" && !adresse.includes("@") ? "ag-adresse" : "ag-mdp");
    if (champ) champ.focus();
    return;
  }
  AG.config = r; AG.calendriers = r.calendriers || []; AG.formMdp = false; AG.erreur = ""; AG.icloud = {};
  agRender();
  showToastModern("Agenda iCloud connecté", "ok");
}

/** Agenda ou case changés : enregistré tout de suite, puis envoyé. */
async function agRegler() {
  const sel = document.getElementById("ag-cal");
  const choix = {};
  if (AG.calendriers === null) return;   // liste des agendas pas encore lue
  document.querySelectorAll("#ag-boite .ag-choix input").forEach(i => { choix[i.value] = i.checked; });
  // Rien de coché et aucun agenda encore choisi : ne pas créer d'agenda vide
  if (!AG.config.calendrier && !Object.values(choix).some(Boolean)) return;
  AG.occupe = true; AG.erreur = "";
  agRender();
  const r = await agApi().save_agenda_reglages(sel ? sel.value : "nouveau", choix);
  if (r && r.gele) { AG.occupe = false; return; }
  if (!r || !r.ok) { AG.occupe = false; AG.erreur = (r && r.error) || "Réglage non enregistré."; agRender(); return; }
  AG.config = r;
  // Un agenda vient d'être créé : il rejoint la liste
  if (AG.calendriers && r.calendrier && !AG.calendriers.some(c => c.url === r.calendrier))
    AG.calendriers = AG.calendriers.concat([{ url: r.calendrier, nom: "Pilote" }]);
  await agEnvoyer();
}

async function agEnvoyer() {
  AG.occupe = true; AG.erreur = "";
  agRender();
  const r = await agApi().agenda_synchroniser();
  AG.occupe = false;
  if (r && r.ok) AG.config.etat = r.etat;
  else AG.erreur = (r && r.error) || "Envoi impossible.";
  agRender();
}

async function agDeconnecter() {
  if (!(await confirmer("Déconnecter l'agenda iCloud ?", { ok: "Déconnecter", texte: "Pilote retire de l'agenda les événements qu'il y a mis "
             + "(l'agenda « Pilote » est supprimé), puis oublie le mot de passe. Tes autres événements ne bougent pas." }))) return;
  AG.occupe = true;
  agRender();
  const r = await agApi().save_agenda_deconnexion();
  AG.occupe = false;
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern((r && r.error) || "Déconnexion impossible", "err"); agRender(); return; }
  AG.config = r; AG.calendriers = null; AG.erreur = ""; AG.icloud = {};
  agRender();
  if (r.avertissement) showToastModern(r.avertissement, "warn");
  else showToastModern("Agenda déconnecté", "ok");
}

/* ── Calendrier du mois ──────────────────────────────────────────────────── */

const AG_TYPES = {
  note:   { nom: "Note",   ico: "note-pencil" },
  icloud: { nom: "iCloud", ico: "calendar-blank" },
  tache:  { nom: "Tâche",  ico: "check-square" },
};
const AG_RELIRE_MS = 60000;   // iCloud relu en revenant sur un mois lu il y a plus d'une minute

/** Les 42 jours affichés (6 semaines, du lundi avant le 1er). */
function agFenetre() {
  const premier = new Date(_agMois.annee, _agMois.mois, 1);
  const debut = new Date(_agMois.annee, _agMois.mois, 1 - (premier.getDay() + 6) % 7);
  const jours = [];
  for (let i = 0; i < 42; i++)
    jours.push(new Date(debut.getFullYear(), debut.getMonth(), debut.getDate() + i));
  return { jours, debut: spDateISO(jours[0]), fin: spDateISO(jours[41]) };
}

function agChangerMois(delta) {
  let m = _agMois.mois + delta, a = _agMois.annee;
  while (m < 0)  { m += 12; a--; }
  while (m > 11) { m -= 12; a++; }
  _agMois = { annee: a, mois: m };
  agRenderCal();
  pilouRafraichir();   // Pilou porte la tenue du mois affiché
}

function agAujourdhui() {
  const d = new Date();
  _agMois = { annee: d.getFullYear(), mois: d.getMonth() };
  agRenderCal();
  pilouRafraichir();
}

/** « 14:00 » + 30 min → « 14:30 » (une note sans durée dure une heure, comme chez iCloud). */
function agFinNote(n) {
  if (!n.heure) return "";
  const [h, m] = n.heure.split(":").map(Number);
  const fin = h * 60 + m + (spNum(n.duree) || 60);
  return String(Math.floor(fin / 60) % 24).padStart(2, "0") + ":" + String(fin % 60).padStart(2, "0");
}

/** Une note tombe-t-elle ce jour-là ? Répétée : même jour de la semaine, du
    mois (un mois sans ce jour est sauté, comme iCloud) ou de l'année. */
function agNoteTombe(n, iso) {
  if (n.date === iso) return true;
  if (!n.repete || iso < n.date) return false;
  if (n.repete === "semaine") return Math.round((spParseISO(iso) - spParseISO(n.date)) / 86400000) % 7 === 0;
  if (n.repete === "mois") return iso.slice(8) === n.date.slice(8);
  return n.repete === "an" && iso.slice(5) === n.date.slice(5);
}

/** La prochaine fois qu'une note tombe, à partir de `iso` (dans les 400 jours), sinon null. */
function agNoteProchaine(n, iso) {
  if (n.date >= iso) return n.date;
  if (!n.repete) return null;
  const d = spParseISO(iso);
  for (let i = 0; i < 400; i++) {
    const j = spDateISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
    if (agNoteTombe(n, j)) return j;
  }
  return null;
}

/** Ce qui tombe un jour, comme sur le téléphone : par heure, la journée entière en dernier.
    `icloud` : une autre lecture d'iCloud que celle du mois affiché (tuiles de l'accueil). */
function agDuJour(iso, icloud) {
  const notes = AG.notes.filter(n => agNoteTombe(n, iso))
    .map(n => ({ type: "note", id: n.id, titre: n.titre || "Note", heure: n.heure,
                 heureFin: agFinNote(n), texte: n.texte, agenda: "Pilote" }));
  const ic = (icloud || AG.icloud[agFenetre().debut] || []).filter(e => e.debut <= iso && e.fin >= iso)
    .map(e => ({ type: "icloud", titre: e.titre, heure: e.debut === iso ? e.heure : "",
                 heureFin: e.debut === iso ? e.heureFin : "", agenda: e.agenda, couleur: e.couleur }));
  // Tâches à faire ce jour-là (Pense-bête), sans heure
  const tc = (typeof _tcBootstrapped !== "undefined" && _tcBootstrapped) ? tcAFaire().filter(t => t.echeance === iso)
    .map(t => ({ type: "tache", id: t.id, titre: t.titre, heure: "", heureFin: "", texte: t.note, agenda: "Pense-bête" })) : [];
  return notes.concat(ic, tc).sort((a, b) => (a.heure || "99").localeCompare(b.heure || "99"));
}

function agLigneHtml(e) {
  const style = e.type === "icloud" && e.couleur ? ` style="--c:${escHtml(e.couleur)}"` : "";
  return `<span class="ag-ev ag-t-${e.type}"${style} title="${escHtml((e.heure ? e.heure + " " : "") + e.titre)}">`
    + (e.heure ? `<b>${escHtml(e.heure)}</b> ` : "") + escHtml(e.titre) + `</span>`;
}

function agRenderCal() {
  const grille = document.getElementById("ag-cal-grid");
  if (!grille || !agApi()) return;
  const lbl = document.getElementById("ag-mois-lbl");
  if (lbl) lbl.textContent = SP_MONTHS[_agMois.mois] + " " + _agMois.annee;
  const dows = document.getElementById("ag-cal-dows");
  if (dows) dows.innerHTML = SP_DOWS.map(d => `<div class="sp-dow">${d}</div>`).join("");
  const f = agFenetre();
  agDessinerGrille();
  // iCloud : lu une fois par mois affiché, relu si la lecture date de plus d'une minute
  if (AG.config && AG.config.connecte && !AG.envoi
      && (!AG.icloud[f.debut] || Date.now() - (AG.icloudA[f.debut] || 0) > AG_RELIRE_MS)) agLireIcloud(f);
  else agEtatIcloud();
}

async function agLireIcloud(f) {
  const etat = document.getElementById("ag-icloud-etat");
  if (etat) etat.innerHTML = `<i class="ph ph-circle-notch ac-tourne"></i> Lecture d'iCloud…`;
  const r = await agApi().agenda_icloud(f.debut, f.fin);
  if (r && r.ok) { AG.icloud[f.debut] = r.evenements; AG.icloudA[f.debut] = Date.now(); AG.icloudErr = ""; }
  else AG.icloudErr = (r && r.error) || "iCloud ne répond pas.";
  if (agFenetre().debut === f.debut) { agDessinerGrille(); agEtatIcloud(); }
}

function agEtatIcloud() {
  const etat = document.getElementById("ag-icloud-etat");
  if (!etat) return;
  if (!(AG.config && AG.config.connecte)) {
    etat.innerHTML = `<span>Connecte iCloud pour voir ton agenda</span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="goTab('ag-connexion');_setActiveSidebar('ag-connexion')"><i class="ph ph-plug"></i> Connecter</button>`;
    return;
  }
  const e = AG.config.etat || {};
  const quand = AG.icloudErr ? `<span class="ag-err">${escHtml(AG.icloudErr)}</span>`
    : e.erreur ? `<span class="ag-err">${escHtml(e.erreur)}</span>`
    : e.quand ? `<span>Téléphone à jour à ${escHtml(e.quand)}</span>` : "";
  etat.innerHTML = quand + (AG.envoi
    ? ` <span><i class="ph ph-circle-notch ac-tourne"></i> Envoi au téléphone…</span>`
    : ` <button type="button" class="btn btn-ghost btn-sm" onclick="agMettreAJour()"><i class="ph ph-device-mobile"></i> Mettre à jour le téléphone</button>`);
}

/** Envoie tout de suite ce qui attend, puis relit iCloud : le calendrier
    montre alors exactement ce que le téléphone va montrer. */
async function agMettreAJour() {
  if (AG.envoi) return;
  AG.envoi = true;
  agEtatIcloud();
  const r = await agApi().agenda_synchroniser();
  AG.envoi = false;
  if (r && r.ok) AG.config.etat = r.etat;
  else AG.config.etat = Object.assign({}, AG.config.etat, { erreur: (r && r.error) || "Envoi impossible." });
  AG.icloud = {}; AG.icloudA = {};
  agRenderCal();
}

function agDessinerGrille() {
  const grille = document.getElementById("ag-cal-grid");
  if (!grille) return;
  const auj = spDateISO(new Date());
  grille.innerHTML = agFenetre().jours.map(d => {
    const iso = spDateISO(d);
    const liste = agDuJour(iso);
    const lignes = liste.slice(0, 3).map(agLigneHtml).join("")
      + (liste.length > 3 ? `<span class="ag-ev ag-plus">+${liste.length - 3}</span>` : "");
    return `<div class="sp-day ag-day${d.getMonth() !== _agMois.mois ? " out" : ""}${iso === auj ? " today" : ""}"
                 role="button" tabindex="0" onclick="agOuvrirJour('${iso}')"
                 onkeydown="if(event.key==='Enter')agOuvrirJour('${iso}')">
              <span class="sp-day-n">${d.getDate()}</span>${lignes}</div>`;
  }).join("");
  // Légende : un point par agenda présent ce mois-ci, dans sa couleur Apple
  const leg = document.getElementById("ag-legende");
  if (leg) {
    const vus = new Map();
    agFenetre().jours.forEach(d => agDuJour(spDateISO(d)).forEach(e => {
      const nom = e.type === "note" ? "Notes" : e.type === "tache" ? "Pense-bête" : e.agenda;
      if (!vus.has(nom)) vus.set(nom, e);
    }));
    leg.innerHTML = [...vus].map(([nom, e]) => {
      const style = e.type === "icloud" && e.couleur ? ` style="--c:${escHtml(e.couleur)}"` : "";
      return `<span class="ag-leg ag-t-${e.type}"${style}>${escHtml(nom)}</span>`;
    }).join("");
  }
}

/* ── Un jour, une note ───────────────────────────────────────────────────── */

function agOuvrirJour(iso) {
  const d = spParseISO(iso);
  document.getElementById("ag-jour-titre").textContent =
    d.getDate() + " " + SP_MONTHS[d.getMonth()] + " " + d.getFullYear();
  const liste = agDuJour(iso);
  document.getElementById("ag-jour-liste").innerHTML = liste.length ? liste.map(e => {
    const t = AG_TYPES[e.type];
    const style = e.type === "icloud" && e.couleur ? ` style="--c:${escHtml(e.couleur)}"` : "";
    const quand = e.heure ? e.heure + (e.heureFin ? " – " + e.heureFin : "") : "Toute la journée";
    const source = e.type === "icloud" ? "Agenda « " + e.agenda + " »" : t.nom;
    return `<div class="sp-srow">
      <div class="sp-sicon ag-ico ag-t-${e.type}"${style}><i class="ph ph-${t.ico}"></i></div>
      <div style="flex:1;min-width:0">
        <div class="sp-sname">${escHtml(e.titre)}</div>
        <div class="sp-smeta">${escHtml(quand)} · ${escHtml(source)}</div>
        ${e.texte ? `<div class="sp-snote">${escHtml(e.texte)}</div>` : ""}
      </div>
      ${e.type === "tache" ? `<div class="m-acts">
        <button class="m-iconbtn" title="Modifier" onclick="tcOuvrir(${Number(e.id)})"><i class="ph ph-pencil-simple"></i></button>
      </div>` : ""}
      ${e.type === "note" ? `<div class="m-acts">
        <button class="m-iconbtn" title="Modifier" onclick="agOuvrirNote('${escHtml(e.id)}', null)"><i class="ph ph-pencil-simple"></i></button>
      </div>` : ""}
    </div>`;
  }).join("") : `<div class="m-empty">Rien ce jour-là.</div>`;
  document.getElementById("ag-jour-ajout").onclick = () => agOuvrirNote(null, iso);
  document.getElementById("ov-ag-jour").classList.add("open");
}

/** libre : ouverte par « Nouvelle notification libre » (onglet Notifications) :
    même note, titrée comme telle, qui sonne à l'heure par défaut. */
function agOuvrirNote(id, iso, libre) {
  const n = id ? AG.notes.find(x => x.id === id) : null;
  AG.noteId = n ? n.id : null;
  document.getElementById("ag-note-titre").textContent = n ? "Modifier la note"
    : libre ? "Nouvelle notification libre" : "Nouvelle note";
  document.getElementById("ag-n-titre").value = n ? n.titre : "";
  document.getElementById("ag-n-date").value  = n ? n.date : (iso || spDateISO(new Date()));
  document.getElementById("ag-n-heure").value = n ? n.heure : "";
  document.getElementById("ag-n-duree").value = n && n.duree ? n.duree : "";
  document.getElementById("ag-n-texte").value = n ? n.texte : "";
  document.getElementById("ag-n-repete").value = n && n.repete || "";
  const cfg = AG.config || {};
  // « Comme les autres notes » : le réglage de l'onglet Notifications, dit en clair
  const noteGen = (cfg.alertes || {}).note || "";
  const general = AG_ALERTES_HEURE.find(o => o[0] === noteGen);
  const selAl = document.getElementById("ag-n-alerte");
  const valAl = n ? n.alerte || "" : libre ? "0" : "";
  selAl.innerHTML = agOptionsAlerte(
    [["", "Comme les autres notes (" + (general ? general[1] : agAlerteNom(noteGen) || "Pas d'alerte").toLowerCase() + ")"], ["aucune", "Aucune pour cette note"]]
      .concat(AG_ALERTES_HEURE.slice(1), [["semaine", "Une semaine avant, 9 h"]]), valAl);
  selAl.value = valAl;
  selAl.dataset.ancien = valAl;
  selAl.onchange = () => agAlerteChange(selAl);
  document.getElementById("ag-n-suppr").style.display = n ? "" : "none";
  document.getElementById("ag-n-icloud").textContent = cfg.connecte && cfg.calendrier
    ? "La note part aussi dans ton agenda iCloud, quelques secondes après."
    : "Elle reste dans Pilote tant que l'agenda iCloud n'est pas connecté (onglet iCloud).";
  closeOv("ov-ag-jour");
  openOvTop("ov-ag-note");
  setTimeout(() => document.getElementById("ag-n-titre").focus(), 50);
}

async function agEcrireNotes(notes, message) {
  const r = await agApi().save_agenda_notes(notes);
  if (r && r.gele) return false;
  if (!r || !r.ok) { showToastModern("Note non enregistrée : " + ((r && r.error) || "?"), "err"); return false; }
  AG.notes = r.notes || [];
  closeOv("ov-ag-note");
  agRenderCal();
  dashRender();   // tuiles de l'agenda (une note peut s'ajouter depuis l'accueil)
  showToastModern(message, "ok");
  return true;
}

async function agEnregistrerNote() {
  const titre = document.getElementById("ag-n-titre").value.trim();
  const date  = document.getElementById("ag-n-date").value;
  if (!titre) { showToastModern("Donne un titre à la note", "warn"); return; }
  if (!date)  { showToastModern("Choisis la date de la note", "warn"); return; }
  const note = {
    id:    AG.noteId || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    titre, date,
    heure: document.getElementById("ag-n-heure").value || "",
    duree: spNum(document.getElementById("ag-n-duree").value) || 0,
    texte: document.getElementById("ag-n-texte").value.trim(),
    repete: document.getElementById("ag-n-repete").value,
    alerte: document.getElementById("ag-n-alerte").value,
  };
  const notes = AG.noteId ? AG.notes.map(x => x.id === AG.noteId ? note : x) : AG.notes.concat([note]);
  await agEcrireNotes(notes, AG.noteId ? "Note modifiée" : "Note ajoutée");
}

async function agSupprimerNote() {
  if (!AG.noteId || !(await confirmer("Supprimer cette note ?", { texte: "Elle part aussi de l'agenda iCloud.", ok: "Supprimer" }))) return;
  await agEcrireNotes(AG.notes.filter(x => x.id !== AG.noteId), "Note supprimée");
}

/* ── Notifications (ag-notifs) ───────────────────────────────────────────
   Une alerte (VALARM) posée par Python sur les événements envoyés à iCloud :
   l'iPhone la sonne lui-même. Catalogue rangé en pastilles, une par section
   (26/10/2026) ; les rappels ne partent que si leur alerte est réglée
   (agenda.RAPPELS). */

const AG_ALERTES_HEURE = [["", "Pas d'alerte"], ["0", "À l'heure"], ["15", "15 min avant"],
  ["30", "30 min avant"], ["60", "1 h avant"], ["matin", "Le matin même, 9 h"], ["veille", "La veille, 18 h"]];
const AG_ALERTES_JOUR = [["", "Pas d'alerte"], ["matin", "Le jour même, 9 h"], ["veille", "La veille, 18 h"],
  ["semaine", "Une semaine avant, 9 h"]];
const AG_ALERTES_DATE = [["", "Pas de rappel"]].concat(AG_ALERTES_JOUR.slice(1));
const AG_ALERTES_RAPPEL = AG_ALERTES_DATE.slice(0, 3);
const AG_ALERTES_RESUME = [["", "Pas de résumé"], ["dimanche", "Le dimanche, 18 h"], ["lundi", "Le lundi, 8 h"]];
const AG_DELAIS = [2, 3, 4, 5, 7, 10, 14, 21, 30, 45, 60];   // agenda.DELAIS_VALEURS

// Pastilles de l'onglet : [id, nom, section de NAV_SECTIONS ou null]. Une
// section masquée dans la barre latérale masque sa pastille (réglages gardés).
const AG_NOTIF_CATS = [
  ["pea", "PEA", "sec-pea"], ["cto", "CTO", "sec-cto"], ["comptes", "Mes comptes", "sec-comptes"],
  ["pret", "Prêt", "sec-pret"], ["sport", "Sports", "sec-sport"], ["patri", "Patrimoine", "sec-patri"],
  ["sante", "Santé", "sec-sante"], ["garmin", "Garmin", "sec-garmin"], ["agenda", "Agenda", "sec-agenda"],
  ["general", "Pilote", null],
];
// [type, pastille, icône, nom, aide, options, réglage en plus : case de
// l'onglet iCloud (« sport », « objectifs », « pret »), « mois » (jour du mois)
// ou « delai » (nombre de jours)]. Seuls les quatre types à case partent sans
// alerte ; les autres sont des rappels, envoyés seulement si leur alerte est
// réglée (agenda.RAPPELS).
const AG_NOTIFS = [
  ["versement", "pea", "piggy-bank", "Versements prévus", "ceux de l'onglet Versements", AG_ALERTES_DATE],
  ["dividende", "pea", "coins", "Dividendes attendus", "ceux de l'onglet Dividendes", AG_ALERTES_DATE],
  ["pea-depot", "pea", "bank", "Verser sur le PEA", "chaque mois ; passe au mois suivant dès qu'un versement du mois est saisi", AG_ALERTES_RAPPEL, "mois"],
  ["pea-investir", "pea", "chart-line-up", "Investir ce mois", "chaque mois ; passe au mois suivant dès qu'un achat du mois est saisi", AG_ALERTES_RAPPEL, "mois"],
  ["pea-plan", "pea", "repeat", "Achats programmés", "le jour de chaque achat de l'onglet Plan d'épargne, pour saisir le cours payé", AG_ALERTES_DATE],
  ["pea-anniv", "pea", "cake", "Anniversaire du PEA", "date d'ouverture des Paramètres ; le cap des 5 ans est signalé", AG_ALERTES_DATE],
  ["cto-dividende", "cto", "coins", "Dividendes attendus", "ceux de chaque compte-titres", AG_ALERTES_DATE],
  ["cto-plan", "cto", "repeat", "Achats programmés", "le jour de chaque achat programmé de chaque compte-titres", AG_ALERTES_DATE],
  ["cto-investir", "cto", "chart-line-up", "Investir ce mois", "un rappel par compte-titres ; passe au mois suivant dès qu'un achat du mois est saisi", AG_ALERTES_RAPPEL, "mois"],
  ["fin-saisie", "comptes", "receipt", "Saisir les dépenses du mois", "passe au mois suivant dès qu'une opération est ajoutée ce jour-là ou après", AG_ALERTES_RAPPEL, "mois"],
  ["fin-recurrent", "comptes", "repeat", "Opérations récurrentes", "la prochaine échéance de chacune : abonnement, loyer, salaire…", AG_ALERTES_DATE],
  ["pret", "pret", "hand-coins", "Mensualités", "chaque mois", AG_ALERTES_JOUR, "pret"],
  ["pret-etapes", "pret", "flag-checkered", "Première et dernière mensualité", "", AG_ALERTES_DATE],
  ["sport", "sport", "person-simple-run", "Séances", "sans heure : 9 h le jour même", AG_ALERTES_HEURE, "sport"],
  ["objectif", "sport", "flag-checkered", "Objectifs à date", "", AG_ALERTES_JOUR, "objectifs"],
  ["sport-pause", "sport", "hourglass-medium", "Pas de séance depuis…", "compté depuis la dernière séance saisie", AG_ALERTES_RAPPEL, "delai"],
  ["releve", "patri", "bank", "Relevé du patrimoine", "chaque mois ; passe au mois suivant dès que le relevé du mois est saisi", AG_ALERTES_RAPPEL, "mois"],
  ["pesee", "sante", "scales", "Pesée du mois", "passe au mois suivant dès que la pesée du mois est saisie", AG_ALERTES_RAPPEL, "mois"],
  ["sante-pause", "sante", "hourglass-medium", "Pas de pesée depuis…", "compté depuis la dernière mesure", AG_ALERTES_RAPPEL, "delai"],
  ["sante-objectif", "sante", "target", "Objectifs à date", "ceux de l'onglet Objectifs qui ont une date", AG_ALERTES_DATE],
  ["garmin-cle", "garmin", "key", "Clé Garmin à renouveler", "le jour où elle expire, d'après la date de Garmin › Connexion", AG_ALERTES_DATE],
  ["note", "agenda", "note-pencil", "Notes de l'agenda", "le texte que tu veux ; chaque note peut avoir sa propre notification et se répéter", AG_ALERTES_HEURE],
  ["resume", "agenda", "calendar-check", "Bilan de la semaine", "la semaine écoulée : bourse, sport, dépenses, poids ; chiffres du dernier lancement de Pilote", AG_ALERTES_RESUME],
  ["sauvegarde", "general", "usb", "Sauvegarde en retard", "comptée depuis la dernière sauvegarde", AG_ALERTES_RAPPEL, "delai"],
  ["ouvrir", "general", "compass", "Pilote pas ouvert depuis…", "recule à chaque lancement de Pilote", AG_ALERTES_RAPPEL, "delai"],
  ["pense-bete", "general", "push-pin", "Pense-bêtes datés", "les tâches du Pense-bête qui ont une date et ne sont pas cochées", AG_ALERTES_DATE],
];
const AG_CASES = { sport: "sport", objectifs: "objectifs", pret: "pret" };

function agSelectHtml(type, options, valeur, inactif) {
  return `<select data-type="${type}" data-ancien="${valeur || ""}" onchange="agAlerteChange(this, agReglerNotifs)"${inactif ? " disabled" : ""}>`
    + agOptionsAlerte(options, valeur) + `</select>`;
}

/* ── Jour et heure au choix (30/10/2026) ─────────────────────────────────
   Valeur « j<N>@HH:MM » : N jours avant, à cette heure (agenda.alerte_valide).
   Comme la programmation d'un mail dans Gmail : quelques suggestions, puis
   un jour et une heure exacts. */
const AG_PRECISE = /^j(\d+)@(\d\d):(\d\d)$/;
const AG_H_JOURS = { 0: "Le jour même", 1: "La veille", 7: "Une semaine avant", 14: "Deux semaines avant" };
const AG_H_SUGG = ["j1@19:00", "j1@21:00", "j0@08:00", "j0@12:00", "j2@09:00"];

function agAlerteNom(v) {
  const m = AG_PRECISE.exec(v || "");
  if (!m) return null;
  const j = Number(m[1]), h = Number(m[2]);
  return (AG_H_JOURS[j] || j + " jours avant") + ", " + h + " h" + (m[3] !== "00" ? " " + m[3] : "");
}

/** Options du menu : celles de la liste, l'heure précise déjà choisie, et
    « Autre jour et heure… » (pas pour le résumé de la semaine). */
function agOptionsAlerte(options, valeur) {
  const perso = agAlerteNom(valeur);
  const liste = options.concat(perso ? [[valeur, perso]] : [],
    options === AG_ALERTES_RESUME ? [] : [["perso", "Autre jour et heure…"]]);
  return liste.map(([v, nom]) => `<option value="${v}"${v === (valeur || "") ? " selected" : ""}>${escHtml(nom)}</option>`).join("");
}

let _agHeure = null;   // {sel, apres} : le menu qui a ouvert la fenêtre

function agAlerteChange(sel, apres) {
  if (sel.value !== "perso") { sel.dataset.ancien = sel.value; if (apres) apres(); return; }
  _agHeure = { sel, apres };
  const m = AG_PRECISE.exec(sel.dataset.ancien || "");
  document.getElementById("ag-h-jours").value = m ? String(Number(m[1])) : "1";
  if (!document.getElementById("ag-h-jours").value) document.getElementById("ag-h-jours").value = "1";
  document.getElementById("ag-h-heure").value = m ? m[2] + ":" + m[3] : "19:00";
  document.getElementById("ag-h-sugg").innerHTML = AG_H_SUGG.map(v =>
    `<button type="button" class="ac-chip" onclick="agHeureValider('${v}')">${escHtml(agAlerteNom(v))}</button>`).join("");
  openOvTop("ov-ag-heure");
}

function agHeureFermer() {
  if (_agHeure) _agHeure.sel.value = _agHeure.sel.dataset.ancien || "";
  _agHeure = null;
  closeOv("ov-ag-heure");
}

function agHeureValider(v) {
  if (!_agHeure) return;
  if (!v) {
    const heure = document.getElementById("ag-h-heure").value;
    if (!heure) { showToastModern("Choisis une heure", "warn"); return; }
    v = "j" + document.getElementById("ag-h-jours").value + "@" + heure;
  }
  const { sel, apres } = _agHeure;
  if (![...sel.options].some(o => o.value === v)) {
    const o = new Option(agAlerteNom(v), v);
    sel.insertBefore(o, sel.querySelector('option[value="perso"]'));
  }
  sel.value = v;
  sel.dataset.ancien = v;
  _agHeure = null;
  closeOv("ov-ag-heure");
  if (apres) apres();
}

async function agOuvrirNotifs() {
  const box = document.getElementById("ag-notifs-boite");
  if (!box) return;
  const api = agApi();
  if (!api || !api.load_agenda) { box.innerHTML = `<p class="ac-note">Disponible dans l'application.</p>`; return; }
  const r = await api.load_agenda();
  if (r && r.ok) AG.config = r;
  agRenderNotifs();
}

/** Pastilles affichées : celles dont la section est visible, et « Pilote ». */
function agNotifCats() {
  const vis = _modulesVisibles();
  return AG_NOTIF_CATS.filter(([, , sec]) => !sec || vis.has(sec));
}

function agRenderNotifs() {
  const box = document.getElementById("ag-notifs-boite");
  if (!box || !AG.config) return;
  const cfg = AG.config, al = cfg.alertes || {}, jours = cfg.jours || {}, delais = cfg.delais || {};
  if (!cfg.connecte || !cfg.calendrier) {
    box.innerHTML = `<p class="ac-note">Les notifications passent par ton agenda iCloud : connecte-le d'abord
        et choisis l'agenda où Pilote écrit.</p>
      <div class="ac-btns"><button type="button" class="btn btn-primary" onclick="goTab('ag-connexion');_setActiveSidebar('ag-connexion')"><i class="ph ph-plug"></i> Connecter iCloud</button></div>`;
    return;
  }
  const cats = agNotifCats();
  if (!cats.some(c => c[0] === AG.notifCat)) AG.notifCat = cats[0][0];
  const coupe = t => t[6] in AG_CASES && !(cfg.choix || {})[AG_CASES[t[6]]];
  const pastilles = cats.map(([id, nom, sec]) => {
    const nb = AG_NOTIFS.filter(t => t[1] === id && al[t[0]] && !coupe(t)).length;
    const lib = id === "pret" && typeof prNom === "function" ? prNom() : nom;
    return `<button type="button" class="ac-chip${id === AG.notifCat ? " active" : ""}" onclick="AG.notifCat='${id}';agRenderNotifs()">`
      + `<i class="ph ph-${sec ? NAV_ICONS[sec] : "gear-six"}"></i>${escHtml(lib)}${nb ? ` <small>${nb}</small>` : ""}</button>`;
  }).join("");
  const jourHtml = type => `<select class="ag-notif-jour" data-jour="${type}" onchange="agReglerNotifs()" title="Jour du mois">`
    + Array.from({ length: 28 }, (_, i) => `<option value="${i + 1}"${i + 1 === (jours[type] || 1) ? " selected" : ""}>le ${i + 1 === 1 ? "1er" : i + 1}</option>`).join("")
    + `</select>`;
  const delaiHtml = type => `<select class="ag-notif-jour" data-delai="${type}" onchange="agReglerNotifs()" title="Nombre de jours">`
    + AG_DELAIS.map(n => `<option value="${n}"${n === delais[type] ? " selected" : ""}>${n} jours</option>`).join("")
    + `</select>`;
  const lignes = AG_NOTIFS.filter(t => t[1] === AG.notifCat).map(t => {
    const [type, , ico, nom, aide, options, plus] = t;
    const c = coupe(t);
    const champ = (plus === "mois" ? jourHtml(type) : plus === "delai" ? delaiHtml(type) : "")
      + agSelectHtml(type, options, al[type], c);
    const a = c ? "pas envoyées : à cocher dans l'onglet iCloud" : aide;
    return `<div class="ag-notif">
      <span class="ag-notif-ico"><i class="ph ph-${ico}"></i></span>
      <span class="ag-notif-nom"><b>${nom}</b>${a ? `<span class="ag-aide">${a}</span>` : ""}</span>
      <span class="ag-notif-champ">${champ}</span></div>`;
  }).join("");
  box.innerHTML = `
    <div class="ag-essai">
      <button type="button" class="btn btn-primary btn-sm" onclick="agOuvrirNote(null, null, true)"><i class="ph ph-plus"></i> Nouvelle notification libre</button>
      <button type="button" class="btn btn-ghost btn-sm" id="ag-essai-btn" onclick="agEssai()"><i class="ph ph-bell-ringing"></i> Envoyer un essai</button>
      <span class="ag-aide" id="ag-essai-msg">${escHtml(AG.essaiMsg || "Une notification d'essai sonne sur l'iPhone 2 à 3 minutes après.")}</span>
    </div>
    <div class="ac-filtres ag-notif-cats">${pastilles}</div>
    <div class="ag-notifs">${lignes}</div>
    <p class="ac-note ag-notifs-pied">Sur l'iPhone, les alertes de Calendrier doivent être autorisées
      (Réglages › Notifications › Calendrier).</p>
    <p class="ac-note" id="ag-notifs-etat">${agEtatHtml()}</p>`;
}

async function agReglerNotifs() {
  // Seule la pastille ouverte est à l'écran : les autres gardent leur réglage
  const cfg = AG.config || {};
  const alertes = Object.assign({}, cfg.alertes), jours = Object.assign({}, cfg.jours),
        delais = Object.assign({}, cfg.delais);
  document.querySelectorAll("#ag-notifs-boite select[data-type]").forEach(s => { alertes[s.dataset.type] = s.value; });
  document.querySelectorAll("#ag-notifs-boite select[data-jour]").forEach(s => { jours[s.dataset.jour] = Number(s.value); });
  document.querySelectorAll("#ag-notifs-boite select[data-delai]").forEach(s => { delais[s.dataset.delai] = Number(s.value); });
  const r = await agApi().save_agenda_alertes(alertes, jours, delais);
  if (r && r.gele) return;
  if (!r || !r.ok) { showToastModern("Réglage non enregistré : " + ((r && r.error) || "?"), "err"); return; }
  AG.config = r;
  agRenderNotifs();
  dashAgAlertesRelire();
  showToastModern("Enregistré, envoi à iCloud en cours", "ok");
}

/** Bouton « Envoyer un essai » : Python pose un événement dans 2 à 3 minutes,
    alerte à l'heure, et l'envoie tout de suite. */
async function agEssai() {
  const btn = document.getElementById("ag-essai-btn");
  if (btn) btn.disabled = true;
  try {
    const r = await agApi().save_agenda_essai();
    if (r && r.gele) return;
    if (!r || !r.ok) { showToastModern("Essai non envoyé : " + ((r && r.error) || "?"), "err"); return; }
    AG.essaiMsg = `Envoyé : ton iPhone doit sonner à ${r.heure}. Rien ? Vérifie Réglages › Notifications › Calendrier.`;
    dashAgAlertesRelire();
    await agOuvrirNotifs();   // relit l'état de l'envoi (ligne du bas)
    showToastModern("Essai envoyé à iCloud", "ok");
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ── Navigation ────────────────────────────────────────────────────────── */

(function patchGoTabAgenda() {
  const _prev = window.goTab;
  if (typeof _prev !== "function") return;
  window.goTab = function(n) {
    _prev.call(this, n);
    if (n !== "ag-cal" && n !== "ag-connexion" && n !== "ag-notifs") return;
    Promise.resolve(_agBootstrapped || agBootstrap()).then(() => {
      if (n === "ag-connexion") agOuvrir();
      else if (n === "ag-notifs") agOuvrirNotifs();
      else agRenderCal();
    });
  };
})();

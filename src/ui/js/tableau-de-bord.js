/* Tableau de bord de l'accueil : catalogue des tuiles (DASH_WIDGETS) et rendu (docs/accueil.md). */
"use strict";

/* ══════════════════════════════════════════════════════════════════════════
   ACCUEIL : TABLEAU DE BORD MODULAIRE
   Chaque tuile est un widget déclaré dans DASH_WIDGETS. L'utilisateur choisit
   lesquels afficher et dans quel ordre (Paramètres → Accueil, glisser-déposer).
   Ordre et activation vivent dans S.uiPrefs.dash.

   Un widget renvoie null quand son module n'a rien à dire : il disparaît alors
   de l'accueil au lieu d'afficher un tiret, ce qui garde le tableau de bord
   utile plutôt que décoratif.
   ══════════════════════════════════════════════════════════════════════════ */

const DASH_WIDGETS = [
  {
    // La période se choisit sur la tuile (Jour, 1S, 1M, Année, Total) ; voir dashPeaPerf
    id: "pea", label: "Performance du PEA", module: "PEA", tab: "dash",
    render() { return dashPeaPerf(); },
  },
  {
    id: "pea-valeur", label: "Valeur du PEA", module: "PEA", tab: "dash",
    render() {
      const pv = window._peaPv || {};
      if (pv.total == null) return null;
      return { lbl: "Valeur du PEA", val: eur(pv.total),
               sub: "lignes + espèces", go: "Vue d'ensemble",
               viz: dashPeaSpark("val") };
    },
  },
  {
    // Le premier ordre du plan de l'onglet Stratégie (pacPlanCourant, le même
    // calcul que la carte) ; la tuile disparaît quand il n'y a rien à acheter.
    id: "prochain-achat", label: "Prochain achat", module: "PEA", tab: "strat",
    render() {
      const r = typeof pacPlanCourant === "function" ? pacPlanCourant() : null;
      if (!r || r.bloque || !r.plan.ordres.length) return null;
      const od = r.plan.ordres[0], n = r.plan.ordres.length;
      return { lbl: "Prochain achat", val: od.n + " × " + od.label,
               sub: "prix " + pacPrix(od.pl) + (od.gratuit ? ", ordre gratuit" : "")
                    + (n > 1 ? " · " + n + " ordres, " + pacEur(r.plan.total).replace(" €", " €") + " au total" : ""),
               go: "Voir le plan" };
    },
  },
  {
    // Reçus = mêmes règles que l'onglet Dividendes (renderDividends) : les reçus
    // et les estimatifs dont la date est passée
    id: "pea-div", label: "Dividendes de l'année", module: "PEA", tab: "div",
    render() {
      const recus = dashDivRecus();
      if (!recus.length) return null;
      const an = new Date().getFullYear(), mois = new Date().getMonth();
      const cetteAnnee = recus.filter(d => d.date.startsWith(an + "-"));
      const total = cetteAnnee.reduce((s, d) => s + (d.montant || 0), 0);
      const avant = recus.filter(d => d.date.startsWith((an - 1) + "-")).reduce((s, d) => s + (d.montant || 0), 0);
      const parMois = Array.from({ length: mois + 1 }, (_, m) =>
        cetteAnnee.filter(d => Number(d.date.slice(5, 7)) === m + 1).reduce((s, d) => s + (d.montant || 0), 0));
      const n = cetteAnnee.length;
      return { lbl: "Dividendes " + an, val: eur(total),
               sub: (n ? n + " versement" + (n > 1 ? "s" : "") : "aucun encore cette année")
                    + (avant > 0 ? " · " + (an - 1) + " : " + eur(avant) : ""),
               go: "Voir les dividendes",
               viz: dashBarsMois(parMois, eur) };
    },
  },
  {
    id: "pea-div-next", label: "Prochain dividende", module: "PEA", tab: "div",
    render() {
      const auj = todayISO();
      const prevus = (S.divFuture || []).filter(d => d.date && normDate(d.date) > auj)
                                        .sort((a, b) => a.date.localeCompare(b.date));
      if (!prevus.length) return null;
      const d = prevus[0], pos = S.positions.find(p => p.ticker === d.ticker);
      return { lbl: "Prochain dividende", val: eur(d.montant),
               sub: (pos ? pos.name : d.ticker) + " · " + dashQuand(normDate(d.date))
                    + (prevus.length > 1 ? " · " + (prevus.length - 1) + " autre" + (prevus.length > 2 ? "s" : "") + " prévu" + (prevus.length > 2 ? "s" : "") : ""),
               go: "Voir les dividendes" };
    },
  },
  {
    id: "pea-plafond", label: "Plafond du PEA", module: "PEA", tab: "dep",
    render() {
      const verse = peaVersePlafond();
      if (!(verse > 0)) return null;
      const p = Math.min(100, verse / 150000 * 100);
      return { lbl: "Plafond du PEA", val: eur(verse),
               sub: "versés sur 150 000 €", go: "Voir les versements",
               // Courts : à 1024 px de large (fenêtre du test Mac), « 3,8 % du
               // plafond » et « reste 144 250,00 € » passaient sur deux lignes
               viz: dashProgress(p, p.toFixed(p < 10 ? 1 : 0).replace(".", ",") + " %",
                                 "reste " + paEur(Math.max(0, 150000 - verse))) };
    },
  },
  {
    // depPrevus : les versements annoncés, à part des vrais dépôts. Un versement
    // dont la date est passée attend qu'on le dise arrivé (onglet Versements).
    id: "pea-versement", label: "Prochain versement prévu", module: "PEA", tab: "dep",
    render() {
      const l = depPrevus();
      if (!l.length) return null;
      const v = l[0], retard = v.date < todayISO();
      return { lbl: "Prochain versement", val: eur(v.amount), cls: retard ? "c-a" : "",
               sub: retard ? "prévu " + dashQuand(v.date) + ", pas encore arrivé" : dashQuand(v.date)
                    + (l.length > 1 ? " · " + (l.length - 1) + " autre" + (l.length > 2 ? "s" : "") + " ensuite" : ""),
               go: "Voir les versements" };
    },
  },
  {
    // Même périmètre que la carte « Frais cumulés » (ordres datés d'aujourd'hui
    // ou avant), restreint à l'année
    id: "pea-frais", label: "Frais de l'année", module: "PEA", tab: "tx",
    render() {
      const an = String(new Date().getFullYear()), auj = todayISO();
      const tous = (S.transactions || []).filter(t => normDate(t.date) <= auj);
      if (!tous.length) return null;
      const txs = tous.filter(t => normDate(t.date).startsWith(an));
      const total = txs.reduce((s, t) => s + (t.frais || 0), 0);
      const gratuits = txs.filter(t => !(t.frais > 0)).length;
      return { lbl: "Frais " + an, val: eur(total),
               sub: txs.length ? txs.length + " ordre" + (txs.length > 1 ? "s" : "")
                      + (gratuits ? ", dont " + gratuits + " sans frais" : "")
                      : "aucun ordre cette année",
               go: "Voir les transactions" };
    },
  },
  {
    // Date d'ouverture saisie dans les réglages du PEA ; la tuile s'efface une
    // fois l'avantage fiscal atteint (la barre d'infos du PEA le dit déjà)
    id: "pea-5ans", label: "Cap des 5 ans", module: "PEA", tab: "dash",
    render() {
      const cible = peaDateFiscale();
      if (!cible || cible <= new Date()) return null;
      const ouv = new Date(S.ouverture + "T00:00:00");
      const p = (new Date() - ouv) / (cible - ouv) * 100;
      return { lbl: "Avantage fiscal du PEA", val: dashDuree(new Date(), cible),
               sub: "à attendre, jusqu'au " + cible.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
               go: "Voir le PEA",
               viz: dashProgress(p, "ouvert le " + ouv.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }),
                                 Math.floor(p) + " %") };
    },
  },
  {
    // Variation sur un mois (m1 de /cours, celle de la colonne « 1M » de la
    // Wishlist) ; la tuile s'efface quand rien n'a baissé
    id: "pea-wish", label: "Wishlist en baisse", module: "PEA", tab: "wish",
    render() {
      const l = (S.wishlist || []).filter(w => w.ticker && (!w.list || w.list === "pea"))
        .map(w => ({ w, v: getVar(w.ticker) }))
        .filter(x => x.v && x.v.m1 != null && x.v.m1 < 0)
        .sort((a, b) => a.v.m1 - b.v.m1);
      if (!l.length) return null;
      const x = l[0];
      return { lbl: "Wishlist en baisse", val: pct(x.v.m1), cls: "c-r",
               sub: (x.w.name || x.w.ticker) + " sur 1 mois" + (x.v.cours ? " · " + eur(x.v.cours) : ""),
               subHtml: l.length > 1 ? "puis " + l.slice(1, 3).map(y =>
                 `${escHtml(y.w.name || y.w.ticker)} <b class="c-r">${pct(y.v.m1)}</b>`).join(" · ") : "",
               go: "Voir la wishlist" };
    },
  },
  {
    // Le PEA (titres + espèces, window._peaPv) et chaque CTO (ctoResume) :
    // les chiffres de leurs vues d'ensemble, simplement additionnés
    id: "bourse-totale", label: "Toute ma bourse", module: "Bourse", tab: "dash",
    render() {
      // dashBourseMax : null si un cours manque (pas de total faux)
      const m = dashBourseMax();
      if (!m) return null;
      return { lbl: "Toute ma bourse", val: eur(Math.round(m.valeur * 100) / 100),
               // CTO pas lus (module masqué) : on ne sait pas s'il y en a
               sub: m.nCto ? "PEA + " + m.nCto + " CTO" : _ctoBootstrapped ? "le PEA seul, aucun CTO" : "le PEA seul",
               subHtml: m.eur != null ? `<b class="${m.eur >= 0 ? "c-g" : "c-r"}">${eur(Math.round(m.eur * 100) / 100, true)}</b>`
                          + (m.base > 0 ? ` (${pct(m.eur / m.base * 100)})` : "") + " au total" : "",
               go: "Voir le PEA" };
    },
  },
  {
    // Le PEA et tous les CTO, mêmes périodes que la tuile du PEA : dashBoursePerf
    id: "bourse-perf", label: "Performance de toute ma bourse", module: "Bourse", tab: "dash",
    render() { return dashBoursePerf(); },
  },
  {
    // Achats programmés (Plan d'épargne, 4.4.40) à valider, PEA et CTO
    // réunis ; mène au compte du plus ancien. Disparaît quand tout est validé.
    id: "plans-attente", label: "Achats programmés à valider", module: "Bourse", tab: "strat",
    render() {
      if (typeof peComptes !== "function") return null;
      const att = [];
      peComptes().forEach(c => peEnAttente(c.etat).forEach(e => att.push(Object.assign({ cpt: c }, e))));
      if (!att.length) return null;
      att.sort((a, b) => a.jour.localeCompare(b.jour));
      const e = att[0];
      this.tab = e.cpt.id === "pea" ? "strat" : "cto-strat@" + e.cpt.id;
      return { lbl: "Achats programmés à valider", val: String(att.length),
               sub: _peNomDans(e.cpt.etat, e.plan.ticker) + " · " + eur(e.plan.montant) + " · " + _peFd(e.jour) + " · " + e.cpt.nom,
               go: "Saisir le cours payé" };
    },
  },
  {
    id: "plans-prochains", label: "Prochains achats programmés", module: "Bourse", tab: "strat",
    render() {
      if (typeof peComptes !== "function") return null;
      const l = [];
      peComptes().forEach(c => ((c.etat && c.etat.plansProg) || []).forEach(p => {
        const j = peProchaine(p);
        if (j) l.push({ j, p, c });
      }));
      if (!l.length) return null;
      l.sort((a, b) => a.j.localeCompare(b.j));
      const x = l[0];
      this.tab = x.c.id === "pea" ? "strat" : "cto-strat@" + x.c.id;
      return { lbl: "Prochain achat programmé", val: _peFd(x.j),
               sub: _peNomDans(x.c.etat, x.p.ticker) + " · " + eur(x.p.montant) + " · " + x.c.nom
                    + (l.length > 1 ? " · " + l.length + " plans" : ""),
               go: "Voir les plans" };
    },
  },
  {
    id: "marches", label: "Marchés du jour", module: "Bourse", tab: null,
    render() { return dashMarches(); },
    ready() { return !_dashMarchesAttente; },
  },
  {
    // « Mon projet » (section Simulateurs) : même calcul que l'onglet, smResultat
    id: "sim-projet", label: "Mon projet", module: "Simulateurs", tab: "sim",
    render() { return smTuileProjet(); },
  },
  {
    id: "sim-objectif", label: "Date de l'objectif", module: "Simulateurs", tab: "sim",
    render() { return smTuileObjectif(); },
  },
  {
    id: "actus", label: "Newsletters non lues", module: "Actus", tab: "ac-boite",
    render() {
      if (typeof acConnecte !== "function" || !acConnecte()) return null;
      const nl = AC.mails.filter(m => !m.lu);
      if (!nl.length) return null;
      const m = nl[0];
      return { lbl: "Newsletters", val: String(nl.length),
               sub: nl.length > 1 ? "non lues" : "non lue",
               subHtml: `<span class="dash-clamp"><b>${escHtml(m.de || "")}</b> · ${escHtml(m.objet || "")}</span>`,
               go: "Lire" };
    },
  },
  {
    id: "patrimoine", label: "Patrimoine net", module: "Patrimoine", tab: "pa-vue",
    render() {
      if (typeof _paNet === "undefined" || !_paNet) return null;
      if (!(PA && PA.releves && PA.releves.length)) return null;
      let sub = "relevé " + paDeMois(_paNet.date);
      if (typeof _paSerie !== "undefined" && _paSerie.length > 1) {
        const d = _paSerie[_paSerie.length - 1].net - _paSerie[_paSerie.length - 2].net;
        sub = (d >= 0 ? "+" : "−") + paEur(Math.abs(d)) + " ce mois-ci";
      }
      return { lbl: "Patrimoine net", val: paEur(_paNet.net),
               cls: _paNet.net >= 0 ? "" : "c-r", sub, go: "Voir le patrimoine",
               viz: dashSpark((typeof _paSerie !== "undefined" ? _paSerie : []).map(x => x.net)) };
    },
  },
  {
    id: "patri-rappel", label: "Rappel du relevé mensuel", module: "Patrimoine", tab: "pa-vue",
    render() {
      if (typeof PA === "undefined" || !PA) return null;
      // Aucune ligne saisie à la main : rien à relever chaque mois (UX-09)
      if (!(PA.comptes || []).some(c => !c.archived && !c.auto)) return null;
      if (paMoisSaisi()) return null;   // rien à rappeler : le widget s'efface
      return { lbl: "Relevé de patrimoine", val: "À faire",
               sub: "Le relevé " + paDeMois(_paMois) + " n'est pas saisi", go: "Le faire maintenant" };
    },
  },
  {
    // _paNet.detail (calculé côté Python), regroupé par type de compte, aux
    // couleurs de la répartition de l'onglet Patrimoine
    id: "pa-repartition", label: "Répartition du patrimoine", module: "Patrimoine", tab: "pa-vue",
    render() {
      if (typeof _paNet === "undefined" || !_paNet || !(PA && PA.releves && PA.releves.length)) return null;
      const parType = {};
      _paNet.detail.filter(d => d.type !== "dette" && d.montant > 0)
        .forEach(d => { parType[d.type] = (parType[d.type] || 0) + d.montant; });
      const l = Object.entries(parType).sort((a, b) => b[1] - a[1]);
      const total = l.reduce((s, x) => s + x[1], 0);
      if (!(total > 0)) return null;
      const barre = `<div class="dash-stack">${l.map(([t, v]) =>
        `<i style="flex:${v};background:${escHtml(paType(t).color || "var(--txt3)")}" title="${escHtml(paType(t).label || t)} : ${paEur(v)}"></i>`).join("")}</div>`;
      const leg = `<div class="dash-leg">${l.slice(0, 3).map(([t, v]) =>
        `<span><i style="background:${escHtml(paType(t).color || "var(--txt3)")}"></i>${escHtml(paType(t).label || t)} ${Math.round(v / total * 100)} %</span>`).join("")}</div>`;
      return { lbl: "Répartition du patrimoine", val: paEur(total),
               sub: "d'actifs en " + dashMoisAn(new Date(_paNet.date + "T00:00:00")) + (_paNet.dettes > 0 ? ", " + paEur(_paNet.dettes) + " de dettes" : ""),
               go: "Voir le patrimoine", viz: barre + leg };
    },
  },
  {
    // _paSerie : un point par mois, du premier relevé au mois en cours
    id: "pa-an", label: "Patrimoine sur un an", module: "Patrimoine", tab: "pa-vue",
    render() {
      if (typeof _paSerie === "undefined" || _paSerie.length < 2) return null;
      const fin = _paSerie[_paSerie.length - 1];
      const d = new Date(fin.date + "T00:00:00"); d.setFullYear(d.getFullYear() - 1);
      const ilYaUnAn = paMoisIso(d);
      const i = Math.max(0, _paSerie.findIndex(p => p.date >= ilYaUnAn));
      const debut = _paSerie[i], diff = fin.net - debut.net;
      return { lbl: "Patrimoine sur un an", val: (diff >= 0 ? "+" : "−") + paEur(Math.abs(diff)),
               cls: diff >= 0 ? "c-g" : "c-r",
               sub: (debut.date === ilYaUnAn ? "en douze mois" : "depuis " + dashMoisAn(new Date(debut.date + "T00:00:00")))
                    + (debut.net > 0 ? " · " + pct(diff / debut.net * 100) : ""),
               go: "Voir le patrimoine", viz: dashSpark(_paSerie.slice(i).map(p => p.net)) };
    },
  },
  {
    // Objectif saisi sur la tuile (S.uiPrefs.dashObjectif = {montant, date}) ;
    // sans objectif, la tuile propose d'en fixer un
    id: "pa-objectif", label: "Objectif de patrimoine", module: "Patrimoine", tab: "pa-vue",
    render() {
      if (typeof _paNet === "undefined" || !_paNet || !(PA && PA.releves && PA.releves.length)) return null;
      const o = (S.uiPrefs && S.uiPrefs.dashObjectif) || null;
      const btn = lib => `<button type="button" class="btn btn-ghost btn-sm dash-tile-btn"
        onclick="event.stopPropagation();dashObjectifOuvrir()"><i class="ph ph-${o ? "pencil-simple" : "target"}"></i> ${lib}</button>`;
      if (!o || !(o.montant > 0))
        return { lbl: "Objectif de patrimoine", val: null, sub: "Fixe un montant à atteindre, et une date si tu veux savoir combien mettre de côté chaque mois.",
                 go: null, viz: btn("Fixer un objectif") };
      const net = _paNet.net, reste = o.montant - net;
      const p = Math.max(0, net / o.montant * 100);
      let sub = reste <= 0 ? "objectif atteint" : "reste " + paEur(reste), mois = null;
      if (reste > 0 && o.date) {
        const fin = new Date(o.date + "T00:00:00"), auj = new Date();
        mois = (fin.getFullYear() - auj.getFullYear()) * 12 + fin.getMonth() - auj.getMonth();
        sub += mois > 0 ? ", soit " + paEur(Math.ceil(reste / mois)) + " par mois d'ici " + dashMoisAn(fin)
                        : ", échéance de " + dashMoisAn(fin) + " passée";
      }
      return { lbl: "Objectif : " + paEur(o.montant), val: Math.floor(p) + " %", cls: reste <= 0 ? "c-g" : "",
               sub, go: "Voir le patrimoine",
               viz: dashProgress(p, "net : " + paEur(net), mois > 0 ? mois + " mois restants" : "") + btn("Modifier") };
    },
  },
  {
    id: "sport", label: "Sport du mois", module: "Sports", tab: "sp-agenda",
    render() {
      if (typeof SP === "undefined" || !SP) return null;
      const now = new Date();
      const t = spTotals(spMonthSessions(now.getFullYear(), now.getMonth()));
      return { lbl: "Sport ce mois-ci", val: spFmtDur(t.min),
               sub: t.n ? t.n + " séance" + (t.n > 1 ? "s" : "") + " en " + SP_MONTHS[now.getMonth()]
                        : "Aucune séance ce mois-ci",
               go: "Ouvrir l'agenda", viz: dashSportWeeks() };
    },
  },
  {
    id: "sport-goal", label: "Prochain objectif sportif", module: "Sports", tab: "sp-goals",
    render() {
      if (typeof SP === "undefined" || !SP) return null;
      const g = homeNextGoal();
      if (!g) return null;
      if (g.kind === "event" && g.date) {
        const days = Math.round((spParseISO(g.date) - spParseISO(spDateISO(new Date()))) / 86400000);
        const tl = spGoalTimeline(g);
        return { lbl: "Prochain objectif", val: days === 0 ? "Aujourd'hui" : "J−" + days,
                 sub: g.title, go: "Voir les objectifs",
                 viz: dashProgress(tl.pct, "Préparation : " + spFmtDur(tl.t.min),
                                   tl.t.n + " séance" + (tl.t.n > 1 ? "s" : "")) };
      }
      return { lbl: "Prochain objectif", val: "◎", sub: g.title, go: "Voir les objectifs" };
    },
  },
  {
    // Semaine du lundi au dimanche ; la moyenne est celle des statistiques
    // (spMoyenneHebdo), sur l'année en cours
    id: "sport-semaine", label: "Sport de la semaine", module: "Sports", tab: "sp-agenda",
    render() {
      if (typeof SP === "undefined" || !SP || !spSessions().length) return null;
      const now = new Date();
      const lundi = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7);
      const du = spDateISO(lundi), au = spDateISO(new Date(lundi.getFullYear(), lundi.getMonth(), lundi.getDate() + 6));
      const t = spTotals(spSessions().filter(s => s.date >= du && s.date <= au));
      const moy = spMoyenneHebdo(now.getFullYear()).min;
      return { lbl: "Sport cette semaine", val: t.min ? spFmtDur(t.min) : "0 h",
               sub: t.n ? t.n + " séance" + (t.n > 1 ? "s" : "") + " depuis lundi" : "Aucune séance depuis lundi",
               go: "Ouvrir l'agenda",
               viz: moy > 0 ? dashProgress(t.min / moy * 100, "moyenne : " + spFmtDur(moy) + " par semaine",
                                           Math.round(t.min / moy * 100) + " %") : "" };
    },
  },
  {
    // Comparé à l'an dernier à la même date, jamais à une période d'avant le
    // suivi (spTrackStart), comme les chiffres clés du module
    id: "sport-annee", label: "Cumul de l'année", module: "Sports", tab: "sp-stats",
    render() {
      if (typeof SP === "undefined" || !SP || !spSessions().length) return null;
      const now = new Date(), an = now.getFullYear();
      const t = spTotals(spYearSessions(an));
      const debut = spTrackStart();
      const memeJour = spDateISO(new Date(an - 1, now.getMonth(), now.getDate()));
      const avant = spTotals(spSessions().filter(s => s.date >= (an - 1) + "-01-01" && s.date <= memeJour));
      let sub;
      if (debut > (an - 1) + "-01-01") {
        sub = debut.startsWith(String(an)) ? "depuis le " + spFmtDayMonth(debut) + ", début du suivi"
                                           : "suivi commencé le " + spFmtDayMonth(debut) + " " + debut.slice(0, 4);
      } else sub = spDelta(t.min, avant.min, "dur", (an - 1) + " à la même date");
      const parMois = Array.from({ length: now.getMonth() + 1 }, (_, m) => spTotals(spMonthSessions(an, m)).min);
      // Pas de barres vides pour les mois d'avant le suivi : ce n'était pas « zéro sport »
      const premier = debut.startsWith(String(an)) ? Number(debut.slice(5, 7)) - 1 : 0;
      return { lbl: "Sport en " + an, val: spFmtDur(t.min) === "—" ? "0 h" : spFmtDur(t.min), sub,
               go: "Voir les statistiques", viz: dashBarsMois(parMois, spFmtDur, premier) };
    },
  },
  {
    id: "sport-derniere", label: "Dernière séance", module: "Sports", tab: "sp-agenda",
    render() {
      if (typeof SP === "undefined" || !SP) return null;
      const s = dashDerniereSeance();
      if (!s) return null;
      const sp = spSportById(s.sport);
      return { lbl: "Dernière séance", val: dashIlYa(s.date),
               sub: String(sp.label || "Séance").split(" / ")[0] + (spSummary(s) ? " · " + spSummary(s) : ""),
               go: "Ouvrir l'agenda" };
    },
  },
  {
    // Même total que la carte « Distance » du mois (spTotals, natation en km)
    id: "sport-km", label: "Kilomètres du mois", module: "Sports", tab: "sp-agenda",
    render() {
      if (typeof SP === "undefined" || !SP) return null;
      const now = new Date();
      const l = spMonthSessions(now.getFullYear(), now.getMonth());
      const t = spTotals(l);
      if (!(t.km > 0)) return null;
      const parSport = {};
      l.forEach(s => { const k = spDistKm(s); if (k > 0) parSport[s.sport] = (parSport[s.sport] || 0) + k; });
      return { lbl: "Distance en " + SP_MONTHS[now.getMonth()], val: spFmtNum(t.km, 1) + " km",
               sub: Object.entries(parSport).sort((a, b) => b[1] - a[1]).slice(0, 3)
                 .map(([id, km]) => String(spSportById(id).label || id).split(" / ")[0] + " " + spFmtNum(km, km < 10 ? 1 : 0) + " km").join(" · "),
               go: "Ouvrir l'agenda" };
    },
  },
  {
    // Raccourci de saisie, comme « Ajouter une dépense » : le bouton ouvre la
    // fenêtre « Nouvelle séance » sans passer par l'agenda
    id: "sport-ajout", label: "Ajouter une séance", module: "Sports", tab: "sp-agenda",
    render() {
      if (typeof SP === "undefined" || !SP) return null;
      const now = new Date();
      const n = spMonthSessions(now.getFullYear(), now.getMonth()).length;
      const s = dashDerniereSeance();
      return { lbl: "Séances " + dashDeMois(), val: String(n),
               sub: s ? "dernière : " + dashIlYa(s.date).toLowerCase() : "aucune séance saisie",
               go: "Ouvrir l'agenda",
               viz: `<button type="button" class="btn btn-primary btn-sm dash-tile-btn"
                       onclick="event.stopPropagation();spOpenSession(null)"><i class="ph ph-plus"></i> Ajouter une séance</button>` };
    },
  },
  {
    id: "poids", label: "Poids actuel", module: "Santé", tab: "sa-suivi",
    render() {
      if (typeof SA === "undefined" || !SA) return null;
      const last = saLast(); if (!last || last.poids == null) return null;
      // Même pesée de référence que l'onglet Suivi (saRef), réglable ici aussi
      const prev = saRef();
      const d = saDelta("poids", last.poids, prev ? prev.poids : null);
      const o = saCompareOptions(true);
      // Dans l'en-tête, à droite de « Poids » (4.4.13) : sur sa propre ligne
      // au-dessus de la courbe, il rendait la tuile la plus haute de l'accueil
      // et la 2e rangée sortait de l'écran à 1366 × 720
      const cmp = o.disabled ? "" :
        `<label class="sa-cmp dash-cmp" title="Comparer avec" onclick="event.stopPropagation()">vs
           <select aria-label="Comparer avec" onchange="saSetCompare(this.value)">${o.html}</select></label>`;
      return { lbl: "Poids", val: saFmt("poids", last.poids),
               cls: saDeltaClass("poids", last.poids, prev ? prev.poids : null) === "down" ? "c-g" : "",
               sub: d ? d + " " + saRefLabel(prev) : (prev ? "pas de poids à comparer" : "première pesée"),
               subHtml: dashSanteCompo(last, prev),
               go: "Voir le suivi", coin: cmp, viz: dashSanteSpark(prev) };
    },
  },
  {
    id: "sante-goal", label: "Objectif de poids", module: "Santé", tab: "sa-goals",
    render() {
      if (typeof SA === "undefined" || !SA) return null;
      const g = saGoals()[0]; if (!g) return null;
      const p = saGoalProgress(g);
      if (p.current === null) return null;
      const m = saMetric(g.metric);
      return { lbl: (m.label || g.metric) + " → " + saFmt(g.metric, g.target),
               val: p.pct.toFixed(0) + " %",
               sub: p.done ? "objectif atteint"
                           : "reste " + saFmt(g.metric, Math.abs(g.target - p.current)),
               go: "Voir les objectifs", viz: dashProgress(p.pct) };
    },
  },
  {
    // Comme le relevé de patrimoine : à faire tant que le mois n'a aucune
    // pesée (choix d'Arthur, 12/10/2026), effacé ensuite. Rien tant que le
    // module n'a jamais servi.
    id: "sante-rappel", label: "Rappel de pesée", module: "Santé", tab: "sa-suivi",
    render() {
      if (typeof SA === "undefined" || !SA || !saMesures().length) return null;
      const mois = todayISO().slice(0, 7);
      if (saMesures().some(m => String(m.date || "").startsWith(mois))) return null;
      const last = saLast();
      return { lbl: "Pesée du mois", val: "À faire",
               sub: SP_MONTHS[new Date().getMonth()].replace(/^./, c => c.toUpperCase()) + " n'a pas encore de pesée"
                    + (last ? " · dernière : " + dashIlYa(last.date).toLowerCase() : ""),
               go: "Voir le suivi", viz: dashBoutonsPesee() };
    },
  },
  {
    id: "sante-ajout", label: "Ajouter une pesée", module: "Santé", tab: "sa-suivi",
    render() {
      if (typeof SA === "undefined" || !SA) return null;
      const last = saLast();
      return { lbl: "Dernière pesée", val: last ? dashIlYa(last.date) : "Aucune",
               sub: last ? saDateCourte(last.date) + (last.poids != null && last.poids !== "" ? " · " + saFmt("poids", last.poids) : "")
                         : "première pesée à saisir",
               go: "Voir le suivi", viz: dashBoutonsPesee() };
    },
  },
  {
    id: "pret", label: "Prêt", module: "Prêt", tab: "pr-overview",
    render() {
      if (typeof PR === "undefined" || !PR || !PR.pret || !PR.pret.montant) return null;
      const reste = paValeurAuto({ auto: "pret" });
      if (reste === null) return null;
      return { lbl: prNom(), val: paEur(reste),
               sub: "capital restant dû", go: "Voir le prêt" };
    },
  },
  {
    // Échéancier théorique tiré de la configuration du prêt (1re mensualité,
    // durée, montant) : il n'affiche que la prochaine échéance. Les
    // remboursements, eux, restent saisis à la main (choix d'Arthur).
    id: "pret-mensualite", label: "Prochaine mensualité", module: "Prêt", tab: "pr-overview",
    render() {
      if (typeof PR === "undefined" || !PR || !PR.pret) return null;
      const p = PR.pret, m = prN(p.mensualite), duree = prN(p.duree_remboursement);
      if (!(m > 0) || !p.date_premier_remboursement) return null;
      const auj = prToday();
      if (p.date_premier_remboursement > auj) {
        const d = new Date(p.date_premier_remboursement + "T00:00:00");
        return { lbl: "Première mensualité", val: dashDuree(new Date(), d),
                 sub: prEur(m) + " le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
                 go: "Voir le prêt" };
      }
      let k = 0;
      while (prAddMonths(p.date_premier_remboursement, k) < auj && (!duree || k < duree)) k++;
      if (duree && k >= duree) return null;   // dernière échéance passée
      const date = prAddMonths(p.date_premier_remboursement, k);
      return { lbl: "Prochaine mensualité", val: prEur(m),
               sub: dashQuand(date) + (duree ? " · " + (k + 1) + "ᵉ sur " + duree : ""),
               go: "Voir le prêt",
               viz: duree ? dashProgress(k / duree * 100, k + " échéance" + (k > 1 ? "s" : "") + " passée" + (k > 1 ? "s" : ""),
                                         (duree - k) + " restante" + (duree - k > 1 ? "s" : "")) : "" };
    },
  },
  {
    // « Gains nets » de la vue d'ensemble du prêt (prOverview) : latents +
    // réalisés + intérêts − frais
    id: "pret-gains", label: "Ce que rapporte le prêt", module: "Prêt", tab: "pr-overview",
    render() {
      if (typeof PR === "undefined" || !PR || !PR.pret || !prN(PR.pret.montant)) return null;
      const o = prOverview();
      if (!(o.valeur_portefeuille > 0) && !o.benefice_net) return null;
      return { lbl: "Ce que rapporte le prêt", val: eur(o.benefice_net, true),
               cls: o.benefice_net >= 0 ? "c-g" : "c-r",
               sub: "gains nets, frais déduits · placements : " + prEur(o.valeur_portefeuille),
               go: "Voir le prêt" };
    },
  },
  {
    // Raccourci de saisie : le bouton ouvre la fenêtre « Nouvelle dépense » de
    // Mes comptes sans passer par l'onglet ; le reste de la tuile y mène.
    // Le total vient de finComputeMonthTotals, le même que la carte
    // « Dépenses du mois » : pas de second calcul.
    id: "depense", label: "Ajouter une dépense", module: "Comptes", tab: "fin-month",
    render() {
      if (typeof F === "undefined" || !F) return null;
      const now = new Date();
      const t = finComputeMonthTotals(now.getFullYear(), now.getMonth());
      return { lbl: "Dépenses " + dashDeMois(), val: finFmtAbs(t.expense),
               sub: t.expCount + " dépense" + (t.expCount > 1 ? "s" : "") + " saisie" + (t.expCount > 1 ? "s" : ""),
               go: "Voir mes comptes",
               viz: `<button type="button" class="btn btn-primary btn-sm dash-add-exp"
                       onclick="event.stopPropagation();dashAddExpense()"><i class="ph ph-plus"></i> Ajouter une dépense</button>` };
    },
  },
  {
    // Import des relevés (budget_releves.py) : le bouton d'import, et ce qui
    // reste à classer (finAClasser) avec un raccourci vers la liste filtrée
    id: "fin-releve", label: "Importer un relevé", module: "Comptes", tab: "fin-month",
    render() {
      if (typeof F === "undefined" || !F) return null;
      const n = F.transactions.filter(finAClasser).length;
      const dern = F.transactions.filter(t => t.releve).map(t => t.createdAt || "").sort().pop();
      return { lbl: "Relevés de banque", val: n ? n + " à classer" : dern ? "Tout est classé" : "Aucun import",
               sub: dern ? "dernier import le " + _finDateToFR(dern.slice(0, 10)) : "CSV, Excel, OFX, QIF ou capture d'écran de ta banque",
               go: "Voir mes comptes",
               viz: `<span class="dash-releve-btns"><button type="button" class="btn btn-primary btn-sm dash-add-exp"
                       onclick="event.stopPropagation();dashImporterReleve()"><i class="ph ph-download-simple"></i> Importer un relevé</button>` +
                    (n ? `<button type="button" class="btn btn-ghost btn-sm"
                       onclick="event.stopPropagation();finVoirAClasser()">Classer</button>` : "") + `</span>` };
    },
  },
  {
    // Abonnements repérés (finAbo*) : total par mois des dépenses récurrentes,
    // et ce qui demande un coup d'œil (repérés, hausse, plus passé)
    id: "fin-abos", label: "Mes abonnements", module: "Comptes", tab: "fin-month",
    render() {
      if (typeof F === "undefined" || !F) return null;
      const n = F.recurrences.filter(r => r.type === "expense" && r.status !== "paused").length;
      const al = finAboAlertes(), cand = finAboCandidats();
      if (!n && !cand.length) return null;
      const hausse = al.find(a => a.genre === "hausse");
      const sub = hausse ? hausse.r.label + " : +" + finFmtAbs(hausse.apres - hausse.avant) + " par mois"
        : al.length ? al[0].r.label + " n'est plus passé"
        : cand.length ? cand.length + " repéré" + (cand.length > 1 ? "s" : "") + " dans tes dépenses"
        : n + " dépense" + (n > 1 ? "s" : "") + " récurrente" + (n > 1 ? "s" : "");
      return { lbl: "Mes abonnements", val: finFmtAbs(finAboTotalMois()) + " / mois", sub,
               go: "Voir mes comptes",
               viz: `<button type="button" class="btn btn-ghost btn-sm"
                       onclick="event.stopPropagation();dashVoirAbos()">${al.length || cand.length ? "À regarder" : "Voir"}</button>` };
    },
  },
  {
    // finComputeMonthTotals : les mêmes totaux que l'onglet Mois
    id: "fin-solde", label: "Solde du mois", module: "Comptes", tab: "fin-month",
    render() {
      if (typeof F === "undefined" || !F) return null;
      const now = new Date();
      const t = finComputeMonthTotals(now.getFullYear(), now.getMonth());
      if (!t.income && !t.expense) return null;
      return { lbl: "Solde " + dashDeMois(), val: finFmtSigned(t.net),
               cls: t.net >= 0 ? "c-g" : "c-r",
               sub: !(t.income > 0) ? "aucun revenu saisi ce mois-ci"
                    : t.epargne ? Math.round(t.epargne / t.income * 100) + " % des revenus mis de côté"   // taux de l'onglet Analyse
                    : t.net >= 0 ? Math.round(t.net / t.income * 100) + " % des revenus mis de côté"
                    : Math.round(t.expense / t.income * 100) + " % des revenus dépensés",
               subHtml: `revenus <b>${finFmtAbs(t.income)}</b> · dépenses <b>${finFmtAbs(t.expense)}</b>`,
               go: "Voir mes comptes" };
    },
  },
  {
    // Le schéma de l'onglet Analyse en petit (faTuile, comptes-analyse.js)
    id: "fin-analyse", label: "Où va ton argent", module: "Comptes", tab: "fin-analyse",
    render() { return faTuile(); },
  },
  {
    // Le pendant de « Ajouter une dépense », pour les revenus
    id: "fin-revenu", label: "Ajouter un revenu", module: "Comptes", tab: "fin-month",
    render() {
      if (typeof F === "undefined" || !F) return null;
      const now = new Date();
      const t = finComputeMonthTotals(now.getFullYear(), now.getMonth());
      return { lbl: "Revenus " + dashDeMois(), val: finFmtAbs(t.income),
               sub: t.incCount + " revenu" + (t.incCount > 1 ? "s" : "") + " saisi" + (t.incCount > 1 ? "s" : ""),
               go: "Voir mes comptes",
               viz: `<button type="button" class="btn btn-primary btn-sm dash-add-exp"
                       onclick="event.stopPropagation();dashAddExpense('income')"><i class="ph ph-plus"></i> Ajouter un revenu</button>` };
    },
  },
  {
    id: "usb", label: "Sauvegarde", module: "Sauvegarde", tab: null,
    render() {
      const s = window._dashUsb;
      if (!s) return null;
      const d = svDerniereCopie(s);   // la même date que la ligne sous les boutons
      if (!d && !s.count) return null;
      let sub = s.dossier ? "dans un dossier"
              : s.count ? `${s.count} clé${s.count > 1 ? "s" : ""} branchée${s.count > 1 ? "s" : ""}`
                        : "aucune clé branchée";
      // Jamais faite : sans orange, comme la ligne sous les boutons
      let val = "Jamais", cls = "";
      if (d) {
        const j = -dashJours(todayISO(d));
        val = j === 0 ? "Aujourd'hui" : (j === 1 ? "Hier" : "Il y a " + j + " j");
        if (j >= svAlerteJours(s)) cls = "c-a";
      }
      return { lbl: "Dernière sauvegarde", val, cls, sub, go: null };
    },
  },
  {
    // Bilan de l'année avec Pilou (12/11/2026) : du 1er décembre au 31 janvier
    id: "an-bilan", label: "Ton année avec Pilou", module: "Bilan", tab: null,
    render() { return dashAnBilan(); },
  },
  {
    // Pense-bête (12/11/2026, « Tâches » jusqu'à la 4.4.72). La tuile « Tâches
    // du jour » a fondu dans la tuile Pense-bête (dashConfig la remplace)
    id: "tc-retard", label: "Tâches en retard", module: "Pense-bête", tab: "tc-liste",
    render() { return dashTcRetard(); },
  },
  {
    // Agenda (22/10/2026) : ce que montre le calendrier aujourd'hui (iCloud + notes)
    id: "ag-jour", label: "Aujourd'hui dans l'agenda", module: "Agenda", tab: "ag-cal",
    render() { return dashAgJour(); },
  },
  {
    id: "ag-semaine", label: "Cette semaine dans l'agenda", module: "Agenda", tab: "ag-cal",
    render() { return dashAgSemaine(); },
  },
  {
    id: "ag-notes", label: "Prochaines notes", module: "Agenda", tab: "ag-cal",
    render() { return dashAgNotes(); },
  },
  {
    // Notifications (26/10/2026) : ce qui va sonner sur le téléphone
    id: "ag-alertes", label: "Prochaines notifications", module: "Agenda", tab: "ag-notifs",
    render() { return dashAgAlertes(); },
  },
  {
    // Garmin (03/11/2026) : la forme du jour lue sur la montre (garmin.json)
    id: "ga-sommeil", label: "Sommeil de la nuit", module: "Garmin", tab: "ga-forme",
    render() { return dashGaSommeil(); },
  },
  {
    id: "ga-forme", label: "Body Battery et VFC", module: "Garmin", tab: "ga-forme",
    render() { return dashGaForme(); },
  },
  {
    id: "ga-pas", label: "Pas du jour", module: "Garmin", tab: "ga-forme",
    render() { return dashGaPas(); },
  },
  {
    id: "ga-intensite", label: "Minutes intenses de la semaine", module: "Garmin", tab: "ga-forme",
    render() { return dashGaIntensite(); },
  },
  {
    // Seulement si le cycle est coché et suivi dans Garmin Connect
    id: "ga-cycle", label: "Cycle", module: "Garmin", tab: "ga-forme",
    render() { return dashGaCycle(); },
  },
  {
    id: "ga-record", label: "Dernier record", module: "Garmin", tab: "ga-forme",
    render() { return dashGaRecord(); },
  },
  {
    // Montres (03/11/2026) : la dernière séance de Garmin, Coros ou d'un .fit
    id: "mo-derniere", label: "Dernière séance de la montre", module: "Montres", tab: "ga-forme",
    render() { return dashMoDerniere(); },
  },
  {
    // Seulement avec une montre connectée : rouge si l'accès est refusé
    id: "mo-synchro", label: "Synchro des montres", module: "Montres", tab: "ga-forme",
    render() { return dashMoSynchro(); },
  },
  {
    id: "co-forme", label: "Forme Coros", module: "Montres", tab: "ga-forme",
    render() { return dashCoForme(); },
  },
  {
    // 03/11/2026 : meilleurs temps de course (tout l'historique Garmin)
    id: "ga-records", label: "Records de course", module: "Garmin", tab: "ga-forme",
    render() { return dashGaRecords(); },
  },
  {
    // Les tâches du module Pense-bête (taches.json, 4.4.73) : sans onglet, pour
    // rester sur l'accueil même section masquée, et y ajouter des tâches
    id: "pense-bete", label: "Pense-bête", module: "Pense-bête", tab: null,
    render() { return dashNotesTuile(); },
  },
  {
    // Bilan de la semaine passée (01/11/2026) : la page, avec son PDF
    id: "bilan", label: "Bilan de la semaine", module: "Bilan", tab: null,
    render() { return dashBilanTuile(); },
  },
];

const DASH_DEFAUT = ["pea", "sport", "sport-goal"];   // l'accueil historique

/* Tuiles qui affichent des cours ou l'historique du PEA : au lancement, la
   fenêtre attend ces données (5 s au plus) seulement si l'une d'elles est
   allumée. Les tuiles d'un CTO ou de la Crypto (« cto:… », « crypto-pv:… »,
   même motif que ctoLignesPatrimoine) en sont aussi.
   Une nouvelle tuile qui lit _peaPv, ctoResume, getVar, l'historique ou le
   Patrimoine (lignes « auto ») s'ajoute ici. */
const TUILES_A_COURS = new Set(["pea", "pea-valeur", "prochain-achat", "pea-wish",
  "bourse-totale", "bourse-perf", "marches", "patrimoine", "pa-repartition",
  "pa-an", "pa-objectif", "pret-gains", "sim-projet", "sim-objectif"]);

function dashConfig() {
  const p = (typeof S !== "undefined" && S && S.uiPrefs) ? S.uiPrefs : {};
  let cfg = Array.isArray(p.dash) ? p.dash.slice() : null;
  if (!cfg) cfg = DASH_WIDGETS.map(w => ({ id: w.id, on: DASH_DEFAUT.includes(w.id) }));
  // Un widget ajouté par une mise à jour apparaît, éteint, en fin de liste
  DASH_WIDGETS.forEach(w => {
    if (!cfg.some(c => c.id === w.id)) cfg.push({ id: w.id, on: false });
  });
  // « Tâches du jour » (fondue dans le Pense-bête en 4.4.73) était allumée :
  // le Pense-bête prend sa place, s'il n'était pas déjà affiché
  if (cfg.some(c => c.id === "tc-jour" && c.on)) {
    cfg = cfg.filter(c => c.id !== "pense-bete" || c.on);
    if (!cfg.some(c => c.id === "pense-bete"))
      cfg[cfg.findIndex(c => c.id === "tc-jour")] = { id: "pense-bete", on: true };
  }
  return cfg.filter(c => DASH_WIDGETS.some(w => w.id === c.id));
}

async function dashSaveConfig(cfg) {
  if (typeof S === "undefined" || !S) return;
  if (!S.uiPrefs) S.uiPrefs = {};
  // Tuiles d'un CTO pas lu (module masqué, donc absent de DASH_WIDGETS) :
  // gardées telles quelles, elles reviennent avec le module
  if (!_ctoBootstrapped && Array.isArray(S.uiPrefs.dash)) {
    S.uiPrefs.dash.forEach(c => {
      if (/^cto(-perf)?:/.test(String(c.id)) && !cfg.some(x => x.id === c.id)) cfg.push(c);
    });
  }
  S.uiPrefs.dash = cfg;
  try {
    if (window.pywebview && pywebview.api) await pywebview.api.save_ui_prefs(S.uiPrefs);
  } catch (e) {}
}

/* ── Rendu de l'accueil ─────────────────────────────────────── */

let _dashEdit     = false;   // mode crayon : on choisit les tuiles sur l'accueil
let _dashPickSlot = null;    // tuile en cours de remplacement (null = ajout)

/**
 * Le module d'un widget a-t-il fini de charger ?
 * Tant que non, on affiche un squelette : une tuile absente pendant deux
 * secondes donne l'impression que l'accueil ne marche pas, alors qu'il attend.
 */
function dashModuleReady(mod) {
  switch (mod) {
    case "PEA":        return !!window._peaPv;
    case "Sports":     return _spBootstrapped;
    case "Prêt":       return _prBootstrapped;
    case "Santé":      return _saBootstrapped;
    case "Patrimoine": return _paBootstrapped;
    case "Sauvegarde": return !!window._dashUsb;
    case "Comptes":    return _finBootstrapped;
    case "CTO":        return _ctoBootstrapped;
    case "Crypto":     return _ctoBootstrapped;
    // Module CTO masqué : jamais chargé, la tuile n'a pas à l'attendre
    case "Simulateurs": return smComptesLus();
    case "Bourse":     return !!window._peaPv && (_ctoBootstrapped || !_modulesVisibles().has("sec-cto"));
    // Boîte connectée : attendre le premier relevé (réussi ou non)
    case "Actus":      return _acBootstrapped && (!acConnecte() || !!AC.majA || !!AC.erreur);
    // Première lecture d'iCloud en cours : squelette, ensuite on garde la dernière
    case "Agenda":     return _agBootstrapped && !(_dashAg.attente && !_dashAg.debut);
    case "Garmin":     return _gaBootstrapped;
    case "Montres":    return _gaBootstrapped && _coBootstrapped;
    case "Pense-bête": return _tcBootstrapped;
  }
  return true;
}

function dashToggleEdit(on) {
  _dashEdit = (on === undefined) ? !_dashEdit : !!on;
  dashRender();
}

function dashRenderBar() {
  const btn = document.getElementById("dash-edit-btn");
  if (!btn) return;
  btn.innerHTML = _dashEdit ? '<i class="ph ph-check"></i> Terminé'
                            : '<i class="ph ph-pencil-simple"></i> Modifier les tuiles';
  btn.classList.toggle("btn-primary", _dashEdit);
  btn.classList.toggle("btn-ghost", !_dashEdit);
}

/** Une tuile. En mode édition elle devient un bouton : clic = la remplacer. */
function dashCardHtml(w, d, muted) {
  const act = _dashEdit
    ? ` draggable="true" data-id="${escHtml(w.id)}" title="Changer cette tuile"` +
      ` onclick="dashOpenPick('${w.id}')"`
    : ((d.go !== null && w.tab)
        ? ` onclick="goTab('${w.tab}');_setActiveSidebar('${w.tab}')" style="cursor:pointer"`
        : ` style="cursor:default"`);
  const outils = _dashEdit
    ? `<span class="dash-card-x" title="Retirer cette tuile"
             onclick="event.stopPropagation();dashToggle('${w.id}', false)"><i class="ph ph-x"></i></span>
       <span class="dash-card-pen"><i class="ph ph-pencil-simple"></i></span>`
    : "";
  return `<div class="home-card${muted ? " dash-muted" : ""}"${act}>
    ${outils}
    <span class="home-card-lbl">${dashIcon(w)}${escHtml(d.lbl)}${d.coin ? `<span class="dash-coin">${d.coin}</span>` : ""}</span>
    ${d.val != null ? `<span class="home-card-val ${d.cls || ""}">${d.val}</span>` : ""}
    ${(d.sub || d.val != null) ? `<span class="home-card-sub">${escHtml(d.sub || "")}</span>` : ""}
    ${d.subHtml ? `<span class="home-card-sub">${d.subHtml}</span>` : ""}
    ${d.viz ? `<div class="home-card-viz${d.vizCls ? " " + d.vizCls : ""}">${d.viz}</div>` : ""}
    ${(!_dashEdit && d.go && w.tab) ? `<span class="home-card-go">${escHtml(d.go)} →</span>` : ""}
  </div>`;
}

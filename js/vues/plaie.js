// Étapes 3 à 5 – Dossier d'une plaie : soins, évaluations, traitements, photos, obligations, avis, communications
import { sb, ok, esc, toast, erreur, dialogueForm, confirmer, ouvrirDialogue, nomPatient, nomProfil, peutSoigner, estAdmin, today, fmt, fmtD, fmtDT,
  pastille, TYPES_PLAIE, EXSUDAT, EVOLUTION, MOTIFS, JUSTIFS, STATUTS_OBL, urlSignee, telecharger } from "../core.js";
import { chargerRegles, categorie, plaieActive, manquesPlaie } from "../donnees.js";
import { formulairePlaie } from "./plaies.js";
import { jour, addDays } from "../../schedule.js";

export const champsEvaluation = [
  { id: "date_eval", label: "Date de l'évaluation", type: "date", required: true, half: true, max: today() },
  { id: "evolution", label: "Évolution depuis la dernière évaluation", type: "radio", options: EVOLUTION },
  { type: "titre", label: "Dimensions (cm)" },
  { id: "longueur", label: "Longueur", type: "number", step: "0.1", min: 0, max: 200, half: true },
  { id: "largeur", label: "Largeur", type: "number", step: "0.1", min: 0, max: 200, half: true },
  { id: "profondeur", label: "Profondeur", type: "number", step: "0.1", min: 0, max: 50, half: true },
  { type: "titre", label: "Évaluation TIME" },
  { type: "html", html: `<h4 class="time-h">T – Tissu (lit de la plaie, %)</h4>` },
  { id: "granulation_pct", label: "Granulation %", type: "number", min: 0, max: 100, half: true },
  { id: "fibrine_pct", label: "Fibrine %", type: "number", min: 0, max: 100, half: true },
  { id: "necrose_pct", label: "Nécrose %", type: "number", min: 0, max: 100, half: true },
  { type: "html", html: `<h4 class="time-h">I – Infection / inflammation</h4>` },
  { id: "infection", label: "Signes d'infection", placeholder: "ex. aucun, rougeur, chaleur, œdème, fièvre" },
  { id: "odeur", label: "Présence d'odeur", type: "checkbox" },
  { type: "html", html: `<h4 class="time-h">M – Humidité</h4>` },
  { id: "exsudat", label: "Quantité d'exsudat", type: "radio", options: EXSUDAT },
  { type: "html", html: `<h4 class="time-h">E – Berges et peau</h4>` },
  { id: "berges", label: "État des berges / épidermisation", placeholder: "ex. régulières, macérées, décollées" },
  { id: "peau_peri", label: "Peau périphérique", placeholder: "ex. saine, eczéma, macération" },
  { type: "titre", label: "Autres" },
  { id: "douleur", label: "Douleur (0 à 10)", type: "number", min: 0, max: 10, half: true },
  { id: "commentaires", label: "Commentaires infirmiers", type: "textarea" },
];

export const champsSoin = [
  { id: "date_soin", label: "Date du soin", type: "date", required: true, half: true, max: today() },
  { id: "heure", label: "Heure", type: "time", half: true },
  { id: "type_soin", label: "Type de passage", type: "radio", required: true, options: { changement_pansement: "Changement de pansement", surveillance: "Surveillance sans changement de pansement" } },
  { id: "produits", label: "Produits utilisés" },
  { id: "type_pansement", label: "Type de pansement" },
  { id: "traitements", label: "Traitements appliqués" },
  { id: "commentaires", label: "Commentaires infirmiers", type: "textarea" },
];

const champsTraitement = [
  { id: "date_debut", label: "Date de début", type: "date", required: true, half: true },
  { id: "frequence", label: "Fréquence des changements", half: true, placeholder: "ex. tous les 2 jours" },
  { id: "produits", label: "Produits utilisés" },
  { id: "type_pansement", label: "Type de pansement" },
  { id: "traitements", label: "Traitements appliqués" },
  { id: "commentaires", label: "Commentaires", type: "textarea" },
];

const surface = (e) => e.longueur != null && e.largeur != null ? Math.round(e.longueur * e.largeur * 10) / 10 : null;
const dims = (e) => [e.longueur, e.largeur, e.profondeur].some((x) => x != null) ? `${e.longueur ?? "?"} × ${e.largeur ?? "?"} × ${e.profondeur ?? "?"} cm` : "—";

let onglet = "resume";

export async function afficher(el, id) {
  const [w, regles] = await Promise.all([sb.from("plaies").select("*").eq("id", id).maybeSingle().then(ok), chargerRegles()]);
  if (!w) { el.innerHTML = `<p>Plaie introuvable.</p><a class="btn" href="#/plaies">Retour</a>`; return; }
  const [p, soins, evaluations, traitements, photos, obligations, avis, comms] = await Promise.all([
    sb.from("patients").select("*").eq("id", w.patient_id).single().then(ok),
    sb.from("soins").select("*").eq("plaie_id", id).order("date_soin", { ascending: false }).then(ok),
    sb.from("evaluations").select("*").eq("plaie_id", id).order("date_eval").order("created_at").then(ok),
    sb.from("traitements").select("*").eq("plaie_id", id).order("date_debut", { ascending: false }).then(ok),
    sb.from("photos").select("*").eq("plaie_id", id).order("date_photo", { ascending: false }).order("created_at", { ascending: false }).then(ok),
    sb.from("v_obligations").select("*").eq("plaie_id", id).order("date_prevue").order("seq").then(ok),
    sb.from("avis").select("*").eq("plaie_id", id).order("date_avis", { ascending: false }).then(ok),
    sb.from("communications").select("*").eq("plaie_id", id).order("created_at", { ascending: false }).then(ok),
  ]);
  sb.rpc("journaliser_acces", { p_patient: p.id }).then(() => {});
  const cat = categorie(w, regles);
  const auj = today();
  const manques = manquesPlaie(w, { evaluations, photos, soins, regles });
  const derniere = evaluations[evaluations.length - 1];
  const nbSurv = soins.filter((s) => s.type_soin === "surveillance").length;
  const maxSurv = cat === "complexe" ? regles.max_surveillances_complexe : regles.max_surveillances_simple;
  const alertes = obligations.filter((o) => ["en_retard", "a_realiser"].includes(o.statut));
  const conforme = obligations.filter((o) => o.date_prevue <= auj).every((o) => ["realise", "non_applicable"].includes(o.statut));
  const soignant = peutSoigner();

  const ONGLETS = { resume: "Résumé", obligations: "Échéances", evaluations: "Évaluations", photos: `Photos (${photos.length})`, soins: "Soins et traitements", communications: "Communications" };

  const ligneObl = (o) => `<li class="obl ${o.statut}">
    <div><b>${esc(o.libelle)}</b>${o.reglementaire ? "" : " <small>(rappel interne)</small>"}<br>
    <small>Prévue ${fmt(o.date_prevue)} (J${jour(w, o.date_prevue)})${o.date_realisee ? ` · réalisée ${fmt(o.date_realisee)}${o.realise_en_retard ? " (en retard)" : ""}` : ""}</small>
    ${o.justification_type ? `<br><small>${esc(JUSTIFS[o.justification_type])} : ${esc(o.justification_texte || "")} — ${esc(nomProfil(o.justifie_par))}</small>` : ""}</div>
    <div class="row">${pastille(o.statut, STATUTS_OBL[o.statut])}
      ${soignant && !o.date_realisee && o.nature === "photo" && ["en_retard", "a_realiser"].includes(o.statut) ? `<a class="btn primary small" href="#/soin/${w.id}">Prendre la photo</a>` : ""}
      ${o.communication_id ? `<a class="btn small" href="#/communication/${o.communication_id}">Communication</a>` : ""}
      ${soignant && !o.date_realisee && o.nature === "avis" ? `<button class="small" data-act="avis">Enregistrer l'avis</button>` : ""}
      ${soignant && !o.date_realisee ? `<button class="small ghost" data-act="justif" data-id="${o.id}">${o.justification_type ? "Modifier la justification" : "Non réalisable…"}</button>` : ""}</div></li>`;

  const vues = {
    resume: () => `
      <dl class="infos card">
        <dt>Patient</dt><dd><a href="#/patient/${p.id}">${esc(nomPatient(p))}</a></dd>
        <dt>Type de plaie</dt><dd>${esc(TYPES_PLAIE[w.type_plaie] || "—")}${w.type_plaie_autre ? " – " + esc(w.type_plaie_autre) : ""}</dd>
        <dt>Catégorie</dt><dd>${w.type === "complexe" ? "Complexe d'emblée" : cat === "complexe" ? `Simple, complexe depuis le ${fmt(addDays(w.date_debut, regles.duree_soins_simples + regles.duree_prolongation))} (J${regles.duree_soins_simples + regles.duree_prolongation + 1})` : "Simple"}</dd>
        <dt>Date d'apparition</dt><dd>${fmtD(w.date_apparition) || "—"}</dd>
        <dt>Premier soin (J1)</dt><dd>${fmtD(w.date_debut)}${plaieActive(w) ? ` · aujourd'hui J${jour(w, auj)}` : ""}</dd>
        <dt>Fin des soins</dt><dd>${w.date_fin ? fmtD(w.date_fin) : "En cours"}</dd>
        <dt>Étiologie</dt><dd>${esc(w.etiologie || "—")}</dd>
        <dt>Surveillances sans changement</dt><dd>${nbSurv} / ${maxSurv ?? "?"}</dd>
        <dt>Dernière évaluation</dt><dd>${derniere ? `${fmt(derniere.date_eval)} · ${dims(derniere)}${derniere.evolution ? " · " + EVOLUTION[derniere.evolution] : ""}` : "—"}</dd>
        <dt>Traitement en cours</dt><dd>${traitements[0] ? esc([traitements[0].type_pansement, traitements[0].produits, traitements[0].frequence].filter(Boolean).join(" · ")) : "—"}</dd>
      </dl>
      <p>${conforme ? pastille("realise", "Toutes les obligations échues sont réalisées") : pastille("en_retard", "Des obligations ne sont pas satisfaites : dossier non conforme")}</p>
      ${soignant ? `<div class="row actions">
        <button data-act="modifier">Modifier la plaie</button>
        ${plaieActive(w) ? `<button data-act="terminer" class="ghost">Fin des soins (plaie guérie)</button>` : `<button data-act="reprendre" class="ghost">Reprendre les soins</button>`}
        <button data-act="categorie" class="ghost">Passer en ${w.type === "simple" ? "complexe d'emblée" : "simple"}</button>
        <button data-act="rappel" class="ghost">+ Rappel interne</button></div>` : ""}`,

    obligations: () => `
      <p class="muted">Calcul automatique à partir de la date du premier soin et des éléments encodés. Les règles sont modifiables dans Paramètres.</p>
      <ul class="obls">${obligations.map(ligneObl).join("") || "<li>Aucune obligation.</li>"}</ul>
      <h3>Avis du médecin ou de l'infirmier-relais</h3>
      ${soignant ? `<button data-act="avis">+ Enregistrer un avis reçu</button>` : ""}
      <ul class="timeline">${avis.map((a) => `<li><span class="d">${fmtD(a.date_avis)} · ${a.source === "medecin" ? "Médecin" : "Infirmier-relais"}</span><span>${esc(a.contenu || "")}</span></li>`).join("") || "<li>Aucun avis enregistré.</li>"}</ul>`,

    evaluations: () => {
      const avecS = evaluations.filter((e) => surface(e) != null);
      const maxS = Math.max(1, ...avecS.map(surface));
      return `${soignant ? `<button class="primary" data-act="evaluation">+ Nouvelle évaluation</button>` : ""}
        <p class="muted">Les évaluations ne sont jamais modifiées : chaque nouvelle évaluation s'ajoute à l'historique.</p>
        ${avecS.length ? `<h3>Évolution de la surface (longueur × largeur)</h3><div class="bars">${avecS.map((e) =>
          `<div class="bar"><span class="lab">${fmt(e.date_eval)}</span><span class="track"><span style="width:${(surface(e) / maxS) * 100}%"></span></span><b>${surface(e)} cm²</b></div>`).join("")}</div>` : ""}
        ${evaluations.length ? `<div class="scroll"><table class="cmp"><thead><tr><th>Date</th>${evaluations.map((e) => `<th>${fmtD(e.date_eval)}</th>`).join("")}</tr></thead><tbody>
          ${[["Dimensions", dims], ["T – Granulation", (e) => e.granulation_pct != null ? e.granulation_pct + " %" : "—"], ["T – Fibrine", (e) => e.fibrine_pct != null ? e.fibrine_pct + " %" : "—"],
            ["T – Nécrose", (e) => e.necrose_pct != null ? e.necrose_pct + " %" : "—"], ["M – Exsudat", (e) => EXSUDAT[e.exsudat] || "—"], ["I – Odeur", (e) => e.odeur == null ? "—" : e.odeur ? "Oui" : "Non"],
            ["I – Infection", (e) => esc(e.infection || "—")], ["E – Berges", (e) => esc(e.berges || "—")], ["E – Peau périphérique", (e) => esc(e.peau_peri || "—")], ["Douleur", (e) => e.douleur != null ? e.douleur + "/10" : "—"],
            ...(evaluations.some((e) => e.time_t || e.time_i || e.time_m || e.time_e) ? [["TIME – T (ancien)", (e) => esc(e.time_t || "—")], ["TIME – I (ancien)", (e) => esc(e.time_i || "—")], ["TIME – M (ancien)", (e) => esc(e.time_m || "—")], ["TIME – E (ancien)", (e) => esc(e.time_e || "—")]] : []),
            ["Évolution", (e) => EVOLUTION[e.evolution] || "—"], ["Commentaires", (e) => esc(e.commentaires || "—")], ["Infirmier", (e) => esc(nomProfil(e.infirmier_id) || "—")]]
            .map(([l, f]) => `<tr><th>${l}</th>${evaluations.map((e) => `<td>${f(e)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : `<p class="muted">Aucune évaluation.</p>`}`;
    },

    photos: () => `
      ${soignant && plaieActive(w) ? `<a class="btn cam-btn" href="#/photo/${w.id}">PRENDRE UNE PHOTO</a>` : ""}
      ${photos.filter((f) => f.storage_path).length > 1 ? `<button data-act="comparer" class="block">Comparer deux photos</button>` : ""}
      <div class="galerie">${photos.map((f) => `<figure class="ph ${f.qualite !== "ok" ? "bad" : ""}">
        ${f.storage_path ? `<button class="thumb" data-voir="${f.id}"><img data-path="${esc(f.storage_path)}" alt="Photo du ${fmtD(f.date_photo)}"></button>` : `<div class="thumb vide">${f.nom_fichier?.startsWith("Photo envoyée en PDF") ? "Envoyée en PDF<br>(non conservée)" : "Photo hors application<br>(date seule)"}</div>`}
        <figcaption><b>${fmtD(f.date_photo)}</b> · J${jour(w, f.date_photo)}${f.prise_le ? `<br><small>Prise le ${fmtDT(f.prise_le)}</small>` : ""}
        <br><small>${esc(nomProfil(f.user_id) || "")}</small>${f.qualite !== "ok" ? `<br>${pastille("en_retard", f.qualite === "floue" ? "Photo floue" : "Inexploitable")}` : ""}
        ${f.commentaire ? `<br><small>${esc(f.commentaire)}</small>` : ""}</figcaption></figure>`).join("") || `<p class="muted">Aucune photo.</p>`}</div>
      ${soignant ? `<details class="card"><summary>Photo déjà prise hors application (date seule)</summary>
        <p class="muted">Pour une photo déjà versée au dossier infirmier par un autre moyen. Préfère « Prendre une photo » pour conserver l'original ici.</p>
        <div class="row"><button class="small" data-act="photo-auj">Photo prise aujourd'hui</button>
        <label class="row" style="gap:6px">ou le <input type="date" id="pdHors" max="${auj}" min="${w.date_debut}" style="width:auto;margin:0"></label>
        <button class="small" data-act="photo-date">Ajouter</button></div></details>` : ""}`,

    soins: () => `
      ${soignant ? `<div class="row"><button class="primary" data-act="soin">+ Encoder un soin</button><button data-act="traitement">+ Nouveau traitement</button></div>` : ""}
      <p>Surveillances sans changement de pansement : <b>${nbSurv} / ${maxSurv ?? "?"}</b> ${nbSurv >= (maxSurv || 99) ? pastille("en_retard", "Maximum atteint") : ""}</p>
      <h3>Plan de traitement</h3>
      <ul class="timeline">${traitements.map((t) => `<li><span class="d">depuis le ${fmtD(t.date_debut)}</span><span>${esc([t.type_pansement, t.produits, t.frequence, t.traitements].filter(Boolean).join(" · "))}${t.commentaires ? `<br><small>${esc(t.commentaires)}</small>` : ""}</span></li>`).join("") || "<li>Aucun traitement encodé.</li>"}</ul>
      <h3>Soins réalisés</h3>
      <ul class="timeline">${soins.map((s) => `<li><span class="d">${fmtD(s.date_soin)}${s.heure ? " " + s.heure.slice(0, 5) : ""} · J${jour(w, s.date_soin)}</span>
        <span>${s.type_soin === "surveillance" ? "Surveillance" : "Changement de pansement"}${[s.type_pansement, s.produits, s.traitements].filter(Boolean).length ? " · " + esc([s.type_pansement, s.produits, s.traitements].filter(Boolean).join(" · ")) : ""}
        ${s.commentaires ? `<br><small>${esc(s.commentaires)}</small>` : ""}<br><small class="muted">${esc(nomProfil(s.infirmier_id))}</small>
        ${estAdmin() ? `<br><button class="small" data-act="rapport" data-soin="${s.id}">GÉNÉRER LE PDF${s.rapport_statut === "genere" ? " (déjà généré)" : ""}</button>` : ""}</span></li>`).join("") || "<li>Aucun soin encodé.</li>"}</ul>`,

    communications: () => `
      ${soignant ? `<button class="primary" data-act="comm">+ Nouvelle communication</button>` : ""}
      <p class="muted">Les communications sont préparées automatiquement aux échéances. Aucun envoi automatique au médecin : le secrétariat vérifie et transmet via CareConnect.</p>
      ${comms.map((c) => `<a class="item" href="#/communication/${c.id}"><div><div class="who">${esc(MOTIFS[c.motif])}</div>
        <div class="what">Créée le ${fmtD(c.created_at)}${c.transmis_le ? ` · transmise le ${fmtD(c.transmis_le)}` : ""}</div><div>${pastille(c.statut)}</div></div></a>`).join("") || `<p class="muted">Aucune communication.</p>`}`,
  };

  el.innerHTML = `
    <a href="#/patient/${p.id}" class="back">← ${esc(nomPatient(p))}</a>
    <div class="head"><h1 class="titre">${esc(w.localisation || "Plaie")}</h1>
      <p class="muted">${esc(nomPatient(p))} · ${cat === "complexe" ? "plaie complexe" : "plaie simple"}${plaieActive(w) ? ` · J${jour(w, auj)}` : " · soins terminés"}</p></div>
    ${soignant && plaieActive(w) ? `<a class="btn cam-btn" href="#/soin/${w.id}">PHOTO ET SOIN</a>` : ""}
    ${manques.length ? `<div class="alerte red"><div class="corps"><b>À compléter</b><br>${manques.map(esc).join("<br>")}</div></div>` : ""}
    ${alertes.map((o) => `<div class="alerte ${o.statut === "en_retard" ? "red" : "orange"}"><div class="corps"><b>${esc(o.libelle)}</b><br><small>${fmt(o.date_prevue)} · ${o.statut === "en_retard" ? "en retard" : "à réaliser"}</small></div></div>`).join("")}
    <div class="seg tabs">${Object.entries(ONGLETS).map(([k, l]) => `<button data-tab="${k}" class="${k === onglet ? "on" : ""}">${l}</button>`).join("")}</div>
    <div id="contenu"></div>`;

  const contenu = el.querySelector("#contenu");
  const rendre = async () => {
    contenu.innerHTML = vues[onglet]();
    el.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === onglet));
    // vignettes privées (liens signés temporaires, jamais publics)
    for (const img of contenu.querySelectorAll("img[data-path]")) {
      urlSignee("photos", img.dataset.path + ".thumb.jpg").then((u) => { img.src = u; img.onerror = () => urlSignee("photos", img.dataset.path).then((v) => { img.onerror = null; img.src = v; }); })
        .catch(() => urlSignee("photos", img.dataset.path).then((u) => img.src = u).catch(() => {}));
    }
  };
  el.querySelectorAll("[data-tab]").forEach((b) => b.onclick = () => { onglet = b.dataset.tab; rendre(); });
  const recharger = () => afficher(el, id);

  el.onclick = async (e) => {
    const b = e.target.closest("[data-act],[data-voir]");
    if (!b || !el.contains(b)) return;
    try {
      if (b.dataset.voir) return voirPhoto(photos.find((f) => f.id === b.dataset.voir), w, evaluations, recharger);
      const act = b.dataset.act;
      if (act === "rapport") {
        const d = ouvrirDialogue(`<h2>Rapport PDF du soin</h2>
          <label class="radio"><input type="checkbox" id="hist"> Inclure l'historique de la plaie (évaluations précédentes et évolution)</label>
          <div class="row end"><button class="ghost" data-close>Annuler</button><button id="go" class="primary">GÉNÉRER LE PDF</button></div>`);
        d.querySelector("#go").onclick = async () => {
          const g = d.querySelector("#go"); g.disabled = true; g.textContent = "Préparation…";
          try { const { telechargerRapport } = await import("./envois.js"); await telechargerRapport(b.dataset.soin, d.querySelector("#hist").checked); d.close(); }
          catch (err) { erreur(err); g.disabled = false; g.textContent = "GÉNÉRER LE PDF"; }
        };
        return;
      }
      if (act === "modifier") { if (await formulairePlaie(p.id, w)) recharger(); }
      if (act === "terminer" && await confirmer("Marquer la fin des soins pour cette plaie aujourd'hui ?", { ok: "Fin des soins", danger: false })) {
        ok(await sb.from("plaies").update({ date_fin: auj }).eq("id", w.id)); toast("Soins terminés"); recharger();
      }
      if (act === "reprendre") { ok(await sb.from("plaies").update({ date_fin: null }).eq("id", w.id)); recharger(); }
      if (act === "categorie" && await confirmer(`Changer la catégorie en « ${w.type === "simple" ? "complexe d'emblée" : "simple"} » ? Les échéances seront recalculées.`, { danger: false })) {
        ok(await sb.from("plaies").update({ type: w.type === "simple" ? "complexe" : "simple" }).eq("id", w.id)); recharger();
      }
      if (act === "evaluation") {
        const prev = evaluations[evaluations.length - 1];
        const v = await dialogueForm("Nouvelle évaluation", champsEvaluation, { date_eval: auj, evolution: prev ? "" : "" }, {
          verifier: (x) => {
            if (x.date_eval < w.date_debut) return "La date doit être postérieure au premier soin.";
            if ((x.granulation_pct || 0) + (x.fibrine_pct || 0) + (x.necrose_pct || 0) > 100) return "Granulation + fibrine + nécrose ne peuvent dépasser 100 %.";
            if (prev && !x.evolution) return "Indique l'évolution par rapport à l'évaluation précédente.";
            return null;
          },
        });
        if (v) { ok(await sb.from("evaluations").insert({ ...v, plaie_id: w.id })); toast("Évaluation enregistrée"); onglet = "evaluations"; recharger(); }
      }
      if (act === "soin") {
        const v = await dialogueForm("Encoder un soin", [...champsSoin, { id: "avec_eval", label: "Ajouter ensuite une évaluation de la plaie", type: "checkbox" }],
          { date_soin: auj, heure: new Date().toTimeString().slice(0, 5), type_soin: "changement_pansement", type_pansement: traitements[0]?.type_pansement, produits: traitements[0]?.produits });
        if (v) {
          const avecEval = v.avec_eval; delete v.avec_eval;
          ok(await sb.from("soins").insert({ ...v, plaie_id: w.id })); toast("Soin enregistré"); onglet = "soins";
          if (avecEval) { onglet = "evaluations"; await afficher(el, id); el.querySelector('[data-act="evaluation"]')?.click(); return; }
          recharger();
        }
      }
      if (act === "traitement") {
        const v = await dialogueForm("Nouveau plan de traitement", champsTraitement, { date_debut: auj });
        if (v) { ok(await sb.from("traitements").insert({ ...v, plaie_id: w.id })); toast("Traitement enregistré"); onglet = "soins"; recharger(); }
      }
      if (act === "avis") {
        const v = await dialogueForm("Avis reçu", [
          { id: "date_avis", label: "Date de l'avis", type: "date", required: true, max: auj },
          { id: "source", label: "Avis de", type: "radio", required: true, options: { medecin: "Médecin", infirmier_relais: "Infirmier-relais" } },
          { id: "contenu", label: "Contenu de l'avis", type: "textarea", rows: 4 },
        ], { date_avis: auj, source: "medecin" });
        if (v) { ok(await sb.from("avis").insert({ ...v, plaie_id: w.id })); toast("Avis enregistré"); onglet = "obligations"; recharger(); }
      }
      if (act === "justif") {
        const o = obligations.find((x) => x.id === b.dataset.id);
        const v = await dialogueForm("Obligation non réalisable", [
          { id: "justification_type", label: "Motif", type: "select", options: JUSTIFS, required: true },
          { id: "justification_texte", label: "Justification", type: "textarea", required: true },
          { type: "html", html: `<p class="muted">Seul « Non applicable » rend l'obligation conforme. Un refus ou une impossibilité est tracé mais le dossier reste signalé comme non conforme.</p>` },
        ], o);
        if (v) {
          ok(await sb.from("obligations").update({ ...v, justifie_par: (await sb.auth.getUser()).data.user.id, justifie_le: new Date().toISOString() }).eq("id", o.id));
          toast("Justification enregistrée"); recharger();
        }
      }
      if (act === "rappel") {
        const v = await dialogueForm("Rappel interne", [
          { id: "date_rappel", label: "Date", type: "date", required: true, min: auj },
          { id: "texte", label: "Rappel", required: true },
        ], { date_rappel: addDays(auj, 1) });
        if (v) { ok(await sb.from("rappels").insert({ ...v, plaie_id: w.id, patient_id: p.id })); toast("Rappel ajouté"); }
      }
      if (act === "comm") {
        const v = await dialogueForm("Nouvelle communication", [
          { id: "motif", label: "Motif", type: "select", options: MOTIFS, required: true },
          { id: "motif_texte", label: "Précision", type: "textarea" },
        ], { motif: "autre" });
        if (v) { const c = ok(await sb.from("communications").insert({ ...v, plaie_id: w.id, patient_id: p.id }).select().single()); location.hash = `#/communication/${c.id}`; }
      }
      if (act === "photo-auj" || act === "photo-date") {
        const dte = act === "photo-auj" ? auj : el.querySelector("#pdHors").value;
        if (!dte) { toast("Choisis une date"); return; }
        ok(await sb.from("photos").insert({ plaie_id: w.id, date_photo: dte, commentaire: "Photo prise hors application" }));
        toast("Photo enregistrée (date seule)"); recharger();
      }
      if (act === "comparer") comparer(photos.filter((f) => f.storage_path), w, evaluations);
    } catch (err) { erreur(err); }
  };
  rendre();
  void estAdmin;
}

function evalProche(evaluations, date) {
  return evaluations.filter((e) => e.date_eval <= date).pop() || null;
}

async function voirPhoto(f, w, evaluations, recharger) {
  const ev = evalProche(evaluations, f.date_photo);
  const d = ouvrirDialogue(`<div class="row between"><h2>Photo du ${fmtD(f.date_photo)}</h2><button class="ghost" data-close>Fermer</button></div>
    <img class="pleine" alt="Photo de la plaie">
    <p>J${jour(w, f.date_photo)}${f.prise_le ? ` · prise le ${fmtDT(f.prise_le)}` : ""} · ${esc(nomProfil(f.user_id))}${f.nom_fichier ? ` · ${esc(f.nom_fichier)}` : ""}${f.taille ? ` · ${(f.taille / 1048576).toFixed(1)} Mo` : ""}</p>
    ${ev ? `<p class="muted">Évaluation du ${fmtD(ev.date_eval)} : ${dims(ev)}</p>` : ""}
    <form class="form" id="fq">
      <label>Commentaire<textarea name="commentaire" rows="2">${esc(f.commentaire || "")}</textarea></label>
      <fieldset><legend>Contrôle de qualité</legend>
        ${Object.entries({ ok: "Exploitable", floue: "Floue", inexploitable: "Inexploitable" }).map(([k, l]) => `<label class="radio"><input type="radio" name="qualite" value="${k}" ${f.qualite === k ? "checked" : ""}> ${l}</label>`).join("")}
        <small class="muted">Une photo floue ou inexploitable ne satisfait pas l'obligation de photo.</small></fieldset>
      <div class="row end"><button type="button" id="dl">Télécharger l'original</button>${peutSoigner() ? `<button class="primary">Enregistrer</button>` : ""}</div>
    </form>`, { large: true });
  urlSignee("photos", f.storage_path).then((u) => d.querySelector("img").src = u).catch(erreur);
  d.querySelector("#dl").onclick = () => telecharger("photos", f.storage_path, f.nom_fichier).catch(erreur);
  d.querySelector("#fq").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      ok(await sb.from("photos").update({ commentaire: fd.get("commentaire") || null, qualite: fd.get("qualite") }).eq("id", f.id));
      toast("Photo mise à jour"); d.close(); recharger();
    } catch (err) { erreur(err); }
  };
}

function comparer(photos, w, evaluations) {
  const opts = photos.map((f, i) => `<option value="${i}">${fmtD(f.date_photo)} · J${jour(w, f.date_photo)}</option>`).join("");
  const d = ouvrirDialogue(`<div class="row between"><h2>Comparer</h2><button class="ghost" data-close>Fermer</button></div>
    <div class="cmp2"><div><select id="ca">${opts}</select><img id="ia" alt=""><p id="ta" class="muted"></p></div>
    <div><select id="cb">${opts}</select><img id="ib" alt=""><p id="tb" class="muted"></p></div></div>`, { large: true });
  const maj = (s, img, t) => {
    const f = photos[+d.querySelector(s).value];
    urlSignee("photos", f.storage_path).then((u) => d.querySelector(img).src = u);
    const ev = evalProche(evaluations, f.date_photo);
    d.querySelector(t).textContent = ev ? `Évaluation du ${fmtD(ev.date_eval)} : ${dims(ev)}` : "Pas d'évaluation à cette date";
  };
  d.querySelector("#ca").value = String(photos.length - 1);
  d.querySelector("#cb").value = "0";
  d.querySelector("#ca").onchange = () => maj("#ca", "#ia", "#ta");
  d.querySelector("#cb").onchange = () => maj("#cb", "#ib", "#tb");
  maj("#ca", "#ia", "#ta"); maj("#cb", "#ib", "#tb");
}

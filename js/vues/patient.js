// Étape 2 – Fiche individuelle du patient
import { sb, ok, esc, toast, erreur, dialogueForm, confirmer, nomPatient, nomMedecin, nomProfil, ctx, peutSoigner, estAdmin, today, fmt, fmtD, pastille, TYPES_PLAIE, TOURNEES } from "../core.js";
import { chargerRegles, categorie, plaieActive, manquesPatient, manquesPlaie } from "../donnees.js";
import { formulairePatient } from "./patients.js";
import { formulairePlaie } from "./plaies.js";
import { jour } from "../../schedule.js";

export async function afficher(el, id) {
  const [p, plaies, medecins, obligations, pecs, evaluations, photos, soins, regles] = await Promise.all([
    sb.from("patients").select("*").eq("id", id).maybeSingle().then(ok),
    sb.from("plaies").select("*").eq("patient_id", id).order("date_debut").then(ok),
    sb.from("medecins").select("*").order("nom").then(ok),
    sb.from("v_obligations").select("*").eq("patient_id", id).order("date_prevue").then(ok),
    sb.from("prises_en_charge").select("*").eq("patient_id", id).order("debut", { ascending: false }).then(ok),
    sb.from("evaluations").select("id,plaie_id,date_eval").then(ok),
    sb.from("photos").select("id,plaie_id,storage_path,qualite").then(ok),
    sb.from("soins").select("id,plaie_id,type_soin").then(ok),
    chargerRegles(),
  ]);
  if (!p) { el.innerHTML = `<p>Patient introuvable.</p><a class="btn" href="#/patients">Retour</a>`; return; }
  sb.rpc("journaliser_acces", { p_patient: id }).then(() => {});

  const med = (mid) => medecins.find((m) => m.id === mid);
  const mt = med(p.medecin_traitant_id), mp = med(p.medecin_plaie_id);
  const data = { evaluations, photos, soins, regles };
  const manques = [...manquesPatient(p, plaies), ...plaies.flatMap((w) => manquesPlaie(w, data).map((x) => `${w.localisation || "Plaie"} : ${x}`))];
  const alertes = obligations.filter((o) => ["en_retard", "a_realiser"].includes(o.statut));
  const carteMed = (m, titre) => `<div class="card mini"><h3>${titre}</h3>${m ? `<b>${esc(nomMedecin(m))}</b><br>
    ${m.telephone ? `<a href="tel:${esc(m.telephone)}">${esc(m.telephone)}</a><br>` : ""}${m.email ? esc(m.email) + "<br>" : ""}<small class="muted">${esc(m.adresse || "")}</small>`
    : `<p class="t-red">Non renseigné</p>`}</div>`;

  el.innerHTML = `
    <a href="#/patients" class="back">← Patients</a>
    <div class="row between head"><h1 class="titre">${esc(nomPatient(p))}</h1>${p.archive ? pastille("a_venir", "Archivé") : ""}</div>
    ${peutSoigner() || ctx.role === "secretariat" ? `<div class="row actions">
      ${peutSoigner() && !p.archive ? `<button id="addPlaie" class="primary">+ Plaie</button>` : ""}
      <button id="edit">Modifier la fiche</button>
      ${peutSoigner() ? `<button id="arch" class="ghost">${p.archive ? "Réactiver la prise en charge" : "Archiver"}</button>` : ""}
      <a class="btn ghost" href="#/historique/${p.id}">Historique</a></div>` : `<a class="btn ghost" href="#/historique/${p.id}">Historique</a>`}

    ${manques.length ? `<div class="alerte red"><div class="corps"><b>Informations manquantes</b><br>${manques.map(esc).join("<br>")}</div></div>` : ""}
    ${alertes.map((o) => `<div class="alerte ${o.statut === "en_retard" ? "red" : "orange"}"><a class="corps" href="#/plaie/${o.plaie_id}">
      <b>${esc(plaies.find((w) => w.id === o.plaie_id)?.localisation || "Plaie")}</b> · ${esc(o.libelle)}<br><small>${fmt(o.date_prevue)} · ${o.statut === "en_retard" ? "en retard" : "à réaliser"}</small></a></div>`).join("")}

    ${peutSoigner() && !p.archive && plaies.some(plaieActive) ? plaies.filter(plaieActive).map((w) =>
      `<a class="btn cam-btn big" href="#/soin/${w.id}">PHOTO ET SOIN${plaies.filter(plaieActive).length > 1 ? ` · ${esc(w.localisation || "plaie")}` : ""}</a>`).join("") : ""}

    <h2>Plaies</h2>
    ${plaies.map((w) => {
      const o = obligations.filter((x) => x.plaie_id === w.id && ["en_retard", "a_realiser", "a_venir"].includes(x.statut))[0];
      return `<a class="item ${o?.statut === "en_retard" ? "late" : o?.statut === "a_realiser" ? "today" : ""}" href="#/plaie/${w.id}"><div>
        <div class="who">${esc(w.localisation || "Plaie")}</div>
        <div class="what">${esc(TYPES_PLAIE[w.type_plaie] || "Type non précisé")} · ${categorie(w, regles)} · J1 ${fmt(w.date_debut)}${plaieActive(w) ? ` · aujourd'hui J${jour(w, today())}` : ` · terminée le ${fmt(w.date_fin)}`}</div>
        <div>${o ? pastille(o.statut, `${o.libelle} · ${fmt(o.date_prevue)}`) : plaieActive(w) ? pastille("realise", "À jour") : ""}</div></div></a>`;
    }).join("") || `<p class="muted">Aucune plaie encodée.</p>`}

    <h2>Médecins</h2>
    <div class="cols">${carteMed(mt, "Médecin traitant")}${carteMed(mp, "Médecin impliqué dans les soins de plaie")}</div>

    <h2>Informations</h2>
    <dl class="infos card">
      <dt>Date de naissance</dt><dd>${fmtD(p.date_naissance) || "—"}</dd>
      <dt>Adresse</dt><dd>${esc(p.adresse || "—")}</dd>
      <dt>Téléphone</dt><dd>${p.telephone ? `<a href="tel:${esc(p.telephone)}">${esc(p.telephone)}</a>` : "—"}</dd>
      <dt>N° de dossier</dt><dd>${esc(p.numero_dossier || "—")}</dd>
      <dt>Début de prise en charge</dt><dd>${fmtD(p.date_debut_pec) || "—"}</dd>
      <dt>Tournée</dt><dd>${esc(TOURNEES[p.tournee] || "Non attribuée")}</dd>
      <dt>Infirmier responsable</dt><dd>${esc(nomProfil(p.infirmier_responsable_id) || "—")}</dd>
      <dt>Commentaires</dt><dd>${esc(p.commentaires || "—")}</dd>
    </dl>

    <h2>Historique des prises en charge</h2>
    <ul class="timeline">${pecs.map((x) => `<li><span class="d">${fmtD(x.debut)} → ${x.fin ? fmtD(x.fin) : "en cours"}</span><span>${esc(x.motif_fin || "")}</span></li>`).join("") || "<li>—</li>"}</ul>`;

  el.querySelector("#addPlaie")?.addEventListener("click", async () => {
    try { const w = await formulairePlaie(p.id); if (w) location.hash = `#/soin/${w.id}`; } catch (e) { erreur(e); }
  });
  el.querySelector("#edit")?.addEventListener("click", async () => {
    try { if (await formulairePatient(p, medecins, ctx.profils)) afficher(el, id); } catch (e) { erreur(e); }
  });
  el.querySelector("#arch")?.addEventListener("click", async () => {
    try {
      if (p.archive) {
        ok(await sb.from("patients").update({ archive: false, archive_le: null }).eq("id", p.id));
        ok(await sb.from("prises_en_charge").insert({ patient_id: p.id, debut: today() }));
        toast("Prise en charge réactivée");
      } else {
        const v = await dialogueForm("Archiver le patient", [
          { id: "motif", label: "Motif de fin de prise en charge", required: true, placeholder: "ex. guérison, hospitalisation, déménagement" },
          { id: "terminer", label: "Terminer aussi les plaies en cours à la date d'aujourd'hui", type: "checkbox", valeur: true },
        ], { terminer: true }, { valider: "Archiver" });
        if (!v) return;
        ok(await sb.from("patients").update({ archive: true, archive_le: today() }).eq("id", p.id));
        const ouverte = pecs.find((x) => !x.fin);
        if (ouverte) ok(await sb.from("prises_en_charge").update({ fin: today(), motif_fin: v.motif }).eq("id", ouverte.id));
        if (v.terminer) for (const w of plaies.filter(plaieActive)) ok(await sb.from("plaies").update({ date_fin: today() }).eq("id", w.id));
        toast("Patient archivé (les données sont conservées)");
      }
      afficher(el, id);
    } catch (e) { erreur(e); }
  });
  void estAdmin; void confirmer;
}

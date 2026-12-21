// Étape 2 – Gestion des patients (liste, recherche, création)
import { sb, ok, esc, toast, erreur, dialogueForm, nomPatient, nomMedecin, ctx, peutSoigner, estSecretariat, today, fmt, pastille, TOURNEES } from "../core.js";
import { chargerTout, manquesPatient, manquesPlaie, plaieActive } from "../donnees.js";
import { formulaireMedecin } from "./medecins.js";

export function champsPatient(medecins, profils) {
  const meds = Object.fromEntries(medecins.filter((m) => !m.archive).map((m) => [m.id, nomMedecin(m)]));
  const infs = Object.fromEntries(profils.filter((p) => p.actif && ["admin", "infirmier"].includes(p.role))
    .map((p) => [p.user_id, [p.prenom, p.nom].filter(Boolean).join(" ") || p.email]));
  return [
    { type: "titre", label: "Identité" },
    { id: "nom", label: "Nom", required: true, half: true, maxlength: 120 },
    { id: "prenom", label: "Prénom", required: true, half: true, maxlength: 120 },
    { id: "date_naissance", label: "Date de naissance", type: "date", half: true, max: today() },
    { id: "numero_dossier", label: "Numéro de dossier interne", half: true },
    { id: "adresse", label: "Adresse complète", type: "textarea", rows: 2 },
    { id: "telephone", label: "Téléphone", type: "tel", half: true },
    { id: "date_debut_pec", label: "Début de la prise en charge", type: "date", required: true, half: true, max: today() },
    { type: "titre", label: "Médecins" },
    { id: "medecin_traitant_id", label: "Médecin traitant", type: "select", options: meds, required: true, vide: "Choisir un médecin…" },
    { id: "medecin_plaie_id", label: "Médecin impliqué dans les soins de plaie", type: "select", options: meds, vide: "Choisir un médecin…",
      help: "Peut être identique au médecin traitant." },
    { type: "html", html: `<div class="row"><button type="button" class="small" id="memeMed">Identique au médecin traitant</button><button type="button" class="small" id="nouvMed">+ Nouveau médecin</button></div>` },
    { type: "titre", label: "Suivi" },
    { id: "tournee", label: "Tournée habituelle", type: "radio", options: TOURNEES, help: "Le soignant planifié sur cette tournée reçoit les rappels de ce patient." },
    { id: "infirmier_responsable_id", label: "Infirmier responsable", type: "select", options: infs, vide: "—" },
    { id: "commentaires", label: "Commentaires administratifs", type: "textarea" },
  ];
}

// Formulaire patient (création ou modification). Le médecin traitant est obligatoire.
export async function formulairePatient(p, medecins, profils) {
  const defs = champsPatient(medecins, profils);
  const valeurs = p || { date_debut_pec: today(), infirmier_responsable_id: ["admin", "infirmier"].includes(ctx.role) ? ctx.user.id : "" };
  const v = await dialogueForm(p ? "Modifier la fiche patient" : "Nouveau patient", defs, valeurs, {
    onOpen: (d, form) => {
      form.querySelector("#memeMed").onclick = () => { form.elements.medecin_plaie_id.value = form.elements.medecin_traitant_id.value; };
      form.querySelector("#nouvMed").onclick = async () => {
        try {
          const m = await formulaireMedecin();
          if (!m) return;
          medecins.push(m);
          for (const n of ["medecin_traitant_id", "medecin_plaie_id"]) form.elements[n].add(new Option(nomMedecin(m), m.id));
          if (!form.elements.medecin_traitant_id.value) form.elements.medecin_traitant_id.value = m.id;
        } catch (e) { erreur(e); }
      };
    },
  });
  if (!v) return null;
  if (p) {
    ok(await sb.from("patients").update(v).eq("id", p.id));
    toast("Fiche patient enregistrée");
    return { ...p, ...v };
  }
  const r = ok(await sb.from("patients").insert(v).select().single());
  ok(await sb.from("prises_en_charge").insert({ patient_id: r.id, debut: v.date_debut_pec }));
  toast("Patient ajouté");
  return r;
}

export async function afficher(el) {
  const d = await chargerTout();
  let q = "", filtre = "actifs";
  const rendu = () => {
    const liste = d.patients.filter((p) => (filtre === "archives" ? p.archive : !p.archive)
      && (!q || `${p.nom} ${p.prenom || ""} ${p.numero_dossier || ""}`.toLowerCase().includes(q)));
    el.querySelector("#liste").innerHTML = liste.map((p) => {
      const ws = d.plaies.filter((w) => w.patient_id === p.id);
      const act = ws.filter(plaieActive);
      const manques = [...manquesPatient(p, ws), ...ws.flatMap((w) => manquesPlaie(w, d))];
      const obl = d.obligations.filter((o) => o.patient_id === p.id && ["en_retard", "a_realiser"].includes(o.statut));
      const pire = obl.find((o) => o.statut === "en_retard") || obl[0];
      const med = d.medecins.find((m) => m.id === p.medecin_traitant_id);
      return `<a class="item ${pire?.statut === "en_retard" ? "late" : pire ? "today" : ""}" href="#/patient/${p.id}">
        <div><div class="who">${esc(nomPatient(p))}</div>
        <div class="what">${act.length} plaie(s) en cours · ${med ? esc(nomMedecin(med)) : "<b class=\"t-red\">médecin traitant manquant</b>"}</div>
        <div>${pire ? pastille(pire.statut, `${pire.nature === "photo" ? "Photo" : pire.nature === "avis" ? "Avis" : "Communication"} ${pire.statut === "en_retard" ? "en retard" : "le " + fmt(pire.date_prevue)}`) : pastille("realise", "À jour")}
        ${manques.length ? pastille("en_retard", `${manques.length} info(s) manquante(s)`) : ""}</div></div></a>`;
    }).join("") || `<p class="empty">${filtre === "archives" ? "Aucun patient archivé." : "Aucun patient. Ajoute ton premier patient avec « + Patient »."}</p>`;
  };
  el.innerHTML = `<div class="row between head"><h1 class="titre">Patients</h1>
      ${peutSoigner() ? `<button id="add" class="primary">+ Patient</button>` : ""}</div>
    <input id="q" type="search" placeholder="Rechercher par nom ou numéro de dossier" aria-label="Rechercher un patient">
    <div class="seg" role="tablist"><button data-f="actifs" class="on">Actifs</button><button data-f="archives">Archivés</button></div>
    <div id="liste"></div>`;
  el.querySelector("#q").oninput = (e) => { q = e.target.value.trim().toLowerCase(); rendu(); };
  el.querySelectorAll(".seg button").forEach((b) => b.onclick = () => {
    filtre = b.dataset.f; el.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b)); rendu();
  });
  el.querySelector("#add")?.addEventListener("click", async () => {
    try { const p = await formulairePatient(null, d.medecins, ctx.profils); if (p) location.hash = `#/patient/${p.id}`; } catch (e) { erreur(e); }
  });
  rendu();
  if (estSecretariat()) el.querySelector("#add")?.remove();
}

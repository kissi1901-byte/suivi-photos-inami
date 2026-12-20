// Étape 7 – Espace SECRÉTARIAT
import { sb, ok, esc, nomPatient, fmtD, pastille, MOTIFS, STATUTS_COMM } from "../core.js";

let filtre = "attente_secretariat";

export async function afficher(el) {
  const [comms, patients, plaies] = await Promise.all([
    sb.from("communications").select("id,plaie_id,patient_id,motif,statut,remarque,envoye_secretariat_le,transmis_le,created_at,updated_at").order("updated_at", { ascending: false }).then(ok),
    sb.from("patients").select("id,nom,prenom").then(ok),
    sb.from("plaies").select("id,localisation").then(ok),
  ]);
  const ORDRE = ["a_preparer", "attente_secretariat", "a_corriger", "verifie", "transmis"];
  const q = { v: "" };
  const rendu = () => {
    const liste = comms.filter((c) => c.statut === filtre).filter((c) => {
      const p = patients.find((x) => x.id === c.patient_id);
      return !q.v || nomPatient(p).toLowerCase().includes(q.v);
    });
    el.querySelector("#liste").innerHTML = liste.map((c) => {
      const p = patients.find((x) => x.id === c.patient_id), w = plaies.find((x) => x.id === c.plaie_id);
      return `<a class="item ${c.statut === "a_corriger" ? "late" : ""}" href="#/communication/${c.id}"><div>
        <div class="who">${esc(nomPatient(p))} · ${esc(w?.localisation || "Plaie")}</div>
        <div class="what">${esc(MOTIFS[c.motif])}</div>
        <div><small>${c.statut === "transmis" ? `Transmis le ${fmtD(c.transmis_le)}` : c.envoye_secretariat_le ? `Envoyé le ${fmtD(c.envoye_secretariat_le)}` : `Créé le ${fmtD(c.created_at)}`}</small> ${pastille(c.statut)}</div>
        ${c.statut === "a_corriger" && c.remarque ? `<div><small>${esc(c.remarque)}</small></div>` : ""}</div></a>`;
    }).join("") || `<p class="empty">Aucun dossier « ${esc(STATUTS_COMM[filtre])} ».</p>`;
  };
  el.innerHTML = `<h1 class="titre">Secrétariat</h1>
    <p class="muted">Vérification des dossiers et enregistrement des transmissions officielles via CareConnect. Aucun envoi automatique au médecin.</p>
    <div class="seg">${ORDRE.map((s) => `<button data-f="${s}" class="${s === filtre ? "on" : ""}">${esc(STATUTS_COMM[s])} (${comms.filter((c) => c.statut === s).length})</button>`).join("")}</div>
    <input id="q" type="search" placeholder="Rechercher un patient" aria-label="Rechercher un patient">
    <div id="liste"></div>`;
  el.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { filtre = b.dataset.f; el.querySelectorAll("[data-f]").forEach((x) => x.classList.toggle("on", x === b)); rendu(); });
  el.querySelector("#q").oninput = (e) => { q.v = e.target.value.trim().toLowerCase(); rendu(); };
  rendu();
}

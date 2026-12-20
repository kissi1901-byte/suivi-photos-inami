// Étape 9 – Historique complet et journal des actions
import { sb, ok, esc, fmtDT, nomPatient, nomProfil, MOTIFS, STATUTS_COMM, EVOLUTION } from "../core.js";

const TABLES = { patients: "Patient", plaies: "Plaie", photos: "Photo", medecins: "Médecin", soins: "Soin", evaluations: "Évaluation", traitements: "Traitement",
  avis: "Avis médical", communications: "Communication", documents: "Document", regles: "Règle INAMI", profils: "Utilisateur", agenda: "Agenda", prises_en_charge: "Prise en charge", obligations: "Obligation" };
const ACTIONS = { insert: "Ajout", update: "Modification", delete: "Suppression", consultation: "Consultation" };

function resume(h) {
  const a = h.apres || {}, b = h.avant || {};
  switch (h.table_name) {
    case "photos": return `Photo du ${a.date_photo || b.date_photo || ""}${a.qualite && a.qualite !== "ok" ? ` (${a.qualite})` : ""}`;
    case "evaluations": return `Évaluation du ${a.date_eval || ""}${a.longueur != null ? ` · ${a.longueur}×${a.largeur}×${a.profondeur ?? "?"} cm` : ""}${a.evolution ? " · " + EVOLUTION[a.evolution] : ""}`;
    case "soins": return `${a.type_soin === "surveillance" ? "Surveillance" : "Changement de pansement"} le ${a.date_soin || ""}`;
    case "communications": return `${MOTIFS[a.motif || b.motif] || ""}${a.statut ? " · " + STATUTS_COMM[a.statut] : ""}${a.transmis_le && a.statut === "transmis" ? ` le ${a.transmis_le}` : ""}`;
    case "avis": return `Avis du ${a.date_avis || ""}`;
    case "obligations": return `${a.libelle || b.libelle || ""}${a.justification_type ? " · justification : " + a.justification_type : ""}`;
    case "plaies": return `${a.localisation || b.localisation || ""}${h.action === "update" && a.date_fin !== b.date_fin ? (a.date_fin ? " · fin des soins" : " · reprise des soins") : ""}`;
    case "patients": return h.action === "consultation" ? "Consultation du dossier" : [a.nom || b.nom, a.prenom || b.prenom].filter(Boolean).join(" ") + (a.archive && !b.archive ? " · archivé" : "");
    case "profils": return `${a.email || b.email || ""}${a.role !== b.role ? " · rôle : " + a.role : ""}`;
    case "regles": return `${a.cle || ""} : ${b.valeur ?? ""} → ${a.valeur ?? ""}`;
    default: return "";
  }
}

function champsModifies(h) {
  if (h.action !== "update" || !h.avant || !h.apres) return "";
  const ign = new Set(["updated_at", "created_at"]);
  const ch = Object.keys(h.apres).filter((k) => !ign.has(k) && JSON.stringify(h.apres[k]) !== JSON.stringify(h.avant[k]));
  return ch.length ? `<br><small class="muted">Champs : ${ch.map(esc).join(", ")}</small>` : "";
}

export async function afficher(el, patientId) {
  const patients = ok(await sb.from("patients").select("id,nom,prenom").order("nom"));
  let filtreTable = "", voirAcces = false;
  const charger = async () => {
    let req = sb.from("historique").select("*").order("at", { ascending: false }).limit(300);
    if (patientId) req = req.eq("patient_id", patientId);
    if (filtreTable) req = req.eq("table_name", filtreTable);
    if (!voirAcces) req = req.neq("action", "consultation");
    const rows = ok(await req);
    el.querySelector("#liste").innerHTML = rows.map((h) => `<li><span class="d">${fmtDT(h.at)}</span><span><b>${ACTIONS[h.action] || h.action} · ${TABLES[h.table_name] || h.table_name}</b>
      ${h.patient_id && !patientId ? ` · <a href="#/patient/${h.patient_id}">${esc(nomPatient(patients.find((p) => p.id === h.patient_id)))}</a>` : ""}
      <br>${esc(resume(h))}${champsModifies(h)}<br><small class="muted">${esc(nomProfil(h.user_id) || (h.user_id ? "Utilisateur" : "Automatique"))}</small></span></li>`).join("")
      || "<li>Aucune entrée.</li>";
  };
  el.innerHTML = `<h1 class="titre">Historique</h1>
    <p class="muted">Chaque ajout, modification et consultation de dossier est tracé avec la date, l'heure et l'utilisateur.</p>
    <div class="grid form">
      <label class="half">Patient<select id="fp"><option value="">Tous les patients</option>${patients.map((p) => `<option value="${p.id}" ${p.id === patientId ? "selected" : ""}>${esc(nomPatient(p))}</option>`).join("")}</select></label>
      <label class="half">Type<select id="ft"><option value="">Tout</option>${Object.entries(TABLES).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
      <label class="radio"><input type="checkbox" id="fa"> Afficher les consultations (journal des accès)</label>
    </div>
    <ul class="timeline" id="liste"><li>Chargement…</li></ul>`;
  el.querySelector("#fp").onchange = (e) => { location.hash = e.target.value ? `#/historique/${e.target.value}` : "#/historique"; };
  el.querySelector("#ft").onchange = (e) => { filtreTable = e.target.value; charger(); };
  el.querySelector("#fa").onchange = (e) => { voirAcces = e.target.checked; charger(); };
  await charger();
}

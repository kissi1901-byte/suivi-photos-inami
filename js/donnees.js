// Chargement des données et règles métier côté interface.
import { sb, ok, today } from "./core.js";
import { addDays } from "../schedule.js";

export async function chargerRegles() {
  const rows = ok(await sb.from("regles").select("*").order("cle"));
  return Object.fromEntries(rows.map((r) => [r.cle, r.valeur]));
}

// Catégorie effective : une plaie simple devient complexe à J22
export function categorie(w, regles) {
  if (w.type === "complexe") return "complexe";
  const j22 = addDays(w.date_debut, (regles?.duree_soins_simples ?? 14) + (regles?.duree_prolongation ?? 7));
  return today() >= j22 && (!w.date_fin || w.date_fin >= j22) ? "complexe" : "simple";
}

export const plaieActive = (w) => !w.archive && !w.date_fin;

// Détection des informations manquantes
export function manquesPatient(p, plaies = []) {
  const m = [];
  if (!p.prenom) m.push("Prénom du patient");
  if (!p.medecin_traitant_id) m.push("Médecin traitant (obligatoire)");
  if (!p.medecin_plaie_id && plaies.some(plaieActive)) m.push("Médecin impliqué dans les soins de plaie");
  return m;
}

export function manquesPlaie(w, { evaluations = [], photos = [], soins = [], regles = {} } = {}) {
  const m = [];
  if (!plaieActive(w)) return m;
  if (!w.localisation) m.push("Localisation anatomique");
  if (!w.type_plaie) m.push("Type de plaie");
  if (!evaluations.some((e) => e.plaie_id === w.id)) m.push("Aucune évaluation de la plaie");
  if (!photos.some((f) => f.plaie_id === w.id && (f.storage_path || f.nom_fichier?.startsWith("Photo envoyée en PDF")))) m.push("Aucune photographie enregistrée dans l'application");
  const surv = soins.filter((s) => s.plaie_id === w.id && s.type_soin === "surveillance").length;
  const max = categorie(w, regles) === "complexe" ? regles.max_surveillances_complexe : regles.max_surveillances_simple;
  if (max && surv >= max) m.push(`Maximum de surveillances sans changement de pansement atteint (${surv}/${max})`);
  return m;
}

// Tout ce qu'il faut pour le tableau de bord et les listes
export async function chargerTout() {
  const [patients, plaies, obligations, communications, medecins, evaluations, photos, soins, regles] = await Promise.all([
    sb.from("patients").select("*").order("nom").then(ok),
    sb.from("plaies").select("*").order("date_debut").then(ok),
    sb.from("v_obligations").select("*").order("date_prevue").then(ok),
    sb.from("communications").select("id,plaie_id,patient_id,motif,statut,remarque,transmis_le,envoye_secretariat_le,updated_at,created_at").then(ok),
    sb.from("medecins").select("*").order("nom").then(ok),
    sb.from("evaluations").select("id,plaie_id,date_eval,created_at").then(ok),
    sb.from("photos").select("id,plaie_id,date_photo,storage_path,nom_fichier,qualite").then(ok),
    sb.from("soins").select("id,plaie_id,type_soin,date_soin").then(ok),
    chargerRegles(),
  ]);
  return { patients, plaies, obligations, communications, medecins, evaluations, photos, soins, regles };
}

// Agenda des passages : encodé par l'administrateur et le secrétariat, consulté par toute l'équipe.
// Chaque employé reçoit à 6 h une notification avec ses passages du jour ; l'administrateur reçoit aussi ceux de l'équipe.
import { sb, ok, esc, toast, erreur, ctx, estAdmin, estSecretariat, today, fmtLong, nomPatient, nomProfil, dialogueForm, confirmer, ROLES } from "../core.js";
import { addDays, diffDays } from "../../schedule.js";

const STATUTS = { prevu: "Prévu", fait: "Fait", annule: "Annulé" };
const COUL = { prevu: "blue", fait: "green", annule: "red" };
const planifie = () => estAdmin() || estSecretariat();
const lundi = (iso) => { const [y, m, d] = iso.split("-").map(Number); const j = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; return addDays(iso, -j); };
const hh = (h) => h ? h.slice(0, 5).replace(":", "h") : "";

// Employés pouvant être planifiés : infirmiers et administrateurs (l'administrateur travaille aussi comme infirmier)
export const soignants = () => ctx.profils.filter((p) => p.actif && ["admin", "infirmier"].includes(p.role))
  .sort((a, b) => nomProfil(a.user_id).localeCompare(nomProfil(b.user_id)));
const libSoignant = (p) => `${nomProfil(p.user_id)}${p.role === "admin" ? " (administrateur · infirmier)" : ""}`;

let semaine = null, filtre = null;

export async function afficher(el, param) {
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) semaine = lundi(param);
  semaine ||= lundi(today());
  if (filtre === null) filtre = planifie() ? "tous" : ctx.user.id;
  const fin = addDays(semaine, 6);
  const [rdv, patients] = await Promise.all([
    sb.from("agenda").select("*").gte("date_rdv", semaine).lte("date_rdv", fin).order("date_rdv").order("heure", { nullsFirst: true }).then(ok),
    sb.from("patients").select("id,nom,prenom,adresse,archive").order("nom").then(ok),
  ]);
  const pat = (id) => patients.find((p) => p.id === id);
  const liste = rdv.filter((a) => filtre === "tous" || a.employe_id === filtre);
  const equipe = soignants();
  const auj = today();

  el.innerHTML = `
    <h1 class="titre">Agenda</h1>
    <p class="muted">${planifie() ? "Encode les passages de chaque employé. La personne concernée et l'administrateur reçoivent un rappel à 6 h le jour même."
      : "Tes passages planifiés. Tu reçois un rappel à 6 h le jour même."}</p>
    ${planifie() ? `<button id="add" class="btn primary block">+ Ajouter un passage</button>` : ""}
    <div class="row between" style="margin:12px 0">
      <button class="ghost small" data-sem="-7" aria-label="Semaine précédente">← Préc.</button>
      <b>Semaine du ${esc(new Date(semaine + "T12:00").toLocaleDateString("fr-BE", { day: "numeric", month: "short" }))}</b>
      <button class="ghost small" data-sem="7" aria-label="Semaine suivante">Suiv. →</button>
    </div>
    ${semaine !== lundi(auj) ? `<button class="ghost small block" data-sem="0">Revenir à cette semaine</button>` : ""}
    <div class="seg" role="tablist" style="flex-wrap:wrap">
      ${planifie() ? `<button class="${filtre === "tous" ? "on" : ""}" data-f="tous">Toute l'équipe</button>` : ""}
      ${(planifie() ? equipe : equipe.filter((p) => p.user_id === ctx.user.id)).map((p) =>
        `<button class="${filtre === p.user_id ? "on" : ""}" data-f="${p.user_id}">${esc(nomProfil(p.user_id))}</button>`).join("")}
      ${!planifie() ? `<button class="${filtre === "tous" ? "on" : ""}" data-f="tous">Toute l'équipe</button>` : ""}
    </div>
    ${[...Array(7)].map((_, i) => {
      const j = addDays(semaine, i);
      const du = liste.filter((a) => a.date_rdv === j);
      return `<h2 class="${j === auj ? "t-blue" : ""}">${esc(fmtLong(j))}${j === auj ? " · aujourd'hui" : ""}</h2>
        ${du.map((a) => {
          const p = pat(a.patient_id);
          const moi = a.employe_id === ctx.user.id;
          return `<div class="alerte ${a.statut === "annule" ? "red" : a.statut === "fait" ? "green" : j < auj ? "orange" : "blue"}">
            <div class="corps"><b>${esc(hh(a.heure) || "Heure libre")}${a.duree_min ? ` · ${a.duree_min} min` : ""}</b> · ${esc(nomProfil(a.employe_id) || "?")}<br>
              ${p ? `<a href="#/patient/${p.id}">${esc(nomPatient(p))}</a> · ` : ""}${esc(a.titre)}
              ${a.adresse ? `<br><small>${esc(a.adresse)}</small>` : ""}${a.note ? `<br><small>${esc(a.note)}</small>` : ""}
              <br><span class="pill ${COUL[a.statut]}">${STATUTS[a.statut]}</span></div>
            <div class="row" style="flex-direction:column;align-items:stretch">
              ${moi && a.statut === "prevu" ? `<button class="small primary" data-fait="${a.id}">Fait</button>` : ""}
              ${planifie() ? `<button class="small" data-edit="${a.id}">Modifier</button>` : ""}
            </div></div>`;
        }).join("") || `<p class="muted small">Aucun passage.</p>`}`;
    }).join("")}`;

  if (semaine === lundi(auj) && auj !== semaine) el.querySelector("h2.t-blue")?.scrollIntoView({ block: "start" });

  el.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    try {
      if (b.dataset.sem) { semaine = b.dataset.sem === "0" ? lundi(auj) : addDays(semaine, Number(b.dataset.sem)); return afficher(el); }
      if (b.dataset.f) { filtre = b.dataset.f; return afficher(el); }
      if (b.id === "add") { if (await formulaire(null, patients, equipe)) afficher(el); return; }
      if (b.dataset.fait) { ok(await sb.from("agenda").update({ statut: "fait" }).eq("id", b.dataset.fait)); toast("Passage marqué comme fait"); return afficher(el); }
      if (b.dataset.edit) { if (await formulaire(rdv.find((a) => a.id === b.dataset.edit), patients, equipe)) afficher(el); }
    } catch (err) { erreur(err); }
  };
}

async function formulaire(a, patients, equipe) {
  if (a && !equipe.some((p) => p.user_id === a.employe_id)) {
    const ancien = ctx.profils.find((p) => p.user_id === a.employe_id);
    equipe = [...equipe, ancien || { user_id: a.employe_id, role: "" }];
  }
  const actifs = patients.filter((p) => !p.archive);
  const defs = [
    { id: "date_rdv", label: "Date", type: "date", required: true, half: true },
    { id: "heure", label: "Heure", type: "time", half: true },
    { id: "employe_id", label: "Employé", type: "radio", required: true, options: Object.fromEntries(equipe.map((p) => [p.user_id, libSoignant(p)])) },
    { type: "html", html: `<label>Patient<input type="search" id="chPat" placeholder="Rechercher un patient" autocomplete="off"></label>` },
    { id: "patient_id", label: "Patient (facultatif)", type: "radio", options: { "": "Aucun patient (réunion, administratif…)", ...Object.fromEntries(actifs.map((p) => [p.id, nomPatient(p)])) } },
    { id: "titre", label: "Objet", required: true, maxlength: 200, placeholder: "ex. soins de plaie, pansement, toilette" },
    { id: "adresse", label: "Adresse", maxlength: 300, help: "Reprise automatiquement de la fiche du patient si vide." },
    { id: "duree_min", label: "Durée (minutes)", type: "number", min: 0, max: 1440, half: true },
    ...(a ? [{ id: "statut", label: "Statut", type: "radio", required: true, options: STATUTS }]
      : [{ id: "repeter", label: "Répéter chaque jour pendant (jours)", type: "number", min: 0, max: 60, half: true, help: "0 = une seule fois" }]),
    { id: "note", label: "Remarque pour l'employé", type: "textarea", rows: 2, max: 2000 },
  ];
  const v = await dialogueForm(a ? "Modifier le passage" : "Nouveau passage", defs,
    a ? { ...a, heure: a.heure?.slice(0, 5), patient_id: a.patient_id || "" } : { date_rdv: today(), titre: "Soins à domicile", patient_id: "", repeter: 0, employe_id: equipe.length === 1 ? equipe[0].user_id : "" },
    {
      valider: a ? "Enregistrer" : "Ajouter",
      verifier: (x) => !x.employe_id ? "Choisis l'employé." : null,
      onOpen: (d) => {
        const ch = d.querySelector("#chPat");
        ch.oninput = () => {
          const q = ch.value.trim().toLowerCase();
          d.querySelectorAll('input[name="patient_id"]').forEach((r) => {
            const lab = r.closest("label");
            lab.hidden = !!q && r.value !== "" && !lab.textContent.toLowerCase().includes(q) && !r.checked;
          });
        };
      },
    });
  if (!v) return false;
  const repeter = Math.min(60, Math.max(0, Number(v.repeter) || 0)); delete v.repeter;
  v.patient_id ||= null;
  if (!v.adresse && v.patient_id) v.adresse = patients.find((p) => p.id === v.patient_id)?.adresse || null;
  if (a) {
    if (v.statut === "annule" && a.statut !== "annule" && !(await confirmer("Annuler ce passage ?", { ok: "Annuler le passage" }))) return false;
    ok(await sb.from("agenda").update(v).eq("id", a.id));
    toast("Passage modifié");
    return true;
  }
  const lignes = [...Array(repeter + 1)].map((_, i) => ({ ...v, date_rdv: addDays(v.date_rdv, i) }));
  ok(await sb.from("agenda").insert(lignes));
  toast(lignes.length > 1 ? `${lignes.length} passages ajoutés` : "Passage ajouté");
  if (diffDays(v.date_rdv, today()) === 0) toast("Passage ajouté pour aujourd'hui : le rappel de 6 h est déjà passé, préviens l'employé.");
  return true;
}

// Passages du jour pour le tableau de bord
export async function passagesDuJour() {
  const r = await sb.from("agenda").select("*").eq("date_rdv", today()).neq("statut", "annule").order("heure", { nullsFirst: true });
  return r.error ? [] : r.data;
}
export { hh, ROLES };

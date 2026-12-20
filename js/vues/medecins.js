// Étape 2 – Base de données des médecins
import { sb, ok, esc, toast, erreur, dialogueForm, confirmer, nomMedecin, nomPatient, estSecretariat, peutSoigner } from "../core.js";

export const champsMedecin = [
  { id: "nom", label: "Nom", required: true, half: true },
  { id: "prenom", label: "Prénom", half: true },
  { id: "adresse", label: "Adresse du cabinet", type: "textarea", rows: 2 },
  { id: "telephone", label: "Téléphone professionnel", type: "tel", half: true },
  { id: "email", label: "E-mail professionnel", type: "email", half: true },
  { id: "inami", label: "Numéro INAMI", help: "Si nécessaire", half: true },
];

export const peutGererMedecins = () => peutSoigner() || estSecretariat();

export async function formulaireMedecin(m = null) {
  const v = await dialogueForm(m ? "Modifier le médecin" : "Nouveau médecin", champsMedecin, m || {}, {
    verifier: (x) => x.inami && !/^[0-9./ -]{5,20}$/.test(x.inami) ? "Le numéro INAMI ne doit contenir que des chiffres." : null,
  });
  if (!v) return null;
  if (m) { ok(await sb.from("medecins").update(v).eq("id", m.id)); toast("Médecin modifié"); return { ...m, ...v }; }
  const r = ok(await sb.from("medecins").insert(v).select().single());
  toast("Médecin ajouté");
  return r;
}

export async function afficher(el) {
  const [medecins, patients] = await Promise.all([
    sb.from("medecins").select("*").order("nom").then(ok),
    sb.from("patients").select("id,nom,prenom,medecin_traitant_id,medecin_plaie_id,archive").then(ok),
  ]);
  let q = "", voirArchives = false;
  const rendu = () => {
    const liste = medecins.filter((m) => (voirArchives || !m.archive) && (!q || nomMedecin(m).toLowerCase().includes(q)));
    el.querySelector("#liste").innerHTML = liste.map((m) => {
      const pts = patients.filter((p) => !p.archive && (p.medecin_traitant_id === m.id || p.medecin_plaie_id === m.id));
      return `<details class="card fiche ${m.archive ? "archive" : ""}"><summary><b>${esc(nomMedecin(m))}</b>${m.archive ? " <span class=\"pill blue\">Archivé</span>" : ""}<br>
        <small class="muted">${pts.length} patient(s) actif(s)${m.inami ? " · INAMI " + esc(m.inami) : ""}</small></summary>
        <dl class="infos">
          <dt>Cabinet</dt><dd>${esc(m.adresse || "—")}</dd>
          <dt>Téléphone</dt><dd>${m.telephone ? `<a href="tel:${esc(m.telephone)}">${esc(m.telephone)}</a>` : "—"}</dd>
          <dt>E-mail</dt><dd>${esc(m.email || "—")}</dd>
          <dt>Patients</dt><dd>${pts.map((p) => `<a href="#/patient/${p.id}">${esc(nomPatient(p))}</a>`).join(", ") || "—"}</dd>
        </dl>
        ${peutGererMedecins() ? `<div class="row"><button class="small" data-edit="${m.id}">Modifier</button>
          <button class="small ghost" data-arch="${m.id}">${m.archive ? "Réactiver" : "Archiver"}</button></div>` : ""}
      </details>`;
    }).join("") || `<p class="muted">Aucun médecin enregistré.</p>`;
  };
  el.innerHTML = `<div class="row between head"><h1 class="titre">Médecins</h1>
      ${peutGererMedecins() ? `<button id="add" class="primary">+ Médecin</button>` : ""}</div>
    <input id="q" type="search" placeholder="Rechercher un médecin" aria-label="Rechercher un médecin">
    <label class="radio"><input type="checkbox" id="arch"> Afficher les médecins archivés</label>
    <div id="liste"></div>`;
  el.querySelector("#q").oninput = (e) => { q = e.target.value.trim().toLowerCase(); rendu(); };
  el.querySelector("#arch").onchange = (e) => { voirArchives = e.target.checked; rendu(); };
  el.querySelector("#add")?.addEventListener("click", async () => {
    try { const m = await formulaireMedecin(); if (m) { medecins.push(m); medecins.sort((a, b) => a.nom.localeCompare(b.nom)); rendu(); } } catch (e) { erreur(e); }
  });
  el.querySelector("#liste").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-edit],[data-arch]");
    if (!b) return;
    try {
      if (b.dataset.edit) {
        const i = medecins.findIndex((m) => m.id === b.dataset.edit);
        const m = await formulaireMedecin(medecins[i]);
        if (m) { medecins[i] = m; rendu(); }
      } else {
        const m = medecins.find((x) => x.id === b.dataset.arch);
        if (!m.archive && !(await confirmer(`Archiver ${nomMedecin(m)} ? Il ne sera plus proposé pour de nouveaux patients.`, { ok: "Archiver", danger: false }))) return;
        ok(await sb.from("medecins").update({ archive: !m.archive }).eq("id", m.id));
        m.archive = !m.archive; rendu();
      }
    } catch (err) { erreur(err); }
  });
  rendu();
}

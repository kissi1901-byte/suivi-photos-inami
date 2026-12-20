// PDF de photos à envoyer (mode RGPD) : l'administrateur télécharge, envoie, puis supprime
import { sb, ok, esc, toast, erreur, telecharger, confirmer, estAdmin, nomPatient, nomProfil, fmtDT } from "../core.js";

export async function afficher(el) {
  if (!estAdmin()) { el.innerHTML = `<p>Cette page est réservée à l'administrateur.</p>`; return; }
  const docs = ok(await sb.from("documents").select("*").eq("type", "pdf_photo").order("created_at"));
  const plaieIds = [...new Set(docs.map((d) => d.plaie_id).filter(Boolean))];
  const plaies = plaieIds.length ? ok(await sb.from("plaies").select("id,patient_id,localisation").in("id", plaieIds)) : [];
  const patIds = [...new Set(plaies.map((w) => w.patient_id))];
  const patients = patIds.length ? ok(await sb.from("patients").select("id,nom,prenom").in("id", patIds)) : [];
  const info = (d) => {
    const w = plaies.find((x) => x.id === d.plaie_id);
    return { w, p: patients.find((x) => x.id === w?.patient_id) };
  };

  el.innerHTML = `
    <h1 class="titre">PDF à envoyer</h1>
    <p class="muted">Chaque photo prise en mode PDF arrive ici. Télécharge le PDF, joins-le à ton e-mail, puis appuie sur « Envoyé, supprimer » : le PDF est alors effacé du serveur et seule la date de la photo reste dans l'app.</p>
    <p class="muted small">Pour un envoi conforme au RGPD, privilégie l'eHealthBox ou CareConnect plutôt qu'un e-mail classique.</p>
    <div id="liste">${docs.map((d) => {
      const { w, p } = info(d);
      return `<div class="card">
        <b>${esc(nomPatient(p) || "Patient")}</b> · ${esc(w?.localisation || "Plaie")}<br>
        <small class="muted">${esc(d.nom_fichier || "")}<br>Créé le ${esc(fmtDT(d.created_at))}${d.created_by ? ` par ${esc(nomProfil(d.created_by) || "")}` : ""}</small>
        <div class="row end"><button class="primary" data-dl="${d.id}">Télécharger le PDF</button><button class="ghost" data-sup="${d.id}">Envoyé, supprimer</button></div>
      </div>`;
    }).join("") || `<p class="ok-line">Aucun PDF en attente d'envoi.</p>`}</div>`;

  el.querySelector("#liste").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = docs.find((x) => x.id === (b.dataset.dl || b.dataset.sup));
    if (!d) return;
    try {
      if (b.dataset.dl) return await telecharger("documents", d.storage_path, d.nom_fichier);
      if (!(await confirmer(`Supprimer définitivement ce PDF du serveur ? Vérifie d'abord qu'il est bien envoyé : il ne pourra pas être récupéré.`, { ok: "Supprimer" }))) return;
      b.disabled = true;
      ok(await sb.storage.from("documents").remove([d.storage_path]));
      ok(await sb.from("documents").delete().eq("id", d.id));
      toast("PDF supprimé");
      afficher(el);
    } catch (err) { b.disabled = false; erreur(err); }
  };
}

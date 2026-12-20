// Étape 10 – Utilisateurs et rôles (administrateur)
import { sb, ok, esc, toast, erreur, ctx, estAdmin, ROLES, fmtD, dialogueForm } from "../core.js";

export async function afficher(el) {
  if (!estAdmin()) { el.innerHTML = `<p>Réservé aux administrateurs.</p>`; return; }
  const profils = ok(await sb.from("profils").select("*").order("created_at"));
  const attente = profils.filter((p) => p.role === "en_attente" && p.actif);
  const carte = (p) => `<div class="item"><div>
      <div class="who">${esc([p.prenom, p.nom].filter(Boolean).join(" ") || p.email)}</div>
      <div class="what">${esc(p.email || "")} · créé le ${fmtD(p.created_at)}</div>
      <div><span class="pill ${p.actif ? (p.role === "en_attente" ? "orange" : "green") : "red"}">${p.actif ? ROLES[p.role] : "Désactivé"}</span></div></div>
      <button class="small" data-edit="${p.user_id}">Gérer</button></div>`;
  el.innerHTML = `<h1 class="titre">Utilisateurs</h1>
    <p class="muted">Chaque personne crée son propre compte depuis l'écran de connexion, puis un administrateur lui attribue un rôle. Sans rôle, aucun dossier n'est accessible.</p>
    ${attente.length ? `<h2>En attente de validation</h2>${attente.map(carte).join("")}` : ""}
    <h2>Équipe</h2>${profils.filter((p) => !(p.role === "en_attente" && p.actif)).map(carte).join("")}
    <h2>Rôles</h2>
    <dl class="infos card"><dt>Administrateur</dt><dd>Tous les droits, gestion des utilisateurs et des règles INAMI.</dd>
      <dt>Infirmier</dt><dd>Patients, plaies, soins, évaluations, photos, préparation des communications.</dd>
      <dt>Secrétariat</dt><dd>Consultation des dossiers, fiches administratives et médecins, vérification et enregistrement des transmissions CareConnect.</dd></dl>`;
  el.onclick = async (e) => {
    const b = e.target.closest("[data-edit]");
    if (!b) return;
    const p = profils.find((x) => x.user_id === b.dataset.edit);
    try {
      const v = await dialogueForm(`Utilisateur : ${p.email}`, [
        { id: "prenom", label: "Prénom", half: true }, { id: "nom", label: "Nom", half: true },
        { id: "role", label: "Rôle", type: "radio", required: true, options: ROLES },
        { id: "actif", label: "Compte actif", type: "checkbox" },
      ], p, { verifier: (x) => p.user_id === ctx.user.id && (x.role !== "admin" || !x.actif) && !profils.some((o) => o.user_id !== p.user_id && o.role === "admin" && o.actif) ? "Il doit rester au moins un administrateur actif." : null });
      if (!v) return;
      ok(await sb.from("profils").update(v).eq("user_id", p.user_id));
      toast("Utilisateur mis à jour"); afficher(el);
    } catch (err) { erreur(err); }
  };
}

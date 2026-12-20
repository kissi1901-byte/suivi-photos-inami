// Étape 10 – Utilisateurs et rôles (administrateur)
import { sb, ok, esc, toast, erreur, ctx, estAdmin, ROLES, fmtD, dialogueForm, ouvrirDialogue, copier } from "../core.js";

const ROLES_EQUIPE = { infirmier: ROLES.infirmier, secretariat: ROLES.secretariat, admin: "Administrateur (aussi infirmier : tous les droits)" };
const motDePasse = () => {
  const a = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => a[x % a.length]).join("");
};

// Appel de la fonction serveur réservée à l'administrateur
async function comptes(body) {
  const { data, error } = await sb.functions.invoke("comptes", { body });
  if (error) {
    let m = error.message;
    try { m = (await error.context.json()).error || m; } catch { /* message par défaut */ }
    throw new Error(m);
  }
  return data;
}

function montrerIdentifiants(email, mdp, titre) {
  const texte = `Application Suivi de plaies : ${location.origin}${location.pathname}\nE-mail : ${email}\nMot de passe : ${mdp}\nChange ton mot de passe dans Paramètres après ta première connexion.`;
  const d = ouvrirDialogue(`<h2>${esc(titre)}</h2>
    <p>Donne ces identifiants à la personne, de vive voix ou par SMS. Ils ne seront plus affichés ensuite.</p>
    <pre class="card" style="white-space:pre-wrap">${esc(texte)}</pre>
    <div class="row end"><button id="cp" class="primary">Copier</button><button class="ghost" data-close>Fermer</button></div>`);
  d.querySelector("#cp").onclick = () => copier(texte);
}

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
    <p class="muted">L'application est privée : seul l'administrateur crée les comptes de l'équipe. Sans rôle, aucun dossier n'est accessible.</p>
    <button id="nouveau" class="btn primary block">+ Créer un compte employé</button>
    ${attente.length ? `<h2>En attente de validation</h2>${attente.map(carte).join("")}` : ""}
    <h2>Équipe</h2>${profils.filter((p) => !(p.role === "en_attente" && p.actif)).map(carte).join("")}
    <h2>Rôles</h2>
    <dl class="infos card"><dt>Administrateur</dt><dd>Tous les droits : il est aussi infirmier (patients, plaies, photos, évaluations) et voit le secrétariat. En plus, il gère les comptes, les règles INAMI et les PDF à envoyer.</dd>
      <dt>Infirmier</dt><dd>Patients, plaies, soins, évaluations, photos, préparation des communications.</dd>
      <dt>Secrétariat</dt><dd>Consultation des dossiers, fiches administratives et médecins, vérification et enregistrement des transmissions CareConnect.</dd></dl>`;
  el.onclick = async (e) => {
    if (e.target.closest("#nouveau")) return creer(el);
    const b = e.target.closest("[data-edit]");
    if (!b) return;
    const p = profils.find((x) => x.user_id === b.dataset.edit);
    try {
      const v = await dialogueForm(`Utilisateur : ${p.email}`, [
        { id: "prenom", label: "Prénom", half: true }, { id: "nom", label: "Nom", half: true },
        { id: "role", label: "Rôle", type: "radio", required: true, options: { ...ROLES, admin: ROLES_EQUIPE.admin } },
        { id: "actif", label: "Compte actif", type: "checkbox" },
        ...(p.user_id !== ctx.user.id ? [{ id: "nouveau_mdp", label: "Nouveau mot de passe (mot de passe oublié)", type: "text", help: "Laisser vide pour ne pas le changer. 8 caractères minimum.", maxlength: 72 }] : []),
      ], p, { verifier: (x) => x.nouveau_mdp && x.nouveau_mdp.length < 8 ? "Le mot de passe doit faire au moins 8 caractères." : p.user_id === ctx.user.id && (x.role !== "admin" || !x.actif) && !profils.some((o) => o.user_id !== p.user_id && o.role === "admin" && o.actif) ? "Il doit rester au moins un administrateur actif." : null });
      if (!v) return;
      const { nouveau_mdp, ...modif } = v;
      ok(await sb.from("profils").update(modif).eq("user_id", p.user_id));
      if (nouveau_mdp && p.user_id !== ctx.user.id) {
        const mdp = nouveau_mdp;
        await comptes({ action: "mot_de_passe", user_id: p.user_id, mot_de_passe: mdp });
        montrerIdentifiants(p.email, mdp, "Nouveau mot de passe");
      }
      toast("Utilisateur mis à jour"); afficher(el);
    } catch (err) { erreur(err); }
  };
}

async function creer(el) {
  try {
    const v = await dialogueForm("Nouveau compte employé", [
      { id: "prenom", label: "Prénom", half: true, required: true }, { id: "nom", label: "Nom", half: true, required: true },
      { id: "email", label: "E-mail (sert d'identifiant)", type: "email", required: true },
      { id: "mot_de_passe", label: "Mot de passe", type: "text", required: true, maxlength: 72, help: "Choisis-le (8 caractères minimum) ou garde celui proposé." },
      { id: "role", label: "Rôle", type: "radio", required: true, options: ROLES_EQUIPE },
    ], { role: "infirmier", mot_de_passe: motDePasse() }, { valider: "Créer le compte",
      verifier: (x) => x.mot_de_passe.length < 8 ? "Le mot de passe doit faire au moins 8 caractères." : null });
    if (!v) return;
    const mdp = v.mot_de_passe;
    await comptes({ action: "creer", ...v });
    toast("Compte créé");
    await afficher(el);
    montrerIdentifiants(v.email.trim().toLowerCase(), mdp, "Compte créé");
  } catch (err) { erreur(err); }
}

// Paramètres : profil, notifications, règles INAMI (admin), sauvegarde des données (admin)
import { sb, ok, esc, toast, erreur, ctx, estAdmin, confirmer, today } from "../core.js";
import { pushOk, pushActif, activerPush, desactiverPush, testPush } from "../notifications.js";

export async function afficher(el) {
  const regles = ok(await sb.from("regles").select("*").order("cle"));
  const actif = pushOk ? await pushActif() : false;
  const p = ctx.profil;
  el.innerHTML = `<h1 class="titre">Paramètres</h1>
    <h2>Mon profil</h2>
    <form id="prof" class="form card grid">
      <label class="half">Prénom<input name="prenom" value="${esc(p.prenom || "")}" maxlength="80"></label>
      <label class="half">Nom<input name="nom" value="${esc(p.nom || "")}" maxlength="80"></label>
      <p class="muted">${esc(ctx.user.email)} · utilisé pour signer les e-mails et rapports.</p>
      <button class="primary">Enregistrer</button>
    </form>

    <h2>Mon mot de passe</h2>
    <form id="mdp" class="form card">
      <label>Nouveau mot de passe<input type="password" name="mdp" minlength="8" maxlength="72" required autocomplete="new-password"></label>
      <label>Confirmer le mot de passe<input type="password" name="mdp2" minlength="8" maxlength="72" required autocomplete="new-password"></label>
      <button class="primary">Changer mon mot de passe</button>
    </form>

    <h2>Notifications</h2>
    <div class="card">
      <p>${!pushOk ? "Les notifications ne sont pas disponibles sur ce navigateur. Installe l'app sur l'écran d'accueil (menu ⋮ de Chrome, « Ajouter à l'écran d'accueil »)."
        : Notification.permission === "denied" ? "Les notifications sont bloquées : autorise-les dans les réglages du navigateur."
        : actif ? "Notifications actives sur cet appareil. Un récapitulatif (agenda du jour, photos, échéances) arrive chaque matin vers 6 h." : "Notifications désactivées sur cet appareil."}</p>
      ${pushOk && Notification.permission !== "denied" ? `<div class="row"><button id="pushT">${actif ? "Désactiver sur cet appareil" : "Activer sur cet appareil"}</button>${actif ? `<button id="pushTest" class="ghost">Envoyer une notification de test</button>` : ""}</div>` : ""}
      <form id="pref" class="form">
        <label class="radio"><input type="checkbox" name="notif_photos" ${p.notif_photos ? "checked" : ""}> Photos à réaliser, manquantes ou en retard, échéances 14 jours et 6 semaines</label>
        <label class="radio"><input type="checkbox" name="notif_communications" ${p.notif_communications ? "checked" : ""}> Communications médicales et prolongations, dossiers incomplets</label>
        <label class="radio"><input type="checkbox" name="notif_secretariat" ${p.notif_secretariat ? "checked" : ""}> Demandes du secrétariat / dossiers à vérifier</label>
        <label>Prévenir combien de jours avant une échéance<input type="number" name="jours_alerte" min="0" max="14" value="${p.jours_alerte}" style="max-width:120px"></label>
        <button class="primary">Enregistrer mes préférences</button>
      </form>
    </div>

    <h2>Règles INAMI</h2>
    <p class="muted">Valeurs utilisées par le moteur des obligations. ${estAdmin() ? "Modifie-les uniquement si la réglementation change, après vérification des textes officiels (annexe 96 et nomenclature)." : "Seul un administrateur peut les modifier."}</p>
    <form id="regles" class="form card">
      ${regles.map((r) => `<label>${esc(r.libelle)}<small class="muted"> · ${esc(r.source || "")}</small>
        <input type="number" name="${esc(r.cle)}" value="${r.valeur}" min="0" max="365" ${estAdmin() ? "" : "disabled"} style="max-width:120px"></label>`).join("")}
      ${estAdmin() ? `<button class="primary">Enregistrer et recalculer les échéances</button>` : ""}
      <p class="muted">Source : <a href="https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/infirmiers/soins-par-l-infirmier/attester-des-soins-de-plaie-en-tant-qu-infirmier-a-domicile" target="_blank" rel="noopener">INAMI, attester des soins de plaie à domicile</a>.</p>
    </form>

    ${estAdmin() ? `<h2>Sauvegarde</h2>
    <div class="card"><p>Télécharge une copie complète des données (hors fichiers photos) au format JSON. À conserver dans un endroit sécurisé.</p>
      <button id="export">Télécharger une sauvegarde</button></div>` : ""}`;

  el.querySelector("#mdp").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (f.get("mdp") !== f.get("mdp2")) { toast("Les deux mots de passe ne correspondent pas"); return; }
    try { ok(await sb.auth.updateUser({ password: f.get("mdp") })); e.target.reset(); toast("Mot de passe changé"); }
    catch (err) { erreur(err); }
  };
  el.querySelector("#prof").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const v = { prenom: f.prenom.value.trim() || null, nom: f.nom.value.trim() || null };
      ok(await sb.from("profils").update(v).eq("user_id", ctx.user.id));
      Object.assign(ctx.profil, v); toast("Profil enregistré");
    } catch (err) { erreur(err); }
  };
  el.querySelector("#pref").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const v = { notif_photos: f.notif_photos.checked, notif_communications: f.notif_communications.checked, notif_secretariat: f.notif_secretariat.checked,
        jours_alerte: Math.min(14, Math.max(0, Number(f.jours_alerte.value) || 0)) };
      ok(await sb.from("profils").update(v).eq("user_id", ctx.user.id));
      Object.assign(ctx.profil, v); toast("Préférences enregistrées");
    } catch (err) { erreur(err); }
  };
  el.querySelector("#pushT")?.addEventListener("click", async () => { actif ? await desactiverPush() : await activerPush(); afficher(el); });
  el.querySelector("#pushTest")?.addEventListener("click", testPush);
  el.querySelector("#regles").onsubmit = async (e) => {
    e.preventDefault();
    if (!estAdmin()) return;
    const f = e.target;
    const changes = regles.filter((r) => Number(f.elements[r.cle].value) !== r.valeur);
    if (!changes.length) { toast("Aucune modification"); return; }
    if (!(await confirmer(`Modifier ${changes.length} règle(s) ? Toutes les échéances seront recalculées.`, { danger: false }))) return;
    try {
      for (const r of changes) ok(await sb.from("regles").update({ valeur: Number(f.elements[r.cle].value) }).eq("cle", r.cle));
      toast("Règles enregistrées, échéances recalculées"); afficher(el);
    } catch (err) { erreur(err); }
  };
  el.querySelector("#export")?.addEventListener("click", async () => {
    try {
      const tables = ["patients", "medecins", "plaies", "soins", "evaluations", "traitements", "photos", "avis", "obligations", "communications", "documents", "prises_en_charge", "rappels", "regles", "profils"];
      const out = { exporte_le: new Date().toISOString() };
      for (const t of tables) out[t] = ok(await sb.from(t).select("*"));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: "application/json" }));
      a.download = `sauvegarde-suivi-plaies-${today()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      ok(await sb.from("historique").select("id").limit(1));
      toast("Sauvegarde téléchargée");
    } catch (err) { erreur(err); }
  });
}

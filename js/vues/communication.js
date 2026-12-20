// Étapes 7 et 8 – Préparation d'une communication (infirmier) et vérification (secrétariat)
import { sb, ok, esc, toast, erreur, ctx, peutSoigner, estAdmin, estSecretariat, today, fmtD, fmtDT, nomPatient, nomMedecin, nomProfil,
  pastille, MOTIFS, STATUTS_COMM, dialogueForm, confirmer, copier, telecharger, urlSignee, EVOLUTION } from "../core.js";
import { dossierCommunication, genererEmail, genererPdf, verifications } from "../pdf.js";

const signature = () => [ctx.profil.prenom, ctx.profil.nom].filter(Boolean).join(" ") || "L'équipe infirmière";

export async function afficher(el, id) {
  const dos = await dossierCommunication(id);
  const { c, w, p, mt, mp, evaluations, photos } = dos;
  const docs = ok(await sb.from("documents").select("*").eq("communication_id", id).order("created_at", { ascending: false }));
  const journal = ok(await sb.from("historique").select("*").eq("table_name", "communications").eq("row_id", id).order("at"));
  const modifiable = peutSoigner() && ["a_preparer", "a_corriger"].includes(c.statut);
  const verifSec = (estSecretariat() || estAdmin()) && ["attente_secretariat", "verifie"].includes(c.statut);
  const verifs = verifications(dos);
  const verifsSec = Array.isArray(c.verifications) && c.verifications.length ? c.verifications : verifs.map((v) => ({ label: v.label, ok: false }));
  const photosValides = photos.filter((f) => f.storage_path);
  const pdf = docs[0];

  el.innerHTML = `
    <a href="#/plaie/${w.id}" class="back">← ${esc(nomPatient(p))} · ${esc(w.localisation || "Plaie")}</a>
    <div class="head"><h1 class="titre">${esc(MOTIFS[c.motif])}</h1>
      <p>${pastille(c.statut)} <small class="muted">Créée le ${fmtD(c.created_at)}${c.transmis_le ? ` · transmise via CareConnect le ${fmtD(c.transmis_le)} par ${esc(nomProfil(c.transmis_par))}` : ""}</small></p></div>
    <div class="alerte blue"><div class="corps">Aucun envoi automatique au médecin. Le secrétariat vérifie le dossier puis effectue la transmission officielle via CareConnect.</div></div>
    ${c.statut === "a_corriger" ? `<div class="alerte red"><div class="corps"><b>Correction demandée par le secrétariat</b><br>${esc(c.remarque || "")}</div></div>` : ""}

    <h2>Dossier</h2>
    <dl class="infos card">
      <dt>Patient</dt><dd><a href="#/patient/${p.id}">${esc(nomPatient(p))}</a></dd>
      <dt>Médecin traitant</dt><dd>${mt ? esc(nomMedecin(mt)) : '<b class="t-red">Manquant</b>'}</dd>
      <dt>Médecin impliqué</dt><dd>${p.medecin_plaie_id ? esc(nomMedecin(mp)) : '<b class="t-red">Manquant</b>'}${mp?.email ? ` · ${esc(mp.email)}` : ""}</dd>
      <dt>Plaie</dt><dd><a href="#/plaie/${w.id}">${esc(w.localisation || "—")}</a> · début ${fmtD(w.date_debut)}</dd>
      <dt>Motif</dt><dd>${esc(MOTIFS[c.motif])}${c.motif_texte ? " – " + esc(c.motif_texte) : ""}</dd>
    </dl>

    ${modifiable ? `<h2>Préparer</h2>
    <form id="prep" class="form card">
      <label>Évaluation à joindre<select name="evaluation_id"><option value="">— Aucune —</option>${evaluations.slice().reverse().map((e) =>
        `<option value="${e.id}" ${e.id === (c.evaluation_id || evaluations[evaluations.length - 1]?.id) ? "selected" : ""}>${fmtD(e.date_eval)} · ${e.longueur ?? "?"}×${e.largeur ?? "?"}×${e.profondeur ?? "?"} cm${e.evolution ? " · " + EVOLUTION[e.evolution] : ""}</option>`).join("")}</select>
        ${evaluations.length ? "" : `<small class="t-red">Aucune évaluation : ajoute-en une depuis le dossier de la plaie.</small>`}</label>
      <fieldset><legend>Photographies à joindre (originaux)</legend>
        <div class="galerie petite">${photosValides.map((f, i) => `<label class="ph-choix"><input type="checkbox" name="photo" value="${f.id}" ${(c.photo_ids.length ? c.photo_ids.includes(f.id) : i === 0 && f.qualite === "ok") ? "checked" : ""}>
          <img data-path="${esc(f.storage_path)}" alt=""><span>${fmtD(f.date_photo)}${f.qualite !== "ok" ? " · " + f.qualite : ""}</span></label>`).join("") || `<p class="t-red">Aucune photo enregistrée. <a href="#/photo/${w.id}">Prendre une photo</a></p>`}</div>
      </fieldset>
      <label>Précision sur le motif<textarea name="motif_texte" rows="2">${esc(c.motif_texte || "")}</textarea></label>
      <button class="primary" id="gen">Générer l'e-mail et le rapport PDF</button>
    </form>` : ""}

    <h2>Informations à vérifier</h2>
    <ul class="check card">${verifs.map((v) => `<li class="${v.ok ? "t-green" : "t-red"}">${v.ok ? "✓" : "✗"} ${esc(v.label)}</li>`).join("")}</ul>

    <h2>Projet d'e-mail</h2>
    ${c.email_objet ? `<div class="card">
      <p><b>Objet :</b> ${esc(c.email_objet)} <button class="small" data-copy="objet">Copier</button></p>
      <pre class="mail">${esc(c.email_corps)}</pre>
      <button class="small" data-copy="corps">Copier le texte</button></div>` : `<p class="muted">Pas encore généré.</p>`}

    <h2>Documents</h2>
    <div class="card">
      ${pdf ? `<button data-dl-doc="${pdf.id}">Télécharger le rapport PDF (${fmtDT(pdf.created_at)})</button>` : `<p class="muted">Aucun rapport généré.</p>`}
      ${dos.photosSel.map((f) => `<button class="small" data-dl-photo="${f.id}">Photo originale du ${fmtD(f.date_photo)}</button>`).join(" ")}
    </div>

    ${modifiable && c.email_objet && pdf ? `<button id="envoyer" class="btn primary big">Envoyer au secrétariat pour vérification</button>` : ""}

    ${verifSec ? `<h2>Vérification par le secrétariat</h2>
      <form id="sec" class="form card">
        <fieldset><legend>Points vérifiés</legend>${verifsSec.map((v, i) => `<label class="radio"><input type="checkbox" name="v${i}" ${v.ok ? "checked" : ""}> ${esc(v.label)}</label>`).join("")}</fieldset>
        ${c.statut === "attente_secretariat" ? `<div class="row"><button type="button" id="corr" class="danger">Signaler un manque / demander une correction</button>
          <button type="button" id="valider" class="primary">Valider le dossier (vérifié)</button></div>`
        : `<label>Date de transmission via CareConnect<input type="date" name="transmis_le" value="${today()}" max="${today()}"></label>
          <div class="row"><button type="button" id="corr" class="ghost">Demander une correction</button><button type="button" id="transmis" class="primary">Enregistrer la transmission via CareConnect</button></div>`}
      </form>` : ""}

    <h2>Suivi</h2>
    <ul class="timeline">${journal.map((h) => `<li><span class="d">${fmtDT(h.at)}</span><span>${esc(nomProfil(h.user_id) || "Automatique")} · ${h.action === "insert" ? "création" :
      h.apres?.statut !== h.avant?.statut ? "statut : " + esc(STATUTS_COMM[h.apres?.statut] || "") : "mise à jour"}</span></li>`).join("")}</ul>`;

  for (const img of el.querySelectorAll("img[data-path]"))
    urlSignee("photos", img.dataset.path + ".thumb.jpg").then((u) => img.src = u).catch(() => urlSignee("photos", img.dataset.path).then((u) => img.src = u).catch(() => {}));

  const recharger = () => afficher(el, id);
  el.onclick = async (e) => {
    const b = e.target.closest("[data-copy],[data-dl-doc],[data-dl-photo],#envoyer,#corr,#valider,#transmis");
    if (!b) return;
    try {
      if (b.dataset.copy) return copier(b.dataset.copy === "objet" ? c.email_objet : c.email_corps);
      if (b.dataset.dlDoc) { const d = docs.find((x) => x.id === b.dataset.dlDoc); return telecharger("documents", d.storage_path, d.nom_fichier); }
      if (b.dataset.dlPhoto) { const f = photos.find((x) => x.id === b.dataset.dlPhoto); return telecharger("photos", f.storage_path, f.nom_fichier || `photo-${f.date_photo}.jpg`); }
      if (b.id === "envoyer") {
        const manque = verifications(await dossierCommunication(id)).filter((v) => !v.ok);
        const photoManque = manque.some((v) => v.label.startsWith("Photographie"));
        if (photoManque) { toast("Une photographie originale exploitable est obligatoire pour cette communication."); return; }
        if (manque.length && !(await confirmer(`Informations manquantes : ${manque.map((m) => m.label).join(", ")}. Envoyer quand même au secrétariat ?`, { ok: "Envoyer", danger: false }))) return;
        ok(await sb.from("communications").update({ statut: "attente_secretariat", remarque: null }).eq("id", id));
        await notifier("secretariat", `Dossier à vérifier : ${nomPatient(p)}`, `${MOTIFS[c.motif]} – ${w.localisation || ""}`, `#/communication/${id}`);
        toast("Dossier envoyé au secrétariat"); recharger();
      }
      const form = el.querySelector("#sec");
      const coches = () => verifsSec.map((v, i) => ({ label: v.label, ok: form.elements["v" + i].checked }));
      if (b.id === "corr") {
        const v = await dialogueForm("Demander une correction", [
          { id: "remarque", label: "Information manquante ou correction demandée", type: "textarea", required: true },
        ], {}, { valider: "Envoyer à l'infirmier" });
        if (!v) return;
        ok(await sb.from("communications").update({ statut: "a_corriger", remarque: v.remarque, verifications: coches() }).eq("id", id));
        await notifier("soignants", `Correction demandée : ${nomPatient(p)}`, v.remarque, `#/communication/${id}`, c.created_by);
        toast("Demande de correction envoyée"); recharger();
      }
      if (b.id === "valider") {
        const v = coches();
        if (v.some((x) => !x.ok) && !(await confirmer("Tous les points ne sont pas cochés. Valider quand même ?", { ok: "Valider", danger: false }))) return;
        ok(await sb.from("communications").update({ statut: "verifie", verifications: v }).eq("id", id));
        toast("Dossier vérifié"); recharger();
      }
      if (b.id === "transmis") {
        const d = form.elements.transmis_le.value;
        if (!d) { toast("Indique la date de transmission"); return; }
        if (!(await confirmer(`Confirmer la transmission via CareConnect le ${fmtD(d)} ?`, { ok: "Confirmer", danger: false }))) return;
        ok(await sb.from("communications").update({ statut: "transmis", transmis_le: d, verifications: coches() }).eq("id", id));
        toast("Transmission enregistrée"); recharger();
      }
    } catch (err) { erreur(err); }
  };

  el.querySelector("#prep")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("#gen");
    btn.disabled = true; btn.textContent = "Génération en cours…";
    try {
      const photo_ids = [...f.querySelectorAll("input[name=photo]:checked")].map((x) => x.value);
      ok(await sb.from("communications").update({ evaluation_id: f.elements.evaluation_id.value || null, photo_ids, motif_texte: f.elements.motif_texte.value.trim() || null }).eq("id", id));
      const d2 = await dossierCommunication(id);
      const mail = genererEmail(d2, signature());
      ok(await sb.from("communications").update({ email_objet: mail.objet, email_corps: mail.corps }).eq("id", id));
      const blob = await genererPdf({ ...d2, c: { ...d2.c, ...mail } }, signature());
      const nom = `rapport-${p.nom}-${w.localisation || "plaie"}-${today()}.pdf`.replace(/[^\w.-]+/g, "_");
      const path = `${w.id}/${id}/${Date.now()}.pdf`;
      ok(await sb.storage.from("documents").upload(path, blob, { contentType: "application/pdf" }));
      ok(await sb.from("documents").insert({ communication_id: id, plaie_id: w.id, storage_path: path, nom_fichier: nom }));
      toast("E-mail et rapport PDF générés"); recharger();
    } catch (err) { erreur(err); btn.disabled = false; btn.textContent = "Générer l'e-mail et le rapport PDF"; }
  });
}

// Notification in-app à un groupe d'utilisateurs
async function notifier(groupe, titre, corps, lien, cible) {
  const dest = ctx.profils.filter((u) => u.actif && (groupe === "secretariat" ? ["secretariat", "admin"].includes(u.role) : (cible ? u.user_id === cible : ["infirmier", "admin"].includes(u.role))));
  const liste = dest.length ? dest : ctx.profils.filter((u) => u.actif && u.role === "admin");
  if (!liste.length) return;
  await sb.rpc("notifier", { p_users: liste.map((u) => u.user_id), p_titre: titre, p_corps: corps, p_lien: lien });
}

// Rapports PDF (administrateur) : un seul bouton « GÉNÉRER LE PDF » par soin, avec ou sans l'historique de la plaie.
// Après l'envoi, l'administrateur peut effacer les photos du soin du serveur (seule la date reste).
import { sb, ok, esc, toast, erreur, telecharger, confirmer, estAdmin, nomPatient, nomProfil, fmtD, fmtDT, ctx, today } from "../core.js";
import { addDays } from "../../schedule.js";

const MARQUE = "Photo envoyée en PDF (non conservée)";

export async function telechargerRapport(soinId, historique) {
  const soin = ok(await sb.from("soins").select("*").eq("id", soinId).single());
  const w = ok(await sb.from("plaies").select("*").eq("id", soin.plaie_id).single());
  const [p, evaluations, photosPlaie, soinsPlaie] = await Promise.all([
    sb.from("patients").select("*").eq("id", w.patient_id).single().then(ok),
    sb.from("evaluations").select("*").eq("plaie_id", w.id).order("date_eval").order("created_at").then(ok),
    sb.from("photos").select("*").eq("plaie_id", w.id).order("date_photo", { ascending: false }).then(ok),
    sb.from("soins").select("*").eq("plaie_id", w.id).order("date_soin", { ascending: false }).then(ok),
  ]);
  const mt = p.medecin_traitant_id ? ok(await sb.from("medecins").select("*").eq("id", p.medecin_traitant_id).maybeSingle()) : null;
  const ev = evaluations.find((e) => e.soin_id === soinId) || null;
  const evPrec = ev ? evaluations.filter((e) => e.id !== ev.id && e.date_eval <= ev.date_eval && e.created_at < ev.created_at).at(-1) : null;
  const photos = photosPlaie.filter((f) => f.soin_id === soinId && f.storage_path);
  const photosPrec = photosPlaie.filter((f) => f.soin_id !== soinId && f.storage_path && f.qualite === "ok" && f.date_photo <= soin.date_soin);
  const soinsPrec = soinsPlaie.filter((s) => s.id !== soinId && s.date_soin <= soin.date_soin);
  const { genererPdfSoin } = await import("../pdf.js");
  const blob = await genererPdfSoin({ p, mt, w, soin, ev, evPrec, photos, evaluations: evaluations.filter((e) => e.date_eval <= soin.date_soin),
    soinsPrec, photosPrec, auteur: nomProfil(ctx.user.id) || ctx.user.email, historique });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `Rapport ${nomPatient(p)} ${soin.date_soin}${historique ? " avec historique" : ""}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  await sb.from("soins").update({ rapport_statut: "genere", rapport_le: new Date().toISOString() }).eq("id", soinId);
  toast("PDF généré");
}

async function effacerPhotosSoin(soinId) {
  const photos = ok(await sb.from("photos").select("id,storage_path").eq("soin_id", soinId).not("storage_path", "is", null));
  if (photos.length) ok(await sb.storage.from("photos").remove(photos.flatMap((f) => [f.storage_path, f.storage_path + ".thumb.jpg"])));
  for (const f of photos) ok(await sb.from("photos").update({ storage_path: null, nom_fichier: MARQUE }).eq("id", f.id));
  return photos.length;
}

export async function afficher(el) {
  if (!estAdmin()) { el.innerHTML = `<p>Cette page est réservée à l'administrateur.</p>`; return; }
  const depuis = addDays(today(), -30);
  const [soins, docs] = await Promise.all([
    sb.from("soins").select("*").or(`rapport_statut.eq.a_generer,and(rapport_statut.eq.genere,date_soin.gte.${depuis})`).order("date_soin", { ascending: false }).then(ok),
    sb.from("documents").select("*").eq("type", "pdf_photo").order("created_at").then(ok),
  ]);
  const plaieIds = [...new Set([...soins.map((s) => s.plaie_id), ...docs.map((d) => d.plaie_id)].filter(Boolean))];
  const [plaies, photos] = await Promise.all([
    plaieIds.length ? sb.from("plaies").select("id,patient_id,localisation").in("id", plaieIds).then(ok) : [],
    soins.length ? sb.from("photos").select("id,soin_id,storage_path").in("soin_id", soins.map((s) => s.id)).then(ok) : [],
  ]);
  const patIds = [...new Set(plaies.map((w) => w.patient_id))];
  const patients = patIds.length ? ok(await sb.from("patients").select("id,nom,prenom").in("id", patIds)) : [];
  const info = (plaieId) => { const w = plaies.find((x) => x.id === plaieId); return { w, p: patients.find((x) => x.id === w?.patient_id) }; };

  const carteSoin = (s) => {
    const { w, p } = info(s.plaie_id);
    const ph = photos.filter((f) => f.soin_id === s.id);
    const stockees = ph.filter((f) => f.storage_path).length;
    return `<div class="card" data-soin="${s.id}">
      <b>${esc(nomPatient(p) || "Patient")}</b> · ${esc(w?.localisation || "Plaie")}<br>
      <small class="muted">Soin du ${fmtD(s.date_soin)} par ${esc(nomProfil(s.infirmier_id) || "—")} · ${ph.length} photo(s)${ph.length && !stockees ? " (effacées du serveur)" : ""}
      ${s.rapport_le ? `<br>PDF généré le ${esc(fmtDT(s.rapport_le))}` : ""}</small>
      <label class="radio"><input type="checkbox" class="hist"> Inclure l'historique de la plaie (évaluations précédentes et évolution)</label>
      <button class="btn primary block" data-pdf="${s.id}">GÉNÉRER LE PDF</button>
      ${s.rapport_statut === "genere" && stockees ? `<button class="ghost small block" data-eff="${s.id}">Envoyé : effacer les photos de ce soin du serveur</button>` : ""}
    </div>`;
  };
  const aFaire = soins.filter((s) => s.rapport_statut === "a_generer"), faits = soins.filter((s) => s.rapport_statut === "genere");

  el.innerHTML = `
    <h1 class="titre">Rapports PDF</h1>
    <p class="muted">Chaque soin enregistré avec une photo ou une évaluation arrive ici. Coche l'historique si tu veux l'ajouter, puis « GÉNÉRER LE PDF ». Joins le PDF à ton e-mail, puis efface les photos du serveur si tu ne veux pas les garder.</p>
    <p class="muted small">Pour un envoi conforme au RGPD, privilégie l'eHealthBox ou CareConnect plutôt qu'un e-mail classique.</p>
    <h2>À générer (${aFaire.length})</h2>
    <div id="liste">${aFaire.map(carteSoin).join("") || `<p class="ok-line">Aucun rapport en attente.</p>`}
    ${faits.length ? `<h2>Déjà générés (30 derniers jours)</h2>${faits.map(carteSoin).join("")}` : ""}
    ${docs.length ? `<h2>PDF de photos déjà prêts</h2>${docs.map((d) => {
      const { w, p } = info(d.plaie_id);
      return `<div class="card"><b>${esc(nomPatient(p) || "Patient")}</b> · ${esc(w?.localisation || "Plaie")}<br>
        <small class="muted">${esc(d.nom_fichier || "")}<br>Créé le ${esc(fmtDT(d.created_at))}${d.created_by ? ` par ${esc(nomProfil(d.created_by) || "")}` : ""}</small>
        <div class="row end"><button class="primary" data-dl="${d.id}">Télécharger le PDF</button><button class="ghost" data-sup="${d.id}">Envoyé, supprimer</button></div></div>`;
    }).join("")}` : ""}</div>`;

  el.querySelector("#liste").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    try {
      if (b.dataset.pdf) {
        b.disabled = true; b.textContent = "Préparation du PDF…";
        await telechargerRapport(b.dataset.pdf, b.closest(".card").querySelector(".hist").checked);
        return afficher(el);
      }
      if (b.dataset.eff) {
        if (!(await confirmer("Effacer définitivement les photos de ce soin du serveur ? Vérifie d'abord que le PDF est bien envoyé. La date de la photo reste enregistrée pour les échéances INAMI.", { ok: "Effacer les photos" }))) return;
        b.disabled = true;
        const n = await effacerPhotosSoin(b.dataset.eff);
        toast(`${n} photo(s) effacée(s) du serveur`);
        return afficher(el);
      }
      const d = docs.find((x) => x.id === (b.dataset.dl || b.dataset.sup));
      if (!d) return;
      if (b.dataset.dl) return await telecharger("documents", d.storage_path, d.nom_fichier);
      if (!(await confirmer(`Supprimer définitivement ce PDF du serveur ? Vérifie d'abord qu'il est bien envoyé : il ne pourra pas être récupéré.`, { ok: "Supprimer" }))) return;
      b.disabled = true;
      ok(await sb.storage.from("documents").remove([d.storage_path]));
      ok(await sb.from("documents").delete().eq("id", d.id));
      toast("PDF supprimé");
      afficher(el);
    } catch (err) { b.disabled = false; erreur(err); afficher(el); }
  };
}

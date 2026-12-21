// Parcours unique sur le terrain : photo → évaluation → soins réalisés → Enregistrer (une seule page, sans onglets)
import { sb, ok, esc, toast, erreur, ctx, peutSoigner, estAdmin, today, fmt, uuid, pastille, nomPatient, champs, lireForm, TYPES_PLAIE } from "../core.js";
import { champsEvaluation, champsSoin } from "./plaie.js";
import { CONSIGNES, dateLocale, lireExif, vignette } from "./photo.js";
import { jour } from "../../schedule.js";

export async function afficher(el, plaieId) {
  if (!peutSoigner()) { el.innerHTML = `<p>Réservé aux infirmiers.</p>`; return; }
  const w = ok(await sb.from("plaies").select("*").eq("id", plaieId).maybeSingle());
  if (!w) { el.innerHTML = `<p>Plaie introuvable.</p>`; return; }
  const [p, obl, evals, trait] = await Promise.all([
    sb.from("patients").select("*").eq("id", w.patient_id).single().then(ok),
    sb.from("v_obligations").select("*").eq("plaie_id", w.id).in("statut", ["en_retard", "a_realiser", "a_venir"]).order("date_prevue").limit(3).then(ok),
    sb.from("evaluations").select("*").eq("plaie_id", w.id).order("date_eval", { ascending: false }).limit(1).then(ok),
    sb.from("traitements").select("*").eq("plaie_id", w.id).order("date_debut", { ascending: false }).limit(1).then(ok),
  ]);
  const prev = evals[0], t = trait[0], auj = today();
  const photos = []; // { file, date, url, qualite }

  // Évaluation : la date est celle du soin ; l'évolution est demandée s'il existe une évaluation précédente
  const defsEval = champsEvaluation.filter((f) => f.id !== "date_eval");
  const defsSoin = champsSoin.filter((f) => !["date_soin"].includes(f.id));
  el.innerHTML = `
    <a href="#/patient/${p.id}" class="back">← ${esc(nomPatient(p))}</a>
    <div class="head"><h1 class="titre">Soin de plaie</h1>
      <p class="muted">${esc(nomPatient(p))} · ${esc(w.localisation || "Plaie")}${w.type_plaie ? ` · ${esc(TYPES_PLAIE[w.type_plaie])}` : ""} · J${jour(w, auj)}</p>
      ${obl.filter((o) => o.date_prevue <= auj).map((o) => pastille(o.statut, `${o.libelle}`)).join(" ")}</div>

    <section class="card">
      <h2 style="margin-top:0">1. Photo de la plaie</h2>
      <details class="consignes"><summary>Directives photo INAMI (annexe 96)</summary><ul>${CONSIGNES.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></details>
      <input type="file" id="cam" accept="image/*" capture="environment" hidden>
      <input type="file" id="gal" accept="image/*" hidden>
      <button id="prendre" class="btn cam-btn big">PRENDRE UNE PHOTO</button>
      <div class="row"><button id="galerie" class="ghost small">Choisir dans le téléphone</button><button id="sansPhoto" class="ghost small">Pas de photo aujourd'hui</button></div>
      <div id="vignettes" class="galerie"></div>
    </section>

    <form id="suite" class="form" hidden novalidate>
      <section class="card">
        <h2 style="margin-top:0">2. Évaluation de la plaie</h2>
        ${prev ? `<p class="muted small">Dernière évaluation le ${fmt(prev.date_eval)}${prev.longueur != null ? ` : ${prev.longueur} × ${prev.largeur ?? "?"} cm` : ""}.</p>` : ""}
        <label class="radio"><input type="checkbox" id="avecEval" checked> Faire l'évaluation maintenant</label>
        <div id="blocEval" class="grid">${champs(defsEval, {})}</div>
      </section>
      <section class="card">
        <h2 style="margin-top:0">3. Soins réalisés</h2>
        <div class="grid">${champs(defsSoin, { heure: new Date().toTimeString().slice(0, 5), type_soin: "changement_pansement", type_pansement: t?.type_pansement, produits: t?.produits })}</div>
      </section>
      <p id="msg" class="msg" role="status"></p>
      <div class="sticky-actions row end"><button class="primary big" id="enreg">ENREGISTRER</button></div>
    </form>
    <div id="fini" hidden></div>`;

  const cam = el.querySelector("#cam"), gal = el.querySelector("#gal"), suite = el.querySelector("#suite");
  const montrerSuite = () => {
    if (!suite.hidden) return;
    suite.hidden = false;
    setTimeout(() => suite.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  };
  const rendreVignettes = () => {
    el.querySelector("#vignettes").innerHTML = photos.map((f, i) => `<figure class="ph"><img src="${f.url}" alt="Photo ${i + 1}">
      <figcaption><small>${esc(f.date.toLocaleString("fr-BE"))}</small>
        <select data-q="${i}" aria-label="Qualité de la photo"><option value="ok">Nette</option><option value="floue" ${f.qualite === "floue" ? "selected" : ""}>Floue</option><option value="inexploitable" ${f.qualite === "inexploitable" ? "selected" : ""}>Inexploitable</option></select>
        <button type="button" class="ghost small" data-suppr="${i}">Retirer</button></figcaption></figure>`).join("");
    el.querySelector("#prendre").textContent = photos.length ? "AJOUTER UNE AUTRE PHOTO" : "PRENDRE UNE PHOTO";
  };
  const ajouter = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast("Ce fichier n'est pas une image"); return; }
    const d = (await lireExif(f)) || new Date(f.lastModified || Date.now());
    photos.push({ file: f, date: d, url: URL.createObjectURL(f), qualite: "ok" });
    rendreVignettes();
    montrerSuite();
  };
  cam.onchange = ajouter; gal.onchange = ajouter;
  el.querySelector("#prendre").onclick = () => cam.click();
  el.querySelector("#galerie").onclick = () => gal.click();
  el.querySelector("#sansPhoto").onclick = montrerSuite;
  el.querySelector("#vignettes").onclick = (e) => {
    const b = e.target.closest("[data-suppr]");
    if (b) { const [x] = photos.splice(Number(b.dataset.suppr), 1); URL.revokeObjectURL(x.url); rendreVignettes(); }
  };
  el.querySelector("#vignettes").onchange = (e) => { const s = e.target.closest("[data-q]"); if (s) photos[Number(s.dataset.q)].qualite = s.value; };
  el.querySelector("#avecEval").onchange = (e) => {
    const b = el.querySelector("#blocEval");
    b.hidden = !e.target.checked;
    b.querySelectorAll("input,select,textarea").forEach((x) => x.disabled = !e.target.checked);
  };

  suite.onsubmit = async (e) => {
    e.preventDefault();
    const msg = el.querySelector("#msg");
    msg.className = "msg";
    const avecEval = el.querySelector("#avecEval").checked;
    const soin = lireForm(suite, defsSoin);
    const ev = avecEval ? lireForm(suite, defsEval) : null;
    if (!soin.type_soin) { msg.textContent = "Indique le type de passage."; return; }
    if (ev) {
      if ((ev.granulation_pct || 0) + (ev.fibrine_pct || 0) + (ev.necrose_pct || 0) > 100) { msg.textContent = "Granulation + fibrine + nécrose ne peuvent dépasser 100 %."; return; }
      if (prev && !ev.evolution) { msg.textContent = "Indique l'évolution depuis la dernière évaluation."; return; }
    }
    const btn = el.querySelector("#enreg");
    btn.disabled = true; msg.className = "msg ok"; msg.textContent = photos.length ? "Envoi des photos…" : "Enregistrement…";
    try {
      const soinId = uuid();
      ok(await sb.from("soins").insert({ ...soin, id: soinId, plaie_id: w.id, date_soin: auj, rapport_statut: photos.length || ev ? "a_generer" : null }));
      if (ev) ok(await sb.from("evaluations").insert({ ...ev, plaie_id: w.id, soin_id: soinId, date_eval: auj }));
      for (const f of photos) {
        const id = uuid();
        const ext = (f.file.name.match(/\.(\w{2,5})$/)?.[1] || f.file.type.split("/")[1] || "jpg").toLowerCase();
        const path = `${w.id}/${id}.${ext}`;
        ok(await sb.storage.from("photos").upload(path, f.file, { contentType: f.file.type || "image/jpeg", upsert: false }));
        const th = await vignette(f.file);
        if (th) await sb.storage.from("photos").upload(path + ".thumb.jpg", th, { contentType: "image/jpeg", upsert: false });
        ok(await sb.from("photos").insert({ id, plaie_id: w.id, soin_id: soinId, date_photo: dateLocale(f.date), prise_le: f.date.toISOString(), storage_path: path,
          nom_fichier: f.file.name, mime: f.file.type, taille: f.file.size, qualite: f.qualite, user_id: ctx.user.id }));
      }
      photos.forEach((f) => URL.revokeObjectURL(f.url));
      toast("Soin enregistré");
      el.querySelector("section.card").hidden = true; suite.hidden = true;
      const fini = el.querySelector("#fini");
      fini.hidden = false;
      fini.innerHTML = `<div class="alerte green"><div class="corps"><b>Soin enregistré</b><br>${photos.length} photo(s)${ev ? ", évaluation" : ""} et soins réalisés.
        ${estAdmin() ? "" : "<br>L'administrateur prépare le rapport PDF."}</div></div>
        ${estAdmin() ? `<div class="card"><label class="radio"><input type="checkbox" id="hist"> Inclure l'historique de la plaie (évaluations précédentes et évolution)</label>
          <button id="pdf" class="btn primary block big">GÉNÉRER LE PDF</button></div>` : ""}
        <div class="row"><a class="btn" href="#/patient/${p.id}">Retour au patient</a><a class="btn ghost" href="#/plaie/${w.id}">Dossier de la plaie</a></div>`;
      fini.querySelector("#pdf")?.addEventListener("click", async (ev2) => {
        const b = ev2.currentTarget; b.disabled = true;
        try {
          const { telechargerRapport } = await import("./envois.js");
          await telechargerRapport(soinId, fini.querySelector("#hist").checked);
        } catch (err) { erreur(err); } finally { b.disabled = false; }
      });
      window.scrollTo(0, 0);
    } catch (err) {
      msg.className = "msg"; msg.textContent = "Échec de l'enregistrement : " + (err.message || err);
      erreur(err);
    } finally { btn.disabled = false; }
  };
}

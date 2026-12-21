// Étape 4 – Prise de photographies (original conservé, stockage privé)
import { sb, ok, esc, toast, erreur, nomPatient, nomProfil, ctx, peutSoigner, estAdmin, today, fmt, uuid, pastille } from "../core.js";
import { chargerTout, plaieActive } from "../donnees.js";
import { jour } from "../../schedule.js";

export const CONSIGNES = [
  "Bonne mise au point (photo nette)",
  "Éclairage suffisant, sans flash direct ni contre-jour",
  "Peau environnante visible autour de la plaie",
  "Distance recommandée respectée (environ 30 à 50 cm), appareil parallèle à la plaie",
  "Pas de zoom numérique",
  "Règle de mesure placée à côté de la plaie lorsque c'est nécessaire",
];

export const dateLocale = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function lireExif(file) {
  try {
    const { default: exifr } = await import("../../vendor/exifr-7.1.3.lite.esm.js");
    const x = await exifr.parse(file, ["DateTimeOriginal", "CreateDate"]);
    const d = x?.DateTimeOriginal || x?.CreateDate;
    return d instanceof Date && !isNaN(d) ? d : null;
  } catch { return null; }
}

export async function vignette(file, taille = 480) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const r = Math.min(1, taille / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob(res, "image/jpeg", 0.8));
  } catch { return null; }
}

export async function afficher(el, plaieId) {
  if (!peutSoigner()) { el.innerHTML = `<p>La prise de photos est réservée aux infirmiers.</p>`; return; }
  if (!plaieId) return choisirPlaie(el);

  const w = ok(await sb.from("plaies").select("*").eq("id", plaieId).maybeSingle());
  if (!w) { el.innerHTML = `<p>Plaie introuvable.</p>`; return; }
  const [p, obl] = await Promise.all([
    sb.from("patients").select("*").eq("id", w.patient_id).single().then(ok),
    sb.from("v_obligations").select("*").eq("plaie_id", plaieId).eq("nature", "photo").in("statut", ["en_retard", "a_realiser", "a_venir"]).order("date_prevue").limit(1).then(ok),
  ]);
  const o = obl[0];
  let fichier = null, exifDate = null, enregistrees = 0;

  el.innerHTML = `
    <a href="#/plaie/${w.id}" class="back">← Dossier de la plaie</a>
    <div class="head"><h1 class="titre">Photo · ${esc(nomPatient(p))}</h1>
    <p class="muted">${esc(w.localisation || "Plaie")} · J${jour(w, today())}${o ? ` · ${esc(o.libelle)} (${fmt(o.date_prevue)})` : ""}</p>
    ${o ? pastille(o.statut) : ""}</div>
    <details class="card consignes" open><summary>Directives photo INAMI (annexe 96)</summary>
      <ul class="check">${CONSIGNES.map((c, i) => `<li><label class="radio"><input type="checkbox" class="cons" id="c${i}"> ${esc(c)}</label></li>`).join("")}</ul>
    </details>
    <input type="file" id="cam" accept="image/*" capture="environment" hidden>
    <input type="file" id="gal" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden>
    <button id="prendre" class="btn cam-btn big">PRENDRE UNE PHOTO</button>
    <button id="galerie" class="block ghost">Choisir une photo existante dans le téléphone</button>
    <div id="apercu" hidden class="card">
      <img id="img" class="pleine" alt="Aperçu de la photo">
      <p id="meta" class="muted"></p>
      <form id="f" class="form">
        <label>Commentaire<textarea name="commentaire" rows="2" maxlength="2000" placeholder="ex. après détersion, règle placée en bas"></textarea></label>
        <fieldset><legend>Contrôle de qualité</legend>
          <label class="radio"><input type="radio" name="qualite" value="ok" checked> Photo nette et exploitable</label>
          <label class="radio"><input type="radio" name="qualite" value="floue"> Photo floue</label>
          <label class="radio"><input type="radio" name="qualite" value="inexploitable"> Inexploitable</label>
        </fieldset>
        <fieldset><legend>Que faire de la photo ?</legend>
          <label class="radio"><input type="radio" name="mode" value="pdf" checked> Créer un PDF à envoyer, sans garder la photo en ligne</label>
          <label class="radio"><input type="radio" name="mode" value="dossier"> Garder la photo dans le dossier sécurisé</label>
        </fieldset>
        <p class="muted small">Avec le PDF, seule la date de la photo reste dans l'app. Le PDF attend dans « PDF à envoyer » jusqu'à ce que l'administrateur l'envoie et le supprime.</p>
        <p id="msg" class="msg" role="status"></p>
        <div class="row end"><button type="button" id="refaire" class="ghost">Reprendre</button><button class="primary" id="save">Enregistrer la photo</button></div>
      </form>
    </div>
    <p id="fait" class="ok-line" hidden></p>`;

  const cam = el.querySelector("#cam"), gal = el.querySelector("#gal");
  el.querySelector("#prendre").onclick = () => cam.click();
  el.querySelector("#galerie").onclick = () => gal.click();
  el.querySelector("#refaire").onclick = () => cam.click();
  const choisir = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) { toast("Ce fichier n'est pas une image"); return; }
    fichier = f;
    exifDate = await lireExif(f);
    const ap = el.querySelector("#apercu");
    ap.hidden = false;
    const img = el.querySelector("#img");
    if (img.src) URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(f);
    const quand = exifDate || new Date(f.lastModified || Date.now());
    el.querySelector("#meta").textContent = `Prise de vue : ${quand.toLocaleString("fr-BE")}${exifDate ? " (date d'origine de la photo)" : " (date du fichier)"} · ${(f.size / 1048576).toFixed(1)} Mo · original conservé sans compression`;
    el.querySelector("#msg").textContent = "";
    ap.scrollIntoView({ behavior: "smooth" });
  };
  cam.onchange = choisir; gal.onchange = choisir;

  el.querySelector("#f").onsubmit = async (e) => {
    e.preventDefault();
    if (!fichier) return;
    const msg = el.querySelector("#msg");
    const manquantes = [...el.querySelectorAll(".cons")].filter((c) => !c.checked).length;
    const fd = new FormData(e.target);
    if (manquantes && fd.get("qualite") === "ok" && !msg.dataset.averti) {
      msg.dataset.averti = "1";
      msg.textContent = `${manquantes} directive(s) photo non cochée(s). Vérifie la photo, puis appuie à nouveau sur Enregistrer pour confirmer.`;
      return;
    }
    const btn = el.querySelector("#save");
    btn.disabled = true; msg.className = "msg ok";
    msg.textContent = fd.get("mode") === "pdf" ? "Création du PDF…" : "Envoi de la photo originale…";
    try {
      const quand = exifDate || new Date(fichier.lastModified || Date.now());
      if (fd.get("mode") === "pdf") {
        await enregistrerEnPdf({ p, w, o, fichier, quand, commentaire: fd.get("commentaire") || null, qualite: fd.get("qualite") });
        enregistrees++;
        fichier = null; delete msg.dataset.averti; msg.textContent = "";
        e.target.reset();
        el.querySelector("#apercu").hidden = true;
        const fait = el.querySelector("#fait");
        fait.hidden = false;
        fait.innerHTML = `PDF créé (${enregistrees}). La photo n'est pas gardée en ligne. ${estAdmin() ? `<a href="#/envois">Voir les PDF à envoyer</a>` : "L'administrateur le trouvera dans « PDF à envoyer »."}`;
        return;
      }
      const ext = (fichier.name.match(/\.(\w{2,5})$/)?.[1] || fichier.type.split("/")[1] || "jpg").toLowerCase();
      const id = uuid();
      const path = `${w.id}/${id}.${ext}`;
      ok(await sb.storage.from("photos").upload(path, fichier, { contentType: fichier.type || "image/jpeg", upsert: false }));
      const th = await vignette(fichier);
      if (th) await sb.storage.from("photos").upload(path + ".thumb.jpg", th, { contentType: "image/jpeg", upsert: false });
      ok(await sb.from("photos").insert({
        id, plaie_id: w.id, date_photo: dateLocale(quand), prise_le: quand.toISOString(), storage_path: path,
        nom_fichier: fichier.name, mime: fichier.type, taille: fichier.size,
        commentaire: fd.get("commentaire") || null, qualite: fd.get("qualite"), user_id: ctx.user.id,
      }));
      enregistrees++;
      toast("Photo enregistrée");
      fichier = null; delete msg.dataset.averti;
      e.target.reset();
      el.querySelector("#apercu").hidden = true;
      const fait = el.querySelector("#fait");
      fait.hidden = false;
      fait.innerHTML = `${enregistrees} photo(s) enregistrée(s) pour cette plaie. <a href="#/plaie/${w.id}">Voir le dossier</a> ou prends une autre photo.`;
    } catch (err) {
      msg.className = "msg"; msg.textContent = "Échec de l'enregistrement : " + (err.message || err);
      erreur(err);
    } finally { btn.disabled = false; }
  };
}

// Mode RGPD : PDF déposé pour l'administrateur, photo non conservée, seule la date est enregistrée
async function enregistrerEnPdf({ p, w, o, fichier, quand, commentaire, qualite }) {
  const { genererPdfPhoto } = await import("../pdf.js");
  const mt = p.medecin_traitant_id ? ok(await sb.from("medecins").select("*").eq("id", p.medecin_traitant_id).maybeSingle()) : null;
  const blob = await genererPdfPhoto({ p, w, mt, o, fichier, quand, commentaire, qualite, auteur: nomProfil(ctx.user.id) || ctx.user.email });
  const id = uuid();
  const path = `envois/${w.id}/${id}.pdf`;
  const nom = `Photo ${nomPatient(p)} ${dateLocale(quand)}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
  ok(await sb.storage.from("documents").upload(path, blob, { contentType: "application/pdf", upsert: false }));
  ok(await sb.from("documents").insert({ id, plaie_id: w.id, type: "pdf_photo", storage_path: path, nom_fichier: nom, created_by: ctx.user.id }));
  ok(await sb.from("photos").insert({
    plaie_id: w.id, date_photo: dateLocale(quand), prise_le: quand.toISOString(), storage_path: null,
    nom_fichier: "Photo envoyée en PDF (non conservée)", mime: fichier.type, taille: fichier.size,
    commentaire, qualite, user_id: ctx.user.id,
  }));
  toast("PDF créé");
}

async function choisirPlaie(el) {
  const d = await chargerTout();
  const lignes = d.plaies.filter((w) => plaieActive(w) && !d.patients.find((p) => p.id === w.patient_id)?.archive).map((w) => {
    const p = d.patients.find((x) => x.id === w.patient_id);
    const o = d.obligations.find((x) => x.plaie_id === w.id && x.nature === "photo" && ["en_retard", "a_realiser", "a_venir"].includes(x.statut));
    return { w, p, o, rang: o ? { en_retard: 0, a_realiser: 1, a_venir: 2 }[o.statut] : 3 };
  }).sort((a, b) => a.rang - b.rang || (a.o?.date_prevue || "").localeCompare(b.o?.date_prevue || ""));
  el.innerHTML = `<h1 class="titre">Soin de plaie</h1><p class="muted">Choisis la plaie : photo, évaluation et soins réalisés s'enregistrent en une seule fois.</p>
    <input id="q" type="search" placeholder="Rechercher un patient" aria-label="Rechercher un patient"><div id="liste"></div>`;
  const rendu = (q = "") => {
    el.querySelector("#liste").innerHTML = lignes.filter((x) => !q || nomPatient(x.p).toLowerCase().includes(q)).map(({ w, p, o }) =>
      `<a class="item ${o?.statut === "en_retard" ? "late" : o?.statut === "a_realiser" ? "today" : ""}" href="#/soin/${w.id}"><div>
        <div class="who">${esc(nomPatient(p))}</div><div class="what">${esc(w.localisation || "Plaie")} · J${jour(w, today())}</div>
        <div>${o ? pastille(o.statut, `Photo ${o.statut === "en_retard" ? "en retard" : "le " + fmt(o.date_prevue)}`) : ""}</div></div></a>`).join("")
      || `<p class="empty">Aucune plaie en cours. Ajoute une plaie depuis la fiche d'un patient.</p>`;
  };
  el.querySelector("#q").oninput = (e) => rendu(e.target.value.trim().toLowerCase());
  rendu();
}

// Étape 8 – Génération de l'e-mail préparé et du rapport infirmier PDF
import { sb, ok, today, nomPatient, nomMedecin, nomProfil, fmtD, fmtDT, TYPES_PLAIE, EXSUDAT, EVOLUTION, MOTIFS, STATUTS_OBL } from "./core.js";
import { jour } from "../schedule.js";

const dims = (e) => e && [e.longueur, e.largeur, e.profondeur].some((x) => x != null) ? `${e.longueur ?? "?"} × ${e.largeur ?? "?"} × ${e.profondeur ?? "?"} cm` : "non mesurées";
const surface = (e) => e && e.longueur != null && e.largeur != null ? Math.round(e.longueur * e.largeur * 10) / 10 : null;

// Rassemble toutes les données depuis la base (pas de double encodage)
export async function dossierCommunication(commId) {
  const c = ok(await sb.from("communications").select("*").eq("id", commId).single());
  const [w, p, evaluations, photos, traitements, soins, obligations, avis] = await Promise.all([
    sb.from("plaies").select("*").eq("id", c.plaie_id).single().then(ok),
    sb.from("patients").select("*").eq("id", c.patient_id).single().then(ok),
    sb.from("evaluations").select("*").eq("plaie_id", c.plaie_id).order("date_eval").order("created_at").then(ok),
    sb.from("photos").select("*").eq("plaie_id", c.plaie_id).order("date_photo", { ascending: false }).then(ok),
    sb.from("traitements").select("*").eq("plaie_id", c.plaie_id).order("date_debut", { ascending: false }).then(ok),
    sb.from("soins").select("id,type_soin,date_soin").eq("plaie_id", c.plaie_id).then(ok),
    sb.from("v_obligations").select("*").eq("plaie_id", c.plaie_id).order("date_prevue").then(ok),
    sb.from("avis").select("*").eq("plaie_id", c.plaie_id).order("date_avis", { ascending: false }).then(ok),
  ]);
  const ids = [p.medecin_traitant_id, p.medecin_plaie_id].filter(Boolean);
  const meds = ids.length ? ok(await sb.from("medecins").select("*").in("id", ids)) : [];
  const mt = meds.find((m) => m.id === p.medecin_traitant_id) || null;
  const mp = meds.find((m) => m.id === p.medecin_plaie_id) || mt;
  const ev = evaluations.find((e) => e.id === c.evaluation_id) || null;
  const evPrec = ev ? evaluations.filter((e) => e.date_eval < ev.date_eval || (e.date_eval === ev.date_eval && e.created_at < ev.created_at)).pop() || null : null;
  const photosSel = photos.filter((f) => c.photo_ids.includes(f.id));
  return { c, w, p, mt, mp, evaluations, ev, evPrec, photos, photosSel, traitements, soins, obligations, avis };
}

export function texteEvolution(ev, evPrec) {
  if (!ev) return "Aucune évaluation sélectionnée.";
  const parts = [];
  if (ev.evolution) parts.push(EVOLUTION[ev.evolution]);
  if (evPrec) {
    const s1 = surface(ev), s0 = surface(evPrec);
    if (s1 != null && s0 != null) {
      const diff = Math.round((s1 - s0) * 10) / 10;
      parts.push(`surface ${s0} → ${s1} cm² (${diff > 0 ? "+" : ""}${diff} cm²) depuis le contrôle du ${fmtD(evPrec.date_eval)}`);
    } else parts.push(`depuis le contrôle du ${fmtD(evPrec.date_eval)}`);
  } else parts.push("première évaluation");
  return parts.join(", ");
}

export function texteEvaluation(ev) {
  if (!ev) return "—";
  const t = [];
  if (ev.granulation_pct != null || ev.fibrine_pct != null || ev.necrose_pct != null)
    t.push(`granulation ${ev.granulation_pct ?? "?"} %, fibrine ${ev.fibrine_pct ?? "?"} %, nécrose ${ev.necrose_pct ?? "?"} %`);
  if (ev.exsudat) t.push(`exsudat ${EXSUDAT[ev.exsudat].toLowerCase()}`);
  if (ev.odeur != null) t.push(ev.odeur ? "odeur présente" : "pas d'odeur");
  if (ev.infection) t.push(`signes d'infection : ${ev.infection}`);
  if (ev.berges) t.push(`berges : ${ev.berges}`);
  if (ev.peau_peri) t.push(`peau périphérique : ${ev.peau_peri}`);
  if (ev.douleur != null) t.push(`douleur ${ev.douleur}/10`);
  const time = [["T", ev.time_t], ["I", ev.time_i], ["M", ev.time_m], ["E", ev.time_e]].filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`);
  if (time.length) t.push(`TIME – ${time.join(" ; ")}`);
  return t.join(" ; ") || "—";
}

export const libelleMotif = (c) => MOTIFS[c.motif] + (c.motif_texte ? ` – ${c.motif_texte}` : "");

// E-mail prérempli (modèle du cahier des charges). Jamais envoyé automatiquement.
export function genererEmail(dos, signature) {
  const { c, w, p, mt, mp, ev, evPrec, photosSel } = dos;
  const medecin = mp || mt;
  const objet = `Suivi des soins de plaie – ${nomPatient(p)} – ${medecin ? nomMedecin(medecin) : "Dr [médecin à compléter]"}`;
  const photoTxt = photosSel.length
    ? photosSel.map((f) => `photo du ${fmtD(f.date_photo)}${f.nom_fichier ? ` (${f.nom_fichier})` : ""}`).join(", ") + " – jointe(s), originaux disponibles dans le dossier sécurisé"
    : "aucune photo jointe";
  const corps = `Madame, Monsieur,

Veuillez trouver les éléments relatifs au suivi des soins de plaie de votre patient.

Patient : ${nomPatient(p)}${p.date_naissance ? ` (né(e) le ${fmtD(p.date_naissance)})` : ""}

Médecin : ${medecin ? nomMedecin(medecin) : "[à compléter]"}${mt && mp && mt.id !== mp.id ? ` (médecin traitant : ${nomMedecin(mt)})` : ""}

Date de début des soins : ${fmtD(w.date_debut)}

Type de soins : ${w.type === "complexe" ? "Complexe" : jour(w, today()) >= 22 ? "Simple, passée en complexe à J22" : "Simple"}

Localisation : ${w.localisation || "[à compléter]"}${w.type_plaie ? ` (${TYPES_PLAIE[w.type_plaie].toLowerCase()})` : ""}

Dimensions : ${dims(ev)}

Évolution de la plaie : ${texteEvolution(ev, evPrec)}

Évaluation : ${texteEvaluation(ev)}${ev?.commentaires ? `\nObservations infirmières : ${ev.commentaires}` : ""}

Motif de communication : ${libelleMotif(c)}

Photographie : ${photoTxt}

Merci de vérifier les informations et de transmettre les éléments au médecin via le canal officiel CareConnect.

Bien cordialement,

${signature}`;
  return { objet, corps };
}

// Liste des informations à vérifier (calculée)
export function verifications(dos) {
  const { c, w, p, mt, mp, ev, photosSel } = dos;
  return [
    { label: "Nom et prénom du patient", ok: !!(p.nom && p.prenom) },
    { label: "Médecin traitant renseigné", ok: !!mt },
    { label: "Médecin impliqué dans les soins de plaie", ok: !!p.medecin_plaie_id },
    { label: "E-mail professionnel du médecin connu", ok: !!(mp?.email || mt?.email) },
    { label: "Date de début des soins", ok: !!w.date_debut },
    { label: "Type de plaie et localisation", ok: !!(w.type_plaie && w.localisation) },
    { label: "Évaluation jointe", ok: !!ev },
    { label: "Dimensions mesurées", ok: !!(ev && ev.longueur != null && ev.largeur != null) },
    { label: "Évolution indiquée", ok: !!(ev && (ev.evolution || c.motif === "debut")) },
    { label: "Photographie originale jointe", ok: photosSel.some((f) => f.storage_path && f.qualite === "ok") },
    { label: "Motif de la communication", ok: !!c.motif && (c.motif !== "autre" || !!c.motif_texte) },
  ];
}

async function blobVersDataUrl(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}

async function imagePourPdf(path, maxPx = 1400) {
  const { data, error } = await sb.storage.from("photos").download(path);
  if (error) throw error;
  const bmp = await createImageBitmap(data, { imageOrientation: "from-image" });
  const r = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * r); cv.height = Math.round(bmp.height * r);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  return { url: cv.toDataURL("image/jpeg", 0.85), w: cv.width, h: cv.height };
}

// Signature de l'infirmier chef (bannière), ajoutée à la fin de chaque rapport
async function ajouterSignature(doc, y, M = 15) {
  try {
    const img = await fetch(new URL("../signature.jpg", import.meta.url)).then((r) => r.blob()).then(blobVersDataUrl);
    const w = 120, h = w * 563 / 1000;
    if (y + h + 4 > 282) { doc.addPage(); y = M; }
    doc.addImage(img, "JPEG", M, y + 4, w, h);
  } catch { /* signature facultative */ }
}

let jsPdfCharge = null;
function chargerJsPdf() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  jsPdfCharge ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("../vendor/jspdf-3.0.3.umd.min.js", import.meta.url).href;
    s.onload = () => res(window.jspdf); s.onerror = () => rej(new Error("Impossible de charger le générateur PDF"));
    document.head.appendChild(s);
  });
  return jsPdfCharge;
}

// Rapport infirmier PDF
export async function genererPdf(dos, auteur) {
  const { jsPDF } = await chargerJsPdf();
  const { c, w, p, mt, mp, evaluations, ev, evPrec, photosSel, traitements, soins, obligations, avis } = dos;
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 15, L = W - 2 * M;
  let y = M;
  const BLEU = [21, 101, 192], VERT = [46, 125, 50], GRIS = [90, 102, 112];
  const saut = (h = 10) => { if (y + h > 280) { doc.addPage(); y = M; } };
  const titre = (t) => { saut(14); y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...BLEU); doc.text(t, M, y); y += 2; doc.setDrawColor(...BLEU); doc.line(M, y, W - M, y); y += 6; doc.setTextColor(20); };
  const ligne = (k, v) => {
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(String(v ?? "—") || "—", L - 52);
    saut(lines.length * 5 + 1);
    doc.setFont("helvetica", "bold"); doc.text(k, M, y);
    doc.setFont("helvetica", "normal"); doc.text(lines, M + 52, y);
    y += lines.length * 5 + 1;
  };
  const para = (t) => { doc.setFont("helvetica", "normal"); doc.setFontSize(10); const lines = doc.splitTextToSize(t, L); saut(lines.length * 5); doc.text(lines, M, y); y += lines.length * 5 + 2; };

  try {
    const logo = await fetch(new URL("../logo-256.png", import.meta.url)).then((r) => r.blob()).then(blobVersDataUrl);
    doc.addImage(logo, "PNG", W - M - 24, M - 4, 24, 24);
  } catch { /* logo facultatif */ }
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...VERT);
  doc.text("Rapport infirmier", M, y + 4);
  doc.setFontSize(12); doc.setTextColor(20); doc.text("Suivi des soins de plaie à domicile", M, y + 11);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GRIS);
  doc.text(`Préparé le ${fmtDT(new Date().toISOString())} par ${auteur}`, M, y + 17);
  y += 26; doc.setTextColor(20);

  titre("Motif de la communication");
  ligne("Motif", libelleMotif(c));
  const oblLiee = obligations.find((o) => o.communication_id === c.id);
  if (oblLiee) ligne("Échéance réglementaire", `${oblLiee.libelle} – prévue le ${fmtD(oblLiee.date_prevue)}`);

  titre("Patient");
  ligne("Nom et prénom", nomPatient(p));
  ligne("Date de naissance", fmtD(p.date_naissance) || "—");
  ligne("Adresse", p.adresse || "—");
  ligne("N° de dossier", p.numero_dossier || "—");
  ligne("Médecin traitant", mt ? `${nomMedecin(mt)}${mt.inami ? ` (INAMI ${mt.inami})` : ""}` : "Non renseigné");
  ligne("Médecin impliqué (plaie)", mp ? nomMedecin(mp) : "Non renseigné");

  titre("Plaie");
  ligne("Localisation", w.localisation);
  ligne("Type de plaie", (TYPES_PLAIE[w.type_plaie] || "—") + (w.type_plaie_autre ? ` – ${w.type_plaie_autre}` : ""));
  ligne("Catégorie", w.type === "complexe" ? "Complexe d'emblée" : "Simple (complexe à partir de J22 si les soins se poursuivent)");
  ligne("Date d'apparition", fmtD(w.date_apparition) || "—");
  ligne("Début des soins (J1)", fmtD(w.date_debut));
  ligne("Étiologie", w.etiologie || "—");
  ligne("Soins encodés", `${soins.filter((s) => s.type_soin === "changement_pansement").length} changement(s) de pansement, ${soins.filter((s) => s.type_soin === "surveillance").length} surveillance(s)`);

  titre("Évaluation");
  if (ev) {
    ligne("Date", `${fmtD(ev.date_eval)} (J${jour(w, ev.date_eval)}) – ${nomProfil(ev.infirmier_id) || ""}`);
    ligne("Dimensions", dims(ev) + (surface(ev) != null ? ` – surface ${surface(ev)} cm²` : ""));
    ligne("T – Tissu", `granulation ${ev.granulation_pct ?? "?"} %, fibrine ${ev.fibrine_pct ?? "?"} %, nécrose ${ev.necrose_pct ?? "?"} %` + (ev.time_t ? ` – ${ev.time_t}` : ""));
    ligne("I – Infection", `${ev.infection || "—"} ; odeur ${ev.odeur == null ? "non précisée" : ev.odeur ? "présente" : "absente"}` + (ev.time_i ? ` – ${ev.time_i}` : ""));
    ligne("M – Humidité", `exsudat ${(EXSUDAT[ev.exsudat] || "non précisé").toLowerCase()}` + (ev.time_m ? ` – ${ev.time_m}` : ""));
    ligne("E – Berges", `${ev.berges || "—"} ; peau périphérique : ${ev.peau_peri || "—"}` + (ev.time_e ? ` – ${ev.time_e}` : ""));
    ligne("Douleur", ev.douleur != null ? `${ev.douleur}/10` : "—");
    ligne("Évolution", texteEvolution(ev, evPrec));
    ligne("Commentaires", ev.commentaires || "—");
  } else para("Aucune évaluation jointe.");

  if (evaluations.length > 1) {
    titre("Historique des mesures");
    doc.setFontSize(9);
    saut(6); doc.setFont("helvetica", "bold");
    ["Date", "Dimensions", "Surface", "Évolution"].forEach((h, i) => doc.text(h, M + [0, 28, 95, 125][i], y)); y += 5;
    doc.setFont("helvetica", "normal");
    for (const e of evaluations) {
      saut(5);
      doc.text(fmtD(e.date_eval), M, y); doc.text(dims(e), M + 28, y);
      doc.text(surface(e) != null ? `${surface(e)} cm²` : "—", M + 95, y); doc.text(EVOLUTION[e.evolution] || "—", M + 125, y); y += 5;
    }
    y += 2;
  }

  titre("Traitement");
  const t = traitements[0];
  if (t) {
    ligne("Depuis le", fmtD(t.date_debut));
    ligne("Type de pansement", t.type_pansement || "—");
    ligne("Produits", t.produits || "—");
    ligne("Fréquence", t.frequence || "—");
    ligne("Traitements", t.traitements || "—");
    if (t.commentaires) ligne("Commentaires", t.commentaires);
  } else para("Aucun plan de traitement encodé.");

  if (avis.length) { titre("Avis reçus"); for (const a of avis.slice(0, 5)) ligne(fmtD(a.date_avis), `${a.source === "medecin" ? "Médecin" : "Infirmier-relais"} : ${a.contenu || ""}`); }

  titre("Échéances réglementaires");
  for (const o of obligations.filter((x) => x.date_prevue <= today() || x.statut !== "a_venir").slice(-12))
    ligne(fmtD(o.date_prevue), `${o.libelle} – ${STATUTS_OBL[o.statut]}${o.date_realisee ? ` le ${fmtD(o.date_realisee)}` : ""}`);

  if (photosSel.length) {
    titre("Photographies");
    for (const f of photosSel) {
      try {
        const im = await imagePourPdf(f.storage_path);
        const lw = Math.min(L, 120), lh = lw * (im.h / im.w);
        const h = Math.min(lh, 150), wd = h * (im.w / im.h);
        saut(h + 14);
        doc.addImage(im.url, "JPEG", M, y, wd, h);
        y += h + 4;
        doc.setFontSize(9); doc.setTextColor(...GRIS);
        doc.text(`Photo du ${fmtD(f.date_photo)}${f.prise_le ? ` – prise de vue ${fmtDT(f.prise_le)}` : ""} – J${jour(w, f.date_photo)}${f.nom_fichier ? ` – original : ${f.nom_fichier}` : ""}`, M, y);
        if (f.commentaire) { y += 4; doc.text(doc.splitTextToSize(f.commentaire, L), M, y); }
        y += 8; doc.setTextColor(20);
      } catch { para(`Photo du ${fmtD(f.date_photo)} : impossible de l'intégrer (voir l'original dans le dossier sécurisé).`); }
    }
  }

  await ajouterSignature(doc, y, M);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(...GRIS);
    doc.text("Document confidentiel – données de santé. Préparé pour vérification par le secrétariat ; transmission officielle au médecin via CareConnect.", M, 290);
    doc.text(`${nomPatient(p)} – page ${i}/${n}`, W - M, 286, { align: "right" });
  }
  return doc.output("blob");
}

// PDF d'une demande de photo (mode RGPD : la photo n'est pas conservée en ligne,
// seul ce PDF l'est, jusqu'à ce que l'administrateur l'ait envoyé et supprimé)
export async function genererPdfPhoto({ p, w, mt, o, fichier, quand, commentaire, qualite, auteur }) {
  const { jsPDF } = await chargerJsPdf();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 15, L = W - 2 * M;
  const VERT = [46, 125, 50], BLEU = [21, 101, 192], GRIS = [90, 102, 112];
  let y = M;
  const ligne = (k, v) => {
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(String(v || "—"), L - 50);
    doc.setFont("helvetica", "bold"); doc.text(k, M, y);
    doc.setFont("helvetica", "normal"); doc.text(lines, M + 50, y);
    y += lines.length * 5 + 1;
  };
  try {
    const logo = await fetch(new URL("../logo-256.png", import.meta.url)).then((r) => r.blob()).then(blobVersDataUrl);
    doc.addImage(logo, "PNG", W - M - 22, M - 4, 22, 22);
  } catch { /* logo facultatif */ }
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...VERT);
  doc.text("Photo de suivi de plaie", M, y + 4);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GRIS);
  doc.text(`Préparé le ${fmtDT(new Date().toISOString())} par ${auteur}`, M, y + 11);
  y += 22; doc.setTextColor(20);

  ligne("Patient", nomPatient(p));
  ligne("Date de naissance", fmtD(p.date_naissance));
  ligne("N° de dossier", p.numero_dossier);
  ligne("Médecin traitant", mt ? `${nomMedecin(mt)}${mt.inami ? ` (INAMI ${mt.inami})` : ""}` : "");
  ligne("Plaie", (w.localisation || "") + (TYPES_PLAIE[w.type_plaie] ? ` – ${TYPES_PLAIE[w.type_plaie]}` : ""));
  ligne("Début des soins (J1)", fmtD(w.date_debut));
  ligne("Échéance", o ? `${o.libelle} – prévue le ${fmtD(o.date_prevue)}` : "Photo de suivi");
  ligne("Prise de vue", `${quand.toLocaleString("fr-BE")} (J${jour(w, `${quand.getFullYear()}-${String(quand.getMonth() + 1).padStart(2, "0")}-${String(quand.getDate()).padStart(2, "0")}`)})`);
  ligne("Qualité", { ok: "Nette et exploitable", floue: "Floue", inexploitable: "Inexploitable" }[qualite] || qualite);
  if (commentaire) ligne("Commentaire", commentaire);
  y += 3; doc.setDrawColor(...BLEU); doc.line(M, y, W - M, y); y += 5;

  const bmp = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  const r = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * r); cv.height = Math.round(bmp.height * r);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const maxH = 280 - y;
  let wd = L, h = wd * cv.height / cv.width;
  if (h > maxH) { h = maxH; wd = h * cv.width / cv.height; }
  doc.addImage(cv.toDataURL("image/jpeg", 0.88), "JPEG", M + (L - wd) / 2, y, wd, h);
  await ajouterSignature(doc, y + h, M);
  doc.setPage(1);

  doc.setFontSize(8); doc.setTextColor(...GRIS);
  doc.text("Document confidentiel – données de santé. À transmettre par un canal sécurisé (eHealthBox / CareConnect).", M, 290);
  return doc.output("blob");
}

// Rapport d'un soin (parcours terrain) : soin du jour, son évaluation et ses photos,
// avec ou sans l'historique de la plaie selon le choix de l'administrateur.
export async function genererPdfSoin({ p, mt, w, soin, ev, evPrec, photos, evaluations, soinsPrec, photosPrec, auteur, historique }) {
  const { jsPDF } = await chargerJsPdf();
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 15, L = W - 2 * M;
  const BLEU = [21, 101, 192], VERT = [46, 125, 50], GRIS = [90, 102, 112];
  let y = M;
  const saut = (h = 10) => { if (y + h > 280) { doc.addPage(); y = M; } };
  const titre = (t) => { saut(14); y += 3; doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...BLEU); doc.text(t, M, y); y += 2; doc.setDrawColor(...BLEU); doc.line(M, y, W - M, y); y += 6; doc.setTextColor(20); };
  const ligne = (k, v) => {
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(String(v ?? "—") || "—", L - 50);
    saut(lines.length * 5 + 1);
    doc.setFont("helvetica", "bold"); doc.text(k, M, y);
    doc.setFont("helvetica", "normal"); doc.text(lines, M + 50, y);
    y += lines.length * 5 + 1;
  };
  const photo = async (f) => {
    try {
      const im = await imagePourPdf(f.storage_path);
      const lw = Math.min(L, 120), lh = lw * (im.h / im.w);
      const h = Math.min(lh, 140), wd = h * (im.w / im.h);
      saut(h + 12);
      doc.addImage(im.url, "JPEG", M, y, wd, h); y += h + 4;
      doc.setFontSize(9); doc.setTextColor(...GRIS);
      doc.text(`Photo du ${fmtD(f.date_photo)}${f.prise_le ? ` – prise de vue ${fmtDT(f.prise_le)}` : ""} – J${jour(w, f.date_photo)}${f.qualite && f.qualite !== "ok" ? ` – ${f.qualite}` : ""}`, M, y);
      y += 8; doc.setTextColor(20);
    } catch { ligne(`Photo du ${fmtD(f.date_photo)}`, "Impossible de l'intégrer (fichier non disponible)."); }
  };

  try {
    const logo = await fetch(new URL("../logo-256.png", import.meta.url)).then((r) => r.blob()).then(blobVersDataUrl);
    doc.addImage(logo, "PNG", W - M - 24, M - 4, 24, 24);
  } catch { /* logo facultatif */ }
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(...VERT);
  doc.text("Rapport de soin de plaie", M, y + 4);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(...GRIS);
  doc.text(`Préparé le ${fmtDT(new Date().toISOString())} par ${auteur}${historique ? " – avec historique" : ""}`, M, y + 11);
  y += 24; doc.setTextColor(20);

  titre("Patient");
  ligne("Nom et prénom", nomPatient(p));
  ligne("Date de naissance", fmtD(p.date_naissance) || "—");
  ligne("Adresse", p.adresse || "—");
  ligne("N° de dossier", p.numero_dossier || "—");
  ligne("Médecin traitant", mt ? `${nomMedecin(mt)}${mt.inami ? ` (INAMI ${mt.inami})` : ""}` : "Non renseigné");

  titre("Plaie");
  ligne("Localisation", w.localisation);
  ligne("Type de plaie", (TYPES_PLAIE[w.type_plaie] || "—") + (w.type_plaie_autre ? ` – ${w.type_plaie_autre}` : ""));
  ligne("Début des soins (J1)", fmtD(w.date_debut));
  ligne("Catégorie", w.type === "complexe" ? "Complexe d'emblée" : "Simple (complexe à partir de J22 si les soins se poursuivent)");

  titre(`Soin du ${fmtD(soin.date_soin)} (J${jour(w, soin.date_soin)})`);
  ligne("Infirmier", nomProfil(soin.infirmier_id) || "—");
  if (soin.heure) ligne("Heure", soin.heure.slice(0, 5));
  ligne("Type de passage", soin.type_soin === "surveillance" ? "Surveillance sans changement de pansement" : "Changement de pansement");
  ligne("Produits utilisés", soin.produits || "—");
  ligne("Type de pansement", soin.type_pansement || "—");
  ligne("Traitements appliqués", soin.traitements || "—");
  if (soin.commentaires) ligne("Commentaires", soin.commentaires);

  titre("Évaluation de la plaie");
  if (ev) {
    ligne("Dimensions", dims(ev) + (surface(ev) != null ? ` – surface ${surface(ev)} cm²` : ""));
    ligne("T – Tissu", `granulation ${ev.granulation_pct ?? "?"} %, fibrine ${ev.fibrine_pct ?? "?"} %, nécrose ${ev.necrose_pct ?? "?"} %`);
    ligne("I – Infection", `${ev.infection || "—"} ; odeur ${ev.odeur == null ? "non précisée" : ev.odeur ? "présente" : "absente"}`);
    ligne("M – Humidité", `exsudat ${(EXSUDAT[ev.exsudat] || "non précisé").toLowerCase()}`);
    ligne("E – Berges", `${ev.berges || "—"} ; peau périphérique : ${ev.peau_peri || "—"}`);
    ligne("Douleur", ev.douleur != null ? `${ev.douleur}/10` : "—");
    ligne("Évolution", texteEvolution(ev, evPrec));
    if (ev.commentaires) ligne("Commentaires", ev.commentaires);
  } else ligne("Évaluation", "Pas d'évaluation encodée lors de ce soin.");

  if (photos.length) { titre("Photographies du soin"); for (const f of photos) await photo(f); }

  if (historique) {
    if (evaluations.length > 1) {
      titre("Historique et évolution de la plaie");
      doc.setFontSize(9); saut(6); doc.setFont("helvetica", "bold");
      ["Date", "Dimensions", "Surface", "Évolution"].forEach((h, i) => doc.text(h, M + [0, 28, 95, 125][i], y)); y += 5;
      doc.setFont("helvetica", "normal");
      for (const e of evaluations) {
        saut(5);
        doc.text(fmtD(e.date_eval), M, y); doc.text(dims(e), M + 28, y);
        doc.text(surface(e) != null ? `${surface(e)} cm²` : "—", M + 95, y); doc.text(EVOLUTION[e.evolution] || "—", M + 125, y); y += 5;
      }
      y += 2;
    }
    if (soinsPrec.length) {
      titre("Soins précédents");
      for (const s of soinsPrec.slice(0, 12)) ligne(fmtD(s.date_soin), [s.type_soin === "surveillance" ? "Surveillance" : "Changement de pansement", s.type_pansement, s.produits].filter(Boolean).join(" – "));
    }
    if (photosPrec.length) { titre("Photographies précédentes"); for (const f of photosPrec.slice(0, 4)) await photo(f); }
  }

  await ajouterSignature(doc, y, M);
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(...GRIS);
    doc.text("Document confidentiel – données de santé. À transmettre par un canal sécurisé (eHealthBox / CareConnect).", M, 290);
    doc.text(`${nomPatient(p)} – page ${i}/${n}`, W - M, 286, { align: "right" });
  }
  return doc.output("blob");
}

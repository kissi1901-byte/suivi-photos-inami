// Étape 3 – Liste des plaies et formulaire de plaie
import { sb, ok, esc, toast, dialogueForm, nomPatient, today, fmt, pastille, TYPES_PLAIE, peutSoigner } from "../core.js";
import { chargerTout, categorie, plaieActive, manquesPlaie } from "../donnees.js";
import { jour } from "../../schedule.js";

export function champsPlaie(creation) {
  return [
    { id: "localisation", label: "Localisation anatomique", required: true, placeholder: "ex. talon gauche", maxlength: 120 },
    { id: "type_plaie", label: "Type de plaie", type: "select", options: TYPES_PLAIE, required: true, half: true },
    { id: "type_plaie_autre", label: "Si autre, préciser", half: true },
    { id: "date_apparition", label: "Date d'apparition", type: "date", half: true, max: today() },
    { id: "date_debut", label: "Date du premier soin (J1)", type: "date", required: true, half: true, max: today() },
    { id: "type", label: "Catégorie de soins", type: "radio", required: true, options: { simple: "Plaie simple", complexe: "Plaie complexe d'emblée" } },
    { id: "etiologie", label: "Étiologie (si connue)", type: "textarea", rows: 2 },
    ...(creation ? [{ id: "photo_hors_app", label: "Photo du premier pansement déjà prise hors application (date seule, sans fichier)", type: "checkbox" }] : []),
  ];
}

export async function formulairePlaie(patientId, w = null) {
  const v = await dialogueForm(w ? "Modifier la plaie" : "Nouvelle plaie", champsPlaie(!w), w || { date_debut: today(), type: "simple" }, {
    verifier: (x) => {
      if (x.date_apparition && x.date_apparition > x.date_debut) return "La date d'apparition doit précéder le premier soin.";
      if (x.type_plaie === "autre" && !x.type_plaie_autre) return "Précise le type de plaie.";
      return null;
    },
  });
  if (!v) return null;
  const horsApp = v.photo_hors_app; delete v.photo_hors_app;
  if (w) { ok(await sb.from("plaies").update(v).eq("id", w.id)); toast("Plaie modifiée"); return { ...w, ...v }; }
  const r = ok(await sb.from("plaies").insert({ ...v, patient_id: patientId }).select().single());
  if (horsApp) ok(await sb.from("photos").insert({ plaie_id: r.id, date_photo: v.date_debut, commentaire: "Photo prise hors application" }));
  toast("Plaie ajoutée");
  return r;
}

export async function afficher(el) {
  const d = await chargerTout();
  let filtre = "actives", q = "";
  const rendu = () => {
    const liste = d.plaies.filter((w) => {
      const p = d.patients.find((x) => x.id === w.patient_id);
      if (!p) return false;
      if (filtre === "actives" && (!plaieActive(w) || p.archive)) return false;
      if (filtre === "simples" && (!plaieActive(w) || categorie(w, d.regles) !== "simple")) return false;
      if (filtre === "complexes" && (!plaieActive(w) || categorie(w, d.regles) !== "complexe")) return false;
      if (filtre === "terminees" && plaieActive(w)) return false;
      return !q || `${p.nom} ${p.prenom || ""} ${w.localisation || ""}`.toLowerCase().includes(q);
    });
    el.querySelector("#liste").innerHTML = liste.map((w) => {
      const p = d.patients.find((x) => x.id === w.patient_id);
      const obl = d.obligations.filter((o) => o.plaie_id === w.id && ["en_retard", "a_realiser"].includes(o.statut));
      const pire = obl.find((o) => o.statut === "en_retard") || obl[0];
      const m = manquesPlaie(w, d);
      return `<a class="item ${pire?.statut === "en_retard" ? "late" : pire ? "today" : ""}" href="#/plaie/${w.id}"><div>
        <div class="who">${esc(nomPatient(p))} · ${esc(w.localisation || "Plaie")}</div>
        <div class="what">${esc(TYPES_PLAIE[w.type_plaie] || "Type non précisé")} · ${categorie(w, d.regles) === "complexe" ? "complexe" : "simple"} · J1 ${fmt(w.date_debut)}${plaieActive(w) ? ` · J${jour(w, today())}` : " · terminée"}</div>
        <div>${pire ? pastille(pire.statut, pire.libelle) : pastille("realise", "À jour")} ${m.length ? pastille("en_retard", `${m.length} info(s) manquante(s)`) : ""}</div></div></a>`;
    }).join("") || `<p class="empty">Aucune plaie dans cette catégorie.</p>`;
  };
  el.innerHTML = `<div class="row between head"><h1 class="titre">Plaies</h1></div>
    <p class="muted">Pour ajouter une plaie, ouvre la fiche du patient.</p>
    <input id="q" type="search" placeholder="Rechercher un patient ou une localisation" aria-label="Rechercher">
    <div class="seg"><button data-f="actives" class="on">En cours</button><button data-f="simples">Simples</button><button data-f="complexes">Complexes</button><button data-f="terminees">Terminées</button></div>
    <div id="liste"></div>`;
  el.querySelector("#q").oninput = (e) => { q = e.target.value.trim().toLowerCase(); rendu(); };
  el.querySelectorAll(".seg button").forEach((b) => b.onclick = () => {
    filtre = b.dataset.f; el.querySelectorAll(".seg button").forEach((x) => x.classList.toggle("on", x === b)); rendu();
  });
  rendu();
  void peutSoigner;
}

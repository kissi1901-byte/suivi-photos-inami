// Étape 5 – Échéances INAMI : calendrier et liste, rappels internes séparés
import { sb, ok, esc, nomPatient, today, fmt, fmtLong, pastille, STATUTS_OBL, peutSoigner, toast, erreur } from "../core.js";
import { chargerTout, plaieActive } from "../donnees.js";
import { jour, addDays } from "../../schedule.js";

let mois = null, filtre = "a_traiter", jourChoisi = null;

export async function afficher(el) {
  const [d, rappels] = await Promise.all([chargerTout(), sb.from("rappels").select("*").order("date_rappel").then(ok)]);
  const auj = today();
  if (!mois) mois = auj.slice(0, 7);
  const pat = (id) => d.patients.find((p) => p.id === id);
  const plaie = (id) => d.plaies.find((w) => w.id === id);
  const obl = d.obligations.filter((o) => { const w = plaie(o.plaie_id); return w && !pat(w.patient_id)?.archive && (plaieActive(w) || o.statut !== "a_venir"); });

  const FILTRES = { a_traiter: "À traiter", en_retard: "En retard", a_realiser: "À réaliser", a_venir: "À venir", realise: "Réalisées", justifie: "Justifiées", tout: "Toutes" };
  const garder = (o) => filtre === "tout" ? true : filtre === "a_traiter" ? ["en_retard", "a_realiser"].includes(o.statut)
    : filtre === "justifie" ? ["justifie", "non_applicable"].includes(o.statut) : o.statut === filtre;

  const ligne = (o) => {
    const w = plaie(o.plaie_id), p = pat(o.patient_id);
    return `<a class="item ${o.statut === "en_retard" ? "late" : o.statut === "a_realiser" ? "today" : ""}" href="#/plaie/${o.plaie_id}"><div>
      <div class="who">${esc(nomPatient(p))} · ${esc(w?.localisation || "Plaie")}</div>
      <div class="what">${esc(o.libelle)}</div>
      <div><small>${fmt(o.date_prevue)} · J${w ? jour(w, o.date_prevue) : "?"}${o.date_realisee ? ` · réalisée ${fmt(o.date_realisee)}` : ""}</small> ${pastille(o.statut, STATUTS_OBL[o.statut])}</div></div></a>`;
  };

  // Calendrier mensuel
  const [y, m] = mois.split("-").map(Number);
  const premier = new Date(y, m - 1, 1), nbJours = new Date(y, m, 0).getDate();
  const decal = (premier.getDay() + 6) % 7;
  const cases = [];
  for (let i = 0; i < decal; i++) cases.push(`<span></span>`);
  for (let j = 1; j <= nbJours; j++) {
    const iso = `${mois}-${String(j).padStart(2, "0")}`;
    const du = obl.filter((o) => o.date_prevue === iso);
    const pire = ["en_retard", "a_realiser", "a_venir", "justifie", "realise", "non_applicable"].find((s) => du.some((o) => o.statut === s));
    const rap = rappels.some((r) => r.date_rappel === iso && !r.fait);
    cases.push(`<button class="jour ${iso === auj ? "auj" : ""} ${iso === jourChoisi ? "sel" : ""}" data-j="${iso}">${j}
      ${du.length ? `<i class="dot ${{ en_retard: "red", a_realiser: "orange", a_venir: "blue" }[pire] || "green"}">${du.length}</i>` : ""}${rap ? `<i class="dot gris">R</i>` : ""}</button>`);
  }
  const nomMois = premier.toLocaleDateString("fr-BE", { month: "long", year: "numeric" });
  const liste = jourChoisi ? obl.filter((o) => o.date_prevue === jourChoisi) : obl.filter(garder);
  const rapAff = rappels.filter((r) => jourChoisi ? r.date_rappel === jourChoisi : !r.fait);

  el.innerHTML = `<h1 class="titre">Échéances INAMI</h1>
    <div class="cal card">
      <div class="row between"><button id="prev" class="ghost small" aria-label="Mois précédent">‹</button><b>${esc(nomMois)}</b><button id="next" class="ghost small" aria-label="Mois suivant">›</button></div>
      <div class="grille"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span>${cases.join("")}</div>
    </div>
    ${jourChoisi ? `<div class="row between"><h2>${esc(fmtLong(jourChoisi))}</h2><button id="tous" class="small">Voir la liste</button></div>`
      : `<div class="seg">${Object.entries(FILTRES).map(([k, l]) => `<button data-f="${k}" class="${k === filtre ? "on" : ""}">${l}</button>`).join("")}</div>`}
    <h3>Obligations réglementaires</h3>
    ${liste.map(ligne).join("") || `<p class="muted">Aucune obligation.</p>`}
    <h3>Rappels internes</h3>
    <p class="muted">Rappels ajoutés par l'équipe, distincts des obligations réglementaires.</p>
    ${rapAff.map((r) => {
      const w = plaie(r.plaie_id), p = pat(r.patient_id);
      return `<div class="item"><div><div class="who">${esc(r.texte)}</div><div class="what">${fmt(r.date_rappel)} · ${esc(nomPatient(p))}${w ? " · " + esc(w.localisation || "") : ""}</div></div>
        ${peutSoigner() && !r.fait ? `<button class="small" data-fait="${r.id}">Fait</button>` : r.fait ? pastille("realise", "Fait") : ""}</div>`;
    }).join("") || `<p class="muted">Aucun rappel.</p>`}`;

  el.querySelector("#prev").onclick = () => { const t = new Date(y, m - 2, 1); mois = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; afficher(el); };
  el.querySelector("#next").onclick = () => { const t = new Date(y, m, 1); mois = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; afficher(el); };
  el.querySelectorAll("[data-j]").forEach((b) => b.onclick = () => { jourChoisi = jourChoisi === b.dataset.j ? null : b.dataset.j; afficher(el); });
  el.querySelector("#tous")?.addEventListener("click", () => { jourChoisi = null; afficher(el); });
  el.querySelectorAll("[data-f]").forEach((b) => b.onclick = () => { filtre = b.dataset.f; afficher(el); });
  el.querySelectorAll("[data-fait]").forEach((b) => b.onclick = async () => {
    try { ok(await sb.from("rappels").update({ fait: true }).eq("id", b.dataset.fait)); toast("Rappel terminé"); afficher(el); } catch (e) { erreur(e); }
  });
  void addDays;
}

// Outils communs : client Supabase, formats, dialogues, formulaires.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm";
import { aujourdHui } from "../schedule.js";

export const SUPABASE_URL = "https://padlbaqbjbssuzlrgwnr.supabase.co";
export const SUPABASE_KEY = "sb_publishable_fl8zhx9MEau8DR7lsKuiCA_5FTcj9M1";
export const VAPID_PUBLIC = "BGeU5uCvisbF1Iig5vRLp1A_la8pJj8THwxiTgSx0aOfdNVlfEsTIjWGRgvfX2rdhdwBFG57_JWZ5qCX6NsddfY";

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
export const $ = (id) => document.getElementById(id);
export const today = () => aujourdHui();

// Session courante (rempli par app.js)
export const ctx = { user: null, profil: null, role: null, profils: [] };
export const peutSoigner = () => ["admin", "infirmier"].includes(ctx.role);
export const estAdmin = () => ctx.role === "admin";
export const estSecretariat = () => ctx.role === "secretariat";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const D = (iso) => new Date(String(iso).slice(0, 10) + "T12:00:00");
export const fmt = (iso) => iso ? D(iso).toLocaleDateString("fr-BE", { weekday: "short", day: "numeric", month: "short" }) : "";
export const fmtD = (iso) => iso ? D(iso).toLocaleDateString("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
export const fmtLong = (iso) => iso ? D(iso).toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "";
export const fmtDT = (ts) => ts ? new Date(ts).toLocaleString("fr-BE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

export const nomPatient = (p) => p ? [p.nom, p.prenom].filter(Boolean).join(" ") : "";
export const nomMedecin = (m) => m ? "Dr " + [m.nom, m.prenom].filter(Boolean).join(" ") : "";
export const nomProfil = (id) => {
  const p = ctx.profils.find((x) => x.user_id === id);
  return p ? ([p.prenom, p.nom].filter(Boolean).join(" ") || p.email) : "";
};

export const TYPES_PLAIE = { ulcere: "Ulcère", escarre: "Escarre", chirurgicale: "Plaie chirurgicale", traumatique: "Plaie traumatique", pied_diabetique: "Pied diabétique", autre: "Autre" };
export const EXSUDAT = { aucun: "Aucun", faible: "Faible", modere: "Modéré", abondant: "Abondant" };
export const EVOLUTION = { amelioration: "Amélioration", stagnation: "Stagnation", deterioration: "Détérioration" };
export const MOTIFS = { debut: "Signalement du début des soins", prolongation: "Prolongation des soins simples", passage_complexe: "Passage en soins complexes", avis: "Demande d'avis", autre: "Autre motif" };
export const STATUTS_COMM = { a_preparer: "À préparer", attente_secretariat: "En attente du secrétariat", a_corriger: "À corriger", verifie: "Vérifié", transmis: "Transmis via CareConnect" };
export const STATUTS_OBL = { a_realiser: "À réaliser", a_venir: "À venir", en_retard: "En retard", realise: "Réalisé", non_applicable: "Non applicable (justifié)", justifie: "Non réalisé – justifié" };
export const JUSTIFS = { non_applicable: "Non applicable", refus_patient: "Refus du patient", impossibilite_technique: "Impossibilité technique", impossibilite_clinique: "Impossibilité clinique", autre: "Autre motif justifié" };
export const TOURNEES = { marche_matin: "Marche matin", marche_soir: "Marche soir", cine_matin: "Ciné matin", cine_soir: "Ciné soir" };
export const ROLES = { admin: "Administrateur", infirmier: "Infirmier", secretariat: "Secrétariat", en_attente: "En attente de validation" };

// Couleur d'un statut : rouge (dépassé), orange (proche), vert (à jour), bleu (info / action)
export const couleur = (s) => ({ en_retard: "red", a_realiser: "orange", a_venir: "blue", realise: "green", non_applicable: "green", justifie: "orange",
  a_preparer: "blue", attente_secretariat: "blue", a_corriger: "red", verifie: "green", transmis: "green" }[s] || "blue");
export const pastille = (s, label) => `<span class="pill ${couleur(s)}">${esc(label || STATUTS_OBL[s] || STATUTS_COMM[s] || s)}</span>`;

export function toast(t) {
  const el = $("toast");
  el.textContent = t;
  el.classList.add("on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("on"), 3000);
}

export function erreur(e) {
  console.error(e);
  const m = (e && (e.message || e.error_description)) || String(e);
  toast("Erreur : " + m);
}

// Vérifie le résultat d'une requête Supabase et lève une erreur lisible
export function ok(res) {
  if (res.error) throw res.error;
  return res.data;
}

// ---------- Dialogues ----------
export function ouvrirDialogue(html, { large = false } = {}) {
  const d = document.createElement("dialog");
  d.className = "sheet" + (large ? " tall" : "");
  d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) d.close(); });
  d.showModal();
  return d;
}

export function confirmer(texte, { ok: okTxt = "Confirmer", danger = true } = {}) {
  return new Promise((res) => {
    const d = ouvrirDialogue(`<p>${esc(texte)}</p><div class="row end"><button class="ghost" data-close>Annuler</button><button id="cfOk" class="${danger ? "danger" : "primary"}">${esc(okTxt)}</button></div>`);
    let r = false;
    d.querySelector("#cfOk").onclick = () => { r = true; d.close(); };
    d.addEventListener("close", () => res(r));
  });
}

// ---------- Formulaires déclaratifs ----------
// champ : { id, label, type: text|date|time|number|textarea|select|checkbox|email|tel|radio, options: {val: label}, required, min, max, step, placeholder, help }
export function champs(defs, valeurs = {}) {
  return defs.map((f) => {
    if (f.type === "titre") return `<h3>${esc(f.label)}</h3>`;
    if (f.type === "html") return f.html;
    const v = valeurs[f.id] ?? f.valeur ?? "";
    const req = f.required ? " required" : "";
    const star = f.required ? ' <span class="req" aria-hidden="true">*</span>' : "";
    const help = f.help ? `<small class="muted">${esc(f.help)}</small>` : "";
    const cls = f.half ? ' class="half"' : "";
    if (f.type === "checkbox")
      return `<label class="radio"${cls}><input type="checkbox" name="${f.id}" ${v === true ? "checked" : ""}> ${esc(f.label)}</label>`;
    if (f.type === "textarea")
      return `<label${cls}>${esc(f.label)}${star}<textarea name="${f.id}" rows="${f.rows || 3}"${req} maxlength="${f.max || 4000}" placeholder="${esc(f.placeholder || "")}">${esc(v)}</textarea>${help}</label>`;
    if (f.type === "select")
      return `<label${cls}>${esc(f.label)}${star}<select name="${f.id}"${req}><option value="">${esc(f.vide || "—")}</option>${Object.entries(f.options).map(([k, l]) =>
        `<option value="${esc(k)}" ${String(v) === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>${help}</label>`;
    if (f.type === "radio")
      return `<fieldset${cls}><legend>${esc(f.label)}${star}</legend>${Object.entries(f.options).map(([k, l]) =>
        `<label class="radio"><input type="radio" name="${f.id}" value="${esc(k)}" ${String(v) === String(k) ? "checked" : ""}${req}> ${esc(l)}</label>`).join("")}</fieldset>`;
    const extra = [f.min != null ? `min="${f.min}"` : "", f.max != null && f.type !== "text" ? `max="${f.max}"` : "", f.step ? `step="${f.step}"` : "",
      f.type === "number" ? 'inputmode="decimal"' : "", f.maxlength ? `maxlength="${f.maxlength}"` : 'maxlength="300"'].join(" ");
    return `<label${cls}>${esc(f.label)}${star}<input type="${f.type || "text"}" name="${f.id}" value="${esc(v)}" ${extra}${req} placeholder="${esc(f.placeholder || "")}" autocomplete="off">${help}</label>`;
  }).join("");
}

export function lireForm(form, defs) {
  const out = {};
  for (const f of defs) {
    if (!f.id || f.type === "titre" || f.type === "html" || f.lecture) continue;
    if (f.type === "checkbox") { out[f.id] = form.elements[f.id].checked; continue; }
    if (f.type === "radio") { const c = form.querySelector(`input[name="${f.id}"]:checked`); out[f.id] = c ? c.value : null; continue; }
    let v = form.elements[f.id].value;
    v = typeof v === "string" ? v.trim() : v;
    if (v === "") v = null;
    else if (f.type === "number") v = Number(v.replace(",", "."));
    out[f.id] = v;
  }
  return out;
}

// Dialogue de formulaire : renvoie les valeurs ou null
export function dialogueForm(titre, defs, valeurs = {}, { valider = "Enregistrer", verifier, onOpen } = {}) {
  return new Promise((res) => {
    const d = ouvrirDialogue(`<form class="form" novalidate><div class="row between"><h2>${esc(titre)}</h2><button type="button" class="ghost" data-close>Fermer</button></div>
      <div class="grid">${champs(defs, valeurs)}</div><p class="msg" role="status"></p>
      <div class="row end sticky-actions"><button type="button" class="ghost" data-close>Annuler</button><button type="submit" class="primary">${esc(valider)}</button></div></form>`, { large: true });
    const form = d.querySelector("form");
    let r = null;
    form.onsubmit = async (e) => {
      e.preventDefault();
      const msg = form.querySelector(".msg");
      if (!form.checkValidity()) {
        const bad = form.querySelector(":invalid");
        const lab = bad?.closest("label,fieldset")?.firstChild?.textContent?.trim();
        msg.textContent = lab ? `Champ obligatoire ou invalide : ${lab}` : "Vérifie les champs obligatoires.";
        bad?.focus();
        return;
      }
      const v = lireForm(form, defs);
      if (verifier) {
        const err = await verifier(v);
        if (err) { msg.textContent = err; return; }
      }
      r = v; d.close();
    };
    d.addEventListener("close", () => res(r));
    if (onOpen) onOpen(d, form);
    form.querySelector("input:not([type=hidden]),select,textarea")?.focus();
  });
}

// ---------- Fichiers ----------
const urlCache = new Map();
export async function urlSignee(bucket, path, secondes = 3600) {
  const k = bucket + "/" + path;
  const c = urlCache.get(k);
  if (c && c.exp > Date.now()) return c.url;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, secondes);
  if (error) throw error;
  urlCache.set(k, { url: data.signedUrl, exp: Date.now() + (secondes - 120) * 1000 });
  return data.signedUrl;
}

export async function telecharger(bucket, path, nom) {
  const { data, error } = await sb.storage.from(bucket).download(path);
  if (error) throw error;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = nom || path.split("/").pop();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function copier(texte) {
  try { await navigator.clipboard.writeText(texte); toast("Copié"); }
  catch { toast("Copie impossible : sélectionne le texte manuellement"); }
}

export const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));

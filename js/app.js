// Point d'entrée : connexion, profil, menu et navigation.
import { sb, $, ctx, esc, toast, erreur, ok, ROLES } from "./core.js";
import { initNotifications, rafraichirCloche } from "./notifications.js";

const VUES = {
  tableau: () => import("./vues/tableau.js"),
  patients: () => import("./vues/patients.js"),
  patient: () => import("./vues/patient.js"),
  medecins: () => import("./vues/medecins.js"),
  plaies: () => import("./vues/plaies.js"),
  plaie: () => import("./vues/plaie.js"),
  photo: () => import("./vues/photo.js"),
  envois: () => import("./vues/envois.js"),
  soin: () => import("./vues/soin.js"),
  agenda: () => import("./vues/agenda.js"),
  echeances: () => import("./vues/echeances.js"),
  secretariat: () => import("./vues/secretariat.js"),
  communication: () => import("./vues/communication.js"),
  historique: () => import("./vues/historique.js"),
  utilisateurs: () => import("./vues/utilisateurs.js"),
  parametres: () => import("./vues/parametres.js"),
};

// Menu principal (cahier des charges, étape 11)
const MENU = [
  { v: "tableau", l: "Tableau de bord", roles: ["admin", "infirmier", "secretariat"] },
  { v: "agenda", l: "Agenda", roles: ["admin", "infirmier", "secretariat"] },
  { v: "patients", l: "Patients", roles: ["admin", "infirmier", "secretariat"] },
  { v: "medecins", l: "Médecins", roles: ["admin", "infirmier", "secretariat"] },
  { v: "plaies", l: "Plaies", roles: ["admin", "infirmier", "secretariat"] },
  { v: "photo", l: "Prise de photos", roles: ["admin", "infirmier"] },
  { v: "envois", l: "Rapports PDF", roles: ["admin"] },
  { v: "echeances", l: "Échéances INAMI", roles: ["admin", "infirmier", "secretariat"] },
  { v: "secretariat", l: "Secrétariat", roles: ["admin", "infirmier", "secretariat"] },
  { v: "historique", l: "Historique", roles: ["admin", "infirmier", "secretariat"] },
  { v: "utilisateurs", l: "Utilisateurs", roles: ["admin"] },
  { v: "parametres", l: "Paramètres", roles: ["admin", "infirmier", "secretariat"] },
];
const BAS = {
  admin: ["tableau", "patients", "photo", "agenda", "secretariat"],
  infirmier: ["tableau", "patients", "photo", "agenda", "echeances"],
  secretariat: ["tableau", "agenda", "secretariat", "patients", "echeances"],
};
const COURT = { agenda: "Agenda", tableau: "Accueil", patients: "Patients", photo: "Photo", echeances: "Échéances", secretariat: "Secrétariat", historique: "Historique" };
const ICONES = {
  agenda: "M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 16H5V9h14v11ZM7 11h5v5H7v-5Z",
  tableau: "M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z",
  patients: "M16 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm0 2c-2.7 0-8 1.3-8 4v3h8v-3c0-1 .4-2 1.2-2.8A11 11 0 0 0 8 13Zm8 0c-2.7 0-8 1.3-8 4v3h16v-3c0-2.7-5.3-4-8-4Z",
  photo: "M9 3 7.2 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9Zm3 15a5 5 0 1 1 5-5 5 5 0 0 1-5 5Z",
  echeances: "M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7Zm-2 8h14v10H5V10Z",
  secretariat: "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 4-8 5-8-5V6l8 5 8-5v2Z",
  historique: "M13 3a9 9 0 0 0-9 9H1l4 4 4-4H6a7 7 0 1 1 2.05 4.95l-1.42 1.42A9 9 0 1 0 13 3Zm-1 5v5l4.25 2.52.77-1.28L13.5 12.2V8H12Z",
};

const show = (id) => {
  for (const s of ["loading", "auth", "recover", "attente", "vue"]) $(s).hidden = s !== id;
  const app = id === "vue";
  $("menuBtn").hidden = !app; $("cloche").hidden = !app; $("bottom").hidden = !app;
  document.body.classList.toggle("avec-bas", app);
};

// ---------- Connexion (fonctionnalité existante conservée) ----------
let inscription = false;
function setSignup(on) {
  inscription = on;
  $("authTitle").textContent = on ? "Créer un compte" : "Connexion";
  $("authSubmit").textContent = on ? "Créer mon compte" : "Se connecter";
  $("authToggle").textContent = on ? "J'ai déjà un compte" : "Créer un compte";
  $("password").autocomplete = on ? "new-password" : "current-password";
  $("authMsg").textContent = "";
}
const errFr = (e) => {
  const m = (e && e.message) || String(e);
  if (/Invalid login/i.test(m)) return "E-mail ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(m)) return "Confirme d'abord ton adresse e-mail (lien reçu par mail).";
  if (/already registered/i.test(m)) return "Un compte existe déjà avec cette adresse.";
  if (/at least/i.test(m) && /password/i.test(m)) return "Le mot de passe doit contenir au moins 8 caractères.";
  if (/rate limit/i.test(m)) return "Trop d'e-mails envoyés. Réessaie dans une heure.";
  return m;
};
$("authToggle").onclick = () => setSignup(!inscription);
$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  const email = $("email").value.trim(), password = $("password").value, msg = $("authMsg");
  msg.className = "msg"; msg.textContent = "…";
  if (inscription) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) { msg.textContent = errFr(error); return; }
    if (!data.session) {
      setSignup(false);
      msg.className = "msg ok";
      msg.textContent = "Compte créé. Ouvre le lien reçu par e-mail pour confirmer ton adresse, puis connecte-toi ici.";
    }
  } else {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    msg.textContent = error ? errFr(error) : "";
  }
};
$("forgot").onclick = async () => {
  const email = $("email").value.trim(), msg = $("authMsg");
  if (!email) { msg.className = "msg"; msg.textContent = "Indique d'abord ton adresse e-mail."; $("email").focus(); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  msg.className = error ? "msg" : "msg ok";
  msg.textContent = error ? errFr(error) : "Un e-mail de réinitialisation a été envoyé.";
};
$("recoverForm").onsubmit = async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $("newPassword").value });
  if (error) { $("recoverMsg").textContent = errFr(error); return; }
  toast("Mot de passe modifié");
  recovering = false;
  history.replaceState(null, "", location.pathname + "#/tableau");
  demarrer();
};
async function deconnexion() {
  $("menu").close?.();
  await sb.auth.signOut();
  ctx.user = null; ctx.profil = null; ctx.role = null;
  show("auth");
}
$("logout").onclick = deconnexion;
$("logoutAttente").onclick = deconnexion;

let recovering = /type=recovery/.test(location.hash);
sb.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") { recovering = true; show("recover"); return; }
  if (recovering) return;
  const uid = session?.user?.id || null;
  if (uid === ctx.user?.id) return;
  ctx.user = session?.user || null;
  setTimeout(demarrer, 0);
});
if (recovering) show("recover");
if (/error_description=/.test(location.hash)) {
  const m = decodeURIComponent((location.hash.match(/error_description=([^&]+)/) || [])[1] || "").replace(/\+/g, " ");
  show("auth"); $("authMsg").textContent = m;
  history.replaceState(null, "", location.pathname);
}

async function demarrer() {
  if (recovering) return;
  if (!ctx.user) { show("auth"); return; }
  try {
    ctx.profil = ok(await sb.from("profils").select("*").eq("user_id", ctx.user.id).maybeSingle());
    ctx.role = ctx.profil?.actif ? ctx.profil.role : "inactif";
    if (!["admin", "infirmier", "secretariat"].includes(ctx.role)) { show("attente"); return; }
    ctx.profils = ok(await sb.from("profils").select("user_id,email,nom,prenom,role,actif"));
  } catch (e) { erreur(e); show("auth"); return; }
  construireMenu();
  show("vue");
  initNotifications();
  rafraichirCloche();
  route();
}

// ---------- Menu et navigation ----------
function construireMenu() {
  const nom = [ctx.profil.prenom, ctx.profil.nom].filter(Boolean).join(" ") || ctx.user.email;
  $("who").textContent = `${nom} · ${ROLES[ctx.role]}`;
  $("menuNav").innerHTML = MENU.filter((m) => m.roles.includes(ctx.role))
    .map((m, i) => `<a href="#/${m.v}" data-v="${m.v}"><span class="num">${i + 1}</span>${esc(m.l)}</a>`).join("");
  $("bottom").innerHTML = BAS[ctx.role].map((v) => `<a href="#/${v}" data-v="${v}" class="${v === "photo" ? "cam" : ""}">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${ICONES[v]}"/></svg><span>${COURT[v]}</span></a>`).join("");
}
$("menuBtn").onclick = () => $("menu").showModal();
$("menu").addEventListener("click", (e) => { if (e.target.closest("a,[data-close]")) $("menu").close(); });
$("cloche").onclick = () => import("./notifications.js").then((m) => m.ouvrirCentre());

let routeEnCours = 0;
async function route() {
  if (!ctx.role || !["admin", "infirmier", "secretariat"].includes(ctx.role)) return;
  const h = location.hash;
  if (/access_token|error_description|type=recovery/.test(h)) return;
  const [, nom = "tableau", id = null] = (h.replace(/^#\/?/, "") || "tableau").match(/^([a-z]+)(?:\/(.+))?$/) || [, "tableau"];
  const charge = VUES[nom] || VUES.tableau;
  const n = ++routeEnCours;
  document.querySelectorAll("#bottom a, #menuNav a").forEach((a) => a.classList.toggle("on", a.dataset.v === nom));
  const el = $("vue");
  el.onclick = null;
  el.innerHTML = `<p class="muted">Chargement…</p>`;
  try {
    const mod = await charge();
    if (n !== routeEnCours) return;
    await mod.afficher(el, id);
    if (n === routeEnCours) window.scrollTo(0, 0);
  } catch (e) {
    erreur(e);
    el.innerHTML = `<div class="card"><p>Impossible d'afficher cette page.</p><p class="muted">${esc(e.message || e)}</p><a class="btn" href="#/tableau">Retour au tableau de bord</a></div>`;
  }
}
addEventListener("hashchange", route);
export const recharger = route;

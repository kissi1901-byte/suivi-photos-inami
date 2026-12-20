import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm";
import { prochaine, projection, echeances, aujourdHui, diffDays, jour, addDays } from "./schedule.js";

const SUPABASE_URL = "https://padlbaqbjbssuzlrgwnr.supabase.co";
const SUPABASE_KEY = "sb_publishable_fl8zhx9MEau8DR7lsKuiCA_5FTcj9M1";
const VAPID_PUBLIC = "BGeU5uCvisbF1Iig5vRLp1A_la8pJj8THwxiTgSx0aOfdNVlfEsTIjWGRgvfX2rdhdwBFG57_JWZ5qCX6NsddfY";

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-BE", { weekday: "short", day: "numeric", month: "short" });
const fmtLong = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-BE", { weekday: "long", day: "numeric", month: "long" });

let state = { user: null, patients: [], plaies: [], photos: [], q: "", openPatient: null, signup: false };

// ---------- Écrans ----------
function show(id) {
  for (const s of ["loading", "auth", "recover", "home"]) $(s).hidden = s !== id;
  $("menuBtn").hidden = id !== "home";
}

function toast(t) {
  const el = $("toast");
  el.textContent = t;
  el.classList.add("on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("on"), 2600);
}

// ---------- Authentification ----------
function setSignup(on) {
  state.signup = on;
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

$("authToggle").onclick = () => setSignup(!state.signup);

$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  const email = $("email").value.trim(), password = $("password").value;
  const msg = $("authMsg");
  msg.className = "msg"; msg.textContent = "…";
  if (state.signup) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) { msg.textContent = errFr(error); return; }
    if (!data.session) {
      setSignup(false);
      msg.className = "msg ok";
      msg.textContent = "Compte créé. Ouvre le lien reçu par e-mail pour confirmer ton adresse, puis connecte-toi ici.";
    }
  } else {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) { msg.textContent = errFr(error); return; }
    msg.textContent = "";
  }
};

$("forgot").onclick = async () => {
  const email = $("email").value.trim();
  const msg = $("authMsg");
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
  history.replaceState(null, "", location.pathname);
  start();
};

let recovering = false;
sb.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") { recovering = true; show("recover"); return; }
  if (recovering) return;
  const uid = session?.user?.id || null;
  if (uid === state.user?.id) return;
  state.user = session?.user || null;
  setTimeout(start, 0);
});

async function start() {
  if (recovering) return;
  if (!state.user) { show("auth"); return; }
  show("home");
  $("who").textContent = state.user.email;
  await load();
  refreshNotifUi();
}

// ---------- Données ----------
async function load() {
  const [p, w, f] = await Promise.all([
    sb.from("patients").select("id,nom,created_at").order("nom"),
    sb.from("plaies").select("*").order("date_debut"),
    sb.from("photos").select("id,plaie_id,date_photo").order("date_photo"),
  ]);
  const err = p.error || w.error || f.error;
  if (err) { toast("Erreur de chargement : " + err.message); return; }
  state.patients = p.data; state.plaies = w.data; state.photos = f.data;
  render();
  if (state.openPatient) renderDetail();
}

const photosOf = (plaieId) => state.photos.filter((x) => x.plaie_id === plaieId);
const patientOf = (id) => state.patients.find((p) => p.id === id);

// Liste des tâches photo : une ligne par plaie en cours
function taches() {
  const today = aujourdHui();
  return state.plaies.map((w) => {
    const n = prochaine(w, photosOf(w.id));
    if (!n) return null;
    return { plaie: w, patient: patientOf(w.patient_id), next: n, delta: diffDays(n.date, today) };
  }).filter(Boolean).sort((a, b) => a.delta - b.delta);
}

// ---------- Rendu ----------
function label(delta) {
  if (delta < 0) return `<span class="tag late">En retard de ${-delta} j</span>`;
  if (delta === 0) return `<span class="tag now">Aujourd'hui</span>`;
  if (delta === 1) return `<span class="tag">Demain</span>`;
  return `<span class="tag">Dans ${delta} j</span>`;
}

function itemHtml(t) {
  const cls = t.delta < 0 ? "late" : t.delta === 0 ? "today" : "";
  const loc = t.plaie.localisation ? ` · ${esc(t.plaie.localisation)}` : "";
  const quick = t.delta <= 0
    ? `<button class="primary small" data-photo="${t.plaie.id}">Photo prise</button>` : "";
  return `<div class="item ${cls}">
    <button class="open" data-open="${t.patient?.id}">
      <div class="who">${esc(t.patient?.nom)}</div>
      <div class="what">${fmt(t.next.date)} · J${jour(t.plaie, t.next.date)}${loc}</div>
      <div>${label(t.delta)}</div>
    </button>${quick}</div>`;
}

function render() {
  const today = aujourdHui();
  const all = taches();
  const due = all.filter((t) => t.delta <= 0);
  const late = due.filter((t) => t.delta < 0).length;

  $("today").innerHTML = `
    <p class="sub">${esc(fmtLong(today))}</p>
    <p class="big">${due.length === 0 ? "Aucune photo à prendre" : due.length === 1 ? "1 photo à prendre" : `${due.length} photos à prendre`}</p>
    <p class="sub">${late ? `dont ${late} en retard` : due.length ? "aujourd'hui" : "aujourd'hui. " + (all[0] ? `Prochaine : ${esc(all[0].patient?.nom)}, ${fmt(all[0].next.date)}.` : "")}</p>
    ${due.map(itemHtml).join("")}`;

  const q = state.q.toLowerCase();
  const rest = all.filter((t) => t.delta > 0 && (!q || t.patient?.nom.toLowerCase().includes(q)));
  const week = rest.filter((t) => t.delta <= 7), later = rest.filter((t) => t.delta > 7);
  const activeIds = new Set(all.map((t) => t.patient?.id));
  const inactive = state.patients.filter((p) => !activeIds.has(p.id) && (!q || p.nom.toLowerCase().includes(q)));
  const dueFiltered = q ? all.filter((t) => t.delta <= 0 && t.patient?.nom.toLowerCase().includes(q)) : [];

  let html = "";
  if (dueFiltered.length) html += `<p class="group">À faire</p>` + dueFiltered.map(itemHtml).join("");
  if (week.length) html += `<p class="group">Dans les 7 jours</p>` + week.map(itemHtml).join("");
  if (later.length) html += `<p class="group">Plus tard</p>` + later.map(itemHtml).join("");
  if (inactive.length) html += `<p class="group">Soins terminés</p>` + inactive.map((p) =>
    `<div class="item"><button class="open" data-open="${p.id}"><div class="who">${esc(p.nom)}</div><div class="what">Aucune plaie en cours</div></button></div>`).join("");
  if (!state.patients.length) html = `<p class="empty">Aucun patient pour l'instant. Ajoute ton premier patient avec « + Patient ».</p>`;
  else if (!html && !due.length) html = `<p class="empty">Aucun résultat.</p>`;
  $("list").innerHTML = html;
}

document.addEventListener("click", async (e) => {
  const open = e.target.closest("[data-open]");
  if (open) { openDetail(open.dataset.open); return; }
  const ph = e.target.closest("[data-photo]");
  if (ph) { await addPhoto(ph.dataset.photo, aujourdHui()); return; }
  const close = e.target.closest("[data-close]");
  if (close) close.closest("dialog").close();
});

$("search").oninput = (e) => { state.q = e.target.value.trim(); render(); };

async function addPhoto(plaieId, date) {
  const { error } = await sb.from("photos").insert({ plaie_id: plaieId, date_photo: date });
  if (error) { toast("Erreur : " + error.message); return; }
  toast("Photo enregistrée");
  await load();
}

// ---------- Ajouter patient / plaie ----------
let addForPatient = null;
function openPatientForm(patientId = null) {
  addForPatient = patientId;
  $("patientForm").reset();
  $("debut").value = aujourdHui();
  $("photoJ1").checked = true;
  $("nomField").hidden = !!patientId;
  $("nom").required = !patientId;
  $("patientDlgTitle").textContent = patientId ? "Nouvelle plaie" : "Nouveau patient";
  $("patientMsg").textContent = "";
  $("patientDlg").showModal();
  (patientId ? $("loc") : $("nom")).focus();
}
$("addPatient").onclick = () => openPatientForm();

$("patientForm").onsubmit = async (e) => {
  e.preventDefault();
  const msg = $("patientMsg");
  const debut = $("debut").value;
  if (!debut) { msg.textContent = "Indique la date de la première séance."; return; }
  if (debut > aujourdHui()) { msg.textContent = "La première séance ne peut pas être dans le futur."; return; }
  let patientId = addForPatient;
  if (!patientId) {
    const nom = $("nom").value.trim();
    if (!nom) { msg.textContent = "Indique le nom du patient."; return; }
    const { data, error } = await sb.from("patients").insert({ nom }).select("id").single();
    if (error) { msg.textContent = error.message; return; }
    patientId = data.id;
  }
  const type = document.querySelector("input[name=type]:checked").value;
  const { data: w, error: e2 } = await sb.from("plaies").insert({
    patient_id: patientId, type, date_debut: debut, localisation: $("loc").value.trim() || null,
  }).select("id").single();
  if (e2) { msg.textContent = e2.message; return; }
  if ($("photoJ1").checked) await sb.from("photos").insert({ plaie_id: w.id, date_photo: debut });
  $("patientDlg").close();
  toast(addForPatient ? "Plaie ajoutée" : "Patient ajouté");
  await load();
};

// ---------- Fiche patient ----------
function openDetail(id) {
  state.openPatient = id;
  renderDetail();
  if (!$("detailDlg").open) $("detailDlg").showModal();
}
$("detailDlg").addEventListener("close", () => { state.openPatient = null; });

function renderDetail() {
  const p = patientOf(state.openPatient);
  if (!p) { $("detailDlg").close(); return; }
  const today = aujourdHui();
  const plaies = state.plaies.filter((w) => w.patient_id === p.id);
  const blocks = plaies.map((w) => {
    const ph = photosOf(w.id).slice().sort((a, b) => b.date_photo.localeCompare(a.date_photo));
    const proj = projection(w, ph, 4);
    const typeTxt = w.type === "complexe" ? "Plaie complexe d'emblée"
      : (today >= addDays(w.date_debut, 21) ? "Plaie simple, complexe depuis J22" : "Plaie simple");
    const ech = echeances(w).filter((x) => !w.date_fin);
    return `<div class="plaie ${w.date_fin ? "done" : ""}">
      <h3>${esc(w.localisation || "Plaie")}</h3>
      <p class="muted">${typeTxt} · J1 le ${fmt(w.date_debut)}${w.date_fin ? ` · terminée le ${fmt(w.date_fin)}` : ` · aujourd'hui J${jour(w, today)}`}</p>
      ${proj.length ? `<p><b>Photos prévues</b></p><ul class="timeline">${proj.map((x) =>
        `<li><span class="d">${fmt(x.date)} · J${jour(w, x.date)}</span><span>${esc(x.motif)}</span></li>`).join("")}</ul>` : ""}
      ${!w.date_fin ? `<div class="row">
        <button class="primary small" data-act="photo-today" data-id="${w.id}">Photo prise aujourd'hui</button>
        <label class="row" style="gap:6px">ou le <input type="date" id="pd-${w.id}" max="${today}" min="${w.date_debut}" style="width:auto;min-height:44px;margin:0"></label>
        <button class="small" data-act="photo-date" data-id="${w.id}">Ajouter</button></div>` : ""}
      ${ech.length ? `<p><b>Échéances administratives</b></p><ul class="timeline">${ech.map((x) =>
        `<li><span class="d">${fmt(x.date)}</span><span>${esc(x.motif)}</span></li>`).join("")}</ul>` : ""}
      <p><b>Photos prises</b> (${ph.length})</p>
      ${ph.length ? `<ul class="timeline">${ph.map((x) =>
        `<li><span class="d">${fmt(x.date_photo)} · J${jour(w, x.date_photo)}</span><button class="link" data-act="del-photo" data-id="${x.id}">Supprimer</button></li>`).join("")}</ul>` : `<p class="muted">Aucune photo encodée.</p>`}
      <div class="row">
        ${w.date_fin ? `<button class="small" data-act="reopen" data-id="${w.id}">Reprendre les soins</button>`
          : `<button class="small" data-act="end" data-id="${w.id}">Fin des soins (plaie guérie)</button>`}
        <button class="small" data-act="type" data-id="${w.id}">Passer en ${w.type === "simple" ? "complexe" : "simple"}</button>
        <button class="link" data-act="del-plaie" data-id="${w.id}">Supprimer la plaie</button>
      </div></div>`;
  }).join("");

  $("detail").innerHTML = `
    <div class="row between"><h2 style="margin:0">${esc(p.nom)}</h2><button class="ghost" data-close>Fermer</button></div>
    ${blocks || `<p class="muted">Aucune plaie encodée.</p>`}
    <div class="row between" style="margin-top:16px">
      <button class="primary" data-act="add-plaie">+ Autre plaie</button>
      <button class="link" data-act="rename">Renommer</button>
      <button class="link" data-act="del-patient">Supprimer le patient</button>
    </div>`;
}

function confirmBox(text) {
  return new Promise((res) => {
    $("confirmText").textContent = text;
    const d = $("confirmDlg");
    $("confirmOk").onclick = () => { d.close(); res(true); };
    d.onclose = () => res(false);
    d.showModal();
  });
}

$("detail").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.dataset.id, act = b.dataset.act;
  if (act === "photo-today") await addPhoto(id, aujourdHui());
  if (act === "photo-date") {
    const v = $("pd-" + id).value;
    if (!v) { toast("Choisis une date"); return; }
    await addPhoto(id, v);
  }
  if (act === "del-photo" && await confirmBox("Supprimer cette photo de l'historique ?")) {
    await sb.from("photos").delete().eq("id", id); await load();
  }
  if (act === "end") { await sb.from("plaies").update({ date_fin: aujourdHui() }).eq("id", id); toast("Soins terminés"); await load(); }
  if (act === "reopen") { await sb.from("plaies").update({ date_fin: null }).eq("id", id); await load(); }
  if (act === "type") {
    const w = state.plaies.find((x) => x.id === id);
    await sb.from("plaies").update({ type: w.type === "simple" ? "complexe" : "simple" }).eq("id", id); await load();
  }
  if (act === "del-plaie" && await confirmBox("Supprimer cette plaie et ses photos ?")) {
    await sb.from("plaies").delete().eq("id", id); await load();
  }
  if (act === "add-plaie") openPatientForm(state.openPatient);
  if (act === "rename") {
    const p = patientOf(state.openPatient);
    $("detail").querySelector("h2").outerHTML = `<form id="renameForm" class="row" style="flex:1"><input id="renameInput" maxlength="120" value="${esc(p.nom)}" style="flex:1;margin:0"><button class="primary small">OK</button></form>`;
    $("renameInput").focus();
    $("renameForm").onsubmit = async (ev) => {
      ev.preventDefault();
      const nom = $("renameInput").value.trim();
      if (nom) { await sb.from("patients").update({ nom }).eq("id", p.id); await load(); }
    };
  }
  if (act === "del-patient" && await confirmBox("Supprimer ce patient, ses plaies et ses photos ?")) {
    await sb.from("patients").delete().eq("id", state.openPatient);
    $("detailDlg").close(); toast("Patient supprimé"); await load();
  }
});

// ---------- Menu ----------
$("menuBtn").onclick = () => { refreshNotifUi(); $("menu").showModal(); };
$("logout").onclick = async () => {
  $("menu").close();
  await sb.auth.signOut();
  state = { ...state, user: null, patients: [], plaies: [], photos: [] };
  show("auth");
};

// ---------- Notifications ----------
const pushOk = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let swReg = null;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((r) => { swReg = r; refreshNotifUi(); }).catch(() => {});
}

function b64ToBytes(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function currentSub() {
  if (!pushOk || !swReg) return null;
  return swReg.pushManager.getSubscription();
}

async function refreshNotifUi() {
  if (!state.user) return;
  const sub = await currentSub();
  const on = !!sub && Notification.permission === "granted";
  $("notifBanner").hidden = !pushOk || on || Notification.permission === "denied";
  $("notifToggle").textContent = !pushOk ? "Notifications non disponibles sur ce navigateur"
    : Notification.permission === "denied" ? "Notifications bloquées (autorise-les dans les réglages du navigateur)"
    : on ? "Désactiver les notifications sur cet appareil" : "Activer les notifications sur cet appareil";
  $("notifToggle").disabled = !pushOk || Notification.permission === "denied";
  $("testNotif").hidden = !on;
}

async function enableNotif() {
  if (!pushOk) { toast("Notifications non disponibles ici. Installe l'app sur l'écran d'accueil."); return; }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { toast("Notifications refusées"); refreshNotifUi(); return; }
  swReg = swReg || await navigator.serviceWorker.ready;
  let sub = await swReg.pushManager.getSubscription();
  if (!sub) sub = await swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
  const j = sub.toJSON();
  const { error } = await sb.from("push_subscriptions").upsert(
    { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_id: state.user.id }, { onConflict: "endpoint" });
  if (error) { toast("Erreur : " + error.message); return; }
  toast("Notifications activées");
  refreshNotifUi();
}

async function disableNotif() {
  const sub = await currentSub();
  if (sub) {
    await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
  toast("Notifications désactivées");
  refreshNotifUi();
}

$("notifEnable").onclick = enableNotif;
$("notifToggle").onclick = async () => {
  const sub = await currentSub();
  if (sub && Notification.permission === "granted") await disableNotif(); else await enableNotif();
};
$("testNotif").onclick = async () => {
  const { error } = await sb.functions.invoke("rappels", { body: { test: true } });
  toast(error ? "Échec de l'envoi : " + error.message : "Notification de test envoyée");
};

// ---------- Démarrage ----------
const hash = location.hash;
if (/type=recovery/.test(hash)) recovering = true, show("recover");
if (/error_description=/.test(hash)) {
  const m = decodeURIComponent((hash.match(/error_description=([^&]+)/) || [])[1] || "").replace(/\+/g, " ");
  show("auth"); $("authMsg").textContent = m;
}

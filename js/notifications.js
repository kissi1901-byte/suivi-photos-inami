// Notifications : push sur le téléphone (existant) et centre de notifications dans l'application.
import { sb, $, ctx, esc, toast, ok, fmtDT, ouvrirDialogue, VAPID_PUBLIC } from "./core.js";

export const pushOk = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let swReg = null;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then((r) => { swReg = r; }).catch(() => {});
}

function b64ToBytes(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function abonnementActuel() {
  if (!pushOk) return null;
  swReg = swReg || await navigator.serviceWorker.getRegistration();
  return swReg ? swReg.pushManager.getSubscription() : null;
}

export async function pushActif() {
  const s = await abonnementActuel();
  return !!s && Notification.permission === "granted";
}

export async function activerPush() {
  if (!pushOk) { toast("Notifications non disponibles ici. Installe l'app sur l'écran d'accueil."); return false; }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { toast("Notifications refusées"); return false; }
  swReg = swReg || await navigator.serviceWorker.ready;
  let sub = await swReg.pushManager.getSubscription();
  if (!sub) sub = await swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
  const j = sub.toJSON();
  const { error } = await sb.from("push_subscriptions").upsert(
    { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_id: ctx.user.id }, { onConflict: "endpoint" });
  if (error) { toast("Erreur : " + error.message); return false; }
  toast("Notifications activées sur cet appareil");
  return true;
}

export async function desactiverPush() {
  const sub = await abonnementActuel();
  if (sub) {
    await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
  toast("Notifications désactivées sur cet appareil");
}

export async function testPush() {
  const { error } = await sb.functions.invoke("rappels", { body: { test: true } });
  toast(error ? "Échec de l'envoi : " + error.message : "Notification de test envoyée");
}

export function initNotifications() {}

// ---------- Centre de notifications ----------
export async function rafraichirCloche() {
  const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", ctx.user.id).eq("lu", false);
  const b = $("nbNotif");
  b.hidden = !count;
  b.textContent = count > 9 ? "9+" : String(count || "");
}

export async function ouvrirCentre() {
  const rows = ok(await sb.from("notifications").select("*").eq("user_id", ctx.user.id).order("created_at", { ascending: false }).limit(50));
  const d = ouvrirDialogue(`<div class="row between"><h2>Notifications</h2><button class="ghost" data-close>Fermer</button></div>
    ${rows.length ? `<ul class="liste">${rows.map((n) => `<li class="${n.lu ? "" : "nonlu"}">
      <a href="${esc(n.lien || "#/tableau")}" data-close><b>${esc(n.titre)}</b><br><span>${esc(n.corps || "")}</span><br><small class="muted">${fmtDT(n.created_at)}</small></a></li>`).join("")}</ul>`
      : `<p class="muted">Aucune notification. Les rappels quotidiens apparaissent ici chaque matin.</p>`}
    ${rows.some((n) => !n.lu) ? `<button id="toutLu" class="block">Tout marquer comme lu</button>` : ""}`, { large: true });
  const marquer = async () => { await sb.from("notifications").update({ lu: true }).eq("user_id", ctx.user.id).eq("lu", false); rafraichirCloche(); };
  d.querySelector("#toutLu")?.addEventListener("click", async () => { await marquer(); d.close(); });
  d.addEventListener("close", marquer);
}

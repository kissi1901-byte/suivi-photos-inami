// Rappels quotidiens des photos de plaies (appelé chaque matin par pg_cron),
// ou notification de test pour l'utilisateur connecté.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";
import { prochaine, diffDays, aujourdHui } from "./schedule.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };

async function send(subs: Sub[], payload: object) {
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 6 * 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("push error", code, (e as Error).message);
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { data: cfg, error: cfgErr } = await admin.rpc("app_config");
  if (cfgErr || !cfg) return json({ error: "config" }, 500);
  webpush.setVapidDetails("https://kissi1901-byte.github.io/suivi-photos-inami/", cfg.vapid_public, cfg.vapid_private);

  // Test pour l'utilisateur connecté
  const cronSecret = req.headers.get("x-cron-secret");
  if (!cronSecret) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: "unauthorized" }, 401);
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", u.user.id);
    const sent = await send(subs || [], { title: "Notification de test", body: "Les rappels de photos fonctionnent sur cet appareil.", tag: "test" });
    return json({ sent });
  }
  if (cronSecret !== cfg.cron_secret) return json({ error: "unauthorized" }, 401);

  // Rappel quotidien à 7 h (heure de Bruxelles) : le cron tourne à 5 h et 6 h UTC
  const heure = Number(new Intl.DateTimeFormat("fr-BE", { timeZone: "Europe/Brussels", hour: "numeric", hour12: false }).format(new Date()));
  const force = new URL(req.url).searchParams.get("force") === "1";
  if (heure !== 7 && !force) return json({ skipped: true, heure });
  const today = aujourdHui();
  const [{ data: plaies }, { data: photos }, { data: patients }, { data: subs }] = await Promise.all([
    admin.from("plaies").select("*").is("date_fin", null),
    admin.from("photos").select("plaie_id,date_photo"),
    admin.from("patients").select("id,nom"),
    admin.from("push_subscriptions").select("*"),
  ]);
  const nom = new Map((patients || []).map((p) => [p.id, p.nom]));
  const parUser = new Map<string, string[]>();
  for (const w of plaies || []) {
    const n = prochaine(w, (photos || []).filter((p) => p.plaie_id === w.id));
    if (!n) continue;
    const d = diffDays(n.date, today);
    if (d > 0) continue;
    const txt = `${nom.get(w.patient_id) ?? "Patient"}${w.localisation ? ` (${w.localisation})` : ""}${d < 0 ? `, en retard de ${-d} j` : ""}`;
    parUser.set(w.user_id, [...(parUser.get(w.user_id) || []), txt]);
  }
  let total = 0;
  for (const [uid, items] of parUser) {
    const mine = (subs || []).filter((s) => s.user_id === uid);
    if (!mine.length) continue;
    total += await send(mine, {
      title: items.length === 1 ? "1 photo de plaie à prendre aujourd'hui" : `${items.length} photos de plaies à prendre aujourd'hui`,
      body: items.join(" · "),
      tag: "rappel-" + today,
    });
  }
  return json({ users: parUser.size, sent: total });
});

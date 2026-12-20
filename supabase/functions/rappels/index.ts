// Rappels quotidiens (pg_cron, 6 h heure de Bruxelles, avec l'agenda du jour) et notification de test.
// Crée les notifications dans l'application et envoie un récapitulatif push à chaque membre de l'équipe.
// Aucun document médical n'est envoyé : seulement des rappels internes.
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import webpush from "npm:web-push@3.6.7";
import { aujourdHui, diffDays } from "./schedule.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
type Notif = { titre: string; corps: string; lien: string };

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

const nom = (p?: { nom: string; prenom?: string | null }) => p ? [p.nom, p.prenom].filter(Boolean).join(" ") : "Patient";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const { data: cfg, error: cfgErr } = await admin.rpc("app_config");
  if (cfgErr || !cfg) return json({ error: "config" }, 500);
  webpush.setVapidDetails("https://kissi1901-byte.github.io/suivi-photos-inami/", cfg.vapid_public, cfg.vapid_private);

  const cronSecret = req.headers.get("x-cron-secret");
  if (!cronSecret) {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: "unauthorized" }, 401);
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", u.user.id);
    const sent = await send(subs || [], { title: "Notification de test", body: "Les rappels fonctionnent sur cet appareil.", tag: "test" });
    return json({ sent });
  }
  if (cronSecret !== cfg.cron_secret) return json({ error: "unauthorized" }, 401);

  const heure = Number(new Intl.DateTimeFormat("fr-BE", { timeZone: "Europe/Brussels", hour: "numeric", hour12: false }).format(new Date()));
  const force = new URL(req.url).searchParams.get("force") === "1";
  if (heure !== 6 && !force) return json({ skipped: true, heure });
  const today = aujourdHui();

  await admin.rpc("recalculer_toutes_obligations");
  const [{ data: profils }, { data: obl }, { data: comms }, { data: patients }, { data: plaies }, { data: rappels }, { data: subs }, { data: agenda }] = await Promise.all([
    admin.from("profils").select("*").eq("actif", true).in("role", ["admin", "infirmier", "secretariat"]),
    admin.from("v_obligations").select("*").in("statut", ["en_retard", "a_realiser", "a_venir"]),
    admin.from("communications").select("id,plaie_id,patient_id,motif,statut"),
    admin.from("patients").select("id,nom,prenom,archive,medecin_traitant_id,medecin_plaie_id,infirmier_responsable_id"),
    admin.from("plaies").select("id,patient_id,localisation,date_fin,archive,type_plaie"),
    admin.from("rappels").select("*").eq("fait", false).lte("date_rappel", today),
    admin.from("push_subscriptions").select("*"),
    admin.from("agenda").select("*").eq("date_rdv", today).eq("statut", "prevu").order("heure", { nullsFirst: false }),
  ]);
  const pat = new Map((patients || []).map((p) => [p.id, p]));
  const pl = new Map((plaies || []).map((w) => [w.id, w]));
  const actif = (pid: string) => pat.get(pid) && !pat.get(pid)!.archive;
  // Patients suivis par un soignant : son patient attitré, ou tous si aucun responsable
  const concerne = (u: { user_id: string; role: string }, pid: string) => {
    const p = pat.get(pid);
    return u.role === "admin" || !p?.infirmier_responsable_id || p.infirmier_responsable_id === u.user_id;
  };

  const prenom = (id: string) => { const p = (profils || []).find((x) => x.user_id === id); return p ? (p.prenom || p.nom || p.email) : "?"; };
  const hh = (h: string | null) => h ? h.slice(0, 5).replace(":", "h") : "";

  let total = 0, notifs = 0;
  for (const u of profils || []) {
    const items: Notif[] = [];
    // Agenda : chaque employé reçoit ses passages du jour ; l'administrateur reçoit en plus le planning de toute l'équipe
    const miens = (agenda || []).filter((a) => a.employe_id === u.user_id);
    if (miens.length) items.push({ titre: `Agenda : ${miens.length} passage(s) aujourd'hui`,
      corps: miens.map((a) => `${hh(a.heure)} ${a.patient_id ? nom(pat.get(a.patient_id)) : a.titre}`.trim()).join(", "), lien: "#/agenda" });
    if (u.role === "admin") {
      const autres = (agenda || []).filter((a) => a.employe_id !== u.user_id);
      if (autres.length) {
        const parEmp = new Map<string, number>();
        for (const a of autres) parEmp.set(a.employe_id, (parEmp.get(a.employe_id) || 0) + 1);
        items.push({ titre: `Équipe : ${autres.length} passage(s) planifié(s) aujourd'hui`,
          corps: [...parEmp].map(([id, n]) => `${prenom(id)} ${n}`).join(", "), lien: "#/agenda" });
      }
    }
    const soignant = u.role === "admin" || u.role === "infirmier";
    if (soignant && u.notif_photos) {
      for (const o of (obl || []).filter((o) => o.nature !== "communication" && actif(o.patient_id) && concerne(u, o.patient_id) && diffDays(o.date_prevue, today) <= u.jours_alerte)) {
        const w = pl.get(o.plaie_id);
        const d = diffDays(o.date_prevue, today);
        items.push({ titre: `${o.nature === "photo" ? "Photo" : "Avis"} ${d < 0 ? "en retard" : d === 0 ? "aujourd'hui" : `dans ${d} j`} – ${nom(pat.get(o.patient_id))}`,
          corps: `${w?.localisation || "Plaie"} : ${o.libelle}`, lien: `#/plaie/${o.plaie_id}` });
      }
    }
    if (soignant && u.notif_communications) {
      for (const c of (comms || []).filter((c) => ["a_preparer", "a_corriger"].includes(c.statut) && actif(c.patient_id) && concerne(u, c.patient_id))) {
        items.push({ titre: `${c.statut === "a_corriger" ? "Correction demandée" : "Communication à préparer"} – ${nom(pat.get(c.patient_id))}`,
          corps: `${pl.get(c.plaie_id)?.localisation || "Plaie"}`, lien: `#/communication/${c.id}` });
      }
      for (const p of (patients || []).filter((p) => !p.archive && concerne(u, p.id) && !p.medecin_traitant_id)) {
        items.push({ titre: `Dossier incomplet – ${nom(p)}`, corps: "Médecin traitant manquant", lien: `#/patient/${p.id}` });
      }
      for (const r of (rappels || []).filter((r) => !r.patient_id || (actif(r.patient_id) && concerne(u, r.patient_id)))) {
        items.push({ titre: `Rappel interne${r.patient_id ? " – " + nom(pat.get(r.patient_id)) : ""}`, corps: r.texte, lien: r.plaie_id ? `#/plaie/${r.plaie_id}` : "#/echeances" });
      }
    }
    if ((u.role === "secretariat" || (u.role === "admin" && u.notif_secretariat)) && u.notif_secretariat) {
      const att = (comms || []).filter((c) => c.statut === "attente_secretariat").length;
      const ver = (comms || []).filter((c) => c.statut === "verifie").length;
      if (att) items.push({ titre: `${att} dossier(s) à vérifier`, corps: "Espace secrétariat", lien: "#/secretariat" });
      if (ver) items.push({ titre: `${ver} dossier(s) à transmettre via CareConnect`, corps: "Espace secrétariat", lien: "#/secretariat" });
    }
    if (!items.length) continue;
    await admin.from("notifications").insert(items.map((i) => ({ ...i, user_id: u.user_id })));
    notifs += items.length;
    const mine = (subs || []).filter((s) => s.user_id === u.user_id);
    if (mine.length) {
      total += await send(mine, {
        title: items.length === 1 ? items[0].titre : `${items.length} rappels aujourd'hui`,
        body: items.slice(0, 4).map((i) => i.titre).join(" · ") + (items.length > 4 ? " …" : ""),
        tag: "rappel-" + today,
      });
    }
  }
  return json({ notifications: notifs, push: total });
});

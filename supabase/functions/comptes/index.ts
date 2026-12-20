// Création des comptes des employés par l'administrateur (l'inscription libre est fermée)
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const rep = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return rep({ error: "Méthode non autorisée" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    // Vérifie que l'appelant est un administrateur actif
    const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u, error: eu } = await service.auth.getUser(jeton);
    if (eu || !u?.user) return rep({ error: "Non connecté" }, 401);
    const { data: moi } = await service.from("profils").select("role, actif").eq("user_id", u.user.id).maybeSingle();
    if (!moi || moi.role !== "admin" || !moi.actif) return rep({ error: "Réservé à l'administrateur" }, 403);

    const b = await req.json();
    const roles = ["admin", "infirmier", "secretariat"];

    if (b.action === "creer") {
      const email = String(b.email || "").trim().toLowerCase();
      const mdp = String(b.mot_de_passe || "");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return rep({ error: "Adresse e-mail invalide" }, 400);
      if (mdp.length < 8) return rep({ error: "Le mot de passe doit faire au moins 8 caractères" }, 400);
      if (!roles.includes(b.role)) return rep({ error: "Rôle invalide" }, 400);
      const { data: c, error: ec } = await service.auth.admin.createUser({ email, password: mdp, email_confirm: true });
      if (ec) return rep({ error: /already|registered|exists/i.test(ec.message) ? "Un compte existe déjà avec cette adresse" : ec.message }, 400);
      const id = c.user.id;
      await service.from("profils").upsert({ user_id: id, email }, { onConflict: "user_id", ignoreDuplicates: true });
      const { error: ep } = await service.from("profils")
        .update({ role: b.role, actif: true, prenom: b.prenom || null, nom: b.nom || null }).eq("user_id", id);
      if (ep) return rep({ error: ep.message }, 400);
      return rep({ ok: true, user_id: id });
    }

    if (b.action === "mot_de_passe") {
      const mdp = String(b.mot_de_passe || "");
      if (mdp.length < 8) return rep({ error: "Le mot de passe doit faire au moins 8 caractères" }, 400);
      const { data: cible } = await service.from("profils").select("user_id").eq("user_id", b.user_id).maybeSingle();
      if (!cible) return rep({ error: "Utilisateur introuvable" }, 404);
      const { error } = await service.auth.admin.updateUserById(b.user_id, { password: mdp });
      if (error) return rep({ error: error.message }, 400);
      return rep({ ok: true });
    }

    return rep({ error: "Action inconnue" }, 400);
  } catch (e) {
    return rep({ error: String((e as Error)?.message || e) }, 500);
  }
});

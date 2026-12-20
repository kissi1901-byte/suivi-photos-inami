# Schéma de la base (version 2, 20/12/2026)

Appliqué directement sur le projet Supabase `suivi-photos-inami` (sauvegarde préalable dans le schéma `sauvegarde`, tables `*_20261220`).
Aucune table ni donnée existante n'a été supprimée : colonnes ajoutées à `patients`, `plaies`, `photos`.

Ordre : profils et rôles → médecins / patients / plaies / prises en charge → soins, évaluations, traitements, avis, colonnes photos →
règles, communications, documents, obligations, rappels, notifications, historique → journal (triggers) → sécurité RLS par rôle et
buckets privés `photos` / `documents` → moteur des obligations (`20261220_07_moteur_obligations.sql`) → durcissement des droits d'exécution.

Tâches planifiées (pg_cron) : `recalcul-obligations` (23 h 05 UTC) et `rappels-photos` (5 h et 6 h UTC, envoi à 7 h heure belge).

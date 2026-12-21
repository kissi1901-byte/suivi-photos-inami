# Schéma de la base (version 2, 20/12/2026)

Appliqué directement sur le projet Supabase `suivi-photos-inami` (sauvegarde préalable dans le schéma `sauvegarde`, tables `*_20261220`).
Aucune table ni donnée existante n'a été supprimée : colonnes ajoutées à `patients`, `plaies`, `photos`.

Ordre : profils et rôles → médecins / patients / plaies / prises en charge → soins, évaluations, traitements, avis, colonnes photos →
règles, communications, documents, obligations, rappels, notifications, historique → journal (triggers) → sécurité RLS par rôle et
buckets privés `photos` / `documents` → moteur des obligations (`20261220_07_moteur_obligations.sql`) → durcissement des droits d'exécution.

Tâches planifiées (pg_cron) : `recalcul-obligations` (23 h 05 UTC) et `rappels-photos` (5 h et 6 h UTC, envoi à 7 h heure belge).

## Agenda (20/12/2026)
- Table `agenda` (date_rdv, heure, duree_min, employe_id, patient_id, titre, adresse, note, statut prevu/fait/annule).
- RLS : lecture par toute l'équipe ; ajout/modification/suppression par admin et secrétariat ; l'employé peut seulement passer son propre passage à « fait » (trigger `controle_agenda`). Historique via `journaliser`.
- Rappel du matin déplacé à 6 h (Bruxelles) : cron `rappels-photos` à 4 h et 5 h UTC, la fonction n'agit qu'à 6 h locale. L'employé reçoit ses passages du jour, l'administrateur aussi le résumé de l'équipe.

## Tournées et parcours terrain (21/12/2026)
- `patients.tournee` (marche_matin, marche_soir, cine_matin, cine_soir).
- Table `planning` (jour, tournee, employe_id, unique) : encodée par admin et secrétariat, lue par l'équipe.
- `soins.rapport_statut` (a_generer / genere) et `rapport_le` : file des rapports PDF de l'administrateur. Les évaluations et photos du parcours terrain sont liées au soin (`soin_id`).
- Rappel de 6 h : le soignant planifié sur la tournée du patient (ou son remplaçant) reçoit ses rappels ; sans planning, règle d'origine.
- Storage : suppression des photos par l'administrateur après l'envoi du PDF (la ligne `photos` reste, sans fichier).

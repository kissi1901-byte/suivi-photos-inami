# Photos de plaies – suivi INAMI

Application web (installable sur Android) pour suivre les dates de photos de plaies en soins infirmiers à domicile, selon les règles INAMI.

- Connexion par e-mail et mot de passe (Supabase Auth)
- Un patient par nom, une ou plusieurs plaies (simple ou complexe d'emblée)
- Calcul des photos à prendre : J1, J15 et J22 pour les plaies simples, puis au moins tous les 14 jours
- Notification chaque matin vers 7 h (heure belge) les jours où une photo est due

Les photos elles-mêmes ne sont pas stockées : l'application ne garde que les dates.

Source des règles : [INAMI, attester des soins de plaie à domicile](https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/infirmiers/soins-par-l-infirmier/attester-des-soins-de-plaie-en-tant-qu-infirmier-a-domicile).

Backend : projet Supabase `suivi-photos-inami` (tables `patients`, `plaies`, `photos`, `push_subscriptions` avec RLS ; fonction `rappels` dans `supabase/functions/rappels`, lancée par pg_cron à 5 h et 6 h UTC).

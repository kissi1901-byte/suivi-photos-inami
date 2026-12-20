# Suivi de plaies – Infirmier Condroz Famenne

Application web (installable sur Android) pour les infirmiers à domicile en Belgique : suivi des soins de plaies, photographies et obligations INAMI, préparation des communications pour le secrétariat (transmission officielle via CareConnect, jamais d'envoi automatique au médecin).

## Modules
1. Tableau de bord (indicateurs, alertes rouge/orange/vert/bleu)
2. Patients (fiche complète, médecin traitant obligatoire, archivage, prises en charge) et médecins
3. Plaies : informations, soins, évaluations (TIME, dimensions, jamais écrasées), traitements, comparaison
4. Photographies : appareil photo du téléphone, original conservé, date de prise de vue (EXIF), contrôle de qualité, stockage privé (liens signés temporaires)
5. Moteur des obligations INAMI côté serveur (`recalculer_obligations`), règles modifiables (table `regles`), justifications
6. Notifications : centre in-app + récapitulatif push chaque matin vers 7 h (fonction `rappels`)
7. Secrétariat : vérification, demande de correction, validation, enregistrement de la transmission CareConnect
8. E-mail prérempli et rapport infirmier PDF (jsPDF, généré dans le navigateur)
9. Historique complet et journal des accès (table `historique`, triggers)
10. Rôles : administrateur, infirmier, secrétariat (RLS Postgres)

## Technique
- Front : HTML/CSS/JS sans build (`js/`, `js/vues/`), hébergé sur GitHub Pages
- Back : Supabase `suivi-photos-inami` (Auth e-mail + mot de passe, Postgres + RLS, Storage privé `photos` et `documents`, Edge Function `rappels`, pg_cron)
- Bibliothèques embarquées : `vendor/jspdf-3.0.3`, `vendor/exifr-7.1.3`

Source des règles : [INAMI, attester des soins de plaie à domicile](https://www.inami.fgov.be/fr/professionnels/professionnels-de-la-sante/infirmiers/soins-par-l-infirmier/attester-des-soins-de-plaie-en-tant-qu-infirmier-a-domicile). Les règles doivent être validées par rapport aux textes officiels avant usage en production.

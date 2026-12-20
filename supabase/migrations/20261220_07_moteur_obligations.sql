-- Moteur des obligations INAMI (soins de plaies à domicile)
-- J1 = date du premier soin (plaies.date_debut). Paramètres dans la table public.regles.

create or replace function public.regle(p_cle text) returns int language sql stable security definer set search_path = '' as $$
  select valeur from public.regles where cle = p_cle;
$$;

create or replace function public._obl(p_plaie uuid, p_code text, p_seq int, p_nature text, p_libelle text, p_regl boolean,
  p_prevue date, p_realisee date, p_photo uuid, p_comm uuid, p_avis uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.obligations as o (plaie_id, code, seq, nature, libelle, reglementaire, date_prevue, date_realisee, photo_id, communication_id, avis_id, obsolete)
  values (p_plaie, p_code, p_seq, p_nature, p_libelle, p_regl, p_prevue, p_realisee, p_photo, p_comm, p_avis, false)
  on conflict (plaie_id, code, seq) do update set
    nature = excluded.nature, libelle = excluded.libelle, reglementaire = excluded.reglementaire,
    date_prevue = excluded.date_prevue, date_realisee = excluded.date_realisee, photo_id = excluded.photo_id,
    communication_id = excluded.communication_id, avis_id = excluded.avis_id, obsolete = false, updated_at = now()
  where (o.nature, o.libelle, o.reglementaire, o.date_prevue, o.date_realisee, o.photo_id, o.communication_id, o.avis_id, o.obsolete)
     is distinct from (excluded.nature, excluded.libelle, excluded.reglementaire, excluded.date_prevue, excluded.date_realisee, excluded.photo_id, excluded.communication_id, excluded.avis_id, false);
  return p_code || ':' || p_seq;
end $$;

-- Obligation de communication : réalisée quand le secrétariat a enregistré la transmission via CareConnect.
-- La communication est préparée automatiquement quelques jours avant l'échéance.
create or replace function public._obl_comm(p_plaie uuid, p_patient uuid, p_code text, p_motif text, p_libelle text, p_prevue date) returns text
language plpgsql security definer set search_path = '' as $$
declare c record; today date := (now() at time zone 'Europe/Brussels')::date; just text;
begin
  select id, statut, transmis_le into c from public.communications
   where plaie_id = p_plaie and motif = p_motif order by (statut = 'transmis') desc, created_at desc limit 1;
  select justification_type into just from public.obligations where plaie_id = p_plaie and code = p_code and seq = 0;
  if c.id is null and just is null and p_prevue - today <= public.regle('jours_creation_communication') then
    insert into public.communications(plaie_id, patient_id, motif, statut, created_by)
    values (p_plaie, p_patient, p_motif, 'a_preparer', null) returning id, statut, transmis_le into c;
  end if;
  return public._obl(p_plaie, p_code, 0, 'communication', p_libelle, true, p_prevue,
    case when c.statut = 'transmis' then c.transmis_le end, null, c.id, null);
end $$;

create or replace function public.recalculer_obligations(p_plaie uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w public.plaies;
  keep text[] := '{}';
  tol int := public.regle('tolerance_photo');
  duree int := public.regle('duree_soins_simples');
  prolong int := public.regle('duree_prolongation');
  interv int := public.regle('intervalle_photo_complexe');
  delai_avis int := public.regle('delai_avis_complexe');
  fin date; d0 date; fc date; cs date; anchor date; base date; due date; n int;
  ph record; av record;
begin
  select * into w from public.plaies where id = p_plaie;
  if w.id is null then return; end if;
  d0 := w.date_debut;
  fin := case when w.archive then least(coalesce(w.date_fin, current_date), current_date) else coalesce(w.date_fin, date '9999-12-31') end;
  fc := coalesce((select min(date_soin) from public.soins where plaie_id = p_plaie and type_soin = 'changement_pansement' and date_soin >= d0), d0);

  -- Photo au premier changement de pansement
  select id, date_photo into ph from public.photos where plaie_id = p_plaie and qualite = 'ok' and date_photo >= d0 order by date_photo, created_at limit 1;
  keep := keep || public._obl(p_plaie, 'PHOTO_INITIALE', 0, 'photo', 'Photo au premier changement de pansement', true, fc, ph.date_photo, ph.id, null, null);
  anchor := coalesce(ph.date_photo, fc);

  -- Signalement du début des soins au médecin
  keep := keep || public._obl_comm(p_plaie, w.patient_id, 'COMM_DEBUT', 'debut', 'Signaler le début des soins au(x) médecin(s)', d0 + public.regle('delai_communication_debut'));

  if w.type = 'simple' then
    cs := null;
    if fin >= d0 + duree then
      select id, date_photo into ph from public.photos where plaie_id = p_plaie and qualite = 'ok' and date_photo >= d0 + duree - tol order by date_photo, created_at limit 1;
      keep := keep || public._obl(p_plaie, 'PHOTO_PROLONGATION', 0, 'photo', 'Nouvelle photo pour la prolongation des soins simples (J' || (duree + 1) || ')', true, d0 + duree, ph.date_photo, ph.id, null, null);
      keep := keep || public._obl_comm(p_plaie, w.patient_id, 'COMM_PROLONGATION', 'prolongation', 'Notifier la prolongation de 7 jours au(x) médecin(s)', d0 + duree);
    end if;
    if fin >= d0 + duree + prolong then
      cs := d0 + duree + prolong;
      select id, date_photo into ph from public.photos where plaie_id = p_plaie and qualite = 'ok' and date_photo >= cs - tol order by date_photo, created_at limit 1;
      keep := keep || public._obl(p_plaie, 'PHOTO_COMPLEXE', 0, 'photo', 'Nouvelle photo au passage en soins complexes (J' || (duree + prolong + 1) || ')', true, cs, ph.date_photo, ph.id, null, null);
      keep := keep || public._obl_comm(p_plaie, w.patient_id, 'COMM_COMPLEXE', 'passage_complexe', 'Communiquer le passage en soins complexes au(x) médecin(s)', cs);
      anchor := coalesce(ph.date_photo, cs);
    end if;
  else
    cs := d0;
  end if;

  if cs is not null then
    -- Photo au moins tous les 14 jours
    n := 1; base := anchor;
    loop
      due := base + interv;
      exit when due > fin or n > 400;
      select id, date_photo into ph from public.photos where plaie_id = p_plaie and qualite = 'ok' and date_photo > base order by date_photo, created_at limit 1;
      keep := keep || public._obl(p_plaie, 'PHOTO_SUIVI', n, 'photo', 'Photo de suivi (au moins tous les ' || interv || ' jours)', true, due, ph.date_photo, ph.id, null, null);
      exit when ph.id is null;
      base := ph.date_photo; n := n + 1;
    end loop;

    -- Avis du médecin ou de l'infirmier-relais
    n := 1; base := cs;
    loop
      due := base + delai_avis;
      exit when due > fin or n > 100;
      select id, date_avis into av from public.avis where plaie_id = p_plaie and (date_avis > base or (n = 1 and date_avis >= base)) order by date_avis limit 1;
      keep := keep || public._obl(p_plaie, 'AVIS', n, 'avis',
        case when n = 1 then 'Avis du médecin ou de l''infirmier-relais (au plus tard 6 semaines après le début des soins complexes)'
             else 'Nouvel avis (6 semaines, plaie en stagnation ou détérioration)' end, true, due, av.date_avis, null, null, av.id);
      exit when av.id is null;
      exit when not exists (
        select 1 from public.evaluations e where e.plaie_id = p_plaie and e.date_eval >= av.date_avis
          and e.evolution in ('stagnation','deterioration')
          and e.created_at = (select max(created_at) from public.evaluations x where x.plaie_id = p_plaie));
      base := av.date_avis; n := n + 1;
    end loop;
  end if;

  update public.obligations set obsolete = true, updated_at = now()
   where plaie_id = p_plaie and not obsolete and not ((code || ':' || seq) = any(keep));
end $$;

create or replace function public.recalculer_toutes_obligations() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.plaies where not archive or date_fin is null loop
    perform public.recalculer_obligations(r.id); n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.trig_recalcul() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if pg_trigger_depth() > 1 then return null; end if;
  if tg_table_name = 'plaies' then pid := coalesce(new.id, old.id);
  else pid := coalesce(new.plaie_id, old.plaie_id); end if;
  perform public.recalculer_obligations(pid);
  if tg_op = 'UPDATE' and tg_table_name <> 'plaies' and old.plaie_id is distinct from new.plaie_id then
    perform public.recalculer_obligations(old.plaie_id);
  end if;
  return null;
end $$;

create trigger recalcul_plaies after insert or update on public.plaies for each row execute function public.trig_recalcul();
create trigger recalcul_photos after insert or update or delete on public.photos for each row execute function public.trig_recalcul();
create trigger recalcul_soins after insert or update or delete on public.soins for each row execute function public.trig_recalcul();
create trigger recalcul_avis after insert or update or delete on public.avis for each row execute function public.trig_recalcul();
create trigger recalcul_evaluations after insert or delete on public.evaluations for each row execute function public.trig_recalcul();
create trigger recalcul_communications after update of statut, transmis_le on public.communications for each row execute function public.trig_recalcul();

create or replace function public.trig_recalcul_regles() returns trigger language plpgsql security definer set search_path = '' as $$
begin perform public.recalculer_toutes_obligations(); return null; end $$;
create trigger recalcul_regles after update on public.regles for each statement execute function public.trig_recalcul_regles();

-- Statut calculé chaque jour (heure de Bruxelles)
create or replace view public.v_obligations with (security_invoker = true) as
select o.*, w.patient_id,
  case
    when o.date_realisee is not null then 'realise'
    when o.justification_type = 'non_applicable' then 'non_applicable'
    when o.justification_type is not null then 'justifie'
    when o.date_prevue < (now() at time zone 'Europe/Brussels')::date then 'en_retard'
    when o.date_prevue <= (now() at time zone 'Europe/Brussels')::date + coalesce(public.regle('jours_alerte'), 3) then 'a_realiser'
    else 'a_venir'
  end as statut,
  (o.date_realisee is not null and o.date_realisee > o.date_prevue) as realise_en_retard
from public.obligations o join public.plaies w on w.id = o.plaie_id
where not o.obsolete;

revoke all on function public.recalculer_obligations(uuid), public.recalculer_toutes_obligations(), public._obl(uuid,text,int,text,text,boolean,date,date,uuid,uuid,uuid), public._obl_comm(uuid,uuid,text,text,text,date) from public, anon, authenticated;

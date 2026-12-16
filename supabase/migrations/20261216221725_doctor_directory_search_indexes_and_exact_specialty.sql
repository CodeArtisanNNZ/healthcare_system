-- Preserve authenticated directory access and existing fuzzy/nearby matching.
-- Exact specialty lookups skip the expensive symptom intent resolver.
create index if not exists doctors_active_specialty_name_idx on public.doctors (specialty_id, lower(full_name), id) where status='Active';
create index if not exists doctors_active_normalized_name_idx on public.doctors (public.search_normalize(full_name) text_pattern_ops) where status='Active';
create index if not exists doctor_locations_doctor_primary_idx on public.doctor_locations (doctor_id, is_primary desc, created_at);
create index if not exists doctor_locations_normalized_area_idx on public.doctor_locations (public.search_normalize(area), doctor_id);
analyze public.doctors;
analyze public.doctor_locations;

CREATE OR REPLACE FUNCTION public.search_doctors_directory_v3(query_text text DEFAULT ''::text, location_filter text DEFAULT ''::text, specialty_filter text DEFAULT ''::text, page_number integer DEFAULT 1)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  qn text := public.search_normalize(query_text);
  sn text := public.search_normalize(specialty_filter);
  intent jsonb;
  intent_specialty uuid;
  offset_rows integer := (greatest(1, least(page_number,10000))-1)*24;
  canonical text := trim(location_filter);
  nearby text[] := '{}';
begin
  if auth.uid() is null or not public.is_active() then
    raise exception 'Authentication required';
  end if;
  if length(query_text)>160 then raise exception 'Search too long'; end if;
  if length(location_filter)>100 then raise exception 'Location filter too long'; end if;
  if length(specialty_filter)>120 then raise exception 'Specialty filter too long'; end if;

  if qn<>'' then
    select s.id into intent_specialty from public.specialties s
      where public.search_normalize(s.name)=qn order by s.id limit 1;
    if intent_specialty is null then
      intent := public.resolve_doctor_intent(query_text);
      if coalesce(intent->>'specialty_id','')<>'' then
        intent_specialty := (intent->>'specialty_id')::uuid;
      end if;
    end if;
  end if;

  if trim(location_filter)<>'' and public.search_normalize(location_filter)<>public.search_normalize('Dhaka') then
    select f.canonical_area,f.nearby_areas into canonical,nearby
    from public.healthcare_area_fallbacks f
    where public.search_normalize(f.area)=public.search_normalize(location_filter)
    limit 1;
    canonical := coalesce(canonical,trim(location_filter));
    nearby := coalesce(nearby,'{}');
  end if;

  return query
  with ranked as (
    select
      d,
      s.name as specialty_name,
      dl.id as location_id,
      dl.area as matched_area,
      dl.chamber_name as matched_chamber_name,
      dl.address as matched_address,
      dl.available_days as matched_days,
      dl.available_time as matched_time,
      dl.consultation_fee as matched_fee,
      coalesce(dl.loc_rank,0) as loc_rank
    from public.doctors d
    left join public.specialties s on s.id=d.specialty_id
    left join lateral (
      select
        x.*,
        case
          when trim(location_filter)='' or public.search_normalize(location_filter)=public.search_normalize('Dhaka') then 0
          when public.search_normalize(x.area)=public.search_normalize(canonical) then 0
          else coalesce((
            select ord::int
            from unnest(nearby) with ordinality n(area_name,ord)
            where public.search_normalize(n.area_name)=public.search_normalize(x.area)
            limit 1
          ),99)
        end as loc_rank
      from public.doctor_locations x
      where x.doctor_id=d.id
        and (
          trim(location_filter)=''
          or public.search_normalize(location_filter)=public.search_normalize('Dhaka')
          or public.search_normalize(x.area)=public.search_normalize(canonical)
          or exists (
            select 1 from unnest(nearby) n(area_name)
            where public.search_normalize(n.area_name)=public.search_normalize(x.area)
          )
        )
      order by loc_rank, x.is_primary desc, x.created_at
      limit 1
    ) dl on true
    where d.status='Active'
      and (sn='' or public.search_normalize(s.name)=sn or public.search_normalize(coalesce(d.specialization,'')) like '%'||sn||'%')
      and (
        trim(location_filter)=''
        or public.search_normalize(location_filter)=public.search_normalize('Dhaka')
        or dl.id is not null
      )
      and (
        qn=''
        or public.search_normalize(d.full_name)=qn
        or public.search_normalize(d.full_name) like qn||'%'
        or public.search_normalize(d.full_name) like '%'||qn||'%'
        or similarity(public.search_normalize(d.full_name),qn)>=0.32
        or word_similarity(qn,public.search_normalize(d.full_name))>=0.50
        or (intent_specialty is not null and d.specialty_id=intent_specialty)
        or public.search_normalize(concat_ws(' ',d.specialization,d.qualification,d.hospital_name,s.name)) like '%'||qn||'%'
        or word_similarity(qn,public.search_normalize(concat_ws(' ',d.specialization,d.qualification,d.hospital_name,s.name)))>=0.45
      )
  )
  select
    to_jsonb(r.d)
    || jsonb_build_object(
      'area',coalesce(r.matched_area,(r.d).area),
      'chamber_name',coalesce(r.matched_chamber_name,(r.d).chamber_name),
      'chamber_address',coalesce(r.matched_address,(r.d).chamber_address),
      'available_days',coalesce(r.matched_days,(r.d).available_days),
      'available_time',coalesce(r.matched_time,(r.d).available_time),
      'consultation_fee',coalesce(r.matched_fee,(r.d).consultation_fee),
      '_requested_area',location_filter,
      '_matched_area',r.matched_area,
      '_nearby_fallback',(trim(location_filter)<>'' and r.loc_rank>0),
      '_location_rank',r.loc_rank
    )
  from ranked r
  order by
    r.loc_rank,
    case
      when qn='' then 5
      when public.search_normalize((r.d).full_name)=qn then 0
      when public.search_normalize((r.d).full_name) like qn||'%' then 1
      when public.search_normalize((r.d).full_name) like '%'||qn||'%' then 2
      when intent_specialty is not null and (r.d).specialty_id=intent_specialty then 3
      else 4
    end,
    case when qn='' then 0 else greatest(
      similarity(public.search_normalize((r.d).full_name),qn),
      word_similarity(qn,public.search_normalize((r.d).full_name))
    ) end desc,
    lower((r.d).full_name),(r.d).id
  limit 24 offset offset_rows;
end;
$function$
;

create table if not exists public.patient_health_details (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_time time without time zone,
  birth_offset_minutes integer not null default 360 check (birth_offset_minutes between -720 and 840),
  height_cm numeric check (height_cm between 20 and 300),
  weight_kg numeric check (weight_kg between 0.2 and 700),
  allergies text not null default '' check (char_length(allergies) <= 2000),
  conditions text not null default '' check (char_length(conditions) <= 2000),
  medications text not null default '' check (char_length(medications) <= 2000),
  family_history text not null default '' check (char_length(family_history) <= 2000),
  vaccinations text not null default '' check (char_length(vaccinations) <= 2000),
  body_notes jsonb not null default '{}'::jsonb check (jsonb_typeof(body_notes) = 'object' and octet_length(body_notes::text) <= 100000)
);
alter table public.patient_health_details enable row level security;
revoke all on public.patient_health_details from public, anon, authenticated;
grant select, insert, update on public.patient_health_details to authenticated;
drop policy if exists patient_health_read_own on public.patient_health_details;
create policy patient_health_read_own on public.patient_health_details for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists patient_health_insert_own on public.patient_health_details;
create policy patient_health_insert_own on public.patient_health_details for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists patient_health_update_own on public.patient_health_details;
create policy patient_health_update_own on public.patient_health_details for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

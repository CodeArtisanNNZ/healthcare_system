begin;

create table public.applink_memberships (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone text not null unique check (phone ~ '^tel:8801[3-9][0-9]{8}$'),
  provider_subscriber_id text unique check (length(provider_subscriber_id) between 7 and 160),
  phase text not null check (phase in ('requesting','challenged','verifying','linked','uncertain','cancelling','cancelled','failed','expired')),
  status text not null default 'UNKNOWN' check (status in ('UNKNOWN','INITIAL','REG_PENDING','TRIAL','REGISTERED','UNREGISTERED','TEMPORARY_BLOCKED')),
  otp_reference text unique check (length(otp_reference) between 1 and 120),
  otp_expires_at timestamptz,
  otp_attempts smallint not null default 0 check (otp_attempts between 0 and 3),
  consent_at timestamptz not null,
  tariff text not null check (length(tariff) <= 64),
  verified_at timestamptz,
  activated_at timestamptz,
  expires_at timestamptz,
  status_checked_at timestamptz,
  last_sync_at timestamptz,
  last_requested_at timestamptz not null default now(),
  sms_consent_at timestamptz,
  version bigint not null default 0
);
create index applink_membership_status_rollup on public.applink_memberships (phase, status, status_checked_at desc);
alter table public.applink_memberships enable row level security;
revoke all on public.applink_memberships from public, anon, authenticated;
grant all on public.applink_memberships to service_role;

create table public.applink_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind ~ '^[a-z_]{1,40}$'),
  outcome text not null check (outcome ~ '^[a-z_]{1,40}$'),
  provider_code text check (provider_code ~ '^[A-Z0-9_]{1,24}$'),
  event_key text unique check (length(event_key) <= 64),
  created_at timestamptz not null default now()
);
create index applink_event_recent on public.applink_events (created_at desc);
create index applink_event_by_user on public.applink_events (user_id, created_at desc);
alter table public.applink_events enable row level security;
revoke all on public.applink_events from public, anon, authenticated;
grant all on public.applink_events to service_role;

-- Cost-bearing OTP request: one live challenge per app/account and number.
-- Ambiguous verify/cancel outcomes remain locked, never auto-resubscribed.
create function public.applink_reserve_otp(p_user uuid, p_phone text, p_tariff text, p_sms boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  prior public.applink_memberships%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended('hcc-applink-account:' || p_user::text,0));
  perform pg_advisory_xact_lock(hashtextextended('hcc-applink-number:' || p_phone,0));
  if not exists (select 1 from public.profiles where id=p_user and role='patient' and status='Active') then return false; end if;
  select * into prior from public.applink_memberships where user_id=p_user for update;
  if found and (
    prior.last_requested_at > now()-interval '90 seconds'
    or prior.phase in ('verifying','linked','uncertain','cancelling')
    or (prior.phase in ('requesting','challenged') and prior.otp_expires_at > now())
    or (prior.verified_at is not null and prior.phone<>p_phone)
  ) then return false; end if;
  if exists(select 1 from public.applink_memberships where phone=p_phone and user_id<>p_user) then return false; end if;
  if (select count(*) from public.applink_events where user_id=p_user and kind='otp_request'
       and outcome='reserved' and created_at > now()-interval '1 day') >= 4 then return false; end if;
  insert into public.applink_memberships(user_id,phone,phase,otp_expires_at,consent_at,tariff,sms_consent_at)
  values(p_user,p_phone,'requesting',now()+interval '5 minutes',now(),p_tariff,case when p_sms then now() end)
  on conflict(user_id) do update set
    phone=excluded.phone, phase='requesting', status='UNKNOWN', status_checked_at=null,
    otp_reference=null, otp_expires_at=excluded.otp_expires_at, otp_attempts=0,
    consent_at=excluded.consent_at, tariff=excluded.tariff, last_requested_at=now(),
    sms_consent_at=excluded.sms_consent_at, version=public.applink_memberships.version+1;
  insert into public.applink_events(user_id,kind,outcome) values(p_user,'otp_request','reserved');
  return true;
exception when unique_violation then return false;
end $$;
revoke all on function public.applink_reserve_otp(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.applink_reserve_otp(uuid,text,text,boolean) to service_role;

-- Store a credential-free idempotency key; provider callback status is never
-- used to grant access. A callback invalidates a concurrent or cached check.
create function public.applink_store_callback(p_event_key text,p_subscriber text)
returns text language plpgsql security definer set search_path='' as $$
declare
  member_user uuid;
  result_id uuid;
begin
  select user_id into member_user from public.applink_memberships where provider_subscriber_id=p_subscriber;
  insert into public.applink_events(user_id,kind,outcome,event_key)
  values(member_user,'subscription_callback',case when member_user is null then 'unmatched' else 'received' end,p_event_key)
  on conflict(event_key) do nothing returning id into result_id;
  if result_id is null then return 'duplicate'; end if;
  if member_user is null then return 'unmatched'; end if;
  update public.applink_memberships set status='UNKNOWN',status_checked_at=null,version=version+1
   where user_id=member_user and phase='linked';
  return 'received';
end $$;
revoke all on function public.applink_store_callback(text,text) from public,anon,authenticated;
grant execute on function public.applink_store_callback(text,text) to service_role;

create function public.has_applink_membership() returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.applink_memberships m join public.profiles p on p.id=m.user_id
    where m.user_id=(select auth.uid()) and p.role='patient' and p.status='Active'
      and m.phase='linked' and m.status='REGISTERED' and m.verified_at is not null
      and m.status_checked_at > now()-interval '30 seconds'
      and (m.expires_at is null or m.expires_at>now())
  );
$$;
revoke all on function public.has_applink_membership() from public,anon;
grant execute on function public.has_applink_membership() to authenticated;

-- Restrictive policies combine with the existing ownership policies, so even a
-- direct authenticated client cannot mutate someone else's or gated records.
-- Private access lapses without deleting prior records. Leave account and billing
-- bootstrap (profiles/auth) outside the private-history read gate.
create policy applink_private_details_read on public.patient_health_details as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_records_read on public.health_records as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_appointment_read on public.appointment_requests as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_appointment_candidate_read on public.appointment_request_candidates as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_appointment_events_read on public.appointment_request_events as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_caregiver_read on public.caregiver_requests as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_assistant_read on public.assistant_messages as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_episode_read on public.clinical_episodes as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_episode_evidence_read on public.clinical_episode_evidence as restrictive for select to authenticated
using(public.is_admin() or public.has_applink_membership());
create policy applink_storage_read on storage.objects as restrictive for select to authenticated
using(bucket_id <> 'health-records' or public.is_admin() or public.has_applink_membership());
create policy applink_profile_update on public.profiles as restrictive for update to authenticated
using (public.is_admin() or role <> 'patient' or public.has_applink_membership())
with check (public.is_admin() or role <> 'patient' or public.has_applink_membership());
create policy applink_private_data_insert on public.patient_health_details as restrictive for insert to authenticated
with check(public.has_applink_membership());
create policy applink_private_data_update on public.patient_health_details as restrictive for update to authenticated
using(public.has_applink_membership()) with check(public.has_applink_membership());
create policy applink_record_insert on public.health_records as restrictive for insert to authenticated
with check(public.has_applink_membership());
create policy applink_appointment_insert on public.appointment_requests as restrictive for insert to authenticated
with check(public.has_applink_membership());
create policy applink_appointment_candidate_insert on public.appointment_request_candidates as restrictive for insert to authenticated
with check(public.is_admin() or public.has_applink_membership());
create policy applink_appointment_event_insert on public.appointment_request_events as restrictive for insert to authenticated
with check(public.is_admin() or public.has_applink_membership());
create policy applink_caregiver_insert on public.caregiver_requests as restrictive for insert to authenticated
with check(public.has_applink_membership());
create policy applink_storage_insert on storage.objects as restrictive for insert to authenticated
with check(bucket_id not in ('health-records','avatars') or public.is_admin() or public.has_applink_membership()
 or (bucket_id='avatars' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='doctor' and p.status='Active')));
create policy applink_storage_update on storage.objects as restrictive for update to authenticated
using(bucket_id not in ('health-records','avatars') or public.is_admin() or public.has_applink_membership()
 or (bucket_id='avatars' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='doctor' and p.status='Active')))
with check(bucket_id not in ('health-records','avatars') or public.is_admin() or public.has_applink_membership()
 or (bucket_id='avatars' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='doctor' and p.status='Active')));

create table public.lab_booking_requests (
 id uuid primary key default gen_random_uuid(),
 patient_id uuid not null references public.profiles(id) on delete cascade,
 lab_test_id uuid not null references public.lab_tests(id),
 preferred_date date not null,
 status text not null default 'Requested' check(status in ('Requested','Confirmed','Declined','Cancelled','Completed')),
 created_at timestamptz not null default now()
);
create index applink_lab_requests_patient on public.lab_booking_requests (patient_id,created_at desc);
create unique index applink_lab_requests_no_duplicate on public.lab_booking_requests (patient_id,lab_test_id,preferred_date)
where status in ('Requested','Confirmed');
alter table public.lab_booking_requests enable row level security;
revoke all on public.lab_booking_requests from public,anon,authenticated;
grant select,insert on public.lab_booking_requests to authenticated;
grant update(status) on public.lab_booking_requests to authenticated;
grant all on public.lab_booking_requests to service_role;
create policy applink_lab_read on public.lab_booking_requests for select to authenticated using((patient_id=(select auth.uid()) and public.has_applink_membership()) or public.is_admin());
create policy applink_lab_insert on public.lab_booking_requests for insert to authenticated
with check(patient_id=(select auth.uid()) and status='Requested' and public.has_applink_membership()
 and preferred_date>=current_date and exists(select 1 from public.lab_tests t where t.id=lab_test_id and t.status='Active'));
create policy applink_lab_admin on public.lab_booking_requests for update to authenticated using(public.is_admin()) with check(public.is_admin());
create policy applink_lab_cancel on public.lab_booking_requests for update to authenticated
using(patient_id=(select auth.uid()) and status='Requested') with check(patient_id=(select auth.uid()) and status='Cancelled');

create function public.applink_lab_transition() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.status=old.status or
     (old.status='Requested' and new.status in ('Confirmed','Declined','Cancelled')) or
     (old.status='Confirmed' and new.status in ('Completed','Cancelled')) then return new; end if;
  raise exception 'Invalid lab request status transition' using errcode='22023';
end $$;
revoke all on function public.applink_lab_transition() from public,anon,authenticated;
create trigger applink_lab_transition_check before update of status on public.lab_booking_requests
for each row execute function public.applink_lab_transition();


create function public.applink_admin_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  sms_summary jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  if to_regclass('public.applink_sms_outbox') is not null then
    select jsonb_build_object(
      'queued',count(*) filter(where state='queued'), 'sending',count(*) filter(where state='sending'),
      'accepted',count(*) filter(where state='accepted'), 'rejected',count(*) filter(where state='rejected'),
      'unknown',count(*) filter(where state='unknown'), 'skipped',count(*) filter(where state='skipped')
    ) into sms_summary from public.applink_sms_outbox;
  end if;
  return (
    select jsonb_build_object(
      'total', count(*),
      'errors', (select count(*) from public.applink_events e where e.outcome in ('unconfirmed','rejected','transport_error','unmatched') and e.created_at > now()-interval '1 day'),
      'active', count(*) filter(where phase='linked' and status='REGISTERED' and (expires_at is null or expires_at>now())),
      'pending', count(*) filter(where phase in ('requesting','challenged','verifying','uncertain','cancelling')
         or (phase='linked' and status in ('UNKNOWN','INITIAL','REG_PENDING','TRIAL'))),
      'inactive', count(*) filter(where phase in ('cancelled','expired') or (phase='linked' and status in ('UNREGISTERED','TEMPORARY_BLOCKED'))),
      'failed', count(*) filter(where phase='failed'),
      'lastSync', max(last_sync_at),
      'sms', sms_summary,
      'recent', (select coalesce(jsonb_agg(jsonb_build_object('kind', e.kind, 'outcome', e.outcome, 'code', e.provider_code, 'at', e.created_at) order by e.created_at desc),'[]'::jsonb)
        from (select kind,outcome,provider_code,created_at from public.applink_events order by created_at desc limit 25) e)
    ) from public.applink_memberships
  );
end $$;
revoke all on function public.applink_admin_snapshot() from public,anon;
grant execute on function public.applink_admin_snapshot() to authenticated;

commit;
